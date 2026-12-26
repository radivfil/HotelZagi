/**
 * Što se u panelu smije uređivati (brief/admin.md: Restoran, Smještaj, Wellness, Aktualne ponude, Jelovnik).
 * Sve što ovdje nije navedeno (SEO, cijene, brošure, poveznice, oznake) panel ne može promijeniti.
 *
 * Vrste polja:
 *   text    – prevodi se (hr, en, pl); `lines` = popis, jedna stavka po retku
 *   neutral – ista vrijednost na svim jezicima (datum, status, broj …)
 *   image   – fiksno mjesto za fotografiju: slika je zajednička, opis (alt) se prevodi
 * Uz zahtjeve iz briefa tu je i baza znanja chatbota (master prompt, Z5 e).
 */
import { STATUSES } from '../src/chatbot/knowledge/validate.ts';

export const LANGS = ['hr', 'en', 'pl'];
export const TRANSLATIONS = ['en', 'pl'];

const text = (path, label, opts = {}) => ({ type: 'text', path, label, ...opts });
const long = (path, label, opts = {}) => text(path, label, { long: true, ...opts });
const lines = (path, label, opts = {}) => text(path, label, { lines: true, ...opts });
const neutral = (path, label, input, opts = {}) => ({ type: 'neutral', path, label, input, ...opts });
const image = (path, label, dir) => ({ type: 'image', path, label, dir });
const group = (title, ...fields) => ({ title, fields: fields.flat().filter(Boolean) });
const each = (list, fn) => (list ?? []).flatMap((item, i) => fn(item, i));

const hero = (dir) =>
  group('Vrh stranice', text('hero.eyebrow', 'Mali natpis iznad naslova', { optional: true }), text('hero.title', 'Naslov stranice'), long('hero.lead', 'Uvodna rečenica', { optional: true }), image('hero.image', 'Velika fotografija', dir));

/** Blok tekst + slika; prikazuju se samo dijelovi koje blok već ima. */
const block = (d, path, title, dir) => {
  const b = path.split('.').reduce((o, k) => o[k], d);
  return group(
    title,
    b.eyebrow !== undefined && text(`${path}.eyebrow`, 'Mali natpis', { optional: true }),
    text(`${path}.heading`, 'Naslov'),
    b.paragraphs && lines(`${path}.paragraphs`, 'Odlomci'),
    b.list && lines(`${path}.list`, 'Popis'),
    b.image && image(`${path}.image`, 'Fotografija', dir),
  );
};

const TYPES = { 'svedski-stol': 'Švedski stol', riblji: 'Riblji švedski stol', sezonski: 'Sezonska ponuda', blagdanski: 'Blagdanska ponuda', ostalo: 'Ostalo' };
const STATUS = { aktivno: 'Aktivno', uskoro: 'Uskoro', arhivirano: 'Arhivirano (ne prikazuje se)' };

const restaurant = (d) => [
  hero('restaurant'),
  block(d, 'story', 'Naša priča', 'restaurant'),
  group('Brojke', each(d.facts, (_, i) => [text(`facts.${i}.value`, `Brojka ${i + 1}`), text(`facts.${i}.label`, `Opis brojke ${i + 1}`)])),
  block(d, 'catering', 'Proslave i catering', 'restaurant'),
  block(d, 'wine', 'Vino', 'restaurant'),
  block(d, 'haccp', 'Sigurnost hrane', 'restaurant'),
];

const menu = (d) => [
  group('Istaknuta jela', text('dishes.heading', 'Naslov'), long('dishes.lead', 'Uvod')),
  ...d.dishes.items.map((dish, i) =>
    group(`Jelo ${i + 1}: ${dish.name}`, text(`dishes.items.${i}.name`, 'Naziv jela'), long(`dishes.items.${i}.text`, 'Opis'), image(`dishes.items.${i}.image`, 'Fotografija', 'restaurant')),
  ),
  group('Popis domaćih specijaliteta', lines('specialities', 'Specijaliteti')),
];

const offerHeadings = () => [
  group('Naslovi bloka ponuda', text('offers.eyebrow', 'Mali natpis', { optional: true }), text('offers.heading', 'Naslov'), long('offers.lead', 'Uvod', { optional: true }), text('offers.soonHeading', 'Naslov za nadolazeće ponude'), long('offers.emptyText', 'Poruka kad nema ponuda')),
];

const offer = () => [
  group(
    'Prikaz',
    neutral('status', 'Status', 'select', { options: STATUS }),
    neutral('validFrom', 'Vrijedi od', 'date', { optional: true }),
    neutral('validTo', 'Vrijedi do (nakon toga se sama skriva)', 'date', { optional: true }),
    neutral('type', 'Vrsta', 'select', { options: TYPES }),
    neutral('featured', 'Istaknuta ponuda (veliki blok)', 'checkbox'),
    neutral('order', 'Redoslijed (manji broj je prije)', 'number', { min: 0 }),
  ),
  group(
    'Tekst',
    text('title', 'Naslov'),
    long('summary', 'Kratki opis'),
    lines('details', 'Popis jela ili pojedinosti', { optional: true, keepEmpty: true }),
    text('schedule.days', 'Dani posluživanja (npr. nedjeljom)', { optional: true }),
    text('schedule.time', 'Vrijeme posluživanja (npr. 12:00 – 16:00)', { optional: true }),
  ),
  group('Fotografija', image('image', 'Fotografija ili plakat', 'restaurant')),
];

/** Aktualno: polja po uzoru na panel novosti (naslov, datum objave, sažetak, naslovna fotografija s opisom, kategorija, istaknuto, tekst). */
export const NEWS_CATEGORIES = { novost: 'Novost', ponuda: 'Ponuda', dogadanje: 'Događanje', obavijest: 'Obavijest' };
export const NEWS_STATUS = { aktivno: 'Aktivno (vidljivo, oznaka „Aktivno”)', zavrseno: 'Završeno (vidljivo, oznaka „Završeno”)', skriveno: 'Skriveno (ne prikazuje se)' };

const newsPost = () => [
  group(
    'Prikaz',
    neutral('status', 'Oznaka aktivnosti', 'select', { options: NEWS_STATUS }),
    neutral('date', 'Datum objave (najnovije su prve)', 'date'),
    neutral('category', 'Kategorija', 'select', { options: NEWS_CATEGORIES }),
    neutral('featured', 'Istaknuta objava (velika, na vrhu stranice)', 'checkbox'),
  ),
  group('Tekst', text('title', 'Naslov'), long('summary', 'Sažetak (kratki opis na kartici)'), lines('body', 'Tekst objave (odlomci)', { optional: true, keepEmpty: true })),
  group('Naslovna fotografija', image('image', 'Naslovna fotografija', 'news')),
];

const roomsPage = (d) => [
  hero('rooms'),
  block(d, 'intro', 'Uvod', 'rooms'),
  ...(d.sections ?? []).map((s, i) => block(d, `sections.${i}`, s.heading, 'rooms')),
  group('Poziv na dnu stranice', text('cta.heading', 'Naslov'), long('cta.text', 'Tekst'), text('cta.primary.label', 'Prvi gumb'), text('cta.secondary.label', 'Drugi gumb')),
];

const room = (d) => [
  group(
    'Soba',
    text('name', 'Naziv'),
    long('summary', 'Kratki opis'),
    lines('description', 'Odlomci opisa', { optional: true }),
    text('beds', 'Kreveti (samo potvrđeno)', { optional: true }),
    neutral('maxGuests', 'Najviše gostiju (samo potvrđeno)', 'number', { optional: true, min: 1 }),
    lines('features', 'Sadržaji u sobi'),
    d.includes && lines('includes', 'Ponuda uključuje'),
    neutral('order', 'Redoslijed na stranici', 'number', { min: 0 }),
  ),
  group('Fotografije', image('image', 'Glavna fotografija', 'rooms'), each(d.gallery, (_, i) => image(`gallery.${i}`, `Dodatna fotografija ${i + 1}`, 'rooms'))),
];

const wellness = (d) => [
  hero('wellness'),
  group('Uvod', text('quote', 'Citat'), text('intro.heading', 'Naslov'), lines('intro.paragraphs', 'Odlomci')),
  // Prikaz na stranici (npr. „11 – 22 h”) slaže se sam iz ova dva vremena
  group('Radno vrijeme', each(d.hours, (h, i) => [neutral(`hours.${i}.opens`, `${h.days}: od`, 'time'), neutral(`hours.${i}.closes`, `${h.days}: do`, 'time')])),
  group('Naslovi blokova', text('saunasIntro.heading', 'Saune: naslov'), long('saunasIntro.lead', 'Saune: uvod', { optional: true }), text('relaxIntro.heading', 'Ostali sadržaji: naslov'), long('relaxIntro.lead', 'Ostali sadržaji: uvod', { optional: true })),
  ...d.facilities.map((f, i) =>
    group(f.name, text(`facilities.${i}.name`, 'Naziv'), text(`facilities.${i}.tagline`, 'Slogan', { optional: true }), lines(`facilities.${i}.paragraphs`, 'Odlomci', { optional: true, keepEmpty: true }), image(`facilities.${i}.image`, 'Fotografija', 'wellness')),
  ),
  group('Paketi', text('packages.heading', 'Naslov'), long('packages.text', 'Tekst'), lines('packages.items', 'Popis paketa')),
  d.thermalPackages && group('Paketi s toplicama', text('thermalPackages.heading', 'Naslov'), long('thermalPackages.text', 'Tekst'), lines('thermalPackages.partners', 'Partneri')),
  group('Rezervacija termina', text('booking.heading', 'Naslov'), long('booking.text', 'Tekst')),
].filter(Boolean);

const question = () => [
  group(
    'Podaci',
    neutral('status', 'Status potvrde', 'select', { options: Object.fromEntries(STATUSES.map((s) => [s, s])) }),
    neutral('datum_provjere', 'Datum provjere', 'date', { optional: true }),
    neutral('gumb_rezervacija', 'Uz odgovor prikaži gumb za rezervaciju', 'checkbox'),
  ),
  group(
    'Pitanje i odgovor',
    text('pitanje', 'Pitanje'),
    long('odgovor', 'Odgovor', { optional: true, multiline: true }),
    lines('kljucne_rijeci', 'Ključni izrazi po kojima se pitanje prepoznaje', { optional: true, keepEmpty: true, untracked: true }),
  ),
];

/** Cjeline u izborniku. `file` je putanja unutar src/content; {lang} se zamjenjuje jezikom, * = više unosa. */
export const SECTIONS = [
  { id: 'restoran', title: 'Restoran', sources: [{ id: 'restoran', title: 'Stranica Restoran', file: 'restaurant/{lang}/page.json', spec: restaurant }] },
  {
    id: 'smjestaj',
    title: 'Smještaj',
    sources: [
      { id: 'smjestaj', title: 'Stranica Smještaj', file: 'pages/{lang}/rooms.json', spec: roomsPage },
      { id: 'soba', titlePath: 'name', file: 'rooms/{lang}/*.json', spec: room },
    ],
  },
  { id: 'wellness', title: 'Wellness', sources: [{ id: 'wellness', title: 'Stranica Wellness', file: 'wellness/{lang}/page.json', spec: wellness }] },
  {
    id: 'ponude',
    title: 'Aktualne ponude',
    sources: [
      { id: 'ponuda', titlePath: 'title', file: 'restaurant-offers/{lang}/*.json', spec: offer },
      { id: 'ponude-naslovi', title: 'Naslovi bloka ponuda', file: 'restaurant/{lang}/page.json', spec: offerHeadings },
    ],
  },
  { id: 'aktualno', title: 'Aktualno / Novosti', sources: [{ id: 'objava', titlePath: 'title', file: 'news/{lang}/*.json', spec: newsPost }] },
  { id: 'jelovnik', title: 'Jelovnik', sources: [{ id: 'jelovnik', title: 'Jela i specijaliteti', file: 'restaurant/{lang}/page.json', spec: menu }] },
  // Sva pitanja su u jednoj datoteci, a jezici unutar svake stavke
  { id: 'chatbot', title: 'Chatbot', sources: [{ id: 'pitanje', titlePath: 'pitanje', items: 'src/chatbot/knowledge/baza.json', spec: question }] },
];

const clock12 = (t) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};
const clockHr = (t) => t.replace(/^0/, '').replace(/:00$/, '');

/** Prikaz radnog vremena u obliku koji stranica već koristi na pojedinom jeziku. */
export const formatHours = {
  hr: (a, b) => `${clockHr(a)} – ${clockHr(b)} h`,
  en: (a, b) => `${clock12(a)} – ${clock12(b)}`,
  pl: (a, b) => `${a} – ${b}`,
};
