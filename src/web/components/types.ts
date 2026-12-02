import type { Locale, PageKey } from '../../content';

export type LocaleProps = { lang: Locale };
export type PageProps = LocaleProps & { page: PageKey };
