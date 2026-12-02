import { articleKeys, articles, copy, publicationOf, serviceKeys, services, url } from '../../content';
import type { ArticleKey, ServiceKey } from '../../content';
import { secondaryCopy, serviceDetails } from '../secondaryCopy';
import { Notice } from './fields';
import { asset, ButtonLink, Icon, PageSection, TextLink } from './shared';
import type { LocaleProps } from './types';

export function ServiceCards({ lang }: LocaleProps) {
  const c = copy[lang];
  return <div className="service-grid">{serviceKeys.map(page => {
    const [title, summary] = services[page][lang];
    return <article className="service-card" key={page}>
      <span className="service-icon"><Icon name={services[page].icon} /></span><h3>{title}</h3><p>{summary}</p>
      <TextLink lang={lang} page={page} label={c.learn + ' — ' + title}>{c.learn}</TextLink>
    </article>;
  })}</div>;
}

function PublicationDate({ lang, page }: LocaleProps & { page: ArticleKey }) {
  const publication = publicationOf(page);
  if (publication.status === 'preview') return <span>{copy[lang].datePending}</span>;
  return <time dateTime={publication.date}>
    {new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(publication.date))}
  </time>;
}

export function ArticleCards({ lang, archive = false }: LocaleProps & { archive?: boolean }) {
  const c = copy[lang];
  return <div className="article-grid">{articleKeys.map(page => {
    const article = articles[page];
    const action = archive && publicationOf(page).status === 'preview' ? secondaryCopy[lang].viewPreview : c.read;
    const [title, summary] = article[lang];
    return <article className="article-card" key={page}>
      <a href={url(lang, page)} tabIndex={-1} aria-hidden="true">
        <img src={asset(article.image)} alt="" width="764" height="508" loading="lazy" />
      </a>
      <div className="article-copy">
        <div className="article-meta"><span>{c[article.category]}</span><PublicationDate lang={lang} page={page} /></div>
        <h3>{title}</h3><p>{summary}</p>
        <TextLink lang={lang} page={page} label={action + ' — ' + title}>{action}</TextLink>
      </div>
    </article>;
  })}</div>;
}

export function News({ lang }: LocaleProps) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  return <PageSection label="SIRAX" title={c.news} intro={s.editorialIntro}>
    <section id="publications" className="secondary-block">
      <h2>{c.publications}</h2>
      {articleKeys.some(page => publicationOf(page).status === 'preview') ? <p>{s.previewNote}</p> : null}
      <ArticleCards lang={lang} archive />
    </section>
    <section id="guides" className="secondary-block panel secondary-panel">
      <h2>{c.guides}</h2><ul className="secondary-links">
        {articleKeys.filter(page => articles[page].category === 'guides').map(page =>
          <li key={page}><TextLink lang={lang} page={page}>{articles[page][lang][0]}</TextLink></li>)}
      </ul>
    </section>
  </PageSection>;
}

export function ArticlePage({ lang, page }: LocaleProps & { page: ArticleKey }) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  const article = articles[page];
  const [title, intro, excerpt] = article[lang];
  const publication = publicationOf(page);
  const index = articleKeys.indexOf(page);
  const neighbours = [[articleKeys[index - 1], s.previous], [articleKeys[index + 1], s.nextArticle]] as const;
  return <PageSection label={c[article.category]} title={title} intro={intro}>
    <div className="secondary-layout">
      <article className="prose">
        {publication.status === 'preview' ? <Notice tone="warning"><strong>{c.draft}</strong> · {s.previewNote}</Notice> : null}
        <p className="editorial-note"><PublicationDate lang={lang} page={page} /></p>
        <img className="article-hero" src={asset(article.image)} width="764" height="508" alt="" />
        {publication.status === 'published' ? publication.body[lang].map((paragraph, position) => <p key={position}>{paragraph}</p>) : <p>{excerpt}</p>}
      </article>
      <aside className="panel secondary-panel">
        <h2>{s.next}</h2>
        <ul className="secondary-links">
          {neighbours.map(([target, label]) => target ? <li key={target}>
            <span>{label}</span><TextLink lang={lang} page={target}>{articles[target][lang][0]}</TextLink>
          </li> : null)}
        </ul>
        <TextLink lang={lang} page="news">{c.allNews}</TextLink>
      </aside>
    </div>
  </PageSection>;
}

export function ServicePage({ lang, page }: LocaleProps & { page: ServiceKey }) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  const [title, intro, detail] = services[page][lang];
  const specifics = serviceDetails[lang][page];
  return <PageSection label={c.expertise} title={title} intro={intro}>
    <div className="secondary-layout">
      <div className="prose">
        <section><h2>{s.serviceAbout}</h2><p>{detail}</p></section>
        <section><h2>{s.needs}</h2><ul className="secondary-bullets">{specifics.needs.map(item => <li key={item}>{item}</li>)}</ul></section>
        <section><h2>{s.support}</h2><ul className="secondary-bullets">{specifics.support.map(item => <li key={item}>{item}</li>)}</ul></section>
        {specifics.scope || page === 'stable' ? <section><h2>{s.scope}</h2>
          {specifics.scope ? <p>{specifics.scope}</p> : null}
          {page === 'stable' ? <Notice tone="warning">{c.risk}</Notice> : null}
        </section> : null}
      </div>
      <aside className="panel secondary-panel">
        <span className="service-icon"><Icon name={services[page].icon} /></span>
        <h2>{s.outcome}</h2><p>{specifics.outcome}</p>
        <ButtonLink lang={lang} page={page === 'stable' ? 'contact' : 'consult'}>
          {page === 'stable' ? s.stableAction : c.consultAction}
        </ButtonLink>
        <TextLink lang={lang} page="expertise">{s.otherServices}</TextLink>
      </aside>
    </div>
  </PageSection>;
}
