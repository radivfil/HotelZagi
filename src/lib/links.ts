import { BOOKING } from '@/config/site';
import { useTranslations } from '@/i18n';
import { pageKeys, pathFor, type PageKey } from '@/i18n/routes';

/** Jezik koji se šalje WebBookingu (popis podržanih: BOOKING.languages). */
export const bookingLanguage = (locale: string) => (BOOKING.languages.includes(locale) ? locale : 'en');

export interface BookingParams {
  checkIn?: string;
  checkOut?: string;
  guests?: number;
}

/**
 * URL rezervacije. Zadano (WBP_EMBED_ENABLED=true) vodi na ugrađenu stranicu /hr/rezervacija/,
 * a uz WBP_EMBED_ENABLED=false na postojeću stranicu hotela (booknow.php?jez=hr).
 */
export function bookingHref(locale: string, params: BookingParams = {}): string {
  const p = BOOKING.params;
  const search = new URLSearchParams();
  const base = BOOKING.embedEnabled ? pathFor('booking', locale) : BOOKING.url;
  if (!BOOKING.embedEnabled) search.set(BOOKING.langParam, bookingLanguage(locale));
  if (params.checkIn) search.set(p.checkIn, params.checkIn);
  if (params.checkOut) search.set(p.checkOut, params.checkOut);
  if (params.guests) search.set(p.guests, String(params.guests));
  search.set(p.source, BOOKING.source);
  return `${base}?${search.toString()}`;
}

/** WebBooking se otvara u novoj kartici; ugrađena stranica rezervacije ostaje u istoj. */
export const bookingTarget = BOOKING.embedEnabled ? {} : ({ target: '_blank', rel: 'noopener' } as const);

/** Svojstva za <Button> koji vodi na rezervaciju: adresa, nova kartica i najava za čitače zaslona. */
export const bookingLink = (locale: string) => ({
  href: bookingHref(locale),
  ...bookingTarget,
  'data-booking-link': '',
  newTabLabel: BOOKING.embedEnabled ? undefined : useTranslations(locale)('common.newWindow'),
});

/** Svojstva za <Button> iz `href` u sadržaju ("booking", ključ stranice ili URL). */
export const contentLink = (href: string, locale: string) =>
  href === 'booking' ? bookingLink(locale) : { href: resolveHref(href, locale) };

/** Je li poveznica vanjska (otvara drugu domenu)? */
export const isExternal = (href: string) => /^https?:\/\//.test(href);

/**
 * Pretvara `href` iz sadržaja u stvarnu poveznicu:
 * "booking" → rezervacija, ključ stranice ("wellness") → lokalizirani URL, ostalo ostaje.
 */
export function resolveHref(href: string, locale: string): string {
  if (href === 'booking') return bookingHref(locale);
  const [key, hash] = href.split('#');
  if ((pageKeys as string[]).includes(key)) return pathFor(key as PageKey, locale, hash ? `#${hash}` : '');
  return href;
}
