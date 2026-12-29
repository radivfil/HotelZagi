/**
 * Tehnička konfiguracija weba. Sadržaj (tekstovi, kontakt, slike) NE ide ovdje,
 * nego u src/content/ – ovdje su samo prekidači i integracije.
 * Vrijednosti se mogu nadjačati varijablama okruženja (vidi .env.example).
 */
const env = import.meta.env;
const flag = (value: string | undefined, fallback: boolean) =>
  value === undefined || value === '' ? fallback : value === 'true';

export const SITE = {
  /** SITE_URL – izvor (origin) weba, npr. https://radivfil.github.io; base (BASE_PATH) dodaje withBase() */
  url: (import.meta.env.SITE_URL || env.PUBLIC_SITE_URL || 'https://www.zagi.hr').replace(/\/$/, ''),
  /**
   * DEMO_MODE – jedan prekidač za demo objave: noindex na svim stranicama, bez sitemapa,
   * robots.txt „Disallow: /”, napomena u footeru. false = produkcija.
   */
  demo: flag(import.meta.env.DEMO_MODE || env.PUBLIC_NOINDEX, false),
  defaultOgImage: '/uploads/wellness/wellness-relax-zona.jpg',
};

/**
 * WebBooking (WebBookingPro, Sigma Grupa). Postojeća stranica rezervacije hotela
 * ostaje izvor istine; ovaj web je samo usmjerava i šalje datume.
 * Ovo je JEDINO mjesto za podatke WebBookinga: odavde čitaju svi gumbi „Rezerviraj” i booking traka.
 * TODO: potvrditi s hotelom – brief/webbooking.md nije stigao; adresa, hotelId i parametri
 * preuzeti su s postojeće stranice zagi.hr.
 */
export const BOOKING = {
  /** Postojeća stranica rezervacije, otvara se u novoj kartici. Jezik se dodaje kao ?jez=hr|en */
  url: env.PUBLIC_WEBBOOKING_URL || 'https://www.zagi.hr/booknow.php',
  /** Parametar jezika koji očekuje postojeća stranica */
  langParam: 'jez',
  /** Jezici koji se šalju WebBookingu; ostali idu na en. Poljski (pl) potvrđen s WebBookingPro 29. 12. 2026. */
  languages: ['hr', 'en', 'pl'],
  /** WBP_HOTEL_ID – hotelId u WebBookingPro (pročitan s booknow.php) */
  hotelId: env.PUBLIC_WBP_HOTEL_ID || '33419',
  /**
   * WBP_EMBED_ENABLED – jedna zastavica za uključivanje ugrađenog widgeta.
   * true (zadano): gumbi vode na /hr/rezervacija/, /en/booking/ i /pl/rezerwacja/ u istoj kartici.
   * false: gumbi vode na `url` (stari booknow.php) u novoj kartici.
   */
  embedEnabled: flag(env.PUBLIC_WBP_EMBED_ENABLED, true),
  /** Manifest WBP skripte (isti način učitavanja kao na postojećoj booknow.php) */
  embedManifestUrl: 'https://booking.webbookingpro.com/asset-manifest.json',
  embedBaseUrl: 'https://booking.webbookingpro.com/',
  currency: 'EUR',
  /** Oznaka izvora rezervacije radi praćenja */
  source: 'novi-web',
  /** Nazivi parametara koje postojeća booknow.php forma već koristi (format YYYY-MM-DD) */
  params: { checkIn: 'checkin_date', checkOut: 'checkout_date', guests: 'adults', source: 'source' },
};

/** Statični obrasci: action je konfigurabilan. Prazno = demo način. */
export const FORMS = {
  action: env.PUBLIC_FORM_ACTION || '',
  method: 'post' as const,
  /** Naziv skrivenog polja zamke za spam (honeypot) */
  honeypot: 'website_url',
};

/** CMS_ENABLED – priprema za Keystatic (vidi docs/CMS-PLAN.md). */
export const CMS_ENABLED = flag(env.PUBLIC_CMS_ENABLED, false);

/** Chatbot, faza 1: odgovara iz vlastite baze, u pregledniku (vidi src/chatbot/README.md). */
export const CHATBOT = {
  /** CHATBOT_ENABLED – false uklanja gumb, prozor, skriptu i bazu znanja sa stranice */
  enabled: flag(env.PUBLIC_CHATBOT_ENABLED, true),
};

/** Banner pristanka prikazuje se samo kad postoji nešto što ga traži. Chatbot faze 1 nema kolačiće ni vanjske skripte. */
export const CONSENT_REQUIRED: boolean = false;
