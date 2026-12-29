/**
 * POST /api/upit – prima upite s obrazaca weba (kontakt, restoran, kongresna dvorana, wellness)
 * i šalje ih e-mailom recepciji preko Resenda (regija EU, Irska).
 * Osobni podaci se ne spremaju i ne bilježe; u zapisnik ide samo { event, status }.
 * Za dnevno ograničenje sprema se samo SHA-256 od IP|dan|sol, nikad sama adresa.
 */
import { memorijskoSpremiste } from './adapters.mjs';

export const PRIMATELJ = 'recepcija@zagi.hr';
export const POSILJATELJ = 'Hotel Zagi – web obrazac <obrazac@zagi.hr>';
export const RESEND_URL = 'https://api.resend.com/emails';
export const OBRASCI = { contact: 'Kontakt', restaurant: 'Restoran', conference: 'Kongresna dvorana', wellness: 'Wellness' };
export const ZADANO_UPIT = { dnevnoPoIp: 60, maxTijelo: 30_000 };
const DAN_MS = 24 * 3600 * 1000;
const GRANICE = { name: 120, email: 254, phone: 40, date: 10, guests: 4, event_type: 120, message: 5000, language: 5, form: 20, honeypot: 200 };
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const TELEFON = /^\+?[\d\s()/-]{6,40}$/;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;

const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Ukloni upravljačke znakove (osim novog retka u poruci) i skrati razmake. */
const ocisti = (v, viseRedaka = false) =>
  String(v ?? '')
    .replace(viseRedaka ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\r/g, '')
    .trim();

/** Provjera polja obrasca. Vraća { greska } ili { podaci }. Honeypot se provjerava posebno. */
export function provjeriUpit(f, honeypot = 'website_url') {
  const p = {};
  for (const k of ['form', 'language', 'name', 'email', 'phone', 'date', 'guests', 'event_type', 'message']) p[k] = ocisti(f[k], k === 'message');
  for (const [k, max] of Object.entries(GRANICE)) if (k !== 'honeypot' && p[k].length > max) return { greska: `polje je predugo: ${k}` };
  if (ocisti(f[honeypot]).length > GRANICE.honeypot) return { greska: 'neispravan zahtjev' };
  if (!Object.hasOwn(OBRASCI, p.form)) return { greska: 'nepoznat obrazac' };
  if (p.language && !['hr', 'en', 'pl'].includes(p.language)) return { greska: 'nepoznat jezik' };
  if (!p.name) return { greska: 'ime je obavezno' };
  if (!EMAIL.test(p.email)) return { greska: 'neispravan e-mail' };
  if (p.phone && !TELEFON.test(p.phone)) return { greska: 'neispravan telefon' };
  if (p.date && !DATUM.test(p.date)) return { greska: 'neispravan datum' };
  if (p.guests && !/^\d{1,4}$/.test(p.guests)) return { greska: 'neispravan broj osoba' };
  if (!p.message) return { greska: 'poruka je obavezna' };
  if (!['yes', 'on', 'true', '1'].includes(String(f.consent ?? '').trim())) return { greska: 'privola je obavezna' };
  return { podaci: p };
}

const JEZICI = { hr: 'hrvatski', en: 'engleski', pl: 'poljski' };

/** Sadržaj e-maila za recepciju: predmet, obični tekst i jednostavan HTML. */
export function sastaviEmail(p) {
  const obrazac = OBRASCI[p.form];
  const redci = [
    ['Obrazac', obrazac],
    ['Jezik stranice', JEZICI[p.language] ?? p.language],
    ['Ime i prezime', p.name],
    ['E-mail', p.email],
    ['Telefon', p.phone],
    ['Datum', p.date],
    ['Broj osoba', p.guests],
    ['Vrsta događaja', p.event_type],
  ].filter(([, v]) => v);
  const text = [...redci.map(([k, v]) => `${k}: ${v}`), '', 'Poruka:', p.message, '', 'Gost je dao privolu za obradu podataka radi odgovora na upit.', 'Za odgovor gostu samo odgovorite na ovaj e-mail.'].join('\n');
  const html = `<!doctype html><html lang="hr"><body style="font-family:Arial,sans-serif;font-size:15px;color:#222">
<h2 style="margin:0 0 12px">Novi upit s weba: ${esc(obrazac)}</h2>
<table cellpadding="4" style="border-collapse:collapse">${redci.map(([k, v]) => `<tr><td style="color:#666;vertical-align:top"><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</table>
<p style="margin:12px 0 4px"><b>Poruka:</b></p>
<p style="white-space:pre-wrap;margin:0">${esc(p.message)}</p>
<p style="color:#666;font-size:13px;margin-top:16px">Gost je dao privolu za obradu podataka radi odgovora na upit. Za odgovor gostu samo odgovorite na ovaj e-mail.</p>
</body></html>`;
  return { subject: `${obrazac} – ${p.name}`, text, html };
}

/**
 * @param {{ izvori: string[], sol: string, kljuc?: string, honeypot?: string, spremiste?: object, fetchImpl?: typeof fetch, zapis?: Function, sada?: () => Date, opcije?: object }} cfg
 */
export function createUpit({ izvori, sol, kljuc, honeypot = 'website_url', spremiste = memorijskoSpremiste(), fetchImpl = (...a) => fetch(...a), zapis = (z) => console.log(JSON.stringify(z)), sada = () => new Date(), opcije = {} }) {
  const o = { ...ZADANO_UPIT, ...opcije };
  const dopusteni = new Set(izvori.map((s) => s.trim()).filter(Boolean));
  const cors = (origin) =>
    origin && dopusteni.has(origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
      : { Vary: 'Origin' };
  const json = (status, tijelo, h) => new Response(JSON.stringify(tijelo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });

  async function obradi(request, h) {
    const vrsta = request.headers.get('content-type') ?? '';
    if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(vrsta)) return json(415, { ok: false, error: 'ocekivan_obrazac' }, h);
    const duljina = Number(request.headers.get('content-length') ?? 0);
    if (duljina > o.maxTijelo) return json(413, { ok: false, error: 'prevelik' }, h);
    let fd;
    try {
      fd = await request.formData();
    } catch {
      return json(400, { ok: false, error: 'neispravan_zahtjev' }, h);
    }
    const f = {};
    for (const [k, v] of fd.entries()) if (typeof v === 'string') f[k] = v;

    // Zamka za spam: bot je ispunio skriveno polje. Zahtjev se odbija i ništa se ne šalje.
    if (ocisti(f[honeypot])) {
      zapis({ event: 'upit', status: 'honeypot' });
      return json(400, { ok: false, error: 'odbijeno' }, h);
    }

    const sad = sada();
    const ip = request.headers.get('CF-Connecting-IP') ?? 'nepoznato';
    const dan = `upit:${await sha256(`${ip}|${sad.toISOString().slice(0, 10)}|${sol}`)}`;
    if (spremiste.dodaj(dan, 1, DAN_MS + 3600_000) > o.dnevnoPoIp) {
      zapis({ event: 'upit', status: 'ograniceno' });
      return json(429, { ok: false, error: 'previse_upita' }, h);
    }

    const r = provjeriUpit(f, honeypot);
    if (r.greska) return json(400, { ok: false, error: 'neispravni_podaci' }, h);
    if (!kljuc) {
      zapis({ event: 'upit', status: 'nema_kljuca' });
      return json(503, { ok: false, error: 'slanje_nije_dostupno' }, h);
    }

    const mail = sastaviEmail(r.podaci);
    let odgovor;
    try {
      odgovor = await fetchImpl(RESEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${kljuc}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: POSILJATELJ, to: [PRIMATELJ], reply_to: r.podaci.email, subject: mail.subject, text: mail.text, html: mail.html }),
      });
    } catch {
      zapis({ event: 'upit', status: 'resend_nedostupan' });
      return json(502, { ok: false, error: 'slanje_nije_uspjelo' }, h);
    }
    if (!odgovor.ok) {
      let naziv = null;
      try {
        naziv = (await odgovor.json())?.name ?? null;
      } catch {}
      zapis({ event: 'upit', status: 'resend_greska', resend_status: odgovor.status, resend_name: typeof naziv === 'string' ? naziv.slice(0, 60) : null });
      return json(502, { ok: false, error: 'slanje_nije_uspjelo' }, h);
    }
    zapis({ event: 'upit', status: 'poslano', obrazac: r.podaci.form });
    return json(200, { ok: true }, h);
  }

  return {
    async fetch(request) {
      const origin = request.headers.get('Origin');
      const h = cors(origin);
      const dopusten = !!origin && dopusteni.has(origin);
      if (request.method === 'OPTIONS') return dopusten ? new Response(null, { status: 204, headers: h }) : json(403, { ok: false, error: 'izvor_nije_dopusten' }, h);
      if (request.method !== 'POST') return json(405, { ok: false, error: 'metoda_nije_dopustena' }, { ...h, Allow: 'POST, OPTIONS' });
      if (!dopusten) return json(403, { ok: false, error: 'izvor_nije_dopusten' }, h);
      return obradi(request, h);
    },
  };
}
