// SEO provjera izgrađenih stranica u dist/ (demo i produkcija; način se prepoznaje iz robots.txt):
//  - jedinstven <title> i meta opis po stranici i jeziku, razumne duljine
//  - jedan h1, bez preskakanja razina naslova
//  - canonical, uzajaman hreflang + x-default, Open Graph i Twitter kartice sa stvarnom slikom
//  - svaka slika ima alt, a ista slika ima opis na svakom jeziku
//  - JSON-LD je ispravan i sadrži samo podatke potvrđene u brief/
//  - demo: noindex, nofollow svugdje i bez sitemapa; produkcija: sitemap sa svim stranicama osim rezervacije
// Pokretanje: nakon `npm run build` → `npm run test:seo` (ne treba poslužitelj).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const LANGS = ['hr', 'en', 'pl'];
const images = JSON.parse(readFileSync(path.join(ROOT, 'src', 'data', 'images.json'), 'utf8'));
const read = (p) => readFileSync(path.join(DIST, p), 'utf8');
let failed = 0;
const ok = (problems, msg) => {
  if (problems.length) failed++;
  console.log(`${problems.length ? '✗' : '✓'} ${msg}${problems.length ? `\n    ${problems.slice(0, 8).join('\n    ')}` : ''}`);
};

const decode = (s) => s.replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_, h, d) => String.fromCodePoint(h ? parseInt(h, 16) : Number(d))).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/\s([\w:-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], decode(m[2] ?? '')]));
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map((m) => attrs(m[0]));

// Demo panela (admin-demo/) i Sveltia (/admin/) nisu stranice weba; njihov noindex provjeravaju test:admin-demo i test:sveltia
const files = readdirSync(DIST, { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => f.endsWith('.html') && f !== 'index.html' && !f.startsWith('admin-demo/') && !f.startsWith('admin/'));
const pages = files.map((file) => {
  const html = read(file);
  const metas = tags(html, 'meta');
  const links = tags(html, 'link');
  return {
    file,
    html,
    lang: file.split('/')[0],
    title: decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ''),
    meta: (key) => metas.find((m) => m.name === key || m.property === key)?.content,
    canonical: links.filter((l) => l.rel === 'canonical').map((l) => l.href),
    alternates: Object.fromEntries(links.filter((l) => l.rel === 'alternate' && l.hreflang).map((l) => [l.hreflang, l.href])),
    jsonLd: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]),
    // Prozor chatbota nije dio sadržaja stranice
    headings: [...html.replace(/<dialog\b[\s\S]*?<\/dialog>/g, '').matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1])),
  };
});
const site = pages.filter((p) => LANGS.includes(p.lang));
const robots = read('robots.txt');
const demo = /^Disallow: \/$/m.test(robots);
console.log(`dist/: ${site.length} stranica + 404, način: ${demo ? 'demo' : 'produkcija'}`);
ok(site.length && LANGS.every((l) => site.filter((p) => p.lang === l).length === site.length / LANGS.length) ? [] : ['različit broj'], 'svaki jezik ima jednak broj stranica');

// ---------------------------------------------------------------- naslovi i opisi
const duplicates = (get) => pages.filter((p, i) => pages.findIndex((q) => get(q) === get(p)) !== i).map((p) => `${p.file}: ${get(p)}`);
ok(duplicates((p) => p.title), 'title je jedinstven na svakoj stranici i jeziku');
ok(duplicates((p) => p.meta('description')), 'meta opis je jedinstven na svakoj stranici i jeziku');
ok(site.filter((p) => p.title.length < 15 || p.title.length > 65 || p.meta('description').length < 70 || p.meta('description').length > 160).map((p) => `${p.file}: ${p.title.length}/${p.meta('description').length}`), 'duljine: title 15–65, opis 70–160 znakova');
ok(pages.filter((p) => p.headings.filter((h) => h === 1).length !== 1).map((p) => p.file), 'točno jedan h1 po stranici');
ok(pages.flatMap((p) => p.headings.flatMap((h, i) => (i && h > p.headings[i - 1] + 1 ? [`${p.file}: h${p.headings[i - 1]} → h${h}`] : []))).concat(pages.filter((p) => p.headings[0] !== 1).map((p) => `${p.file}: prvi naslov je h${p.headings[0]}`)), 'h1 je prvi naslov i razine se ne preskaču');

// ---------------------------------------------------------------- canonical i hreflang
const home = site.find((p) => p.file === 'hr/index.html').canonical[0];
const origin = home.replace(/hr\/$/, '');
const urlOf = (p) => origin + p.file.replace(/index\.html$/, '');
const byUrl = new Map(site.map((p) => [urlOf(p), p]));
ok(site.filter((p) => p.canonical.length !== 1 || p.canonical[0] !== urlOf(p)).map((p) => `${p.file}: ${p.canonical}`), `canonical vodi na samu stranicu (${origin})`);
ok(site.flatMap((p) => {
  const a = p.alternates;
  if (Object.keys(a).sort().join() !== 'en,hr,pl,x-default') return [`${p.file}: ${Object.keys(a)}`];
  if (a[p.lang] !== urlOf(p) || a['x-default'] !== a.hr) return [`${p.file}: pogrešna vlastita ili x-default adresa`];
  return LANGS.filter((l) => byUrl.get(a[l])?.alternates[p.lang] !== urlOf(p)).map((l) => `${p.file}: ${l} ne uzvraća`);
}), 'hreflang: hr, en, pl i x-default, uzajamno');
ok([...byUrl.keys()].filter((u) => !/^[a-z0-9/-]*$/.test(u.slice(origin.length))), 'čisti URL-ovi: mala slova, bez dijakritike i parametara');

// ---------------------------------------------------------------- kartice za dijeljenje
ok(pages.flatMap((p) => {
  const img = p.meta('og:image') ?? '';
  const src = `/${img.slice(origin.length)}`;
  const info = images[src];
  const out = [];
  if (!img.startsWith(origin) || !existsSync(path.join(DIST, src))) out.push('slika ne postoji');
  if (!/\.(jpg|png)$/.test(img)) out.push('slika nije JPG ili PNG');
  if (!info || info.width < 1200 || Number(p.meta('og:image:width')) !== info.width || Number(p.meta('og:image:height')) !== info.height) out.push('dimenzije slike');
  if (p.meta('og:title') !== p.title || p.meta('twitter:title') !== p.title || p.meta('og:description') !== p.meta('description')) out.push('naslov ili opis');
  if (p.meta('twitter:card') !== 'summary_large_image' || p.meta('twitter:image') !== img || !p.meta('twitter:image:alt')) out.push('Twitter kartica');
  if (LANGS.includes(p.lang) && (p.meta('og:url') !== urlOf(p) || p.meta('og:locale')?.slice(0, 2) !== p.lang || p.meta('og:image:alt') === 'Hotel Zagi')) out.push('adresa, jezik ili opis slike');
  return out.map((o) => `${p.file}: ${o}`);
}), 'Open Graph i Twitter: postojeća JPG slika od barem 1200 px s opisom na jeziku stranice');

// ---------------------------------------------------------------- slike
const imgs = pages.flatMap((p) => tags(p.html, 'img').map((i) => ({ ...i, page: p, key: i.src || i['data-src'] || '' })));
ok(imgs.filter((i) => !('alt' in i) || (!i.alt && i.key.includes('/uploads/'))).map((i) => `${i.page.file}: ${i.key}`), `svih ${imgs.filter((i) => i.key.includes('/uploads/')).length} prikaza fotografija ima alt`);
const alts = new Map();
for (const i of imgs.filter((x) => x.alt && LANGS.includes(x.page.lang))) {
  const entry = alts.get(i.key) ?? alts.set(i.key, {}).get(i.key);
  (entry[i.page.lang] ??= new Set()).add(i.alt);
}
ok([...alts].flatMap(([src, e]) => (LANGS.some((l) => !e[l]) ? [`${src}: nema na svim jezicima`] : [...e.hr].some((a) => e.en.has(a) || e.pl.has(a)) ? [`${src}: isti tekst na više jezika`] : [])), `${alts.size} fotografija ima zaseban opis na hr, en i pl`);

// ---------------------------------------------------------------- JSON-LD
// Potvrđeno u brief/podaci-tvrtke.md i brief/chatbot.xlsx („Potvrđeno”); popis TODO-a je u src/lib/schema.ts
const ALLOWED = {
  Hotel: ['name', 'legalName', 'taxID', 'url', 'logo', 'image', 'telephone', 'email', 'contactPoint', 'address', 'hasMap', 'amenityFeature', 'checkinTime', 'checkoutTime'],
  Restaurant: ['name', 'description', 'url', 'image', 'telephone', 'address', 'servesCuisine', 'acceptsReservations', 'containedInPlace', 'openingHoursSpecification'],
  DaySpa: ['name', 'description', 'url', 'image', 'telephone', 'email', 'address', 'openingHoursSpecification', 'containedInPlace'],
  EventVenue: ['name', 'url', 'image', 'address', 'containedInPlace'],
  WebSite: ['name', 'url', 'inLanguage', 'publisher'],
  BreadcrumbList: ['itemListElement'],
};
const COMPANY = { telephone: ['+38549284666'], email: ['info@zagi.hr', 'recepcija@zagi.hr'], taxID: ['90507583878'] };
const found = {};
ok(pages.flatMap((p) => p.jsonLd.flatMap((raw) => {
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    return [`${p.file}: neispravan JSON`];
  }
  (found[d['@type']] ??= []).push(p.lang);
  const out = Object.keys(d).filter((k) => !k.startsWith('@') && !ALLOWED[d['@type']]?.includes(k)).map((k) => `nepotvrđeno polje ${d['@type']}.${k}`);
  for (const [k, values] of Object.entries(COMPANY)) if (d[k] && !values.includes(d[k])) out.push(`${k}: ${d[k]}`);
  // Potvrđeno 29. 12. 2026.
  if (d['@type'] === 'Hotel' && (d.checkinTime !== '14:00' || d.checkoutTime !== '10:00')) out.push('Hotel: netočno vrijeme prijave ili odjave');
  if (d['@type'] === 'Restaurant') {
    const hours = (d.openingHoursSpecification ?? []).flatMap((h) => (h.dayOfWeek ?? []).map((day) => day.split('/').pop() + ':' + h.opens + '-' + h.closes));
    const expected = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => day + ':07:00-' + (day === 'Friday' || day === 'Saturday' ? '23:00' : '22:00'));
    if (JSON.stringify([...hours].sort()) !== JSON.stringify([...expected].sort())) out.push('Restaurant: netočno radno vrijeme');
  }
  // Kontakti: hotel, restoran i recepcija (Filip, 26. 12. 2026.) te tri službene adrese
  const CONTACTS = { telephone: ['+38549284666', '+385992283919', '+385992348086'], email: ['info@zagi.hr', 'recepcija@zagi.hr', 'uprava@zagi.hr'] };
  if (d.contactPoint) {
    const points = d.contactPoint.map((c) => `${c.contactType}:${c.telephone ?? ''}:${c.email ?? ''}`).join();
    if (points !== 'hotel:+38549284666:info@zagi.hr,restaurant:+385992283919:,reception:+385992348086:recepcija@zagi.hr,management::uprava@zagi.hr') out.push(`contactPoint: ${points}`);
    for (const c of d.contactPoint) for (const [k, values] of Object.entries(CONTACTS)) if (c[k] && !values.includes(c[k])) out.push(`contactPoint.${k}: ${c[k]}`);
  }
  if (d.address && JSON.stringify(d.address) !== JSON.stringify({ '@type': 'PostalAddress', streetAddress: 'Milana Prpića 46', postalCode: '49243', addressLocality: 'Oroslavje', addressCountry: 'HR' })) out.push('adresa');
  for (const url of [d.url, d.logo, d.image].flat().filter(Boolean)) if (!url.startsWith(origin)) out.push(`adresa izvan stranice: ${url}`);
  return out.map((o) => `${p.file}: ${o}`);
})), 'JSON-LD: ispravan, samo potvrđeni podaci');
ok(['Hotel', 'Restaurant'].filter((t) => found[t]?.sort().join() !== 'en,hr,pl'), 'JSON-LD: Hotel i Restaurant postoje na sva tri jezika');

// ---------------------------------------------------------------- indeksiranje
const noindex = (p) => p.meta('robots') === 'noindex, nofollow';
const booking = new Set(['hr/rezervacija/index.html', 'en/booking/index.html', 'pl/rezerwacja/index.html']);
ok(pages.filter((p) => noindex(p) !== (demo || p.file === '404.html' || booking.has(p.file))).map((p) => `${p.file}: ${p.meta('robots')}`), demo ? 'demo: noindex, nofollow na svim stranicama' : 'produkcija: noindex samo na 404 i rezervaciji');
if (demo) ok(existsSync(path.join(DIST, 'sitemap-index.xml')) ? ['sitemap postoji'] : [], 'demo: robots.txt blokira sve, bez sitemapa');
else {
  const listed = [...read('sitemap-0.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const expected = site.filter((p) => !booking.has(p.file)).map(urlOf);
  ok([...expected.filter((u) => !listed.includes(u)).map((u) => `nedostaje ${u}`), ...listed.filter((u) => !expected.includes(u)).map((u) => `višak ${u}`)], `produkcija: sitemap ima ${listed.length} stranica`);
  ok(robots.includes(`Sitemap: ${origin}sitemap-index.xml`) && !robots.includes('rezervacija') ? [] : [robots], 'produkcija: robots.txt navodi sitemap i ne skriva noindex stranica');
}

console.log(failed ? `\n✗ ${failed} neuspjelih provjera` : '\n✓ Sve SEO provjere prolaze.');
process.exitCode = failed ? 1 : 0;
