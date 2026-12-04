import { copy } from '../../content';
import { accountSearch } from '../accountFlow';
import { homeCopy } from '../homeCopy';
import { ArticleCards, ServiceCards } from './editorial';
import { ButtonLink, Icon, SectionHead, TextLink } from './shared';
import type { LocaleProps } from './types';

const benefitIcons = ['chart', 'layers', 'target'] as const;

export function Home({ lang }: LocaleProps) {
  const c = copy[lang];
  const h = homeCopy[lang];
  const titleBreak = c.brand.lastIndexOf(' ');
  return <>
    <section className="hero"><div className="wrap hero-inner">
      <div className="hero-copy">
        <p className="eyebrow">{c.heroLabel}</p>
        <h1>{c.brand.slice(0, titleBreak)}{' '}<span>{c.brand.slice(titleBreak + 1)}</span></h1>
        <p className="hero-signature">{c.heroSignature}</p>
        <p className="hero-text">{c.heroText}</p><div className="actions">
          <ButtonLink lang={lang} page="login" search={accountSearch('wallet')} kind="gold">{c.walletAction}</ButtonLink>
          <ButtonLink lang={lang} page="expertise" kind="outline-light">{c.discover}</ButtonLink>
        </div>
      </div>
      <div className="hero-visual" aria-hidden="true" />
    </div></section>
    <section className="section home-about"><div className="wrap home-about-layout">
      <div>
        <SectionHead label={c.aboutLink} title={h.aboutTitle} intro={c.aboutIntro} />
        <TextLink lang={lang} page="about">{h.aboutLink}</TextLink>
      </div>
      <div className="home-purpose">
        <div><h3>{h.mission}</h3><p>{c.missionText}</p><p>{c.missionFocus}</p></div>
        <div><h3>{h.vision}</h3><p>{h.visionText}</p></div>
      </div>
    </div></section>
    <section className="section expertise-section"><div className="wrap">
      <SectionHead label={c.heroLabel} title={c.expertise} intro={c.serviceIntro} />
      <ServiceCards lang={lang} />
    </div></section>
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
        <div><Icon name="chat" /><div><h3>{c.contactGeneral}</h3><p>{h.generalContactText}</p></div></div>
        <div><Icon name="phone" /><div><h3>{c.contactsTitle}</h3><p>{c.contactsPending}</p></div></div>
      </div>
    </div></div></section>
  </>;
}
