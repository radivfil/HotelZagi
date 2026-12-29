/**
 * Objave iz Aktualnog za chatbot: lokalna baza u pregledniku i JSON koji Worker dohvaća.
 * Uključuju se samo objave koje nisu skrivene. Cijena u objavi vrijedi samo za tekst te objave.
 */
import { privatniKontakt as ucitajPrivatni } from '../../../scripts/lib/privatni-kontakt.mjs';

export const LANGS = ['hr', 'en', 'pl'];
const CIJENA = /\d\s*(€|eur\b|eura\b|euro\b|kn\b|hrk\b)|€\s*\d|\b(eur|hrk)\s*\d/i;
const TELEFON = /(?:\+|\b0)\d[\d\s./()-]{6,}\d/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const znamenke = (s) => String(s).replace(/\D/g, '').replace(/^00/, '').replace(/^385/, '').replace(/^0/, '');

const tekstObjave = (t) => [t?.title, t?.summary, ...(t?.body ?? [])].filter(Boolean).join('\n');

/** Rečenice (ili cijeli tekst) u kojima stoji cijena – samo one smiju proći zaštitu cijena. */
export function receniceSCijenom(tekst) {
  return String(tekst ?? '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s && CIJENA.test(s));
}

export function cijeneIzObjava(posts) {
  const out = [];
  for (const p of posts ?? []) {
    for (const lang of LANGS) {
      const t = p[lang];
      if (!t) continue;
      for (const s of receniceSCijenom(tekstObjave(t))) if (!out.includes(s)) out.push(s);
    }
  }
  return out;
}

function nesigurna(tekst, kontakti, direktor) {
  if (!tekst) return false;
  const telefoni = new Set((kontakti.telefoni ?? []).map(znamenke));
  const emailovi = new Set((kontakti.emailovi ?? []).map((e) => e.toLowerCase()));
  for (const [n] of tekst.matchAll(TELEFON)) if (!telefoni.has(znamenke(n))) return true;
  for (const [m] of tekst.matchAll(EMAIL)) if (!emailovi.has(m.toLowerCase())) return true;
  if (direktor?.sadrzi(tekst)) return true;
  return false;
}

/**
 * Objave spremne za javni JSON. `unosi` su { slug, data } po jeziku: { hr: [...], en: [...], pl: [...] }.
 * Objava s neslužbenim kontaktom ili osobnim kontaktom direktora izostavlja se.
 */
export function javneObjave(unosi, kontakti, direktor = ucitajPrivatni(process.cwd())) {
  const bySlug = new Map();
  for (const lang of LANGS) {
    for (const { slug, data } of unosi[lang] ?? []) {
      if (!data || data.status === 'skriveno') continue;
      const row = bySlug.get(slug) ?? { slug, status: data.status, date: data.date, category: data.category, featured: !!data.featured };
      row[lang] = { title: data.title, summary: data.summary, body: data.body ?? [] };
      if (lang === 'hr') {
        row.status = data.status;
        row.date = data.date;
        row.category = data.category;
        row.featured = !!data.featured;
      }
      bySlug.set(slug, row);
    }
  }
  return [...bySlug.values()]
    .filter((p) => LANGS.some((l) => p[l]?.title && p[l]?.summary))
    .filter((p) => !LANGS.some((l) => p[l] && nesigurna(tekstObjave(p[l]), kontakti, direktor)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.slug.localeCompare(b.slug));
}

/** Stavke za lokalni chatbot: naslov kao pitanje, datum i sažetak kao odgovor. */
export function zaPreglednik(posts, lang) {
  return (posts ?? [])
    .filter((p) => p[lang]?.title && p[lang]?.summary)
    .map((p) => ({
      id: `news-${p.slug}`,
      q: p[lang].title,
      a: `${p.date}: ${p[lang].summary}`,
      k: [p[lang].title, p.category, 'aktualno', 'novosti', 'obavijest'].filter(Boolean),
    }));
}

/** Provjera JSON-a koji Worker dohvaća. Neispravan ili opasan sadržaj se odbacuje. */
export function procistiNovosti(raw, kontakti, direktor) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.posts)) return null;
  const posts = [];
  for (const p of raw.posts) {
    if (!p || typeof p !== 'object' || typeof p.slug !== 'string' || p.status === 'skriveno') continue;
    const row = { slug: p.slug, status: p.status, date: p.date, category: p.category, featured: !!p.featured };
    let okLang = false;
    let bad = false;
    for (const lang of LANGS) {
      const t = p[lang];
      if (!t || typeof t !== 'object') continue;
      const title = typeof t.title === 'string' ? t.title.trim() : '';
      const summary = typeof t.summary === 'string' ? t.summary.trim() : '';
      const body = Array.isArray(t.body) ? t.body.filter((x) => typeof x === 'string') : [];
      if (!title || !summary) continue;
      if (nesigurna(tekstObjave({ title, summary, body }), kontakti, direktor)) {
        bad = true;
        break;
      }
      row[lang] = { title, summary, body };
      okLang = true;
    }
    if (!bad && okLang) posts.push(row);
  }
  return { posts, cijene: cijeneIzObjava(posts) };
}

/** Blok znanja za model. */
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
