import { renderToString } from 'react-dom/server';
import { articleKeys, articles, copy, locales, publicationOf, services, slugs, url } from '../content';
import type { ArticleKey, Locale, PageKey, ServiceKey } from '../content';
import { App, isArticle } from './App';
import { legalPages } from './components/institutional';
import { secondaryCopy } from './secondaryCopy';
import { asset, brandImage, titleOf } from './components/shared';
import type { PageProps } from './components/types';
import { clientScript } from './clientScript';
import type { ClientScript } from './clientScript';
import { publicSupabase } from '../config/publicSupabase';
import { isSimulationPage } from './accountFlow';
import { SimulationApp } from './components/simulation/page';

const pending = new Set<PageKey>([...legalPages, 'history', 'login', 'register', 'simulator', 'request', 'wallet', 'market', 'company', 'simulation', 'simulationCompany', 'simulationAdmin']);
export const pages = Object.keys(slugs) as PageKey[];
export function isIndexable(page: PageKey) {
  if (pending.has(page)) return false;
  if (isArticle(page)) return publicationOf(page).status === 'published';
  if (page === 'news') return articleKeys.some(key => publicationOf(key).status === 'published');
  return true;
}
export { locales, retiredPublicPaths, url } from '../content';

type ClientPreloads = Partial<Record<ClientScript, readonly string[]>>;
type DocumentProps = PageProps & { origin?: string; atRoot?: boolean; preloads?: ClientPreloads; stylesheet?: string };

function Document({ lang, page, origin, atRoot, preloads, stylesheet = 'styles.css' }: DocumentProps) {
  const c = copy[lang];
  const pageTitle = page === 'mission' ? secondaryCopy[lang].missionTitle : titleOf(lang, page);
  const title = page === 'home' ? 'SIRAX — ' + c.brand : pageTitle + ' | SIRAX';
  const description = articles[page as ArticleKey]?.[lang][1] ?? services[page as ServiceKey]?.[lang][1] ??
    ({ home: c.heroText, about: c.aboutIntro, expertise: c.serviceIntro, mission: c.missionText } as Partial<Record<PageKey, string>>)[page] ??
    pageTitle + ' — SIRAX';
  const canonical = origin ? origin + url(lang, page) : atRoot ? url(lang, page) : undefined;
  const script = clientScript(page);

  return <html lang={lang}>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="theme-color" content="#082b22" />
      <meta name="description" content={description} />
      {!isIndexable(page) ? <meta name="robots" content="noindex" /> : null}
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      {canonical ? <link rel="canonical" href={canonical} /> : null}
      {origin ? locales.map(locale => <link key={locale} rel="alternate" hrefLang={locale} href={origin + url(locale, page)} />) : null}
      <title>{title}</title>
      <link rel="icon" href={brandImage} type="image/png" />
      {page === 'wallet' || isSimulationPage(page) ? <link rel="preconnect" href={publicSupabase.url} crossOrigin="anonymous" /> : null}
      {page === 'home' ? <link rel="preload" href={asset('globe.jpg')} as="image" media="(min-width: 681px)" /> : null}
      <link rel="stylesheet" href={asset(stylesheet)} />
      {preloads?.[script]?.map(path => <link key={path} rel="modulepreload" href={asset(path)} />)}
      <script type="module" src={asset(script)}></script>
    </head>
    <body><div id="root" data-page={page}>{isSimulationPage(page) ? <SimulationApp lang={lang} page={page} /> : <App lang={lang} page={page} />}</div></body>
  </html>;
}

export function render(lang: Locale, page: PageKey, origin?: string, atRoot = false, preloads?: ClientPreloads, stylesheet?: string) {
  return '<!doctype html>' + renderToString(<Document lang={lang} page={page} origin={origin} atRoot={atRoot} preloads={preloads} stylesheet={stylesheet} />);
}
