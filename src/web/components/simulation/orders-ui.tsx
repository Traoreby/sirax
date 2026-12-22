import { canPollSimulation, simulationPollMs } from '../../simulationServices';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { SimulationTransport } from '../../simulationServices';

type Status = 'pending' | 'partial' | 'filled' | 'cancelled' | 'rejected';
type Order = {
  id: string; priority: string; symbol: string; side: 'buy' | 'sell'; kind: 'market' | 'limit'; accepted_at: string;
  quantity: number; filled: number; limit_price: string | null; status: Status; terminal_reason: string | null;
  fee: string; turnover: string;
  executions: { at: string; quantity: number; price: string; fee: string; cash_delta: string; cost_released: string }[];
  events: { at: string; status: Status; reason: string | null }[];
};
type Snapshot = { balance: string; reserved: string; orders: Order[];
  positions: { symbol: string; quantity: string; available: string; cost: string; pru: string }[] };
type Request = { id: string; action: 'place' | 'cancel'; symbol?: string; side?: string; kind?: string; quantity?: string; limit?: string };
type Estimate = {
  at: string; reference: string | null; price: string | null; turnover: string | null;
  fee: string | null; net: string | null; cash: string; available: string; liquidity: string | null; reason: string | null;
};

const states: Record<Status, [string, string]> = {
  pending: ['En attente', 'Pending'], partial: ['Partiellement exécuté', 'Partially filled'],
  filled: ['Exécuté', 'Filled'], cancelled: ['Annulé', 'Cancelled'], rejected: ['Rejeté', 'Rejected']
};
const reasons: Record<string, [string, string]> = {
  session_closed: ['Séance clôturée', 'Session closed'], session_ended: ['Fin de séance', 'End of session'],
  instrument_disabled: ['Instrument désactivé', 'Instrument disabled'],
  engine_paused: ['Simulation suspendue', 'Simulation paused'],
  user_cancelled: ['Annulé par le client', 'Cancelled by user'], insufficient_cash: ['Espèces insuffisantes', 'Insufficient cash'],
  insufficient_units: ['Titres disponibles insuffisants', 'Insufficient available shares'],
  quote_unavailable: ['Cotation indisponible', 'Quote unavailable'], stale_quote: ['Cotation périmée', 'Stale quote'],
  no_liquidity: ['Créneau sans liquidité disponible', 'No liquidity left in this slot'],
  liquidity_remainder: ['Reliquat annulé faute de liquidité', 'Unfilled remainder cancelled'],
};

export function SimulationOrders({ lang, symbol, open, scope, transport = fetch, reviewRequired = false, walletPath, referencePrice, initialResponse, initialSide }: {
  lang: 'fr' | 'en'; symbol: string; open: boolean; scope: string; transport?: SimulationTransport;
  reviewRequired?: boolean; walletPath?: string; referencePrice?: number; initialResponse?: Promise<Response>; initialSide?: 'buy' | 'sell';
}) {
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
  const [review, setReview] = useState<{ request: Request; estimate: Estimate }>();
  const [side, setSide] = useState(initialSide ?? (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('side') === 'sell' ? 'sell' : 'buy'));
  const [quantity, setQuantity] = useState('');
  const [limit, setLimit] = useState('');
  const pendingKey = 'sirax.simulation.pending.' + scope;
  const [action, setAction] = useState<Request | undefined>(() => {
    try { return JSON.parse(sessionStorage.getItem(pendingKey) ?? 'null') ?? undefined; } catch { return undefined; }
  });
  const [sending, setSending] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [walletMissing, setWalletMissing] = useState(false);
  const [notice, setNotice] = useState('');
  const [receipt, setReceipt] = useState<{status:Status; id:string; filled:number; quantity:number; reason:string|null}>();
  const [refreshingBalance, setRefreshingBalance] = useState(false);
  const busy = useRef(false);
  const mutationRevision = useRef(0);
  const initialRead = useRef(initialResponse);

  async function load(signal?: AbortSignal) {
    const pending = initialRead.current;
    initialRead.current = undefined;
    const response = await (pending ?? transport('/api/simulation/orders', { signal }));
    if (!signal?.aborted) {
      setWalletMissing(response.status===404);
      if (response.status === 401 || response.status === 403) setSnapshot(undefined);
    }
    if (!response.ok) throw new Error('unavailable');
    return response.json() as Promise<Snapshot>;
  }

  useEffect(() => {
    const controller = new AbortController();
    let next: ReturnType<typeof setTimeout>;
    async function refresh() {
      const revision = mutationRevision.current;
      try {
        if (!canPollSimulation() || busy.current) return;
        const data = await load(controller.signal);
        if (!controller.signal.aborted && revision === mutationRevision.current && !busy.current) {
          setSnapshot(data);
          setLoadFailed(false);
        }
      } catch {
        if (!controller.signal.aborted && revision === mutationRevision.current && !busy.current) setLoadFailed(true);
      } finally {
        if (!controller.signal.aborted) next = setTimeout(refresh, simulationPollMs);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(next); };
  }, [transport, scope, reload]);

  async function send(pending: Request) {
    if (busy.current) return;
    busy.current = true;
    mutationRevision.current++;
    setSending(true);
    setReview(undefined);
    setAction(pending);
    try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); } catch { /* The in-memory request remains available. */ }
    setNotice('');
    setReceipt(undefined);
    try {
      const response = await transport('/api/simulation/orders', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(pending)
      });
      if (!response.ok) {
        if ([400,403,404,409,422].includes(response.status)) {
          const result = await response.json().catch(() => ({})) as { error?: string };
          setAction(undefined);
          try { sessionStorage.removeItem(pendingKey); } catch { /* Storage may be disabled. */ }
          setNotice((result.error && reasons[result.error]?.[column]) || t('Ordre refusé ou demande invalide.', 'Order refused or invalid request.'));
          return;
        }
        throw new Error('unavailable');
      }
      const order = await response.json() as Order;
      mutationRevision.current++;
      setAction(undefined);
      try { sessionStorage.removeItem(pendingKey); } catch { /* Storage may be disabled. */ }
      setReceipt({status:order.status,id:order.id,filled:order.filled,quantity:order.quantity,reason:order.terminal_reason});
      setRefreshingBalance(true);
      setOlder(rows => rows.map(row => row.id === order.id ? { ...row, status:order.status, terminal_reason:order.terminal_reason } : row));
      const updated = await load().catch(() => undefined);
      if (updated) { setSnapshot(updated); setLoadFailed(false); }
      else setLoadFailed(true);
    } catch {
      setNotice(t('Vérifiez l’historique avant de ressaisir un ordre. Le bouton Réessayer reprend la même demande.',
        'Check the order history before placing a new order. Retry sends the same request.'));
    } finally {
      busy.current = false;
      setRefreshingBalance(false);
      setSending(false);
    }
  }

  async function place(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open || !snapshot || loadFailed || action || busy.current || review) return;
    const data = new FormData(event.currentTarget);
    const request: Request = { id: crypto.randomUUID(), action:'place', symbol, kind,
      side:String(data.get('side')), quantity:String(data.get('quantity')),
      limit:kind === 'limit' ? String(data.get('limit')) : undefined };
    if (!reviewRequired) { await send(request); return; }
    busy.current = true;
    setSending(true);
    setNotice('');
    setReceipt(undefined);
    try {
      const response = await transport('/api/simulation/orders', {
        method: 'POST', headers: { 'Content-Type':'application/json' },
        body: JSON.stringify({ ...request, action:'estimate' })
      });
      if (!response.ok) throw new Error();
      setReview({ request, estimate: await response.json() as Estimate });
    } catch {
      setNotice(t('Estimation indisponible. Vérifiez la connexion et réessayez.', 'Estimate unavailable. Check your connection and try again.'));
    } finally {
      busy.current = false;
      setSending(false);
    }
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

  const estimate = review?.estimate;
  const amount = (value: string | null) => value === null ? t('Indisponible','Unavailable') : money(value);
  const indicatedPrice = kind === 'limit' ? Number(limit) : referencePrice;
  const units = Number(quantity);
  const indicativeGross = Number.isSafeInteger(units) && units > 0 && units <= 1000000000 &&
    indicatedPrice !== undefined && Number.isSafeInteger(indicatedPrice) && indicatedPrice > 0 && indicatedPrice <= 1000000000
      ? BigInt(units) * BigInt(indicatedPrice) : undefined;
  const indicativeFee = indicativeGross === undefined ? undefined : (indicativeGross + 499n) / 500n;
  return <section className="wallet-card sim-orders" id="simulation-orders">
    {!symbol && <p className="sim-label">{t('MARCHÉ SIMULÉ — DONNÉES FICTIVES À DES FINS PÉDAGOGIQUES',
      'SIMULATED MARKET — FICTITIOUS DATA FOR EDUCATIONAL PURPOSES')}</p>}
    <h2>{t('Ordres virtuels', 'Virtual orders')}</h2>
    {receipt && <div className="sim-order-receipt" data-status={receipt.status} role="status">
      <strong>{states[receipt.status][column]}</strong>
      <span>{receipt.filled}/{receipt.quantity} {t('exécuté(s)', 'filled')} · {t('Référence', 'Reference')} <code>{receipt.id}</code></span>
      {receipt.reason && reasons[receipt.reason] && <span>{reasons[receipt.reason][column]}</span>}
      {refreshingBalance && <small>{t('Actualisation des espèces et positions…', 'Updating cash and positions…')}</small>}
    </div>}
    {sending && !receipt && <p role="status">{t('Traitement de la demande…', 'Processing request…')}</p>}
    {loadFailed && <p role="alert">{walletMissing ? t('Créez d’abord votre portefeuille virtuel.', 'Create your virtual portfolio first.')
      : t('Portefeuille virtuel indisponible.', 'Virtual portfolio unavailable.')}{walletMissing && walletPath && <> <a href={walletPath}>{t('Ouvrir mon portefeuille', 'Open My portfolio')}</a></>}</p>}
    {loadFailed && !walletMissing && <button type="button" className="button outline" onClick={() => { setLoadFailed(false); setReload(value => value + 1); }}>
      {t('Réessayer', 'Try again')}</button>}
    {!snapshot && !loadFailed && <p role="status">{t('Vérification des espèces et titres disponibles…', 'Checking available cash and shares…')}</p>}
    {snapshot && <>
      <dl className="sim-quote-grid" aria-busy={refreshingBalance}>
        <div><dt>{t('Espèces', 'Cash')}</dt><dd>{money(snapshot.balance)}</dd></div>
        <div><dt>{t('Réservées', 'Reserved')}</dt><dd>{money(snapshot.reserved)}</dd></div>
        <div><dt>{t('Disponibles', 'Available')}</dt><dd>{money(BigInt(snapshot.balance)-BigInt(snapshot.reserved))}</dd></div>
        {symbol && <div><dt>{t('Titres disponibles', 'Available shares')} · {symbol}</dt>
          <dd>{formatter.format(BigInt(snapshot.positions.find(position => position.symbol === symbol)?.available ?? '0'))}</dd></div>}
      </dl>
    </>}
      {symbol && <form className="sim-order-form" onSubmit={place}>
        <label>{t('Sens', 'Side')}<select name="side" value={side} onChange={event => setSide(event.currentTarget.value === 'sell' ? 'sell' : 'buy')} disabled={sending || !!review}><option value="buy">{t('Acheter', 'Buy')}</option>
          <option value="sell">{t('Vendre', 'Sell')}</option></select></label>
        <label>{t('Type', 'Type')}<select value={kind} disabled={sending || !!review} onChange={event => setKind(event.currentTarget.value)}>
          <option value="market">{t('Au marché', 'Market')}</option><option value="limit">{t('À cours limité', 'Limit')}</option></select></label>
        <label>{t('Quantité', 'Quantity')}<input name="quantity" type="number" min="1" max="1000000000" step="1" value={quantity} onChange={event => setQuantity(event.currentTarget.value)} disabled={sending || !!review} required /></label>
        {kind === 'limit' && <label>{t('Limite XOF', 'Limit XOF')}<input name="limit" type="number" min="1" max="1000000000" step="1" value={limit} onChange={event => setLimit(event.currentTarget.value)} disabled={sending || !!review} required /></label>}
        <button disabled={!snapshot || !open || loadFailed || sending || !!action || !!review}>{reviewRequired ? t('Vérifier l’ordre', 'Review order') : t('Placer l’ordre virtuel', 'Place virtual order')}</button>
      </form>}
      {indicativeGross !== undefined && indicativeFee !== undefined && <div aria-live="polite">
        <p>{t('Estimation indicative', 'Indicative estimate')} · {money(indicativeGross)} · {t('Commission', 'Fee')} {money(indicativeFee)}</p>
        <p>{side === 'sell' ? t('Crédit estimé', 'Estimated proceeds') : t('Débit estimé', 'Estimated debit')} <strong>{money(side === 'sell' ? indicativeGross - indicativeFee : indicativeGross + indicativeFee)}</strong></p>
        <small>{t('Prix et disponibilité à vérifier côté serveur avant confirmation.', 'Price and availability are checked by the server before confirmation.')}</small>
      </div>}
      {symbol && !open && <p>{t('Le placement est momentanément indisponible.', 'Order placement is temporarily unavailable.')}</p>}
    {snapshot && <>
      {review && estimate && <section className="sim-order-review" aria-labelledby="sim-order-review-heading">
        <h3 id="sim-order-review-heading">{t('Vérification de l’ordre virtuel', 'Virtual order review')}</h3>
        <p>{review.request.side === 'sell' ? t('Vente', 'Sell') : t('Achat', 'Buy')} · {review.request.quantity} × {symbol}</p>
        <dl className="sim-quote-grid">
          <div><dt>{t('Cours simulé', 'Simulated price')}</dt><dd>{amount(estimate.reference)}</dd></div>
          <div><dt>{review.request.kind === 'limit' ? t('Prix limite', 'Limit price') : t('Prix indicatif', 'Indicative price')}</dt><dd>{amount(estimate.price)}</dd></div>
          <div><dt>{t('Montant brut', 'Gross amount')}</dt><dd>{amount(estimate.turnover)}</dd></div>
          <div><dt>{t('Commission estimée', 'Estimated fee')}</dt><dd>{amount(estimate.fee)}</dd></div>
          <div><dt>{review.request.side === 'sell' ? t('Crédit estimé', 'Estimated proceeds') : t('Débit estimé', 'Estimated debit')}</dt><dd>{amount(estimate.net)}</dd></div>
          <div><dt>{t('Espèces disponibles', 'Available cash')}</dt><dd>{money(estimate.cash)}</dd></div>
          <div><dt>{t('Titres disponibles', 'Available shares')}</dt><dd>{formatter.format(BigInt(estimate.available))}</dd></div>
          <div><dt>{t('Liquidité du créneau', 'Slot liquidity')}</dt><dd>{estimate.liquidity ?? t('Indisponible','Unavailable')}</dd></div>
        </dl>
        <p>{date(estimate.at)} · {t('Estimation pour la quantité demandée. La liquidité et le prix peuvent changer avant l’exécution.',
          'Estimate for the requested quantity. Liquidity and price may change before execution.')}</p>
        {estimate.reason && <p role="alert">{reasons[estimate.reason]?.[column] ?? t('Ordre indisponible.', 'Order unavailable.')}</p>}
        <div className="company-shortcuts">
          <button type="button" className="button outline" onClick={() => setReview(undefined)}>{t('Modifier', 'Edit')}</button>
          <button type="button" className="button primary" disabled={!open || loadFailed || !!estimate.reason || sending}
            onClick={() => void send(review.request)}>{t('Confirmer l’ordre virtuel', 'Confirm virtual order')}</button>
        </div>
      </section>}
      {notice && <p role="status">{notice}</p>}
      {walletPath && <nav className="company-shortcuts" aria-label={t('Suivi du portefeuille', 'Portfolio tracking')}>
        <a href={walletPath+'#positions'}>{t('Mon portefeuille', 'My portfolio')}</a>
        <a href={walletPath+'#history'}>{t('Historique des ordres', 'Order history')}</a>
        <a href={walletPath+'#performance'}>{t('Voir ma performance', 'View my performance')}</a>
      </nav>}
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
        {order.accepted_at && <p>{date(order.accepted_at)} · {t('Référence', 'Reference')} <code>{order.id}</code></p>}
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

