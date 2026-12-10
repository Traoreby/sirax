import { createRoot } from 'react-dom/client';
import { SimulationMarket } from '../../src/web/components/simulation/market';
import { SimulationAdmin } from './portfolio-ui';

const lang = document.documentElement.lang === 'en' ? 'en' : 'fr';
const mount = document.getElementById('root')!;
createRoot(mount).render(mount.dataset.admin === 'true' ? <SimulationAdmin lang={lang} /> : <SimulationMarket
  lang={lang} symbol={new URLSearchParams(location.search).get('symbol') ?? ''}
  rootPath={lang === 'fr' ? '/fr/marche-simule/' : '/en/simulated-market/'}
  otherPath={lang === 'fr' ? '/en/simulated-market/' : '/fr/marche-simule/'}
  ordersEnabled={mount.dataset.orders === 'true'} portfolioEnabled={mount.dataset.portfolio === 'true'}
  orderScope={mount.dataset.orderScope ?? ''} />);
