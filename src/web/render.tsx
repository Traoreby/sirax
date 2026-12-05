import { renderToString } from 'react-dom/server';
import { articleKeys, articles, copy, locales, publicationOf, services, slugs, url } from '../content';
import type { ArticleKey, Locale, PageKey, ServiceKey } from '../content';
import { App, isArticle } from './App';
import { legalPages } from './components/institutional';
import { secondaryCopy } from './secondaryCopy';
import { asset, titleOf } from './components/shared';
import type { PageProps } from './components/types';

const pending = new Set<PageKey>([...legalPages, 'history', 'login', 'register', 'simulator', 'request', 'wallet', 'market']);
export const pages = Object.keys(slugs) as PageKey[];
export function isIndexable(page: PageKey) {
  if (pending.has(page)) return false;
  if (isArticle(page)) return publicationOf(page).status === 'published';
  if (page === 'news') return articleKeys.some(key => publicationOf(key).status === 'published');
  return true;
}
export { locales, retiredPublicPaths, url } from '../content';

type DocumentProps = PageProps & { origin?: string; atRoot?: boolean };

function Document({ lang, page, origin, atRoot }: DocumentProps) {
  const c = copy[lang];
  const pageTitle = page === 'mission' ? secondaryCopy[lang].missionTitle : titleOf(lang, page);
  const title = page === 'home' ? 'SIRAX — ' + c.brand : pageTitle + ' | SIRAX';
  const description = articles[page as ArticleKey]?.[lang][1] ?? services[page as ServiceKey]?.[lang][1] ??
    ({ home: c.heroText, about: c.aboutIntro, expertise: c.serviceIntro, mission: c.missionText } as Partial<Record<PageKey, string>>)[page] ??
    pageTitle + ' — SIRAX';
  const canonical = origin ? origin + url(lang, page) : atRoot ? url(lang, page) : undefined;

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
      <link rel="icon" href={asset('LOGO.jpeg')} type="image/jpeg" />
      {page === 'home' ? <link rel="preload" href={asset('globe.jpg')} as="image" media="(min-width: 681px)" /> : null}
      <link rel="stylesheet" href={asset('styles.css')} />
      <script type="module" src={asset('client.js')}></script>
    </head>
    <body><div id="root" data-page={page}><App lang={lang} page={page} /></div></body>
  </html>;
}

export function render(lang: Locale, page: PageKey, origin?: string, atRoot = false) {
  return '<!doctype html>' + renderToString(<Document lang={lang} page={page} origin={origin} atRoot={atRoot} />);
}
