// Provjera demo panela u dist/admin-demo/ (nastaje samo uz DEMO_MODE=true):
//  1) datoteke: noindex, snimak s pet cjelina, Aktualno / Novosti i bazom znanja, bez cijena, osobnog kontakta direktora, neobjavljenih ponuda i skrivenih objava
//  2) bez DEMO_MODE=true panel se ne gradi
//  3) preglednik: natpis, spremanje samo u localStorage, ista pravila kao lokalni panel, vraćanje izvornog stanja
//  4) 360, 390 i 1024 px: bez vodoravnog pomicanja, polja barem 16 px, tipke barem 44 px
// Pokretanje: kao test:booking (poslužen dist/ iz istog builda); uz `-- --screens` sprema snimke u test-results/admin-demo.
import { BUFFET_PRICES } from '../src/chatbot/knowledge/validate.ts';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createModel } from '../admin/model.mjs';
import { BASE, requireServer } from './lib/base.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, 'admin-demo');
const BANNER = 'DEMO: promjene se spremaju samo u ovom pregledniku i ne mijenjaju stranicu.';
let failed = 0;
const ok = (cond, msg) => {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};
const finish = () => {
  console.log(failed ? `\n✗ ${failed} neuspjelih provjera` : '\n✓ Sve provjere demo panela prolaze.');
  process.exit(failed ? 1 : 0);
};

// ---------------------------------------------------------------- 2) samo uz DEMO_MODE=true
{
  const tmp = mkdtempSync(path.join(tmpdir(), 'zagi-demo-'));
  const run = (mode) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-admin-demo.mjs'), tmp], { env: { ...process.env, DEMO_MODE: mode } }).status;
  ok(run('false') === 0 && readdirSync(tmp).length === 0, 'DEMO_MODE=false: panel se ne gradi');
  ok(run('true') === 0 && existsSync(path.join(tmp, 'admin-demo', 'index.html')), 'DEMO_MODE=true: panel se gradi');
  rmSync(tmp, { recursive: true, force: true });
}
if (!/^Disallow: \/$/m.test(readFileSync(path.join(DIST, 'robots.txt'), 'utf8'))) {
  ok(!existsSync(OUT), 'produkcijski dist/ ne sadrži demo panel');
  finish();
}

// ---------------------------------------------------------------- 1) datoteke
const files = existsSync(OUT) ? readdirSync(OUT).sort().join() : '';
ok(files === 'app.js,demo.js,index.html,snapshot.json,style.css', `dist/admin-demo/ ima samo očekivane datoteke (${files || 'ne postoji'})`);
if (!files) finish();
const html = readFileSync(path.join(OUT, 'index.html'), 'utf8');
ok(html.includes('<meta name="robots" content="noindex, nofollow" />') && html.includes('name="viewport"') && html.includes(BANNER), 'index.html: noindex, viewport i natpis DEMO i bez JavaScripta');
ok(!/(?:src|href)="(?:\/|https?:)/.test(html), 'index.html: sve su putanje relativne, pa radi uz svaki BASE_PATH');

const raw = readFileSync(path.join(OUT, 'snapshot.json'), 'utf8');
const snapshot = JSON.parse(raw);
const ids = Object.keys(snapshot.entries);
ok(snapshot.overview.map((s) => s.id).join() === 'restoran,smjestaj,wellness,ponude,aktualno,jelovnik,chatbot' && snapshot.overview.every((s) => s.id === 'aktualno' || s.entries.length), 'snimak ima pet cjelina, Aktualno / Novosti i bazu znanja chatbota');
ok(snapshot.newNews?.groups.flatMap((g) => g.fields).map((f) => f.path).join() === 'status,date,category,featured,title,summary,body,image', 'snimak ima predložak nove objave s poljima naslov, datum, sažetak, fotografija s opisom, kategorija, istaknuto i tekst');
const buffetPrices = Object.values(BUFFET_PRICES);
const rawBezPotvrdeneCijene = buffetPrices.reduce((s, phrase) => s.replaceAll(phrase, ''), raw);
ok(buffetPrices.every((phrase) => raw.includes(phrase)), 'snimak ima potvrđenu cijenu nedjeljnog švedskog stola');
ok(!/\d\s*(€|eur\b|eura\b|euro\b|kn\b)|€\s*\d|"prices"/i.test(rawBezPotvrdeneCijene), 'snimak nema druge cijene');
const personal = readFileSync(path.join(ROOT, 'brief', 'podaci-tvrtke.md'), 'utf8').split('## Kontakt direktora')[1].split('\n## ')[0];
const phone = (personal.match(/M: ([+\d. ]+)/)?.[1] ?? '').replace(/\D/g, '').replace(/^385/, '');
const email = personal.match(/E: (\S+)/)[1];
const all = readdirSync(OUT).map((f) => readFileSync(path.join(OUT, f), 'utf8')).join('\n');
ok((phone.length < 8 || !new RegExp([...phone].join('[\\s./()-]*')).test(all)) && !all.includes(email), 'osobni telefon i e-mail direktora nisu u demo panelu');

const model = createModel(ROOT);
const today = new Date().toISOString().slice(0, 10);
const modelOverview = model.overview();
const hidden = modelOverview.flatMap((s) => s.entries).filter((e) => {
  if (e.newsStatus) return e.newsStatus === 'skriveno';
  if (!e.offerStatus) return false;
  const to = model.entry(e.id).groups.flatMap((g) => g.fields).find((f) => f.path === 'validTo').value;
  return e.offerStatus === 'arhivirano' || (to && to < today);
}).map((e) => e.id);
const expectedIds = modelOverview.flatMap((s) => s.entries).map((e) => e.id).filter((id) => !hidden.includes(id));
ok(ids.join() === expectedIds.join(), `snimak ima svih ${expectedIds.length} objavljenih unosa, bez ${hidden.length} ponuda koje nisu na stranici`);
const images = ids.flatMap((id) => snapshot.entries[id].groups.flatMap((g) => g.fields)).filter((f) => f.type === 'image' && f.src);
ok(images.length && images.every((f) => existsSync(path.join(OUT, f.src))), `svih ${images.length} slika iz snimka postoji u dist/`);
const leaked = readdirSync(DIST, { recursive: true }).filter((f) => {
  const n = String(f).split(path.sep).join('/');
  if (n === 'admin' || n.startsWith('admin/')) return false; // Sveltia na /admin/, nije stari panel
  return /(^|\/)(brief|src|\.env[^/]*|server\.mjs|model\.mjs|fields\.mjs|prijevodi\.json|baza\.json)(\/|$)/.test(n);
});
ok(!leaked.length, `dist/ nema izvornih datoteka panela, briefa ni .env ${leaked.join(', ')}`);

// ---------------------------------------------------------------- 3) preglednik
await requireServer();
const URL_ = `${BASE}/admin-demo/`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await context.newPage();
page.setDefaultTimeout(10000);
const problems = [];
const requests = [];
page.on('pageerror', (e) => problems.push(String(e)));
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
context.on('request', (r) => requests.push({ method: r.method(), url: r.url() }));
const dialogs = [];
page.on('dialog', (d) => {
  dialogs.push(d.type());
  d.accept();
});
const open = async (hash) => {
  await page.goto('about:blank');
  await page.goto(URL_ + hash);
  await page.locator('h1').waitFor();
  await page.waitForLoadState('networkidle');
};
const reload = async () => {
  await page.reload();
  await page.locator('h1').waitFor();
};
const saveBtn = page.getByRole('button', { name: 'Spremi' });
const save = async () => {
  await saveBtn.click();
  await page.locator('#toast:not([hidden])').waitFor();
};
const stored = () => page.evaluate(() => localStorage.length);
const bannerVisible = () => page.evaluate((text) => {
  const p = [...document.querySelectorAll('.demo p')].find((x) => x.textContent === text);
  const r = p.getBoundingClientRect();
  return r.top >= 0 && r.bottom <= innerHeight && p.contains(document.elementFromPoint(r.left + 5, r.top + 5));
}, BANNER);

try {
  await open('');
  ok((await page.locator('h1').innerText()) === 'Treba ažurirati' && (await page.locator('nav a').count()) === 8, '390 px: panel se učita s cijelim izbornikom');
  ok((await stored()) === 0, 'bez izmjena se ništa ne sprema u preglednik');

  // Snimak bez izmjena mora dati isti pregled kao lokalni panel
  const shown = await page.evaluate(() => fetch('/api/overview').then((r) => r.json()));
  const local = modelOverview.map((s) => ({ ...s, images: undefined, entries: s.entries.filter((e) => !hidden.includes(e.id)) }));
  ok(JSON.stringify(shown.map((s) => ({ ...s, images: undefined }))) === JSON.stringify(local), 'pregled i oznake prijevoda jednaki su lokalnom panelu');

  await open('#/unos/jelovnik');
  const field = (p, l) => page.locator(`[data-path="${p}"][data-lang="${l}"]`);
  const original = await field('dishes.heading', 'hr').inputValue();
  const beforeSave = requests.length;
  await field('dishes.heading', 'hr').fill('Demo naslov jela');
  await save();
  await page.waitForLoadState('networkidle');
  const sent = requests.slice(beforeSave).filter((r) => !/^(data|blob):/.test(r.url));
  ok(sent.every((r) => r.method === 'GET' && /\.(webp|jpe?g|png|svg)$/.test(r.url)), `„Spremi” ne šalje ništa na mrežu ${sent.map((r) => `${r.method} ${r.url}`).slice(0, 3).join(', ')}`);
  ok((await page.locator('#toast').innerText()).includes('samo u ovom pregledniku'), 'poruka nakon spremanja kaže da se stranica ne mijenja');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  ok(await bannerVisible(), 'natpis DEMO vidljiv je i na dnu duge stranice');
  await reload();
  ok((await field('dishes.heading', 'hr').inputValue()) === 'Demo naslov jela', 'izmjena ostaje nakon osvježavanja');

  await field('dishes.heading', 'en').fill('Demo dishes');
  await saveBtn.click();
  await page.getByText('označite da ste prijevod provjerili').waitFor();
  await page.locator('[data-confirm="dishes.heading"][data-lang="en"]').check();
  await save();
  const stale = (l) => page.evaluate(([lang]) => fetch('/api/overview').then((r) => r.json()).then((s) => s.find((x) => x.id === 'jelovnik').entries[0].status[lang].stale.map((f) => f.path).join()), [l]);
  ok((await stale('en')) === '' && (await stale('pl')) === 'dishes.heading', 'prijevod traži potvrdu, a potvrda skida oznaku samo s tog jezika');
  await field('dishes.lead', 'hr').fill('Samo 28 €');
  await saveBtn.click();
  await page.getByText('cijene se ne objavljuju').waitFor();
  ok(true, 'cijena se odbija i u demu');

  await open('#/cjelina/ponude');
  await page.locator('#new-offer [name=title]').fill('Đurđevdanski ručak');
  await page.locator('#new-offer [name=summary]').fill('Opis za probu.');
  await page.getByRole('button', { name: 'Dodaj ponudu' }).click();
  await field('title', 'hr').waitFor();
  const photo = (width) => sharp({ create: { width, height: 800, channels: 3, background: '#885533' } }).jpeg().toBuffer();
  const pick = async (width) => page.locator('[data-image="image"]').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await photo(width) });
  await field('image.alt', 'hr').fill('Opis plakata');
  await pick(300);
  await saveBtn.click();
  await page.getByText('slika je premala').waitFor();
  await pick(1200);
  await field('title', 'pl').fill('Obiad');
  await field('summary', 'pl').fill('Opis.');
  await field('image.alt', 'pl').fill('Opis plakatu');
  await page.locator('[data-confirm-all="pl"]').check();
  await page.locator('[data-path="status"]').selectOption('aktivno');
  await save();
  await reload();
  ok(
    (await page.locator('.image img').evaluate((i) => i.decode().then(() => i.src.startsWith('data:image/jpeg') && i.naturalWidth === 800))) &&
      (await field('title', 'pl').inputValue()) === 'Obiad' && (await page.locator('[data-confirm-all]').count()) === 1 && (await page.locator('[data-path="status"]').inputValue()) === 'aktivno',
    'nova ponuda s fotografijom i poljskim prijevodom ostaje nakon osvježavanja',
  );
  await open('#/cjelina/ponude');
  ok(await page.getByRole('link', { name: 'Đurđevdanski ručak' }).isVisible(), 'nova ponuda je na popisu');

  // Aktualno / Novosti: dodavanje, uređivanje, skrivanje i brisanje objave samo u pregledniku
  await open('#/cjelina/aktualno');
  await page.locator('#new-news [name=title]').fill('Demo objava');
  await page.locator('#new-news [name=summary]').fill('Sažetak demo objave.');
  await page.getByRole('button', { name: 'Dodaj objavu' }).click();
  await field('title', 'hr').waitFor();
  ok((await page.locator('[data-path="status"]').inputValue()) === 'skriveno' && /^\d{4}-\d{2}-\d{2}$/.test(await page.locator('[data-path="date"]').inputValue()), 'nova objava je skrivena i ima današnji datum');
  await field('body', 'hr').fill('Prvi odlomak.');
  await page.locator('[data-path="status"]').selectOption('aktivno');
  await page.locator('[data-path="featured"]').check();
  await save();
  await reload();
  ok((await field('body', 'hr').inputValue()) === 'Prvi odlomak.' && (await page.locator('[data-path="status"]').inputValue()) === 'aktivno' && (await page.locator('[data-path="featured"]').isChecked()), 'objava s tekstom, oznakom aktivnosti i isticanjem ostaje nakon osvježavanja');
  await field('summary', 'hr').fill('x'.repeat(301));
  await saveBtn.click();
  await page.getByText('najviše 300 znakova').waitFor();
  ok(true, 'predugačak sažetak se odbija i u demu');
  await reload();
  await page.getByRole('button', { name: 'Obriši objavu' }).click();
  await page.locator('#no-entries').waitFor();
  ok((await page.getByRole('link', { name: 'Demo objava' }).count()) === 0, 'obrisana objava nestaje s popisa');

  await open('#/unos/pitanje/q013');
  await field('odgovor', 'hr').fill('Nazovite +385 91 000 0000.');
  await saveBtn.click();
  await page.getByText('nije službeni kontakt').waitFor();
  ok(true, 'chatbot: neslužbeni telefon se odbija');

  // ---------------------------------------------------------------- 4) širine
  const screens = process.argv.includes('--screens') && path.join(ROOT, 'test-results', 'admin-demo');
  if (screens) mkdirSync(screens, { recursive: true });
  for (const width of [360, 390, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const bad = [];
    for (const hash of ['#/pregled', '#/cjelina/smjestaj', '#/cjelina/ponude', '#/cjelina/aktualno', '#/cjelina/chatbot', '#/unos/restoran', '#/unos/wellness', '#/unos/jelovnik', '#/unos/ponuda/durdevdanski-rucak', '#/unos/pitanje/q004']) {
      await open(hash);
      const r = await page.evaluate(() => {
        const visible = (e) => e.getClientRects().length > 0;
        const name = (e) => e.dataset.path ?? (e.textContent.trim() || e.name || e.type);
        const inputs = [...document.querySelectorAll('input, select, textarea')].filter(visible);
        const target = (e) => (e.type === 'checkbox' ? e.closest('label') : e);
        return {
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          font: inputs.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map(name),
          small: [...inputs, ...[...document.querySelectorAll('button, a')].filter(visible)].filter((e) => target(e).getBoundingClientRect().height < 43.9).map(name),
        };
      });
      if (r.over > 0) bad.push(`${hash}: višak ${r.over} px`);
      if (r.font.length) bad.push(`${hash}: polja ispod 16 px: ${r.font.slice(0, 3)}`);
      if (r.small.length) bad.push(`${hash}: tipke ispod 44 px: ${r.small.slice(0, 3)}`);
      if (!(await bannerVisible())) bad.push(`${hash}: natpis nije vidljiv`);
      if (screens) await page.screenshot({ path: path.join(screens, `${width}-${hash.replace(/\W+/g, '-')}.png`) });
    }
    ok(!bad.length, `${width} px: natpis vidljiv, bez vodoravnog pomicanja, polja ≥ 16 px, tipke ≥ 44 px ${bad.join(' | ')}`);
  }

  // ---------------------------------------------------------------- vraćanje izvornog stanja
  await page.setViewportSize({ width: 390, height: 844 });
  await open('#/unos/jelovnik');
  await field('dishes.lead', 'hr').fill('Nespremljeno');
  dialogs.length = 0;
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Vrati izvorno stanje' }).click()]);
  await field('dishes.heading', 'hr').waitFor();
  ok((await field('dishes.heading', 'hr').inputValue()) === original && (await stored()) === 0 && dialogs.join() === 'confirm', '„Vrati izvorno stanje” briše sve izmjene nakon jedne potvrde');
  await open('#/cjelina/ponude');
  ok((await page.getByRole('link', { name: 'Đurđevdanski ručak' }).count()) === 0, 'nova ponuda nestaje nakon vraćanja');

  const origin = new URL(BASE).origin;
  const foreign = requests.filter((r) => !/^(data|blob|about):/.test(r.url) && (r.method !== 'GET' || !r.url.startsWith(origin) || r.url.includes('/api/')));
  ok(!foreign.length, `cijeli test: samo GET zahtjevi za statičke datoteke ${foreign.map((r) => `${r.method} ${r.url}`).slice(0, 3).join(', ')}`);
  ok(!problems.length, `nema grešaka u konzoli ni 404 ${problems.slice(0, 3).join(' | ')}`);
} catch (e) {
  ok(false, `test je prekinut: ${e.message}`);
} finally {
  await browser.close();
}
finish();
