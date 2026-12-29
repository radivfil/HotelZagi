/**
 * Strukturirani podaci (JSON-LD). Ovdje su SAMO podaci koje je hotel potvrdio u brief/:
 * podaci-tvrtke.md (naziv, adresa, OIB, kontakti) i stavke chatbot.xlsx sa statusom „Potvrđeno”.
 *
 * TODO: potvrditi s hotelom, pa dodati:
 *   Hotel       starRating (3), numberOfRooms (55, 58 ili 60), foundingDate (1986), geo, sameAs (Facebook, Instagram),
 *               petsAllowed, punionica za električna vozila, description
 *   Restaurant  geo, hasMenu
 *   EventVenue  maximumAttendeeCapacity (55 ili 60), description
 * priceRange i aggregateRating namjerno se ne navode (vidi docs/SEO.md).
 */
import { SITE } from '@/config/site';
import { pathFor, type PageKey } from '@/i18n/routes';
import { largestVariant } from '@/lib/images';
import { withBase } from '@/lib/url';
import type { getGlobal } from '@/lib/content';

type Global = Awaited<ReturnType<typeof getGlobal>>;
const abs = (path: string) => new URL(path, SITE.url + '/').href;
const telE164 = (p: string) => p.replace(/[^\d+]/g, '');
export const hotelId = () => `${abs(withBase('/'))}#hotel`;

/** Sadržaji hotela potvrđeni u brief/chatbot.xlsx (q002, q013, q012, q014). */
const AMENITIES: Record<string, string[]> = {
  hr: ['Besplatan parking', 'Besplatan Wi-Fi', 'Najam bicikala', 'Wellness centar'],
  en: ['Free parking', 'Free Wi-Fi', 'Bicycle hire', 'Wellness centre'],
  pl: ['Bezpłatny parking', 'Bezpłatne Wi-Fi', 'Wypożyczalnia rowerów', 'Centrum wellness'],
};

function address(g: Global) {
  return {
    '@type': 'PostalAddress',
    streetAddress: g.address.street,
    postalCode: g.address.postalCode,
    addressLocality: g.address.city,
    addressCountry: g.address.countryCode,
  };
}

/** Službeni kontakti iz settings/global.json: hotel, restoran, recepcija i uprava. */
function contactPoints(g: Global) {
  const point = (contactType: string, extra: { telephone?: string; email?: string }) => ({ '@type': 'ContactPoint', contactType, ...extra });
  return [
    point('hotel', { telephone: telE164(g.phones.main), email: g.emails.info }),
    point('restaurant', { telephone: telE164(g.phones.restaurant) }),
    point('reception', { telephone: telE164(g.phones.reception), email: g.emails.reception }),
    point('management', { email: g.emails.management }),
  ];
}

export function hotelSchema(g: Global, locale: string, opts: { images: string[] }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Hotel',
    '@id': hotelId(),
    name: g.hotelName,
    legalName: g.legalName,
    taxID: g.vatId?.replace(/^HR/, ''),
    url: abs(pathFor('home', locale)),
    logo: abs(withBase('/logo.svg')),
    image: opts.images.map((src) => abs(largestVariant(src, 1440))),
    telephone: telE164(g.phones.main),
    email: g.emails.info,
    contactPoint: contactPoints(g),
    address: address(g),
    hasMap: g.mapUrl,
    checkinTime: '14:00',
    checkoutTime: '10:00',
    amenityFeature: (AMENITIES[locale] ?? AMENITIES.en).map((name) => ({ '@type': 'LocationFeatureSpecification', name, value: true })),
  };
}

export function websiteSchema(locale: string, name: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${abs(withBase('/'))}#website`,
    name,
    url: abs(pathFor('home', locale)),
    inLanguage: locale,
    publisher: { '@id': hotelId() },
  };
}

type OfferData = {
  title: string;
  summary: string;
  validFrom?: string;
  validTo?: string;
  prices: { label: string; amount?: number }[];
};

export function restaurantSchema(
  g: Global,
  locale: string,
  opts: { name: string; description: string; image: string; cuisine: string[]; offers?: OfferData[] },
) {
  const priced = (opts.offers ?? []).filter((o) => o.prices.some((p) => p.amount !== undefined));
  return {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: opts.name,
    description: opts.description,
    url: abs(pathFor('restaurant', locale)),
    image: abs(largestVariant(opts.image, 1440)),
    telephone: telE164(g.phones.main),
    address: address(g),
    servesCuisine: opts.cuisine,
    acceptsReservations: true,
    openingHoursSpecification: [
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Sunday'].map((d) => 'https://schema.org/' + d), opens: '07:00', closes: '22:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Friday', 'Saturday'].map((d) => 'https://schema.org/' + d), opens: '07:00', closes: '23:00' },
    ],
    containedInPlace: { '@id': hotelId() },
    // Offer samo za ponude s potvrđenom cijenom; Menu se ne navodi dok jelovnik nije potvrđen
    ...(priced.length > 0 && {
      makesOffer: priced.map((o) => ({
        '@type': 'Offer',
        name: o.title,
        description: o.summary,
        url: `${abs(pathFor('restaurant', locale))}#ponuda`,
        ...(o.validFrom && { validFrom: o.validFrom }),
        ...(o.validTo && { validThrough: o.validTo }),
        priceSpecification: o.prices
          .filter((p) => p.amount !== undefined)
          .map((p) => ({ '@type': 'UnitPriceSpecification', name: p.label, price: p.amount, priceCurrency: 'EUR' })),
      })),
    }),
  };
}

export function spaSchema(
  g: Global,
  locale: string,
  opts: { name: string; description: string; image: string; hours: { dayOfWeek: string[]; opens: string; closes: string }[] },
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'DaySpa',
    name: opts.name,
    description: opts.description,
    url: abs(pathFor('wellness', locale)),
    image: abs(largestVariant(opts.image, 1440)),
    telephone: telE164(g.phones.main),
    email: g.emails.reception,
    address: address(g),
    openingHoursSpecification: opts.hours.map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: h.dayOfWeek.map((d) => `https://schema.org/${d}`),
      opens: h.opens,
      closes: h.closes,
    })),
    containedInPlace: { '@id': hotelId() },
  };
}

export function eventVenueSchema(g: Global, locale: string, opts: { name: string; image: string }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'EventVenue',
    name: opts.name,
    url: abs(pathFor('conference', locale)),
    image: abs(largestVariant(opts.image, 1440)),
    address: address(g),
    containedInPlace: { '@id': hotelId() },
  };
}

export function breadcrumbSchema(crumbs: { label: string; href: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.label, item: abs(c.href) })),
  };
}

export const pageUrl = (key: PageKey, locale: string) => abs(pathFor(key, locale));
