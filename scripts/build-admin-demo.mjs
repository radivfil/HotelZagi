// Demo admin panela za pregled na internetu: dist/admin-demo/ (statično, bez poslužitelja i bez zapisivanja).
// Pokreće se sam nakon `npm run build`, a gradi se samo uz DEMO_MODE=true. Ručno: `npm run build:admin-demo`.
//  - sučelje je kopija admin/ui/ kojoj admin/demo/demo.js zamjenjuje poslužitelj
//  - snapshot.json je snimak sadržaja kroz admin/model.mjs (samo čitanje)
//  - sve su putanje relativne, pa radi uz svaki BASE_PATH
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadEnv } from 'vite';
import { SECTIONS } from '../admin/fields.mjs';
import { createModel } from '../admin/model.mjs';
import { BUFFET_PRICES } from '../src/chatbot/knowledge/validate.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'));
const OUT = path.join(DIST, 'admin-demo');
// Isti izvor varijabli kao astro.config.mjs
const env = { ...loadEnv(process.env.NODE_ENV ?? 'production', ROOT, ''), ...process.env };

if (env.DEMO_MODE === 'true') build();
else console.log('[admin-demo] DEMO_MODE nije true: demo panel se ne gradi.');

function build() {
  const model = createModel(ROOT);
  const today = new Date().toISOString().slice(0, 10);
  const fieldsOf = (entry) => entry.groups.flatMap((g) => g.fields);
  const sources = SECTIONS.flatMap((s) => s.sources);

  /** Arhivirane i istekle ponude te skrivene objave nisu na stranici, pa ne smiju ni u javni snimak. */
  const isPublic = (entry) => {
    const value = (p) => fieldsOf(entry).find((f) => f.path === p)?.value;
    if (entry.id.startsWith('objava/')) return value('status') !== 'skriveno';
    return !entry.id.startsWith('ponuda/') || (value('status') !== 'arhivirano' && !(value('validTo') && value('validTo') < today));
  };
  /** Manja WebP inačica ako postoji, inače original. */
  const imageSrc = (src) => {
    const small = src.replace(/^\/uploads\/(.+)\.\w+$/, '/uploads/_gen/$1-768.webp');
    return `..${existsSync(path.join(ROOT, 'public', small)) ? small : src}`;
  };

  const entries = {};
  const overview = model.overview().map((section) => ({
    id: section.id,
    title: section.title,
    entries: section.entries.flatMap(({ id }) => {
      const entry = model.entry(id);
      if (!isPublic(entry)) return [];
      for (const f of fieldsOf(entry)) if (f.type === 'image' && f.src) f.src = imageSrc(f.src);
      entries[id] = { ...entry, titlePath: sources.find((s) => s.id === id.split('/')[0]).titlePath };
      return [{ id }];
    }),
  }));

  // Prazni unosi za „Nova ponuda” i „Nova objava”: ista polja i početne vrijednosti kao createOffer i createNews u modelu
  const blank = (f) => ({ ...f, values: { hr: '', en: '', pl: '' }, stale: [] });
  const template = (sourceId, section, defaults) => ({
    title: '',
    titlePath: 'title',
    section,
    missing: ['en', 'pl'],
    groups: sources.find((s) => s.id === sourceId).spec({}).map((g) => ({
      ...g,
      fields: g.fields.map((f) => {
        if (f.type === 'text') return blank(f);
        if (f.type === 'image') return { ...f, alt: blank({ type: 'text', path: `${f.path}.alt`, label: `${f.label}: opis slike`, image: f.path, optional: true }) };
        return { ...f, value: defaults[f.path] ?? '' };
      }),
    })),
  });
  const newOffer = template('ponuda', 'ponude', { status: 'arhivirano', type: 'ostalo', featured: false });
  const newNews = template('objava', 'aktualno', { status: 'skriveno', category: 'novost', featured: false });

  const global = JSON.parse(readFileSync(path.join(ROOT, 'src', 'content', 'settings', 'global.json'), 'utf8'));
  const contacts = { phones: Object.values(global.phones), emails: Object.values(global.emails) };
  const snapshot = JSON.stringify({ overview, entries, newOffer, newNews, contacts });
  assertPublic(snapshot, contacts);

  let html = readFileSync(path.join(ROOT, 'admin', 'ui', 'index.html'), 'utf8');
  const replace = (from, to) => {
    if (!html.includes(from)) throw new Error(`[admin-demo] admin/ui/index.html više ne sadrži: ${from}`);
    html = html.replaceAll(from, to);
  };
  if (!html.includes('<meta name="robots" content="noindex, nofollow" />')) throw new Error('[admin-demo] nedostaje noindex');
  replace('<meta charset="utf-8" />', `<meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' blob: data:; base-uri 'none'; form-action 'none'" />`);
  replace('<title>', '<title>DEMO: ');
  replace('"/logo.svg"', '"../logo.svg"');
  replace('"/style.css"', '"style.css"');
  replace('<script type="module" src="/app.js"></script>', '<script type="module" src="demo.js"></script>\n    <script type="module" src="app.js"></script>');
  replace('<body>', `<body>
    <div class="demo" role="region" aria-label="Demo">
      <p>DEMO: promjene se spremaju samo u ovom pregledniku i ne mijenjaju stranicu.</p>
      <button type="button" id="demo-reset">Vrati izvorno stanje</button>
    </div>`);

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const source = (...p) => path.join(ROOT, 'admin', ...p);
  writeFileSync(path.join(OUT, 'index.html'), html);
  writeFileSync(path.join(OUT, 'style.css'), readFileSync(source('ui', 'style.css'), 'utf8') + readFileSync(source('demo', 'demo.css'), 'utf8'));
  copyFileSync(source('ui', 'app.js'), path.join(OUT, 'app.js'));
  copyFileSync(source('demo', 'demo.js'), path.join(OUT, 'demo.js'));
  writeFileSync(path.join(OUT, 'snapshot.json'), snapshot);
  console.log(`[admin-demo] ${path.relative(ROOT, OUT)}: ${Object.keys(entries).length} unosa, ${Math.round(snapshot.length / 1024)} kB`);
}

/** Cijena ili kontakt koji nije službeni zaustavlja build prije nego što išta nastane. */
function assertPublic(text, { phones, emails }) {
  const digits = (s) => s.replace(/\D/g, '').replace(/^00/, '').replace(/^385/, '').replace(/^0/, '');
  const official = new Set(phones.map(digits));
  if (/\d\s*(€|eur\b|eura\b|euro\b|kn\b)|€\s*\d/i.test(Object.values(BUFFET_PRICES).reduce((s, phrase) => s.replaceAll(phrase, ''), text))) throw new Error('[admin-demo] u sadržaju je cijena.');;
  for (const [n] of text.matchAll(/(?:\+|\b0)\d[\d\s./()-]{6,}\d/g)) if (!official.has(digits(n))) throw new Error('[admin-demo] u sadržaju je telefon koji nije službeni kontakt hotela.');
  for (const [m] of text.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) if (!emails.includes(m)) throw new Error('[admin-demo] u sadržaju je e-mail koji nije službeni kontakt hotela.');
}
