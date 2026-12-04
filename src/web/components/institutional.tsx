import { copy } from '../../content';
import { accountSearch } from '../accountFlow';
import { homeCopy } from '../homeCopy';
import { secondaryCopy } from '../secondaryCopy';
import { Notice } from './fields';
import { Icon, PageSection, TextLink } from './shared';
import type { LocaleProps } from './types';

const institutionPages = ['history', 'mission', 'vision'] as const;
type InstitutionPage = typeof institutionPages[number];
export const legalPages = ['legal', 'privacy', 'cookies', 'terms', 'serviceTerms'] as const;
type LegalPage = typeof legalPages[number];

function institutionTitle(lang: LocaleProps['lang'], page: InstitutionPage) {
  return page === 'mission' ? secondaryCopy[lang].missionTitle : copy[lang][page];
}

export function About({ lang }: LocaleProps) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  const content = [
    ['histoire', 'history', c.historyText], ['mission', 'mission', c.missionText], ['vision', 'vision', homeCopy[lang].visionText]
  ] as const;
  return <PageSection label="SIRAX" title={c.aboutLink} intro={c.aboutIntro}>
    <div className="secondary-three">{content.map(([id, page, text]) =>
      <section id={id} key={id} className="panel secondary-panel">
        <h2>{institutionTitle(lang, page)}</h2><p>{text}</p>{page === 'mission' && <p>{c.missionFocus}</p>}
        <TextLink lang={lang} page={page}>{institutionTitle(lang, page)}</TextLink>
      </section>)}</div>
    <section id="valeurs" className="prose secondary-block"><h2>{c.values}</h2><p>{c.valuesText}</p>
      <TextLink lang={lang} page="expertise">{s.otherServices}</TextLink>
    </section>
  </PageSection>;
}

export function InstitutionDetail({ lang, page }: LocaleProps & { page: InstitutionPage }) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  const descriptions = {
    history: [c.historyText, s.historyHeading, s.historyCurrent],
    mission: [c.missionText, s.missionPracticeTitle, s.missionPractice],
    vision: [homeCopy[lang].visionText, s.visionPracticeTitle, s.visionPractice]
  };
  const [intro, heading, text] = descriptions[page];
  return <PageSection label="SIRAX" title={institutionTitle(lang, page)} intro={intro}>
    <div className="secondary-layout">
        <section className="prose"><h2>{heading}</h2><p>{page === 'mission' ? c.missionFocus : text}</p>
          {page === 'mission' && <p>{text}</p>}
        {page === 'history' ? <Notice tone="warning">{s.historyPending}</Notice> : null}
      </section>
      <aside className="panel secondary-panel">
        <h2>{s.next}</h2><ul className="secondary-links">{institutionPages.filter(target => target !== page).map(target =>
          <li key={target}><TextLink lang={lang} page={target}>{institutionTitle(lang, target)}</TextLink></li>)}</ul>
        <TextLink lang={lang} page="about">{s.backAbout}</TextLink>
      </aside>
    </div>
  </PageSection>;
}

export function LegalPage({ lang, page }: LocaleProps & { page: LegalPage }) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  const factualText = { legal: c.legalText, privacy: c.privacyText, cookies: s.cookieFact, terms: c.termsText, serviceTerms: s.serviceTermFact };
  return <PageSection label={s.legalBadge} title={c[page]} intro={s.legalIntro}>
    <div className="secondary-layout">
      <div className="prose">
        <Notice tone="warning"><strong>{s.legalBadge}.</strong> {factualText[page]}</Notice>
        <section className="secondary-block"><h2>{s.legalTopics}</h2>
          <ol className="secondary-ordered">{s.legalOutline[page].map(item => <li key={item}>{item}</li>)}</ol>
        </section>
      </div>
      <aside className="panel secondary-panel"><h2>{s.legalLinks}</h2>
        <ul className="secondary-links">{legalPages.filter(target => target !== page).map(target =>
          <li key={target}><TextLink lang={lang} page={target}>{c[target]}</TextLink></li>)}</ul>
      </aside>
    </div>
  </PageSection>;
}

export function Faq({ lang }: LocaleProps) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  const groups = [
    { id: 'faq-account', title: s.faqAccount, entries: [[s.faqSignIn, s.faqSignInText]], page: 'login' },
    { id: 'faq-services', title: s.faqServices, entries: [[s.faqSupport, s.faqSupportText], [s.faqStable, s.faqStableText]], page: 'contact' },
    { id: 'faq-data', title: s.faqData, entries: [[s.faqPrivacy, s.faqPrivacyText]], page: 'privacy' }
  ] as const;
  return <PageSection label="SIRAX" title={c.faq} intro={s.faqIntro}>
    <div className="secondary-layout secondary-faq">
      <nav className="panel secondary-panel" aria-label={s.topics}><h2>{s.topics}</h2>
        <ul className="secondary-links">{groups.map(group => <li key={group.id}><a className="text-link" href={'#' + group.id}>{group.title}</a></li>)}</ul>
      </nav>
      <div className="prose faq">{groups.map(group =>
        <section id={group.id} key={group.id} tabIndex={-1}><h2>{group.title}</h2>
          {group.entries.map(([question, answer]) =>
            <details key={question}><summary>{question} <Icon name="chevron" /></summary><p>{answer}</p></details>)}
          <TextLink lang={lang} page={group.page} search={group.page === 'login' ? accountSearch('wallet') : ''}>{c[group.page]}</TextLink>
        </section>)}</div>
    </div>
  </PageSection>;
}
