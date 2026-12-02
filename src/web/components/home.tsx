import { copy } from '../../content';
import { corridors } from '../../config/corridors';
import { approvedCorridors, markets } from '../../core/transfer';
import { homeCopy } from '../homeCopy';
import { ArticleCards, ServiceCards } from './editorial';
import { ButtonLink, Icon, MarketList, SectionHead, TextLink } from './shared';
import type { LocaleProps } from './types';

const publishedCorridors = approvedCorridors(corridors);
const benefitIcons = ['swap', 'layers', 'chart'] as const;

function TransferOverview({ lang }: LocaleProps) {
  const c = copy[lang];
  const h = homeCopy[lang];
  return <section className="section transfer-section"><div className="wrap transfer-layout">
    <div>
      <SectionHead label={c.transfers} title={c.transferTitle} intro={h.transferText} />
      <div className="actions">
        <ButtonLink lang={lang} page="simulator">{c.simulate}</ButtonLink>
        <TextLink lang={lang} page="transfers">{h.transferLink}</TextLink>
      </div>
    </div>
    <div className="panel home-process">
      <h3>{h.processTitle}</h3>
      <ol>{h.process.map(([title, description]) =>
        <li key={title}><div><h4>{title}</h4><p>{description}</p></div></li>)}</ol>
    </div>
  </div></section>;
}

function CorridorOverview({ lang }: LocaleProps) {
  const c = copy[lang];
  const h = homeCopy[lang];
  return <section className="section home-corridors"><div className="wrap home-corridor-layout">
    <div>
      <SectionHead label={c.corridors} title={h.corridorsTitle} intro={publishedCorridors.length ? h.corridorsReady : h.corridorsPending} />
      <ButtonLink lang={lang} page="corridors" kind="outline">{h.tariffsLink}</ButtonLink>
    </div>
    <div className="panel home-corridor-panel">
      <h3>{h.approved}</h3>
      {publishedCorridors.length > 0
        ? <ul className="home-confirmed">{publishedCorridors.slice(0, 3).map(({ from, to, send, receive }) =>
          <li key={[from, to, send, receive].join(':')}>
            <span>{markets[from][lang]} → {markets[to][lang]}</span><span>{send} / {receive}</span>
          </li>)}</ul>
        : <p className="notice">{c.noCorridors}</p>}
      <div className="home-proposed"><h3>{c.marketLabel}</h3><p>{h.proposedText}</p><MarketList lang={lang} /></div>
    </div>
  </div></section>;
}

export function Home({ lang }: LocaleProps) {
  const c = copy[lang];
  const h = homeCopy[lang];
  const titleBreak = c.brand.lastIndexOf(' ');
  return <>
    <section className="hero"><div className="wrap hero-inner">
      <div className="hero-copy">
        <p className="eyebrow">{c.heroLabel}</p>
        <h1>{c.brand.slice(0, titleBreak)}{' '}<span>{c.brand.slice(titleBreak + 1)}</span></h1>
        <p className="hero-signature">{c.signature}</p>
        <p className="hero-text">{c.heroText}</p><div className="actions">
          <ButtonLink lang={lang} page="simulator" kind="gold">{c.simulate}</ButtonLink>
          <ButtonLink lang={lang} page="expertise" kind="outline-light">{c.discover}</ButtonLink>
        </div>
      </div>
      <div className="hero-visual" aria-hidden="true" />
    </div></section>
    <section className="section home-about"><div className="wrap home-about-layout">
      <div>
        <SectionHead label={c.aboutLink} title={h.aboutTitle} intro={h.aboutText} />
        <TextLink lang={lang} page="about">{h.aboutLink}</TextLink>
      </div>
      <div className="home-purpose">
        <div><h3>{h.mission}</h3><p>{c.missionText}</p></div>
        <div><h3>{h.vision}</h3><p>{h.visionText}</p></div>
      </div>
    </div></section>
    <section className="section expertise-section"><div className="wrap">
      <SectionHead label={c.expertise} title={h.expertiseTitle} intro={c.serviceIntro} />
      <ServiceCards lang={lang} />
    </div></section>
    <TransferOverview lang={lang} />
    <CorridorOverview lang={lang} />
    <section className="section home-values"><div className="wrap">
      <SectionHead label={h.valuesLabel} title={h.valuesTitle} />
      <ul className="home-benefits">{h.benefits.map(([title, description], index) =>
        <li key={title}><span className="home-benefit-icon"><Icon name={benefitIcons[index]} /></span>
          <h3>{title}</h3><p>{description}</p></li>)}</ul>
    </div></section>
    <section className="section news-section"><div className="wrap"><div className="section-top">
      <SectionHead label={c.news} title={h.newsTitle} intro={c.newsIntro} />
      <TextLink lang={lang} page="news">{c.allNews}</TextLink>
    </div><p className="editorial-note">{c.draft}</p><ArticleCards lang={lang} /></div></section>
    <section className="section consultation home-contact"><div className="wrap"><div className="home-contact-panel">
      <div>
        <SectionHead label={c.contact} title={h.contactTitle} intro={h.contactText} />
        <div className="actions">
          <ButtonLink lang={lang} page="contact">{h.contactAction}</ButtonLink>
          <TextLink lang={lang} page="consult">{c.consultAction}</TextLink>
        </div>
      </div>
      <div className="home-contact-details">
        <div><Icon name="chat" /><div><h3>{c.contactGeneral}</h3><p>{c.formPreview}</p></div></div>
        <div><Icon name="phone" /><div><h3>{c.contactsTitle}</h3><p>{c.contactsPending}</p></div></div>
      </div>
    </div></div></section>
  </>;
}
