/**
 * Objave iz Aktualnog: Worker ih dohvaća sa stranice pri zahtjevu i sprema oko 5 minuta.
 * Ako dohvat ne uspije, ostaje ugrađeno znanje.
 */
import { CIJENA, EMAIL, TELEFON, znamenke } from './zastita.mjs';

export const ZADANI_ISHODISTE = 'https://hotel-zagi-web.pages.dev';
export const PREDMEMORIJ_MS = 5 * 60 * 1000;
const LANGS = ['hr', 'en', 'pl'];
const MAX_ZNAKOVA = 200_000;

const tekstObjave = (t) => [t?.title, t?.summary, ...(t?.body ?? [])].filter(Boolean).join('\n');

export function receniceSCijenom(tekst) {
  return String(tekst ?? '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s && CIJENA.test(s));
}

function nesigurna(tekst, kontakti) {
  if (!tekst) return false;
  const telefoni = new Set((kontakti.telefoni ?? []).map(znamenke));
  const emailovi = new Set((kontakti.emailovi ?? []).map((e) => e.toLowerCase()));
  for (const [n] of tekst.matchAll(TELEFON)) if (!telefoni.has(znamenke(n))) return true;
  for (const [m] of tekst.matchAll(EMAIL)) if (!emailovi.has(m.toLowerCase())) return true;
  return false;
}

export function procistiNovosti(raw, kontakti) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.posts)) return null;
  const posts = [];
  for (const p of raw.posts) {
    if (!p || typeof p !== 'object' || typeof p.slug !== 'string' || p.status === 'skriveno') continue;
    const row = { slug: String(p.slug).slice(0, 80), status: p.status, date: p.date, category: p.category, featured: !!p.featured };
    let okLang = false;
    let bad = false;
    for (const lang of LANGS) {
      const t = p[lang];
      if (!t || typeof t !== 'object') continue;
      const title = typeof t.title === 'string' ? t.title.trim() : '';
      const summary = typeof t.summary === 'string' ? t.summary.trim() : '';
      const body = Array.isArray(t.body) ? t.body.filter((x) => typeof x === 'string').map((x) => x.slice(0, 4000)) : [];
      if (!title || !summary) continue;
      if (nesigurna(tekstObjave({ title, summary, body }), kontakti)) {
        bad = true;
        break;
      }
      row[lang] = { title: title.slice(0, 120), summary: summary.slice(0, 300), body };
      okLang = true;
    }
    if (!bad && okLang) posts.push(row);
  }
  const cijene = [];
  for (const p of posts) {
    for (const lang of LANGS) {
      if (!p[lang]) continue;
      for (const s of receniceSCijenom(tekstObjave(p[lang]))) if (!cijene.includes(s)) cijene.push(s);
    }
  }
  return { posts, cijene };
}

export function blokNovosti(posts) {
  if (!posts?.length) return '';
  const lines = [
    '# Published news from the hotel website (Aktualno)',
    'Use a news item only for facts written in that item. A price that appears in a news item may be repeated only when answering about that same news item, and only in the wording of that item. Do not treat a news price as a general hotel price.',
  ];
  for (const p of posts) {
    lines.push(`## ${p.slug} (${p.date}, ${p.status}, ${p.category}${p.featured ? ', featured' : ''})`);
    for (const lang of LANGS) {
      const t = p[lang];
      if (!t) continue;
      lines.push(`${lang.toUpperCase()} title: ${t.title}`);
      lines.push(`${lang.toUpperCase()} summary: ${t.summary}`);
      if (t.body?.length) lines.push(`${lang.toUpperCase()} text: ${t.body.join(' ')}`);
    }
  }
  return lines.join('\n');
}

export function createNovostiDohvat({ ishodiste = ZADANI_ISHODISTE, dohvati = fetch, sada = () => Date.now(), kontakti, rokMs = 4000 } = {}) {
  const origin = String(ishodiste || ZADANI_ISHODISTE).replace(/\/+$/, '');
  let cache = { at: 0, data: null };

  return async function dohvatiNovosti() {
    const now = sada();
    if (cache.data && now - cache.at < PREDMEMORIJ_MS) return cache.data;
    try {
      const res = await dohvati(`${origin}/chatbot/novosti.json`, { signal: AbortSignal.timeout(rokMs) });
      if (!res.ok) return cache.data;
      const text = await res.text();
      if (text.length > MAX_ZNAKOVA) return cache.data;
      const parsed = procistiNovosti(JSON.parse(text), kontakti);
      if (!parsed) return cache.data;
      const data = { blok: blokNovosti(parsed.posts), cijene: parsed.cijene, posts: parsed.posts };
      cache = { at: now, data };
      return data;
    } catch {
      return cache.data;
    }
  };
}
