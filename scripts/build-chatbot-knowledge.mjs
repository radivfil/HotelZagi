// Znanje za Worker chatbota (chatbot-worker/generated/znanje.json; mapa nije u gitu).
// Izvori: baza pitanja i odgovora (src/chatbot/knowledge/baza.json), javni sadržaj weba (src/content) i službeni kontakti (global.json).
// Build PADA ako u izlazu ostane cijena, telefon ili e-mail koji nije službeni kontakt, ili osobni kontakt direktora.
// Pojedinačni tekst sa stranica koji sadrži cijenu izbacuje se (uz ispis broja izbačenih), a ne ruši build.
// Pokretanje: npm run chatbot:worker:build
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CIJENA, problemi } from '../chatbot-worker/src/zastita.mjs';
import { BUFFET_PRICES } from '../src/chatbot/knowledge/validate.ts';
import { privatniKontakt } from './lib/privatni-kontakt.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'chatbot-worker', 'generated', 'znanje.json');
const CILJ_ZNAKOVA = 40_000;
const WAITING = 'čeka odgovor hotela';
const UNCONFIRMED = 'Potvrditi s hotelom';
const FALLBACK_ID = 'q033'; // opći „ne znam” odgovor; to pravilo ima prompt
const LANGS = ['hr', 'en', 'pl'];
/** Sadržaj stranica samo na hrvatskom: model prevodi, a blok ostaje kratak (pitanja i odgovori su na sva tri jezika). */
const LANGS_STRANICE = ['hr'];
const json = (...p) => JSON.parse(readFileSync(path.join(ROOT, ...p), 'utf8'));

// ---------------------------------------------------------------- službeni podaci
const g = json('src', 'content', 'settings', 'global.json');
const kontakti = {
  telefoni: [
    { oznaka: 'reception', broj: g.phones.reception },
    { oznaka: 'main', broj: g.phones.main },
    { oznaka: 'restaurant', broj: g.phones.restaurant },
  ].filter((t) => t.broj),
  emailovi: [
    { oznaka: 'reception', adresa: g.emails.reception },
    { oznaka: 'info', adresa: g.emails.info },
    { oznaka: 'management', adresa: g.emails.management },
  ].filter((e) => e.adresa),
};
const sluzbeni = { telefoni: Object.values(g.phones), emailovi: Object.values(g.emails) };
const a = g.address;
const f = g.facts;
const sluzbeniBlok = [
  '# Official hotel data',
  `${g.hotelName} (${g.legalName}), ${g.stars}-star hotel, open since ${g.foundedYear}.`,
  `Address: ${a.street}, ${a.postalCode} ${a.city}, ${a.region}, ${a.country}.`,
  `Phones: reception ${g.phones.reception}; hotel ${g.phones.main}; restaurant ${g.phones.restaurant}. E-mail: reception ${g.emails.reception}; general ${g.emails.info}; management ${g.emails.management}.`,
  `Facts: ${f.rooms} rooms, ${f.beds} beds; restaurant seats ${f.restaurantSeats}; conference hall up to ${f.conferenceCapacity} people, small hall up to ${f.smallHallCapacity}; about ${f.distanceZagrebKm} km / ${f.distanceZagrebMin} minutes by car from Zagreb.`,
].join('\n');

// ---------------------------------------------------------------- pitanja i odgovori
const baza = json('src', 'chatbot', 'knowledge', 'baza.json');
const qa = baza.filter((e) => e.id !== FALLBACK_ID && e.status !== WAITING && e.hr?.odgovor?.trim());
const izostavljeno = baza.filter((e) => !qa.includes(e)).map((e) => e.id);
const OZNAKA = { hr: ['P', 'O'], en: ['Q', 'A'], pl: ['P', 'O'] };
const qaBlok = [
  '# Questions and answers prepared with the hotel',
  'Entries marked UNCONFIRMED are tentative: say "according to current information" and ask the guest to confirm with reception.',
  ...qa.map((e) => {
    const glava = `[${e.id}] ${e.kategorija}${e.status === UNCONFIRMED ? ' (UNCONFIRMED)' : ''}${e.gumb_rezervacija ? ' (booking topic)' : ''}`;
    // Pitanje samo na hrvatskom (tema), odgovor na svakom jeziku koji postoji; prijevodi pitanja ne donose nove podatke
    const jezici = LANGS.filter((l) => e[l]?.pitanje?.trim() && e[l]?.odgovor?.trim()).map((l) => `${l === 'hr' ? `HR P: ${e.hr.pitanje.trim()}\n` : ''}${l.toUpperCase()} ${OZNAKA[l][1]}: ${e[l].odgovor.trim()}`);
    return [glava, ...jezici].join('\n');
  }),
].join('\n\n');

// ---------------------------------------------------------------- javni sadržaj weba
/** Ključevi koji nisu vidljiv tekst (slike, poveznice, oznake, SEO), cijene ili mišljenja gostiju (recenzije nisu podatak o hotelu). */
const PRESKOCI = new Set(['seo', 'image', 'images', 'src', 'alt', 'href', 'url', 'icon', 'file', 'ogImage', 'id', 'prices', 'price', 'amount', 'order', 'featured', 'example', 'status', 'type', 'validFrom', 'validTo', 'cta', 'slider', 'mapUrl', 'map', 'embed', 'brochures', 'gallery', 'photos', 'slug', 'draft', 'eyebrow', 'label', 'ariaLabel', 'linkLabel', 'buttonLabel', 'quote', 'guestReviews']);
/** Stranice koje su pravni tekst, galerija ili sama rezervacija: nisu korisne za odgovore. */
const STRANICE_BEZ = new Set(['booking', 'cookies', 'imprint', 'privacy', 'gallery']);
const ZBIRKE = ['pages', 'rooms', 'restaurant', 'restaurant-offers', 'news', 'wellness', 'conference', 'settings'];
const danas = new Date().toISOString().slice(0, 10);
let izbacenoCijena = 0;
const vidjeno = new Set();

function tekstovi(v, out = []) {
  if (typeof v === 'string') {
    const s = v.replace(/\s+/g, ' ').trim();
    // Jedna riječ (oznaka, naziv odjeljka) ne nosi podatak
    if (s.length < 3 || !/\s/.test(s) || /^(\/|https?:|mailto:|tel:|#)/.test(s) || /^\d{4}-\d{2}-\d{2}$/.test(s)) return out;
    if (CIJENA.test(s)) izbacenoCijena++;
    else if (!vidjeno.has(s)) {
      vidjeno.add(s);
      out.push(s);
    }
  } else if (Array.isArray(v)) v.forEach((x) => tekstovi(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!PRESKOCI.has(k)) tekstovi(x, out);
  return out;
}

function objavljeno(zbirka, ime, d) {
  if (zbirka === 'pages' && STRANICE_BEZ.has(ime)) return false;
  if (d.draft === true || d.published === false) return false;
  if (zbirka === 'restaurant-offers') return d.status === 'aktivno' && !d.example && (!d.validTo || d.validTo >= danas) && (!d.validFrom || d.validFrom <= danas);
  // Aktualno: samo objave koje su na stranici; „završeno” je stara obavijest, ne aktualan podatak
  if (zbirka === 'news') return d.status === 'aktivno';
  return true;
}

const stranice = [];
for (const lang of LANGS_STRANICE) {
  for (const zbirka of ZBIRKE) {
    const dir = path.join(ROOT, 'src', 'content', zbirka, lang);
    if (!existsSync(dir)) continue;
    for (const datoteka of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
      const ime = datoteka.replace(/\.json$/, '');
      const d = json('src', 'content', zbirka, lang, datoteka);
      if (!objavljeno(zbirka, ime, d)) continue;
      const t = tekstovi(d);
      if (t.length) stranice.push(`## ${zbirka}/${ime} (${lang})\n${t.join('\n')}`);
    }
  }
}
const straniceBlok = ['# Text published on the hotel website (Croatian; translate facts when answering in another language)', ...stranice].join('\n\n');

// ---------------------------------------------------------------- provjera i zapis
const blok = [sluzbeniBlok, qaBlok, straniceBlok].join('\n\n');
const buffet = baza.find((e) => e.id === 'q023' && e.status === 'Potvrđeno');
const dopusteneCijene = buffet ? LANGS.map((l) => BUFFET_PRICES[l]).filter((s, i) => buffet[LANGS[i]].odgovor.includes(s)) : [];
const znanje = {
  dopusteneCijene,
  generirano: danas,
  kontakti,
  statistika: { pitanja: qa.length, nepotvrdeno: qa.filter((e) => e.status === UNCONFIRMED).length, izostavljeno, stranica: stranice.length, izbacenoCijena, znakova: blok.length },
  blok,
};
const izlaz = JSON.stringify(znanje, null, 1);

const greske = [...new Set(problemi(izlaz, sluzbeni, dopusteneCijene))];
const direktor = privatniKontakt(ROOT);
if (!direktor) console.warn('! brief/podaci-tvrtke.md nije dostupan: osobni kontakt direktora nije provjeren');
else if (direktor.sadrzi(izlaz)) greske.push('osobni kontakt direktora');
if (greske.length) {
  console.error(`✗ Znanje NIJE zapisano: ${greske.join(', ')} u izlazu.`);
  process.exit(1);
}
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, izlaz);
const s = znanje.statistika;
console.log(`✓ ${path.relative(ROOT, OUT)}: ${s.pitanja} pitanja (${s.nepotvrdeno} nepotvrđenih), ${s.stranica} stranica, ${s.znakova} znakova; izostavljeno iz baze: ${izostavljeno.join(', ') || 'ništa'}; izbačeno tekstova s cijenom: ${izbacenoCijena}`);
if (blok.length > CILJ_ZNAKOVA) console.warn(`! Blok znanja ima ${blok.length} znakova (cilj < ${CILJ_ZNAKOVA}).`);
