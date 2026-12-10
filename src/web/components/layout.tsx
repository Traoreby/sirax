import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent } from 'react';
import { copy, locales, url } from '../../content';
import type { PageKey } from '../../content';
import { companySearch } from '../companyRoute';
import { isSimulationPage, accountSearch } from '../accountFlow';
import { navigationGroups, pageGroup, useNavigationLocation } from '../navigation';
import { hasPublicPresentation, publicDestinations } from '../publicPresentation';
import { Brand, ButtonLink, Icon, TextLink, titleOf } from './shared';
import type { LocaleProps, PageProps } from './types';

const compactLayout = '(max-width: 1000px), (hover: none)';
const closeDelay = 190;

function canHover(event: PointerEvent<HTMLElement>) {
  return event.pointerType === 'mouse' && !window.matchMedia(compactLayout).matches;
}

export function Header({ lang, page, prefetch = false }: PageProps & { prefetch?: boolean }) {
  const c = copy[lang];
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const prefetchTimer = useRef<number | undefined>(undefined);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<number | null>(null);
  const [compactMode, setCompactMode] = useState<boolean>();
  const enhanced = compactMode !== undefined;
  const groups = navigationGroups(lang);
  const location = useNavigationLocation(page, pageGroup(page, groups), header);
  const params = location.search ? new URLSearchParams(location.search) : undefined;
  const flow = params?.get('flow');
  const languageSearch = (page === 'login' || page === 'register') && (isSimulationPage(flow) || flow === 'company')
    ? accountSearch(flow) + (flow === 'simulationCompany' || flow === 'company' ? companySearch(params?.get('symbol') ?? undefined) : '') : '';

  const cancelClose = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = undefined;
  }, []);

  const closeNavigation = useCallback(() => {
    cancelClose();
    setOpenGroup(null);
    setMobileOpen(false);
  }, [cancelClose]);

  function selectDestination(event: ReactMouseEvent<HTMLAnchorElement>, target: PageKey, fragment: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    closeNavigation();
    if (target !== page || !fragment) return;
    window.requestAnimationFrame(() => {
      const destination = document.getElementById(fragment.slice(1));
      if (!destination || window.location.hash !== fragment) return;
      if (!destination.hasAttribute('tabindex')) destination.tabIndex = -1;
      destination.focus({ preventScroll: true });
    });
  }

  function enterGroup(event: PointerEvent<HTMLElement>, index: number) {
    if (!canHover(event)) return;
    const focusedPanel = header.current?.querySelector('.nav-panel:focus-within');
    if (focusedPanel && !event.currentTarget.contains(focusedPanel)) return;
    cancelClose();
    setOpenGroup(index);
  }

  function prefetchDestination(target: EventTarget) {
    if (!prefetch || !(target instanceof Element)) return;
    window.clearTimeout(prefetchTimer.current);
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || connection?.effectiveType?.endsWith('2g')) return;
    const link = target.closest('a') ?? target.closest('summary')?.parentElement?.querySelector('.nav-panel a');
    const path = link?.getAttribute('href');
    if (!path || path === window.location.pathname || !publicDestinations.some(destination => url(lang, destination) === path)) return;
    prefetchTimer.current = window.setTimeout(() => {
      if (document.visibilityState !== 'visible' || Array.from(document.querySelectorAll('link[rel="prefetch"]')).some(hint => hint.getAttribute('href') === path)) return;
      const hint = document.createElement('link');
      hint.rel = 'prefetch';
      hint.href = path;
      document.head.append(hint);
    }, 140);
  }

  function leaveGroup(event: PointerEvent<HTMLElement>, index: number) {
    if (!canHover(event)) return;
    const group = event.currentTarget;
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = undefined;
      if (group.querySelector('summary:focus-visible, .nav-panel:focus-within')) return;
      setOpenGroup(current => current === index ? null : current);
    }, closeDelay);
  }

  useEffect(() => {
    const compact = window.matchMedia(compactLayout);
    setCompactMode(compact.matches);
    function handleLayout() {
      setCompactMode(compact.matches);
      closeNavigation();
      if (compact.matches && header.current?.querySelector('.main-nav')?.contains(document.activeElement)) {
        window.requestAnimationFrame(() => toggle.current?.focus({ preventScroll: true }));
      }
    }
    function handleClick(event: MouseEvent) {
      if (event.target instanceof Node && !header.current?.contains(event.target)) closeNavigation();
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      const summary = header.current?.querySelector<HTMLElement>('.nav-group[open] > summary');
      const open = toggle.current?.getAttribute('aria-expanded') === 'true';
      if (!summary && !open) return;
      const focusWasInNav = header.current?.contains(document.activeElement);
      closeNavigation();
      if (focusWasInNav) (compact.matches ? toggle.current : summary)?.focus();
    }
    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleKey);
    compact.addEventListener('change', handleLayout);
    return () => {
      cancelClose();
      window.clearTimeout(prefetchTimer.current);
      document.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleKey);
      compact.removeEventListener('change', handleLayout);
    };
  }, [cancelClose, closeNavigation]);

  return <>
    <a className="skip" href="#main">{c.skip}</a>
    <header className="site-header" ref={header} data-editorial={hasPublicPresentation(page) || undefined}
      data-scrolled={location.scrolled || undefined}><div className="wrap header-inner">
      <Brand lang={lang} />
      <nav id="navigation" className={mobileOpen ? 'main-nav is-open' : 'main-nav'} aria-label={c.navigation}
        inert={compactMode === true && !mobileOpen}
        onFocus={event => prefetchDestination(event.target)} onBlur={() => window.clearTimeout(prefetchTimer.current)}
        onPointerOver={event => { if (event.pointerType === 'mouse') prefetchDestination(event.target); }}
        onPointerLeave={() => window.clearTimeout(prefetchTimer.current)}>
        <a className="nav-home" href={url(lang, 'home')} aria-current={page === 'home' ? 'page' : undefined}
          onClick={event => selectDestination(event, 'home', '')}>{c.home}</a>
        {groups.map(({ id, label, links }, index) => {
          const open = openGroup === index;
          const panelId = 'navigation-group-' + id;
          return <details className="nav-group" key={id} open={open} data-active={location.group === id || undefined}
            onPointerEnter={event => enterGroup(event, index)}
            onPointerLeave={event => leaveGroup(event, index)}
            onBlur={event => {
              if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) &&
                !window.matchMedia(compactLayout).matches) {
                setOpenGroup(current => current === index ? null : current);
              }
            }}>
            <summary aria-controls={panelId} aria-current={page !== 'home' && location.group === id ? 'true' : undefined} onClick={event => {
              event.preventDefault();
              cancelClose();
              setOpenGroup(current => current === index ? null : index);
            }}>{label} <Icon name="chevron" /></summary>
            <div className="nav-panel" id={panelId} inert={enhanced && !open}><span className="nav-panel-title" aria-hidden="true">{label}</span><ul>
              {links.map(([target, text, fragment = '']) =>
                <li key={target + fragment}><a href={url(lang, target) + fragment} onClick={event => selectDestination(event, target, fragment)}
                  aria-current={target === page && fragment === location.fragment ? (fragment ? 'location' : 'page') : undefined}>{text} <Icon name="diagonal" /></a></li>)}
            </ul></div>
          </details>;
        })}
        <div className="nav-mobile-action">
          <ButtonLink lang={lang} page="login" search={accountSearch('wallet')} onClick={closeNavigation}>{c.walletAction}</ButtonLink>
        </div>
      </nav>
      <div className="header-actions">
        <div className="languages" aria-label={c.language}>{locales.map(locale =>
          <a key={locale} href={url(locale, page) + languageSearch + location.hash} hrefLang={locale} lang={locale}
            aria-current={locale === lang ? 'page' : undefined} onClick={closeNavigation}>
            {locale.toUpperCase()}
          </a>)}</div>
        <ButtonLink lang={lang} page="login" search={accountSearch('wallet')}>{c.walletAction}</ButtonLink>
        <button className="menu-toggle" type="button" ref={toggle} aria-label={c.menu} aria-expanded={mobileOpen}
          aria-controls="navigation" onClick={event => {
            if (mobileOpen) {
              closeNavigation();
              return;
            }
            setMobileOpen(true);
            if (event.detail === 0) {
              window.requestAnimationFrame(() => header.current?.querySelector<HTMLElement>('.main-nav.is-open .nav-home')?.focus());
            }
          }}><Icon name={mobileOpen ? 'close' : 'menu'} /></button>
      </div>
    </div></header>
  </>;
}

function FooterLinks({ lang, title, pages }: LocaleProps & { title: string; pages: readonly PageKey[] }) {
  return <div><h2>{title}</h2><ul>{pages.map(page =>
    <li key={page}><a href={url(lang, page)}>{titleOf(lang, page)}</a></li>)}</ul></div>;
}

const legalPages = ['legal', 'privacy', 'terms'] as const;

export function Footer({ lang, editorial = false }: LocaleProps & { editorial?: boolean }) {
  const c = copy[lang];
  return <footer className="site-footer" data-editorial={editorial || undefined}><div className="wrap"><div className="footer-grid">
    <div><Brand lang={lang} footer /><p className="brand-footer-motto">{c.brandMotto}</p></div>
    <FooterLinks lang={lang} title={c.footerNav} pages={editorial ? ['home', 'about', 'expertise', 'news'] : ['about', 'expertise', 'news']} />
    <FooterLinks lang={lang} title={c.footerUseful} pages={['faq', 'consult']} />
    <div><h2>{c.contactsTitle}</h2><p>{c.contactsPending}</p><TextLink lang={lang} page="contact">{c.contactGeneral}</TextLink></div>
  </div><div className="footer-bottom"><span>© SIRAX</span><div>
    {legalPages.map(page => <a key={page} href={url(lang, page)}>{c[page]}</a>)}
  </div></div></div></footer>;
}
