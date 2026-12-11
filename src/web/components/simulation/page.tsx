import { useEffect, useState } from 'react';
import { copy, url } from '../../../content';
import { marketSymbol } from '../../../core/market';
import type { WebServices } from '../../simulationServices';
import { accountPath } from '../../accountFlow';
import type { SimulationPageKey } from '../../accountFlow';
import { companySearch } from '../../companyRoute';
import { WalletLayout } from '../walletLayout';
import type { LocaleProps } from '../types';
import { SimulationMarket } from './market';
import { SimulationAdmin } from './portfolio-ui';

export function SimulationPage({ lang, page, services }: LocaleProps & { page: SimulationPageKey; services: WebServices }) {
  const { account, simulation, wallet } = services;
  const [state, setState] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading');
  const [scope, setScope] = useState('');
  const [symbol, setSymbol] = useState<string>();
  const [operator, setOperator] = useState(false);
  const [retry, setRetry] = useState(0);
  const fr = lang === 'fr';
  const admin = page === 'simulationAdmin';
  useEffect(() => {
    const selected = page === 'simulationCompany'
      ? marketSymbol(new URLSearchParams(window.location.search).get('symbol')) : undefined;
    setSymbol(selected);
    let generation = 0;
    let disposed = false;
    async function check() {
      const version = ++generation;
      setOperator(false);
      setState('loading');
      const current = () => !disposed && version === generation;
      try {
        if (!(await account?.signedIn())) {
          if (current()) window.location.replace(accountPath(lang, 'login', page) + companySearch(selected));
          return;
        }
        const identity = await simulation?.scope();
        if (!current()) return;
        setScope(identity ?? '');
        if (!admin) setState('ready');
        if (simulation) {
          const permission = await simulation.request('/api/simulation/admin');
          if (!current()) return;
          setOperator(permission.ok);
          if (admin) setState(permission.ok ? 'ready' : permission.status < 500 ? 'denied' : 'error');
        } else if (admin) setState('error');
      } catch {
        if (current()) setState('error');
      }
    }
    void check();
    const unsubscribe = wallet?.onAccountChanged(() => void check());
    return () => { disposed = true; unsubscribe?.(); };
  }, [account, simulation, wallet, lang, page, admin, retry]);

  return <WalletLayout lang={lang} page={page} companySymbol={symbol} sessionReady={state === 'ready' || state === 'denied'}
    busy={false} signOut={async () => {
      await account?.signOut();
      window.location.assign(accountPath(lang, 'login', page) + companySearch(symbol));
    }}>
    <div className="sim-integration">
      {state === 'ready' && simulation && !admin && operator &&
        <a className="button quiet" href={url(lang, 'simulationAdmin')}>{copy[lang].simulationAdmin}</a>}
      {state === 'ready' && simulation && !admin && (page !== 'simulationCompany' || symbol) ?
        <SimulationMarket lang={lang} symbol={symbol ?? ''} rootPath={url(lang, 'simulation')}
          companyPath={url(lang, 'simulationCompany')} otherPath={url(lang === 'fr' ? 'en' : 'fr', page)}
          orderScope={scope} transport={simulation.request} market={services.market} portfolioEnabled={false} embedded /> : <>
        <div className="wallet-heading"><h1 id="simulation-heading" tabIndex={-1}>{copy[lang][page]}</h1></div>
        {state === 'loading' ? <p role="status">{fr ? 'Vérification de la session…' : 'Checking your session…'}</p>
          : state === 'denied' ? <p role="alert">{fr ? 'Accès refusé. Une habilitation active et une session MFA sont requises.'
            : 'Access denied. An active membership and an MFA session are required.'}</p>
          : state === 'error' || !simulation ? <>
            <p role="alert">{fr ? 'Marché simulé indisponible.' : 'Simulated market unavailable.'}</p>
            {simulation && <button type="button" onClick={() => setRetry(retry + 1)}>{fr ? 'Réessayer' : 'Try again'}</button>}
          </> : admin ? <SimulationAdmin lang={lang} transport={simulation.request} home={locale => url(locale, 'simulation')} />
            : <a href={url(lang, 'simulation')}>{fr ? 'Retour au marché simulé' : 'Back to the simulated market'}</a>}
      </>}
    </div>
  </WalletLayout>;
}
