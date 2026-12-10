import { useRef } from 'react';
import { articles, copy, services as expertise } from '../content';
import type { ArticleKey, PageKey, ServiceKey } from '../content';
import { corridors, tariffCorridors } from '../config/corridors';
import type { WebServices } from './simulationServices';
import { ArticlePage, News, ServiceCards, ServicePage } from './components/editorial';
import { About, Faq, InstitutionDetail, LegalPage } from './components/institutional';
import { Home } from './components/home';
import { InquiryForm } from './components/inquiry';
import { Footer, Header } from './components/layout';
import { PageSection } from './components/shared';
import { Simulator } from './components/transfers';
import { Account } from './components/transferRequest';
import { Portfolio } from './components/portfolio';
import { MarketPage } from './components/marketPage';
import { isSimulationPage } from './accountFlow';
import { SimulationPage } from './components/simulation/page';
import { CompanyPage } from './components/companyPage';
import type { PageProps } from './components/types';
import { useSectionMotion } from './useSectionMotion';
import { previewServices } from './previewServices';
import { clientScript } from './clientScript';
import { hasPublicPresentation } from './publicPresentation';

type AppProps = PageProps & { services?: WebServices };

function isExpertise(page: PageKey): page is ServiceKey {
  return Object.prototype.hasOwnProperty.call(expertise, page);
}

export function isArticle(page: PageKey): page is ArticleKey {
  return Object.prototype.hasOwnProperty.call(articles, page);
}

function PageContent({ lang, page, services }: PageProps & { services: WebServices }) {
  const c = copy[lang];
  if (isExpertise(page)) return <ServicePage lang={lang} page={page} />;
  if (isArticle(page)) return <ArticlePage lang={lang} page={page} />;

  if (isSimulationPage(page)) return <SimulationPage lang={lang} page={page} services={services} />;
  switch (page) {
    case 'home': return <Home lang={lang} />;
    case 'about': return <About lang={lang} />;
    case 'history':
    case 'mission':
    case 'vision': return <InstitutionDetail lang={lang} page={page} />;
    case 'expertise': return <PageSection label={c.heroLabel} title={c.expertise} intro={c.serviceIntro}>
      <ServiceCards lang={lang} />
    </PageSection>;
    case 'simulator': return <Simulator lang={lang} records={corridors} tariffs={tariffCorridors} services={services} />;
    case 'wallet': return <Portfolio lang={lang} account={services.account} wallet={services.wallet} simulation={services.simulation} />;
    case 'market': return <MarketPage lang={lang} account={services.account} wallet={services.wallet} market={services.market} />;
    case 'company': return <CompanyPage lang={lang} account={services.account} wallet={services.wallet} market={services.market} />;
    case 'news': return <News lang={lang} />;
    case 'contact':
    case 'consult': return <InquiryForm lang={lang} consult={page === 'consult'} services={services} />;
    case 'faq': return <Faq lang={lang} />;
    case 'legal':
    case 'privacy':
    case 'cookies':
    case 'terms':
    case 'serviceTerms': return <LegalPage lang={lang} page={page} />;
    case 'request':
    case 'login':
    case 'register': return <Account lang={lang} page={page} account={services.account} />;
  }
}

export function App({ lang, page, services = previewServices }: AppProps) {
  const main = useRef<HTMLElement>(null);
  useSectionMotion(main);
  const privatePage = page === 'wallet' || page === 'market' || page === 'company' || isSimulationPage(page);
  const publicEntry = clientScript(page) === 'public.js';
  const secondaryDesign = page !== 'home' && hasPublicPresentation(page);
  const header = !privatePage && <Header lang={lang} page={page} />;
  return <>
    {publicEntry ? <div id="public-header">{header}</div> : header}
    <main id="main" tabIndex={-1} ref={main} data-public-design={secondaryDesign ? page : undefined}>
      <PageContent lang={lang} page={page} services={services} />
    </main>
    {!privatePage && <Footer lang={lang} editorial={hasPublicPresentation(page)} />}
  </>;
}
