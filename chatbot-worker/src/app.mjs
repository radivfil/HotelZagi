/**
 * HTTP dio Workera: POST /api/chat, GET /api/health i OPTIONS (CORS).
 * Sadržaj razgovora se ne sprema i ne bilježi; u zapisnik ide samo { event, stop_reason, output_tokens }.
 */
import { jezik, poruka, sastaviPrompt } from './prompt.mjs';
import { problemi } from './zastita.mjs';

export const ZADANO = {
  maxPoruka: 40,
  maxKorisnik: 300, // jednako maxlength polja u prozorčiću
  maxAsistent: 1200,
  maxPitanja: 15, // po razgovoru
  dnevnoPoIp: 60, // meko ograničenje po izolatu
  mjesecnoEur: 20,
  usdZaEur: 1,
  prag: 0.95,
  maxIzlaz: 800, // uključuje i modelovo razmišljanje; manje skraćuje odgovore
  maxTijelo: 100_000,
};
export const ZADANI_MODEL = 'claude-haiku-5-5';
/** USD za milijun tokena. Stvaran model bez cijene ovdje se ne pokreće (vidi createApp). */
export const CIJENE = {
  'claude-haiku-5-5': { ulaz: 0.1, izlaz: 0.5, cacheCitanje: 0.01, cacheZapis: 0.125 },
};
export const OZNAKA_REZERVACIJE = '[[REZERVACIJA]]';
/** Bilo koja oznaka [[…]] u odgovoru modela (slova, znamenke, razmaci, _ i -). */
const OZNAKA = /\[\[[\p{L}\p{N} _-]*\]\]/giu;
const REZERVACIJA = /rezerv|rezerw|reserv|book|buch/i;
const DAN_MS = 24 * 3600 * 1000;

const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Cijena poziva u USD (cijene su USD za milijun tokena). */
export const trosakUsd = (r, c) => ((r.ulazniTokeni ?? 0) * c.ulaz + (r.izlazniTokeni ?? 0) * c.izlaz + (r.cacheCitanjeTokeni ?? 0) * c.cacheCitanje + (r.cacheZapisTokeni ?? 0) * c.cacheZapis) / 1e6;

/** Provjera tijela zahtjeva; vraća poruku greške ili null. */
export function provjeriZahtjev(t, o = ZADANO) {
  if (!t || typeof t !== 'object') return 'tijelo mora biti JSON objekt';
  if (!['hr', 'en', 'pl'].includes(t.lang)) return 'lang mora biti hr, en ili pl';
  const m = t.messages;
  if (!Array.isArray(m) || m.length === 0) return 'messages mora biti neprazan niz';
  if (m.length > o.maxPoruka) return `najviše ${o.maxPoruka} poruka`;
  for (const p of m) {
    if (!p || (p.role !== 'user' && p.role !== 'assistant')) return 'role mora biti user ili assistant';
    if (typeof p.text !== 'string' || !p.text.trim()) return 'text mora biti neprazan niz znakova';
    if (p.text.length > (p.role === 'user' ? o.maxKorisnik : o.maxAsistent)) return `poruka je preduga (${p.role})`;
  }
  if (m.at(-1).role !== 'user') return 'zadnja poruka mora biti od korisnika';
  return null;
}

/**
 * @param {{
 *   model: object, znanje: object, predlozak: string, cijene?: { ulaz: number, izlaz: number, cacheCitanje: number, cacheZapis: number },
 *   izvori: string[], sol: string, spremiste: { get: Function, set: Function, dodaj: Function },
 *   sada?: () => Date, zapis?: (o: object) => void, ogranicenja?: Partial<typeof ZADANO>,
 *   dohvatiNovosti?: () => Promise<{ blok: string, cijene: string[] } | null>
 * }} o
 */
export function createApp({ model, znanje, predlozak, cijene, izvori, sol, spremiste, sada = () => new Date(), zapis = (o) => console.log(JSON.stringify(o)), ogranicenja = {}, dohvatiNovosti } = {}) {
  const o = { ...ZADANO, ...ogranicenja };
  const cijeneIspravne = cijene && ['ulaz', 'izlaz', 'cacheCitanje', 'cacheZapis'].every((k) => Number.isFinite(cijene[k]) && cijene[k] >= 0);
  // Stvaran model bez cijena ne smije raditi: mjesečni limit troška tada ne bi ništa značio
  if (model.stvaran && !cijeneIspravne) throw new Error(`Nema cijena za model ${model.naziv}; Worker se ne pokreće.`);
  if (!znanje?.blok || !znanje?.kontakti?.telefoni?.length || !znanje?.kontakti?.emailovi?.length) throw new Error('Znanje nije izgrađeno (npm run chatbot:worker:build).');
  const dopusteni = new Set(izvori.map((s) => s.trim()).filter(Boolean));
  const sluzbeni = { telefoni: znanje.kontakti.telefoni.map((t) => t.broj), emailovi: znanje.kontakti.emailovi.map((e) => e.adresa) };

  function cors(origin) {
    if (!origin || !dopusteni.has(origin)) return { Vary: 'Origin' };
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
  }
  const json = (status, tijelo, zaglavlja) => new Response(JSON.stringify(tijelo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...zaglavlja } });

  async function chat(request, h) {
    if (model.offline) return json(200, { offline: true }, h);
    const sirovo = await request.text();
    if (sirovo.length > o.maxTijelo) return json(400, { error: 'zahtjev je prevelik' }, h);
    let tijelo;
    try {
      tijelo = JSON.parse(sirovo);
    } catch {
      return json(400, { error: 'neispravan JSON' }, h);
    }
    const greska = provjeriZahtjev(tijelo, o);
    if (greska) return json(400, { error: greska }, h);
    const lang = jezik(tijelo.lang);
    const kontakti = znanje.kontakti;
    const pitanja = tijelo.messages.filter((p) => p.role === 'user').length;
    if (pitanja > o.maxPitanja) return json(200, { limited: 'conversation', answer: poruka('conversation', lang, kontakti), remaining: 0 }, h);

    const sad = sada();
    const mjesec = `mjesec:${sad.toISOString().slice(0, 7)}`;
    if ((spremiste.get(mjesec) ?? 0) >= o.mjesecnoEur * o.prag) return json(200, { limited: 'monthly', answer: poruka('monthly', lang, kontakti) }, h);
    const ip = request.headers.get('CF-Connecting-IP') ?? 'nepoznato';
    const dan = `dan:${await sha256(`${ip}|${sad.toISOString().slice(0, 10)}|${sol}`)}`;
    if (spremiste.dodaj(dan, 1, DAN_MS + 3600_000) > o.dnevnoPoIp) return json(200, { limited: 'daily', answer: poruka('daily', lang, kontakti) }, h);

    const poruke = tijelo.messages.map((p) => ({ role: p.role, content: p.text.trim() }));
    while (poruke[0]?.role === 'assistant') poruke.shift(); // razgovor modelu počinje pitanjem gosta
    // Objave iz Aktualnog: dohvat sa stranice; ako ne uspije, ostaje ugrađeno znanje
    let znanjeZahtjeva = znanje;
    let dopustene = znanje.dopusteneCijene ?? [];
    if (dohvatiNovosti) {
      try {
        const novosti = await dohvatiNovosti();
        if (novosti?.blok) {
          znanjeZahtjeva = { ...znanje, blok: `${znanje.blok}\n\n${novosti.blok}` };
          dopustene = [...dopustene, ...(novosti.cijene ?? [])];
        }
      } catch {
        /* ugrađeno znanje ostaje */
      }
    }
    let r;
    try {
      r = await model.odgovori({ sustav: sastaviPrompt(predlozak, { znanje: znanjeZahtjeva, lang, danas: sad.toISOString().slice(0, 10) }), poruke, maxIzlaz: o.maxIzlaz });
    } catch {
      zapis({ event: 'model', stop_reason: 'error', output_tokens: 0 });
      return json(503, { error: 'model', answer: poruka('model', lang, kontakti) }, h);
    }
    zapis({ event: 'model', stop_reason: r.razlogZavrsetka ?? null, output_tokens: r.izlazniTokeni ?? 0 });
    if (cijeneIspravne) spremiste.dodaj(mjesec, trosakUsd(r, cijene) * o.usdZaEur, 32 * DAN_MS);

    // Model zna prevesti oznaku ([[REZERWACJA]], [[BOOKING]] …): svaka [[…]] se uklanja, a rezervacijska uključuje gumb
    let book = false;
    let answer = String(r.tekst ?? '')
      .replace(OZNAKA, (oznaka) => {
        if (REZERVACIJA.test(oznaka)) book = true;
        return '';
      })
      .replace(/\[\[|\]\]/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
    // Prazan odgovor ili cijena / neslužbeni kontakt u odgovoru: gost dobiva samo službene kontakte
    if (!answer || problemi(answer, sluzbeni, dopustene).length) answer = poruka('nepoznato', lang, kontakti);
    return json(200, { answer, book, remaining: Math.max(0, o.maxPitanja - pitanja) }, h);
  }

  return {
    async fetch(request) {
      const url = new URL(request.url);
      const origin = request.headers.get('Origin');
      const h = cors(origin);
      const dopusten = !!origin && dopusteni.has(origin);
      if (url.pathname === '/api/health') {
        return request.method === 'GET' ? json(200, { ok: true }, h) : json(405, { error: 'metoda nije dopuštena' }, { ...h, Allow: 'GET' });
      }
      if (url.pathname !== '/api/chat') return json(404, { error: 'nije pronađeno' }, h);
      if (request.method === 'OPTIONS') return dopusten ? new Response(null, { status: 204, headers: h }) : json(403, { error: 'izvor nije dopušten' }, { Vary: 'Origin' });
      if (request.method !== 'POST') return json(405, { error: 'metoda nije dopuštena' }, { ...h, Allow: 'POST, OPTIONS' });
      if (!dopusten) return json(403, { error: 'izvor nije dopušten' }, { Vary: 'Origin' });
      return chat(request, h);
    },
  };
}
