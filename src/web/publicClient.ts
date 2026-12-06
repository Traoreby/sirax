import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { locales, slugs } from '../content';
import type { PageKey } from '../content';
import { Header } from './components/layout';
import { InquiryFields } from './components/inquiry';
import { observeSectionMotion } from './useSectionMotion';

const lang = locales.find(locale => locale === document.documentElement.lang);
const page = document.getElementById('root')?.dataset.page;
const header = document.getElementById('public-header');
const inquiry = document.getElementById('public-inquiry');
const main = document.getElementById('main');

if (lang && page && header && Object.hasOwn(slugs, page)) {
  hydrateRoot(header, createElement(Header, { lang, page: page as PageKey, prefetch: true }));
  if (inquiry) hydrateRoot(inquiry, createElement(InquiryFields, {
    lang, consult: page === 'consult', services: {
      inquiryAvailable: true,
      async submitInquiry(payload, locale, id) {
        return (await import('./inquiryTransport')).submitPublicInquiry(payload, locale, id);
      }
    }
  }));
}

if (main) observeSectionMotion(main);
