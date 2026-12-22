import { useEffect, useRef, useState } from 'react';
import type { Locale } from '../../../content';
import type { SimulationTransport } from '../../simulationServices';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import { SimulationOrders } from './orders-ui';

export type TicketSelection = { symbol: string; side: 'buy' | 'sell'; price?: number };

export function OrderTicket({ lang, selection, scope, transport, open, onClose, onConfirmed }: {
  lang: Locale; selection: TicketSelection; scope: string; transport: SimulationTransport;
  open?: boolean; onClose: () => void; onConfirmed?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState<{ price: number; open: boolean }>();
  const fr = lang === 'fr';

  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node?.showModal();
    return () => {
      if (node?.open) node.close();
      previous?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (open !== undefined) return;
    const controller = new AbortController();
    const query = new URLSearchParams({symbol: selection.symbol, view:'summary'});
    void transport('/api/simulation?' + query, {signal:controller.signal, cache:'no-store'})
      .then(response => {
        if (!response.ok) throw new Error('unavailable');
        return response.json() as Promise<SimulationSnapshot>;
      }).then(data => {
        const instrument = data.equities.find(row => row.symbol === selection.symbol);
        if (!controller.signal.aborted && instrument?.tradable) {
          setQuote({price:instrument.close, open:data.open && !data.paused});
        }
      }).catch(() => {});
    return () => controller.abort();
  }, [open, selection.symbol, transport]);

  return <dialog className="sim-order-dialog" id="simulation-ticket" ref={dialog} aria-labelledby="simulation-ticket-heading"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="sim-order-dialog-header">
      <h2 id="simulation-ticket-heading">{selection.side === 'buy' ? fr ? 'Achat virtuel' : 'Virtual buy' : fr ? 'Vente virtuelle' : 'Virtual sell'} · {selection.symbol}</h2>
      <button type="button" className="button outline" onClick={onClose} disabled={busy}>{fr ? 'Fermer' : 'Close'}</button>
    </div>
    <SimulationOrders lang={lang} symbol={selection.symbol} scope={scope} transport={transport}
      open={open ?? quote?.open ?? false} referencePrice={quote?.price ?? selection.price}
      initialSide={selection.side} reviewRequired compact onBusyChange={setBusy} onConfirmed={onConfirmed} />
  </dialog>;
}
