/**
 * Baza znanja: oblik zapisa i provjera. Provjera se pokreće pri svakom buildu i zaustavlja ga
 * ako je u odgovoru cijena ili telefon / e-mail koji nije službeni kontakt hotela.
 * (Učitava je i Node izravno, zato nema uvoza.)
 */
export type Lang = 'hr' | 'en' | 'pl';
export interface Entry {
  id: string;
  kategorija: string;
  /** „Potvrđeno”, „Potvrditi s hotelom” ili „čeka odgovor hotela” */
  status: string;
  izvor: string;
  datum_provjere: string;
  /** Uz odgovor ponudi gumb za WebBooking */
  gumb_rezervacija?: boolean;
  hr: Text;
  en: Text;
  pl: Text;
  /** Jezični pregled prijevoda: „treba pregled” ili „pregledano” */
  pregled: { en: string; pl: string };
}
interface Text {
  pitanje: string;
  odgovor: string;
  kljucne_rijeci: string[];
}

export const WAITING = 'čeka odgovor hotela';
export const STATUSES = ['Potvrđeno', 'Potvrditi s hotelom', WAITING];
/** Stavka s općim odgovorom kad bot ne zna; ne pretražuje se. */
export const FALLBACK_ID = 'q033';
// Jedina potvrđena cijena koju chatbot smije navesti (29. 12. 2026.)
export const BUFFET_PRICES: Record<Lang, string> = {"hr":"Nedjeljni švedski stol košta 28 € po osobi.","en":"The Sunday buffet costs 28 € per person.","pl":"Niedzielny szwedzki stół kosztuje 28 € od osoby."};
const LANGS: Lang[] = ['hr', 'en', 'pl'];

const digits = (s: string) => s.replace(/\D/g, '').replace(/^00/, '').replace(/^385/, '').replace(/^0/, '');

export function validate(entries: Entry[], contacts: { phones: string[]; emails: string[] }): string[] {
  const problems: string[] = [];
  const phones = new Set(contacts.phones.map(digits));
  const ids = new Set<string>();
  for (const e of entries) {
    const report = (msg: string) => problems.push(`${e.id}: ${msg}`);
    if (!/^q\d{3,}$/.test(e.id)) report('oznaka mora biti oblika q001');
    if (ids.has(e.id)) report('oznaka se ponavlja');
    ids.add(e.id);
    if (!STATUSES.includes(e.status)) report(`nepoznat status „${e.status}”`);
    if (e.status === WAITING ? e.hr.odgovor : !e.hr.odgovor) report(`status „${e.status}” ne odgovara ${e.hr.odgovor ? 'upisanom' : 'praznom'} odgovoru`);
    for (const l of LANGS) {
      const t = e[l];
      // Nova stavka smije čekati prijevod; na tom jeziku se tada ne koristi
      if (l === 'hr' && !t.pitanje) report('nema hrvatskog pitanja');
      const all = [t.pitanje, t.odgovor, ...t.kljucne_rijeci].join('\n');
      const priceText = e.id === 'q023' ? all.replaceAll(BUFFET_PRICES[l], '') : all;
      if (/\d\s*(€|eur\b|eura\b|euro\b|kn\b)|€\s*\d/i.test(priceText)) report(`cijena u tekstu (${l})`);
      for (const [n] of all.matchAll(/(?:\+|\b0)\d[\d\s./()-]{6,}\d/g)) if (!phones.has(digits(n))) report(`telefon koji nije službeni kontakt hotela (${l})`);
      for (const [m] of all.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) if (!contacts.emails.includes(m)) report(`e-mail koji nije službeni kontakt hotela (${l})`);
    }
  }
  const fallback = entries.find((e) => e.id === FALLBACK_ID);
  for (const l of LANGS) if (!fallback?.[l].odgovor) problems.push(`${FALLBACK_ID}: opći odgovor je obavezan (${l})`);
  return problems;
}

/** Samo ono što pregledniku treba, bez izvora i statusa. Stavka koja čeka hotel ili prijevod odgovora ima a: null. */
export function forBrowser(entries: Entry[], lang: Lang) {
  return {
    fallback: entries.find((e) => e.id === FALLBACK_ID)![lang].odgovor,
    items: entries
      .filter((e) => e.id !== FALLBACK_ID && e[lang].pitanje)
      .map((e) => ({ id: e.id, q: e[lang].pitanje, a: e.status === WAITING ? null : e[lang].odgovor || null, k: e[lang].kljucne_rijeci, ...(e.gumb_rezervacija && { book: true }) })),
  };
}
