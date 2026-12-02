import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { articleKeys, copy, serviceKeys, services } from '../content';
import type { Locale, PageKey } from '../content';

type GroupId = 'about' | 'expertise' | 'international' | 'news' | 'contact';
type MenuLink = [page: PageKey, label: string, fragment?: string];
type MenuGroup = { id: GroupId; label: string; links: MenuLink[] };

export function navigationGroups(lang: Locale): MenuGroup[] {
  const c = copy[lang];
  return [
    { id: 'about', label: c.about, links: [['about', c.aboutLink], ['about', c.history, '#histoire'], ['about', c.mission, '#mission'], ['about', c.values, '#valeurs']] },
    { id: 'expertise', label: c.expertise, links: [['expertise', c.expertise], ...serviceKeys.map((key): MenuLink => [key, services[key][lang][0]])] },
    { id: 'international', label: c.international, links: [['transfers', c.transfers], ['corridors', c.corridors], ['simulator', c.simulator]] },
    { id: 'news', label: c.news, links: [['news', c.allNews], ['news', c.publications, '#publications'], ['news', c.guides, '#guides']] },
    { id: 'contact', label: c.contact, links: [['contact', c.contactGeneral], ['consult', c.consult], ['contact', c.contactsTitle, '#coordonnees']] }
  ];
}

const aliases: Partial<Record<PageKey, GroupId>> = {
  home: 'about', history: 'about', mission: 'about', vision: 'about',
  login: 'international', register: 'international', request: 'international'
};

export function pageGroup(page: PageKey, groups: MenuGroup[]): GroupId | undefined {
  if (articleKeys.some(key => key === page)) return 'news';
  return aliases[page] ?? groups.find(group => group.links.some(([target]) => target === page))?.id;
}

const homeSections: readonly [selector: string, group: GroupId][] = [
  ['.hero', 'about'], ['.home-about', 'about'], ['.expertise-section', 'expertise'],
  ['.transfer-section', 'international'], ['.home-corridors', 'international'], ['.home-values', 'about'],
  ['.news-section', 'news'], ['.consultation', 'contact']
];
const anchorSections: Partial<Record<PageKey, readonly string[]>> = {
  about: ['histoire', 'mission', 'vision', 'valeurs'],
  news: ['publications', 'guides'],
  faq: ['faq-transfers', 'faq-account', 'faq-services', 'faq-data'],
  contact: ['contact-form', 'coordonnees'],
  consult: ['contact-form', 'coordonnees'],
  simulator: ['simulator', 'estimate-out'],
  request: ['transfer-draft', 'transfer-request-form'],
  login: ['transfer-draft'],
  register: ['transfer-draft']
};

type LocationState = { group?: GroupId; fragment: string; hash: string; scrolled: boolean };

export function useNavigationLocation(page: PageKey, initialGroup: GroupId | undefined, header: RefObject<HTMLElement | null>) {
  const [location, setLocation] = useState<LocationState>({ group: initialGroup, fragment: '', hash: '', scrolled: false });

  useEffect(() => {
    const sections = page === 'home'
      ? homeSections.map(([selector, group]) => ({ element: document.querySelector<HTMLElement>(selector), group, fragment: '' }))
      : (anchorSections[page] ?? []).map(id => ({ element: document.getElementById(id), group: initialGroup, fragment: '#' + id }));
    let frame: number | undefined;
    let hashPosition = window.scrollY;
    let hash = '';

    function measure() {
      frame = undefined;
      const line = (header.current?.offsetHeight ?? 0) + 24;
      let group = initialGroup;
      let fragment = '';
      const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      for (const section of sections) {
        if (!section.element || (!atEnd && section.element.getBoundingClientRect().top > line)) continue;
        group = section.group;
        fragment = section.fragment;
      }
      // A short page may clamp scrolling before its fragment reaches the header.
      if (hash && Math.abs(window.scrollY - hashPosition) < 2) fragment = hash;
      const scrolled = window.scrollY > 8;
      setLocation(current => current.group === group && current.fragment === fragment && current.hash === hash && current.scrolled === scrolled
        ? current : { group, fragment, hash, scrolled });
    }

    function schedule() {
      if (frame === undefined) frame = window.requestAnimationFrame(measure);
    }

    function readHash() {
      hash = sections.some(section => section.element && section.fragment === window.location.hash) ? window.location.hash : '';
      hashPosition = window.scrollY;
      schedule();
    }

    function watchFocus(event: FocusEvent) {
      if (event.target instanceof HTMLElement && '#' + event.target.id === window.location.hash) readHash();
    }

    readHash();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('hashchange', readHash);
    document.addEventListener('focusin', watchFocus);
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('hashchange', readHash);
      document.removeEventListener('focusin', watchFocus);
    };
  }, [header, initialGroup, page]);

  return location;
}
