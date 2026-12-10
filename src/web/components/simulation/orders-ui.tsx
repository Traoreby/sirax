import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { SimulationTransport } from '../../simulationServices';

type Status = 'pending' | 'partial' | 'filled' | 'cancelled' | 'rejected';
type Order = {
  id: string; priority: string; symbol: string; side: 'buy' | 'sell'; kind: 'market' | 'limit';
  quantity: number; filled: number; limit_price: string | null; status: Status; terminal_reason: string | null;
  fee: string; turnover: string;
  executions: { at: string; quantity: number; price: string; fee: string; cash_delta: string; cost_released: string }[];
  events: { at: string; status: Status; reason: string | null }[];
};
type Snapshot = { balance: string; reserved: string; orders: Order[];
  positions: { symbol: string; quantity: string; available: string; cost: string; pru: string }[] };
type Request = { id: string; action: 'place' | 'cancel'; symbol?: string; side?: string; kind?: string; quantity?: string; limit?: string };

const states: Record<Status, [string, string]> = {
  pending: ['En attente', 'Pending'], partial: ['Partiellement exécuté', 'Partially filled'],
  filled: ['Exécuté', 'Filled'], cancelled: ['Annulé', 'Cancelled'], rejected: ['Rejeté', 'Rejected']
};
const reasons: Record<string, [string, string]> = {
  session_closed: ['Séance clôturée', 'Session closed'], session_ended: ['Fin de séance', 'End of session'],
  instrument_disabled: ['Instrument désactivé', 'Instrument disabled'],
  user_cancelled: ['Annulé par le client', 'Cancelled by user'], insufficient_cash: ['Espèces insuffisantes', 'Insufficient cash'],
  insufficient_units: ['Titres disponibles insuffisants', 'Insufficient available shares'],
  quote_unavailable: ['Cotation indisponible', 'Quote unavailable'], stale_quote: ['Cotation périmée', 'Stale quote'],
  no_liquidity: ['Créneau sans liquidité disponible', 'No liquidity left in this slot'],
  liquidity_remainder: ['Reliquat annulé faute de liquidité', 'Unfilled remainder cancelled'],
};

export function SimulationOrders({ lang, symbol, open, scope, transport = fetch }: { lang: 'fr' | 'en'; symbol: string; open: boolean; scope: string; transport?: SimulationTransport }) {
  const column = lang === 'fr' ? 0 : 1;
  const t = (fr: string, en: string) => column ? en : fr;
  const formatter = new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB');
  const money = (value: string | bigint) => formatter.format(typeof value === 'bigint' ? value : BigInt(value)) + ' XOF';
  const date = (value: string) => new Intl.DateTimeFormat(lang, { dateStyle:'short', timeStyle:'short', timeZone:'UTC' })
    .format(new Date(value)) + ' UTC';
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [older, setOlder] = useState<Order[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [kind, setKind] = useState('market');
  const pendingKey = 'sirax.simulation.pending.' + scope;
  const [action, setAction] = useState<Request | undefined>(() => {
    try { return JSON.parse(sessionStorage.getItem(pendingKey) ?? 'null') ?? undefined; } catch { return undefined; }
  });
  const [sending, setSending] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const busy = useRef(false);

  async function load(signal?: AbortSignal) {
    const response = await transport('/api/simulation/orders', { signal });
    if (!response.ok) throw new Error('unavailable');
    return response.json() as Promise<Snapshot>;
  }

  useEffect(() => {
    const controller = new AbortController();
    let next: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) {
          setSnapshot(data);
          setLoadFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      } finally {
        if (!controller.signal.aborted) next = setTimeout(refresh, 2500);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(next); };
  }, []);

  async function send(pending: Request) {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    setAction(pending);
    try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); } catch { /* The in-memory request remains available. */ }
    setNotice('');
    try {
      const response = await transport('/api/simulation/orders', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(pending)
      });
      if (!response.ok) {
        if (response.status < 500) {
          setAction(undefined);
          try { sessionStorage.removeItem(pendingKey); } catch { /* Storage may be disabled. */ }
          setNotice(t('Ordre refusé ou demande invalide.', 'Order refused or invalid request.'));
          return;
        }
        throw new Error('unavailable');
      }
      const order = await response.json() as Order;
      setAction(undefined);
      try { sessionStorage.removeItem(pendingKey); } catch { /* Storage may be disabled. */ }
      setNotice(states[order.status][column] + (order.terminal_reason && reasons[order.terminal_reason] ? ' · ' + reasons[order.terminal_reason][column] : ''));
      setOlder(rows => rows.map(row => row.id === order.id ? { ...row, status:order.status, terminal_reason:order.terminal_reason } : row));
      const updated = await load().catch(() => undefined);
      if (updated) setSnapshot(updated);
    } catch {
      setNotice(t('Vérifiez l’historique avant de ressaisir un ordre. Le bouton Réessayer reprend la même demande.',
        'Check the order history before placing a new order. Retry sends the same request.'));
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  function place(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action) return;
    const data = new FormData(event.currentTarget);
    void send({ id: crypto.randomUUID(), action:'place', symbol, kind,
      side:String(data.get('side')), quantity:String(data.get('quantity')),
      limit:kind === 'limit' ? String(data.get('limit')) : undefined });
  }

  async function previous() {
    if (busy.current || !snapshot) return;
    const last = [...snapshot.orders, ...older].at(-1);
    if (!last) return;
    busy.current = true;
    setSending(true);
    try {
      const response = await transport('/api/simulation/orders?before=' + encodeURIComponent(last.priority));
      if (!response.ok) throw new Error('unavailable');
      const page = await response.json() as Snapshot;
      setOlder(rows => [...rows, ...page.orders]);
      setHasMore(page.orders.length === 20);
    } catch {
      setNotice(t('Historique indisponible. Réessayez.', 'Order history unavailable. Try again.'));
    } finally { busy.current = false; setSending(false); }
  }

  const orders = snapshot ? [...new Map([...snapshot.orders, ...older.filter(row => !snapshot.orders.some(order => order.id === row.id))]
    .map(row => [row.id,row])).values()] : [];

  return <section className="wallet-card sim-orders">
    {!symbol && <p className="sim-label">{t('MARCHÉ SIMULÉ — DONNÉES FICTIVES À DES FINS PÉDAGOGIQUES',
      'SIMULATED MARKET — FICTITIOUS DATA FOR EDUCATIONAL PURPOSES')}</p>}
    <h2>{t('Ordres virtuels', 'Virtual orders')}</h2>
    {loadFailed && <p role="alert">{t('Portefeuille virtuel indisponible.', 'Virtual portfolio unavailable.')}</p>}
    {!snapshot ? (!loadFailed && <p>{t('Chargement…', 'Loading…')}</p>) : <>
      <dl className="sim-quote-grid">
        <div><dt>{t('Espèces', 'Cash')}</dt><dd>{money(snapshot.balance)}</dd></div>
        <div><dt>{t('Réservées', 'Reserved')}</dt><dd>{money(snapshot.reserved)}</dd></div>
        <div><dt>{t('Disponibles', 'Available')}</dt><dd>{money(BigInt(snapshot.balance)-BigInt(snapshot.reserved))}</dd></div>
      </dl>
      {symbol && <form className="sim-order-form" onSubmit={place}>
        <label>{t('Sens', 'Side')}<select name="side"><option value="buy">{t('Acheter', 'Buy')}</option>
          <option value="sell">{t('Vendre', 'Sell')}</option></select></label>
        <label>{t('Type', 'Type')}<select value={kind} onChange={event => setKind(event.currentTarget.value)}>
          <option value="market">{t('Au marché', 'Market')}</option><option value="limit">{t('À cours limité', 'Limit')}</option></select></label>
        <label>{t('Quantité', 'Quantity')}<input name="quantity" type="number" min="1" max="1000000000" step="1" required /></label>
        {kind === 'limit' && <label>{t('Limite XOF', 'Limit XOF')}<input name="limit" type="number" min="1" max="1000000000" step="1" required /></label>}
        <button disabled={!open || sending || !!action}>{t('Placer l’ordre virtuel', 'Place virtual order')}</button>
      </form>}
      {symbol && !open && <p>{t('Placement indisponible hors séance.', 'Orders cannot be placed outside the session.')}</p>}
      {notice && <p role="status">{notice}</p>}
      {action && !sending && <button type="button" onClick={() => void send(action)}>{t('Réessayer', 'Retry')}</button>}
      <h3>{t('Positions', 'Positions')}</h3>
      {snapshot.positions.length ? <ul>{snapshot.positions.map(position => <li key={position.symbol}>
        {position.symbol} · {position.quantity} {t('titre(s)', 'share(s)')} · {position.available} {t('disponible(s)', 'available')}
        {' · '}{t('PRU', 'Average cost')} {position.pru} XOF · {t('Coût restant', 'Remaining cost')} {money(position.cost)}
      </li>)}</ul> : <p>{t('Aucune position.', 'No positions.')}</p>}
      <h3>{t('Historique des ordres et exécutions', 'Order and fill history')}</h3>
      {orders.length ? orders.map(order => <details key={order.id}>
        <summary>{order.symbol} · {order.side === 'buy' ? t('Achat', 'Buy') : t('Vente', 'Sell')} · {states[order.status][column]}
          {' · '}{order.filled}/{order.quantity} {t('exécuté(s)', 'filled')}</summary>
        {order.terminal_reason && reasons[order.terminal_reason] && <p>{reasons[order.terminal_reason][column]}</p>}
        <p>{order.kind === 'market' ? t('Au marché', 'Market') : t('Limite', 'Limit') + ' · ' + money(order.limit_price!)}
          {' · '}{t('Commissions', 'Fees')} {money(order.fee)}</p>
        {order.executions.length > 0 && <ul>{order.executions.map(execution => <li key={execution.at}>
          {date(execution.at)} · {execution.quantity} × {money(execution.price)} · {t('Frais', 'Fee')} {money(execution.fee)}
          {' · '}{t('Écriture espèces', 'Cash movement')} {money(execution.cash_delta)}
          {order.side === 'sell' && <> · {t('Coût sorti', 'Cost released')} {money(execution.cost_released)}</>}
        </li>)}</ul>}
        <ol>{order.events.map((event, index) => <li key={index}>{date(event.at)} · {states[event.status][column]}</li>)}</ol>
        {!order.terminal_reason && <button type="button" disabled={sending || !!action}
          onClick={() => void send({id:order.id, action:'cancel'})}>{t('Annuler le reliquat', 'Cancel remainder')}</button>}
      </details>) : <p>{t('Aucun ordre.', 'No orders.')}</p>}
      {hasMore && snapshot.orders.length === 20 && <button type="button" disabled={sending}
        onClick={() => void previous()}>{t('Ordres précédents', 'Earlier orders')}</button>}
    </>}
  </section>;
}

