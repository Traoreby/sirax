import type { ButtonHTMLAttributes, MouseEventHandler, ReactNode } from 'react';
import { articles, copy, services, url } from '../../content';
import type { Locale, PageKey } from '../../content';
import { isMarketCode, markets } from '../../core/transfer';
import type { MarketCode } from '../../core/transfer';
import type { LocaleProps } from './types';

const icons = {
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  diagonal: 'M6 18 18 6M8 6h10v10',
  chevron: 'm6 9 6 6 6-6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20m-10-10a16 16 0 0 1 0 20m0-20a16 16 0 0 0 0 20',
  chart: 'M3 3v18h18M7 15l4-4 3 3 6-7m-4 0h4v4',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  target: 'M12 21a9 9 0 1 1 9-9 9 9 0 0 1-9 9Zm0-4a5 5 0 1 1 5-5 5 5 0 0 1-5 5Zm0-5h.01',
  dashboard: 'M3 3h8v8H3Zm10 0h8v5h-8ZM3 13h8v8H3Zm10-3h8v11h-8Z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4 0v4l3 2',
  book: 'M12 5a8 8 0 0 0-9-1v15a8 8 0 0 1 9 1 8 8 0 0 1 9-1V4a8 8 0 0 0-9 1Zm0 0v15',
  account: 'M21 20a9 9 0 0 0-18 0m9-8a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Zm10 2.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Z',
  eyeOff: 'm3 3 18 18M10 6.2a10.9 10.9 0 0 1 2-.2c6.5 0 10 6 10 6a13 13 0 0 1-3 3.3m-3 1.9a10 10 0 0 1-4 .8c-6.5 0-10-6-10-6a13 13 0 0 1 4.4-4.3',
  chat: 'M21 11a8 8 0 0 1-8 8H9l-5 2v-5a8 8 0 1 1 17-5ZM8 11h8',
  coins: 'M4 7c0-2 3.6-3 8-3s8 1 8 3-3.6 3-8 3-8-1-8-3Zm0 0v5c0 2 3.6 3 8 3s8-1 8-3V7M4 12v5c0 2 3.6 3 8 3s8-1 8-3v-5',
  swap: 'M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4',
  phone: 'M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z'
} as const;

export type IconName = keyof typeof icons;
export const asset = (name: string) => '/assets/' + name;
export const brandImage = asset('logo-compact.png');

const regionNames = {
  fr: new Intl.DisplayNames('fr', { type: 'region' }),
  en: new Intl.DisplayNames('en', { type: 'region' })
};

export function countryName(lang: Locale, code: string): string {
  return isMarketCode(code) ? markets[code][lang] : regionNames[lang].of(code) ?? code;
}

export function titleOf(lang: Locale, page: PageKey): string {
  if (page in services) return services[page as keyof typeof services][lang][0];
  if (page in articles) return articles[page as keyof typeof articles][lang][0];
  return copy[lang][page as Exclude<PageKey, keyof typeof services | keyof typeof articles>];
}

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

export function Brand({ lang, footer = false }: LocaleProps & { footer?: boolean }) {
  return <a className={footer ? 'brand brand-footer' : 'brand brand-header'} href={url(lang, 'home')} aria-label={'SIRAX – ' + copy[lang].home}>
    <img src={brandImage} width="46" height="46" alt="" />
    <span className="brand-name">SIRAX</span>
    {!footer && <span className="brand-motto">{copy[lang].brandMotto}</span>}
  </a>;
}

type LinkProps = LocaleProps & { page: PageKey; children: ReactNode };
type ButtonKind = 'primary' | 'outline' | 'gold' | 'outline-light' | 'quiet';
type ButtonOptions = { kind?: ButtonKind; icon?: IconName | false };

function ButtonContent({ children, icon = 'arrow', loading = false }: Pick<ButtonOptions, 'icon'> & { children: ReactNode; loading?: boolean }) {
  return <>{children}{loading ? <span className="button-spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}</>;
}

export function ButtonLink({ lang, page, children, kind = 'primary', icon, onClick, search = '' }: LinkProps & ButtonOptions & {
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  search?: string;
}) {
  return <a className={'button ' + kind} href={url(lang, page) + search} onClick={onClick}><ButtonContent icon={icon}>{children}</ButtonContent></a>;
}

export function Button({ children, kind = 'primary', icon, loading = false, disabled, type = 'button', className, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & ButtonOptions & { loading?: boolean }) {
  return <button {...props} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
    className={'button ' + kind + (className ? ' ' + className : '')}>
    <ButtonContent icon={icon} loading={loading}>{children}</ButtonContent>
  </button>;
}

export function TextLink({ lang, page, children, fragment = '', label, search = '' }: LinkProps & { fragment?: string; label?: string; search?: string }) {
  return <a className="text-link" href={url(lang, page) + search + fragment} aria-label={label}>{children} <Icon name="diagonal" /></a>;
}

type HeadingProps = { label: string; title: string; intro?: string };

export function SectionHead({ label, title, intro }: HeadingProps) {
  return <div className="section-head">
    <p className="eyebrow">{label}</p><h2>{title}</h2>
    {intro ? <p className="intro">{intro}</p> : null}
  </div>;
}

export function PageSection({ label, title, intro, children }: HeadingProps & { children: ReactNode }) {
  return <>
    <section className="page-banner"><div className="wrap">
      <p className="eyebrow">{label}</p><h1>{title}</h1>
      {intro ? <p className="intro">{intro}</p> : null}
    </div></section>
    <section className="section"><div className="wrap">{children}</div></section>
  </>;
}

const westAfrica: readonly MarketCode[] = ['BJ', 'BF', 'CI', 'GW', 'ML', 'NE', 'SN', 'TG'];
const asia: readonly MarketCode[] = ['IN', 'ID', 'CN'];

export function MarketList({ lang, detailed = false }: LocaleProps & { detailed?: boolean }) {
  const c = copy[lang];
  const regions = [[c.west, westAfrica], [c.asia, asia]] as const;
  return <div className="market-list">{regions.map(([name, codes]) =>
    <div className="market-row" key={name}><span className="market-icon"><Icon name="globe" /></span>
      <div><strong>{name}</strong>{detailed ? <p>{codes.map(code => markets[code][lang]).join(' · ')}</p> : null}</div>
    </div>
  )}</div>;
}
