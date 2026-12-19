import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { copy, url } from '../../../content';
import type { WebServices } from '../../simulationServices';
import { accountPath } from '../../accountFlow';
import type { SimulationPageKey } from '../../accountFlow';
import { companySearch } from '../../companyRoute';
import { WalletLayout } from '../walletLayout';
import type { LocaleProps } from '../types';
import { SimulationMarket, SimulationMarketPending } from './market';
import { simulationCatalogueSearch, simulationHref, simulationRoute, simulationSummaryQuery } from './navigation';
import { clearMarketCache, readMarketCache, saveMarketSelection, takeMarketSelection, writeMarketCache } from '../../simulationMarketCache';
import type { MarketCacheEntry } from '../../simulationMarketCache';
import { simulationPollMs } from '../../simulationServices';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import type { SimulationHistoryCache } from './charts';

const SimulationAdmin = lazy(() => import('./portfolio-ui').then(({SimulationAdmin}) => ({default:SimulationAdmin})));
export function SimulationApp({lang, page, services}: LocaleProps & {page: SimulationPageKey; services?: WebServices}) {
  return <main id="main" tabIndex={-1}><SimulationPage lang={lang} page={page} services={services} /></main>;
}

export function SimulationPage({ lang, page: initialPage, services }: LocaleProps & { page: SimulationPageKey; services?: WebServices }) {
  const { account, simulation, wallet, market } = services ?? {};
  const [state, setState] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading');
  const [scope, setScope] = useState('');
  const [route, setRoute] = useState<{page: SimulationPageKey; symbol?: string; search: string}>({page:initialPage, search:''});
  const {page, symbol, search} = route;
  const snapshots = useRef(new Map<string, MarketCacheEntry>());
  const historyCache = useRef<SimulationHistoryCache>(new Map());
  function discardSnapshots() {
    snapshots.current.clear();
    historyCache.current.clear();
    historyCache.current = new Map();
    snapshots.current = new Map();
    clearMarketCache();
  }
  const moveFocus = useRef(false);
  const [operator, setOperator] = useState(false);
  const [marketReady, setMarketReady] = useState(false);
  const onMarketReady = useCallback(() => setMarketReady(true), []);
  const [retry, setRetry] = useState(0);
  const fr = lang === 'fr';
  const admin = initialPage === 'simulationAdmin';
  useEffect(() => {
    if (admin) return;
    function sync() {
      const next = simulationRoute(lang, window.location.pathname, window.location.search);
      if (next) setRoute(next);
    }
    function back() { moveFocus.current = true; sync(); }
    sync();
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [admin, lang]);
  useEffect(() => {
    document.title = (page === 'simulationCompany' && symbol ? symbol + ' · ' : '') + copy[lang][page] + ' | SIRAX';
    if (moveFocus.current) {
      moveFocus.current = false;
      document.getElementById('simulation-heading')?.focus();
    }
  }, [page, symbol, search, lang]);
  useEffect(() => {
    let generation = 0;
    let disposed = false;
    let controller: AbortController;
    async function check() {
      const version = ++generation;
      controller?.abort();
      controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]);
      setOperator(false);
      setMarketReady(false);
      setState('loading');
      const current = () => !disposed && version === generation;
      const next = simulationRoute(lang, window.location.pathname, window.location.search);
      const signIn = () => {
        if (current()) window.location.replace(accountPath(lang, 'login', next?.page ?? initialPage) + companySearch(next?.symbol));
      };
      try {
        if (admin && !(await account?.signedIn())) {
          signIn();
          return;
        }
        if (!simulation) { if (current()) setState('error'); return; }
        const identity = await simulation.scope();
        if (!current()) return;
        if (!identity) { signIn(); return; }
        if (!admin) {
          // The market response already verifies the JWT, active session and MFA in the gateway.
          const cached = !next?.symbol ? readMarketCache(identity) : undefined;
          const recent = cached && Date.now() - cached.receivedAt < simulationPollMs ? cached : undefined;
          const response = await simulation.request('/api/simulation' + (recent ? '?view=access' : simulationSummaryQuery(next?.symbol)), {signal});
          if (!current()) return;
          if (response.status === 401 || response.status === 403) {
            discardSnapshots();
            signIn();
            return;
          }
          if (!response.ok) { setState('error'); return; }
          const data = await response.json();
          const confirmedScope = await simulation.scope();
          if (!current()) return;
          if (confirmedScope !== identity) { discardSnapshots(); signIn(); return; }
          if (data?.kind !== 'simulation' || (recent ? data.allowed !== true : !Array.isArray(data.equities))) { setState('error'); return; }
          const entry: MarketCacheEntry = recent ? {...recent, reused:true} : {data:data as SimulationSnapshot, receivedAt:Date.now()};
          snapshots.current.set(next?.symbol ?? '', entry);
          if (!next?.symbol && !recent) writeMarketCache(identity, entry);
        }
        if (!admin && initialPage === 'simulation' && !location.search && document.referrer &&
          new URL(document.referrer).origin === location.origin && new URL(document.referrer).pathname === url(lang, 'wallet')) {
          const selection = simulationCatalogueSearch(takeMarketSelection(identity));
          if (selection.size) {
            history.replaceState(history.state, '', simulationHref(location.pathname, selection));
            setRoute({page:'simulation', search:location.search});
          }
        }
        setScope(identity);
        if (admin) {
          const permission = await simulation.request('/api/simulation/admin', {signal});
          if (!current()) return;
          setState(permission.ok ? 'ready' : permission.status < 500 ? 'denied' : 'error');
        } else setState('ready');
      } catch {
        if (current()) setState('error');
      }
    }
    void check();
    const unsubscribe = wallet?.onAccountChanged(() => {
      discardSnapshots();
      setScope('');
      void check();
    });
    return () => { disposed = true; controller.abort(); unsubscribe?.(); };
  }, [account, simulation, wallet, lang, initialPage, admin, retry]);

  useEffect(() => {
    if (admin || state !== 'ready' || !marketReady || !simulation) return;
    const controller = new AbortController();
    void simulation.request('/api/simulation/admin', {
      signal:AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)])
    }).then(permission => {
      if (!controller.signal.aborted) setOperator(permission.ok);
    }).catch(() => {});
    return () => controller.abort();
  }, [admin, state, marketReady, simulation, scope]);

  function navigate(event: MouseEvent<HTMLDivElement>) {
    if (admin || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const anchor = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
    if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
    const destination = new URL(anchor.href);
    if (destination.origin !== location.origin) return;
    if (scope && destination.pathname === url(lang, 'wallet')) {
      saveMarketSelection(scope, simulationCatalogueSearch(location.search).toString());
      return;
    }
    if (destination.hash) return;
    if (!simulationRoute(lang, destination.pathname, destination.search)) return;
    if (destination.pathname !== location.pathname) {
      for (const [key, value] of simulationCatalogueSearch(location.search)) {
        if (!destination.searchParams.has(key)) destination.searchParams.set(key, value);
      }
    }
    const next = simulationRoute(lang, destination.pathname, destination.search);
    if (!next || destination.href === location.href) return;
    event.preventDefault();
    history.pushState(null, '', destination);
    moveFocus.current = true;
    setRoute(next);
  }

  return <WalletLayout lang={lang} page={page} companySymbol={symbol} sessionReady={state === 'ready' || state === 'denied'}
    busy={false} onNavigate={navigate} signOut={async () => {
      discardSnapshots();
      await account?.signOut();
      window.location.assign(accountPath(lang, 'login', page) + companySearch(symbol));
    }}>
    <div className="sim-integration">
      {state === 'ready' && simulation && !admin && operator &&
        <a className="button quiet" href={url(lang, 'simulationAdmin')}>{copy[lang].simulationAdmin}</a>}
      {state === 'ready' && simulation && !admin && (page !== 'simulationCompany' || symbol) ?
        <SimulationMarket key={scope + ':' + (symbol ?? '')} lang={lang} symbol={symbol ?? ''} rootPath={url(lang, 'simulation')}
          companyPath={url(lang, 'simulationCompany')} otherPath={url(lang === 'fr' ? 'en' : 'fr', page)}
          orderScope={scope} transport={simulation.request} market={market} portfolioEnabled={false}
          routeSearch={search} snapshots={snapshots.current} historyCache={historyCache.current} onMarketReady={onMarketReady} embedded />
        : state === 'loading' && !admin ? <SimulationMarketPending lang={lang}
          symbol={page === 'simulationCompany' ? symbol ?? copy[lang].simulationCompany : undefined}
          companyPath={url(lang, 'simulationCompany')} routeSearch={search} /> : <>
        <div className="wallet-heading"><h1 id="simulation-heading" tabIndex={-1}>{copy[lang][page]}</h1></div>
        {state === 'loading' ? <p role="status">{fr ? 'Vérification de la session…' : 'Checking your session…'}</p>
          : state === 'denied' ? <p role="alert">{fr ? 'Accès refusé. Une habilitation active et une session MFA sont requises.'
            : 'Access denied. An active membership and an MFA session are required.'}</p>
          : state === 'error' || !simulation ? <>
            <p role="alert">{fr ? 'Marché simulé indisponible.' : 'Simulated market unavailable.'}</p>
            {simulation && <button type="button" onClick={() => setRetry(retry + 1)}>{fr ? 'Réessayer' : 'Try again'}</button>}
          </> : admin ? <Suspense fallback={<p role="status">{fr ? 'Chargement…' : 'Loading…'}</p>}>
            <SimulationAdmin lang={lang} transport={simulation.request} home={locale => url(locale, 'simulation')} />
          </Suspense> : <a href={simulationHref(url(lang, 'simulation'), simulationCatalogueSearch(search))}>{fr ? 'Retour au marché simulé' : 'Back to the simulated market'}</a>}
      </>}
    </div>
  </WalletLayout>;
}
