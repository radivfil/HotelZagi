import { defaultLocale, enabledLocales, enabledLocaleCodes } from './config';
import { withBase, stripBase } from '../lib/url';

/**
 * Lokalizirani URL-ovi stranica. Ključ je interni naziv stranice, vrijednost
 * je slug po jeziku. Jezik bez sluga koristi engleski slug.
 */
export const routes = {
  home: { hr: '', en: '', pl: '' },
  rooms: { hr: 'smjestaj', en: 'accommodation', pl: 'noclegi', cs: 'ubytovani', nl: 'accommodatie' },
  wellness: { hr: 'wellness', en: 'wellness', pl: 'wellness' },
  restaurant: { hr: 'restoran', en: 'restaurant', pl: 'restauracja', nl: 'restaurant' },
  conference: { hr: 'kongresna-dvorana', en: 'conference-hall', pl: 'sala-konferencyjna', cs: 'konferencni-sal', nl: 'congreszaal' },
  news: { hr: 'aktualno', en: 'news', pl: 'aktualnosci' },
  about: { hr: 'o-nama', en: 'about-us', pl: 'o-nas', cs: 'o-nas', nl: 'over-ons' },
  gallery: { hr: 'galerija', en: 'gallery', pl: 'galeria', cs: 'galerie', nl: 'galerij' },
  contact: { hr: 'kontakt', en: 'contact', pl: 'kontakt', cs: 'kontakt', nl: 'contact' },
  privacy: { hr: 'privatnost', en: 'privacy', pl: 'polityka-prywatnosci', cs: 'soukromi', nl: 'privacy' },
  cookies: { hr: 'kolacici', en: 'cookies', pl: 'pliki-cookie', cs: 'cookies', nl: 'cookies' },
  imprint: { hr: 'impressum', en: 'imprint', pl: 'dane-firmy' },
  booking: { hr: 'rezervacija', en: 'booking', pl: 'rezerwacja', cs: 'rezervace', nl: 'reserveren' },
} satisfies Record<string, Record<string, string>>;

export type PageKey = keyof typeof routes;
export const pageKeys = Object.keys(routes) as PageKey[];

export function slugFor(key: PageKey, locale: string): string {
  const map = routes[key] as Record<string, string>;
  return map[locale] ?? map.en;
}

/** Putanja stranice BEZ base-a (/hr/smjestaj/) – za usporedbe i konfiguraciju. */
export function localePath(key: PageKey, locale: string = defaultLocale, hash = ''): string {
  const slug = slugFor(key, locale);
  return `/${locale}/${slug ? `${slug}/` : ''}${hash}`;
}

/** Putanja stranice S base-om (/HotelZagi/hr/smjestaj/ na GitHub Pages) – za poveznice, canonical, hreflang. */
export function pathFor(key: PageKey, locale: string = defaultLocale, hash = ''): string {
  return withBase(localePath(key, locale, hash));
}

/** Sve jezične inačice stranice (samo uključeni jezici) – za hreflang, sitemap i prekidač jezika. */
export function alternatesFor(key: PageKey) {
  return enabledLocales.map((l) => ({ locale: l.code, hreflang: l.hreflang, label: l.label, name: l.name, path: pathFor(key, l.code) }));
}

/** Iz putanje (/en/accommodation/, s base-om ili bez) vraća ključ stranice i jezik – koristi ga sitemap. */
export function matchPath(pathname: string, base?: string): { key: PageKey; locale: string } | undefined {
  const [, locale = '', slug = ''] = stripBase(pathname, base).split('/');
  if (!enabledLocaleCodes.includes(locale)) return undefined;
  const key = pageKeys.find((k) => slugFor(k, locale) === slug);
  return key ? { key, locale } : undefined;
}
