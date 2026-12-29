// Provjera Sveltia panela na /admin/: datoteke, noindex, prijava tokenom, kolekcije i da stari panel nije na /admin/.
// Pokretanje: nakon builda `npm run test:sveltia` (čita dist/ i izvor).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
let failed = 0;
const ok = (cond, msg) => {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};

const htmlSrc = readFileSync(path.join(ROOT, 'public', 'admin', 'index.html'), 'utf8');
const yml = readFileSync(path.join(ROOT, 'public', 'admin', 'config.yml'), 'utf8');
ok(htmlSrc.includes('noindex, nofollow') && htmlSrc.includes('unpkg.com/@sveltia/cms@') && htmlSrc.includes('sveltia-cms.js'), 'izvor: /admin/ učitava Sveltia CMS s CDN-a i ima noindex');
ok(!htmlSrc.includes('admin/ui') && !htmlSrc.includes('app.js'), 'izvor: /admin/ nije stari custom panel');
ok(/repo:\s*radivfil\/HotelZagi/.test(yml) && /branch:\s*main/.test(yml) && /name:\s*github/.test(yml), 'config: GitHub backend, repo radivfil/HotelZagi, grana main');
ok(/^  auth_methods: \[token\]$/m.test(yml) && !/^  base_url:/m.test(yml), 'config: prijava samo tokenom, bez OAuth posrednika');
ok(/locales:\s*\[hr,\s*en,\s*pl\]/.test(yml) && /structure:\s*multiple_folders/.test(yml), 'config: jezici hr, en, pl');
ok(/media_folder:\s*public\/uploads/.test(yml) && /public_folder:\s*\/uploads/.test(yml), 'config: mediji idu u public/uploads');
for (const name of ['restoran', 'smjestaj', 'sobe', 'wellness', 'ponude', 'aktualno', 'jelovnik', 'chatbot']) {
  ok(yml.includes(`name: ${name}`), `config: kolekcija ${name}`);
}
ok(yml.includes('src/content/news') && yml.includes('src/content/restaurant-offers') && yml.includes('src/chatbot/knowledge/baza.json'), 'config: Aktualno, ponude i baza chatbota pokazuju na stvarne datoteke');
ok(yml.includes('15. siječnja 2027') && yml.includes('name: jelovnik'), 'config: jelovnik ima mjesto za sadržaj oko 15. siječnja');
ok(!/file: src\/content\/settings/.test(yml) && !yml.includes('imprint') && !yml.includes('privacy.json'), 'config: postavke, kontakti i pravne stranice nisu izloženi');
ok(yml.includes('name: prices, widget: hidden') && yml.includes('name: seo, widget: hidden'), 'config: cijene i SEO su skriveni, ali se čuvaju pri spremanju');
ok(existsSync(path.join(ROOT, 'docs', 'UREDNIK.md')) && /Sign in with Token/.test(readFileSync(path.join(ROOT, 'docs', 'UREDNIK.md'), 'utf8')) && /1 minutu/.test(readFileSync(path.join(ROOT, 'docs', 'UREDNIK.md'), 'utf8')), 'docs/UREDNIK.md: prijava tokenom i objava za oko 1 minutu');

if (existsSync(DIST)) {
  const html = existsSync(path.join(DIST, 'admin', 'index.html')) ? readFileSync(path.join(DIST, 'admin', 'index.html'), 'utf8') : '';
  ok(html.includes('noindex, nofollow') && html.includes('sveltia-cms.js'), 'dist/admin/: Sveltia i noindex');
  ok(!existsSync(path.join(DIST, 'admin', 'app.js')) && !existsSync(path.join(DIST, 'admin', 'snapshot.json')), 'dist/admin/: nema starog panela ni demo snimka');
  const robots = readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
  const demo = /^Disallow: \/$/m.test(robots);
  ok(demo || robots.includes('/admin/'), demo ? 'demo: robots već blokira sve' : 'produkcija: robots.txt skriva /admin/');
} else {
  console.log('ℹ dist/ nije izgrađen: provjera objave preskočena');
}

console.log(failed ? `\n✗ ${failed} neuspjelih provjera` : '\n✓ Sve provjere Sveltia panela prolaze.');
process.exitCode = failed ? 1 : 0;
