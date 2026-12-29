// Provjera admin panela. Radi na privremenoj kopiji sadržaja, pa ne mijenja src/content ni admin/prijevodi.json.
//  1) pravila: oznake „treba ažurirati”, potvrda prijevoda, nova ponuda, objave (Aktualno), slike, radno vrijeme, odbijanje neispravnog unosa
//  2) zaštita: drugi Host/Origin i putanje izvan mape slika
//  3) sučelje u pregledniku: izmjena → oznaka → pregled po jeziku → potvrda; mobitel bez vodoravnog pomicanja
//  4) panel nije u dist/
// Pokretanje: `npm run test:admin` (ne treba poslužitelj); uz `-- --screens` sprema snimke u test-results/admin.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createModel } from '../admin/model.mjs';
import { createServer } from '../admin/server.mjs';

const REPO = path.resolve(import.meta.dirname, '..');
const root = mkdtempSync(path.join(tmpdir(), 'zagi-admin-'));
cpSync(path.join(REPO, 'src', 'content'), path.join(root, 'src', 'content'), { recursive: true });
cpSync(path.join(REPO, 'src', 'chatbot', 'knowledge'), path.join(root, 'src', 'chatbot', 'knowledge'), { recursive: true });
mkdirSync(path.join(root, 'public', 'uploads'), { recursive: true });

let failed = 0;
const ok = (cond, msg) => {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};
const read = (rel) => JSON.parse(readFileSync(path.join(root, 'src', 'content', rel), 'utf8'));
const model = createModel(root);
model.baseline();
const stale = (id, lang) => model.overview().flatMap((s) => s.entries).find((e) => e.id === id).status[lang].stale.map((f) => f.path);
const save = (id, change) => model.save(id, { version: model.entry(id).version, ...change });
const rejects = async (promise, part, msg) => {
  const error = await promise.then(() => null, (e) => e.message);
  ok(error?.includes(part), `${msg}${error?.includes(part) ? '' : ` (dobiveno: ${error})`}`);
};

let browser;
let server;
try {
  // ---------------------------------------------------------------- 1) pravila
  ok(model.overview().map((s) => s.id).join() === 'restoran,smjestaj,wellness,ponude,aktualno,jelovnik,chatbot', 'panel ima pet cjelina iz brief/admin.md, Aktualno / Novosti i bazu znanja chatbota');
  ok(model.overview().flatMap((s) => s.entries).every((e) => !e.status.en.missing && !e.status.pl.missing && !e.status.en.stale.length && !e.status.pl.stale.length), 'početno stanje: svi prijevodi postoje i usklađeni su');

  const oldEn = read('restaurant/en/page.json').story.heading;
  const oldHr = read('restaurant/hr/page.json').story.heading;
  await save('restoran', { texts: { hr: { 'story.heading': 'Novi naslov' } } });
  ok(read('restaurant/hr/page.json').story.heading === 'Novi naslov' && read('restaurant/en/page.json').story.heading === oldEn, 'izmjena HR ne mijenja EN: stranica zadržava stari prijevod');
  ok(stale('restoran', 'en').join() === 'story.heading' && stale('restoran', 'pl').join() === 'story.heading', 'izmjena HR označava samo to polje na EN i PL');
  await rejects(save('restoran', { texts: { en: { 'story.heading': 'New heading' } } }), 'provjerili', 'prijevod bez potvrde osobe se odbija');
  ok(read('restaurant/en/page.json').story.heading === oldEn, 'odbijeni prijevod nije zapisan');
  await save('restoran', { texts: { en: { 'story.heading': 'New heading' } }, confirm: { en: ['story.heading'] } });
  ok(read('restaurant/en/page.json').story.heading === 'New heading' && !stale('restoran', 'en').length && stale('restoran', 'pl').length === 1, 'potvrda EN skida oznaku samo s EN');
  await save('restoran', { texts: { hr: { 'story.heading': oldHr } } });
  ok(!stale('restoran', 'pl').length && stale('restoran', 'en').length === 1, 'vraćanje starog HR teksta skida oznaku s nepromijenjenog PL, a označava EN');

  const hrFile = path.join(root, 'src', 'content', 'restaurant', 'hr', 'page.json');
  const manual = read('restaurant/hr/page.json');
  manual.specialities.push('Ručno dodano');
  writeFileSync(hrFile, JSON.stringify(manual));
  ok(stale('jelovnik', 'pl').join() === 'specialities', 'izmjena HR datoteke mimo panela također označava prijevode');

  await save('wellness', { neutral: { 'hours.0.opens': '09:30' } });
  ok(['hr', 'en', 'pl'].map((l) => read(`wellness/${l}/page.json`).hours[0].time).join('|') === '9:30 – 22 h|9:30 am – 10 pm|09:30 – 22:00', 'radno vrijeme se mijenja na sva tri jezika');

  const { id: offer } = model.createOffer({ title: 'Đurđevdanski ručak', summary: 'Kratki opis.' });
  ok(offer === 'ponuda/durdevdanski-rucak' && read('restaurant-offers/hr/durdevdanski-rucak.json').status === 'arhivirano', 'nova ponuda nastaje arhivirana, s čistom oznakom');
  await rejects(save(offer, { texts: { en: { title: 'Lunch' } }, confirm: { en: ['title'] } }), 'sva polja', 'nepotpun prijevod nove ponude se ne objavljuje');
  ok(!existsSync(path.join(root, 'src/content/restaurant-offers/en/durdevdanski-rucak.json')), 'nepotpun prijevod nije zapisan');
  await save(offer, { texts: { en: { title: 'Lunch', summary: 'Short description.' } }, confirm: { en: ['title', 'summary'] }, neutral: { status: 'aktivno', validTo: '2027-05-06' } });
  const en = read('restaurant-offers/en/durdevdanski-rucak.json');
  ok(en.title === 'Lunch' && en.status === 'aktivno' && en.validTo === '2027-05-06' && en.id === 'durdevdanski-rucak', 'potpun prijevod nove ponude se sprema sa zajedničkim podacima');

  await rejects(save(offer, { neutral: { validFrom: '2027-06-01' } }), 'Vrijedi do', 'kraj prije početka se odbija');
  await rejects(save(offer, { neutral: { validFrom: '2027-02-31' } }), 'datum', 'nepostojeći datum se odbija');
  await rejects(save(offer, { texts: { hr: { summary: 'Samo 28 €' } } }), 'cijene', 'cijena u tekstu se odbija');
  await rejects(save(offer, { texts: { hr: { title: '  ' } } }), 'obavezno', 'prazan naslov se odbija');
  await rejects(save(offer, { texts: { hr: { 'prices.0.price': 'x' } } }), 'Nepoznato', 'polje izvan popisa se odbija');
  await rejects(model.save(offer, { version: 'staro', texts: {} }), 'međuvremenu', 'spremanje preko tuđe izmjene se odbija');

  // Aktualno / Novosti: nova objava je skrivena, s današnjim datumom; brisanje uklanja sve jezike
  const { id: post } = model.createNews({ title: 'Božićni ručak', summary: 'Kratki sažetak objave.' });
  const postHr = read('news/hr/bozicni-rucak.json');
  ok(post === 'objava/bozicni-rucak' && postHr.status === 'skriveno' && /^\d{4}-\d{2}-\d{2}$/.test(postHr.date) && postHr.category === 'novost' && postHr.featured === false, 'nova objava nastaje skrivena, s datumom, kategorijom i bez isticanja');
  ok(model.overview().find((s) => s.id === 'aktualno').entries.some((e) => e.id === post && e.newsStatus === 'skriveno'), 'nova objava je u cjelini Aktualno s oznakom aktivnosti');
  await rejects(save(post, { texts: { hr: { summary: 'x'.repeat(301) } } }), '300', 'predugačak sažetak objave se odbija');
  await rejects(save(post, { neutral: { date: '' } }), 'obavezno', 'objava bez datuma se odbija');
  await save(post, { texts: { hr: { body: 'Prvi odlomak.\nDrugi odlomak.' }, en: { title: 'Christmas lunch', summary: 'Short summary.', body: 'First.\nSecond.' } }, confirm: { en: ['title', 'summary', 'body'] }, neutral: { status: 'aktivno', date: '2026-12-20', category: 'dogadanje', featured: true } });
  const postEn = read('news/en/bozicni-rucak.json');
  ok(read('news/hr/bozicni-rucak.json').body.length === 2 && postEn.title === 'Christmas lunch' && postEn.status === 'aktivno' && postEn.date === '2026-12-20' && postEn.category === 'dogadanje' && postEn.featured === true, 'objava: tekst, prijevod, datum, kategorija, istaknuto i oznaka aktivnosti se spremaju');
  ok(!existsSync(path.join(root, 'src/content/news/pl/bozicni-rucak.json')), 'objava bez poljskog prijevoda ne postoji na PL');
  await save(post, { neutral: { status: 'skriveno' } });
  ok(['hr', 'en'].every((l) => read(`news/${l}/bozicni-rucak.json`).status === 'skriveno'), 'skrivanje objave vrijedi za sve jezike');
  await rejects(Promise.resolve().then(() => model.deleteNews(post, { version: 'staro' })), 'međuvremenu', 'brisanje zastarjele objave se odbija');
  await rejects(Promise.resolve().then(() => model.deleteNews('ponuda/durdevdanski-rucak', { version: model.entry('ponuda/durdevdanski-rucak').version })), 'samo objave', 'brisanje ponude kroz brisanje objave se odbija');
  model.deleteNews(post, { version: model.entry(post).version });
  ok(['hr', 'en', 'pl'].every((l) => !existsSync(path.join(root, `src/content/news/${l}/bozicni-rucak.json`))) && !JSON.parse(readFileSync(path.join(root, 'admin', 'prijevodi.json'), 'utf8'))[post], 'obrisana objava nestaje na svim jezicima i iz oznaka prijevoda');

  const photo = (width, height = 800) => sharp({ create: { width, height, channels: 3, background: '#885533' } }).withExif({ IFD0: { Copyright: 'tajna' } }).jpeg().toBuffer();
  const jpeg = (await photo(1200)).toString('base64');
  await save('wellness', { images: { 'hero.image': jpeg } });
  const src = read('wellness/hr/page.json').hero.image.src;
  const stored = path.join(root, 'public', src);
  ok(['en', 'pl'].every((l) => read(`wellness/${l}/page.json`).hero.image.src === src) && existsSync(stored) && !(await sharp(stored).metadata()).exif, 'zamjena slike vrijedi za sve jezike, bez EXIF podataka');
  ok(stale('wellness', 'en').join() === 'hero.image.alt', 'nova slika traži provjeru prijevoda opisa');
  await rejects(save('soba/apartman', { images: { image: jpeg } }), 'opis slike', 'nova fotografija bez opisa se odbija');
  await rejects(save('wellness', { images: { 'hero.image': Buffer.from('<svg/>').toString('base64') } }), 'nije ispravna', 'datoteka koja nije slika se odbija');
  await rejects(save('wellness', { images: { 'hero.image': (await photo(300)).toString('base64') } }), 'premala', 'premala slika se odbija');
  await save('soba/apartman', { images: { image: jpeg }, texts: { hr: { 'image.alt': 'Opis' }, en: { 'image.alt': 'Text' }, pl: { 'image.alt': 'Opis pl' } }, confirm: { en: ['image.alt'], pl: ['image.alt'] } });
  ok(read('rooms/pl/apartman.json').image.alt === 'Opis pl' && !stale('soba/apartman', 'pl').length, 'prva fotografija sobe s opisom na tri jezika');

  // baza znanja chatbota: ista pravila za prijevode
  const kb = (id) => JSON.parse(readFileSync(path.join(root, 'src', 'chatbot', 'knowledge', 'baza.json'), 'utf8')).find((e) => e.id === id);
  const oldAnswer = kb('q013').en.odgovor;
  await save('pitanje/q013', { texts: { hr: { odgovor: 'Prvi red.\n• Drugi red.' } } });
  ok(kb('q013').hr.odgovor === 'Prvi red.\n• Drugi red.' && kb('q013').en.odgovor === oldAnswer && stale('pitanje/q013', 'en').join() === 'odgovor' && kb('q013').pregled.pl === 'treba pregled', 'chatbot: izmjena HR odgovora označava EN i PL, a stari prijevod ostaje');
  await rejects(save('pitanje/q013', { texts: { en: { odgovor: 'New.' } } }), 'provjerili', 'chatbot: prijevod bez potvrde se odbija');
  await save('pitanje/q013', { texts: { en: { odgovor: 'New.' } }, confirm: { en: ['odgovor'] } });
  ok(kb('q013').en.odgovor === 'New.' && kb('q013').pregled.en === 'pregledano' && kb('q013').pregled.pl === 'treba pregled', 'chatbot: potvrda skida oznaku samo s tog jezika');
  await rejects(save('pitanje/q013', { texts: { hr: { odgovor: 'Nazovite +385 91 000 0000.' } } }), 'službeni', 'chatbot: neslužbeni telefon se odbija');
  await rejects(save('pitanje/q036', { texts: { hr: { odgovor: 'Da.' } } }), 'status', 'chatbot: odgovor traži i promjenu statusa');
  await save('pitanje/q036', { texts: { hr: { odgovor: 'Da.' }, pl: { kljucne_rijeci: 'nocna recepcja' } }, neutral: { status: 'Potvrđeno', datum_provjere: '2026-12-08' } });
  ok(kb('q036').status === 'Potvrđeno' && kb('q036').en.odgovor === '' && kb('q036').pl.kljucne_rijeci.join() === 'nocna recepcja' && stale('pitanje/q036', 'pl').join() === 'odgovor', 'chatbot: odgovor hotela objavljuje se na HR, a EN i PL čekaju prijevod');

  // ---------------------------------------------------------------- 2) zaštita
  server = createServer({ root, onImages: async () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const request = (method, url, headers = {}, body = '') =>
    new Promise((resolve, reject) => http.request({ host: '127.0.0.1', port, method, path: url, headers }, (r) => resolve(r.resume().statusCode)).on('error', reject).end(body));
  const type = { 'content-type': 'application/json' };
  ok((await request('GET', '/api/overview', { host: 'zlo.example' })) === 403, 'zahtjev s tuđim Host zaglavljem se odbija');
  ok((await request('POST', '/api/offer', { ...type, origin: 'https://zlo.example' }, '{}')) === 403, 'izmjena s druge web-stranice se odbija');
  ok((await request('POST', '/api/offer', type, '{}')) === 403, 'izmjena bez Origin zaglavlja se odbija');
  ok((await request('GET', '/uploads/..%2f..%2fsrc%2fcontent%2fx.jpg')) === 404 && (await request('GET', '/../package.json')) === 404, 'datoteke izvan mape slika nisu dostupne');
  ok((await request('GET', `/api/entry?id=${encodeURIComponent('soba/../../settings/global')}`)) === 404, 'unos izvan popisa nije dostupan');

  // ---------------------------------------------------------------- 3) sučelje
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && problems.push(m.text()));
  await page.goto(`${origin}/#/unos/jelovnik`);
  const field = (lang) => page.locator(`[data-path="dishes.heading"][data-lang="${lang}"]`);
  const check = page.locator('[data-confirm="dishes.heading"][data-lang="en"]');
  await field('hr').fill('Naša jela');
  ok(await check.isVisible(), 'sučelje: oznaka i potvrda pojave se čim se HR promijeni');
  await page.getByRole('button', { name: 'Spremi' }).click();
  await page.locator('#toast').waitFor();
  ok(read('restaurant/hr/page.json').dishes.heading === 'Naša jela', 'sučelje: HR je spremljen');
  await page.getByRole('link', { name: /Treba ažurirati/ }).click();
  const overview = (l) => page.locator(`[data-overview="${l}"]`);
  await overview('en').waitFor();
  ok((await overview('en').innerText()).includes('Jelovnik') && (await overview('pl').innerText()).includes('Jelovnik'), 'sučelje: pregled po jeziku prikazuje polje na EN i PL');
  await overview('en').getByRole('link', { name: /Jelovnik/ }).click();
  await field('en').fill('Our dishes');
  await page.getByRole('button', { name: 'Spremi' }).click();
  await page.getByText('označite da ste prijevod provjerili').waitFor();
  ok(read('restaurant/en/page.json').dishes.heading !== 'Our dishes', 'sučelje: bez potvrde se prijevod ne sprema, poruka je vidljiva');
  await check.check();
  await page.getByRole('button', { name: 'Spremi' }).click();
  await page.waitForFunction(() => document.querySelector('[data-confirm="dishes.heading"][data-lang="en"]')?.closest('label').hidden);
  ok(read('restaurant/en/page.json').dishes.heading === 'Our dishes', 'sučelje: potvrđeni prijevod je spremljen, a oznaka nestaje');

  await page.goto(`${origin}/#/cjelina/ponude`);
  await page.locator('#new-offer [name=title]').fill('Proljetni meni');
  await page.locator('#new-offer [name=summary]').fill('Opis menija.');
  await page.getByRole('button', { name: 'Dodaj ponudu' }).click();
  await page.locator('[data-lang="pl"][data-path="title"]').fill('Menu wiosenne');
  await page.locator('[data-lang="pl"][data-path="summary"]').fill('Opis menu.');
  await page.locator('[data-confirm-all="pl"]').check();
  await page.locator('[data-image="image"]').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await photo(900) });
  await page.locator('[data-lang="hr"][data-path="image.alt"]').fill('Opis plakata');
  await page.locator('[data-lang="pl"][data-path="image.alt"]').fill('Opis plakatu');
  await page.getByRole('button', { name: 'Spremi' }).click();
  await page.waitForFunction(() => !document.querySelector('[data-confirm-all="pl"]'));
  ok(read('restaurant-offers/pl/proljetni-meni.json').image.alt === 'Opis plakatu' && !existsSync(path.join(root, 'src/content/restaurant-offers/en/proljetni-meni.json')), 'sučelje: nova ponuda sa slikom i poljskim prijevodom, EN ostaje neobjavljen');

  // Aktualno / Novosti u sučelju: dodavanje, uređivanje, skrivanje i brisanje
  await page.goto(`${origin}/#/cjelina/aktualno`);
  await page.locator('#new-news [name=title]').fill('Novogodišnja obavijest');
  await page.locator('#new-news [name=summary]').fill('Sažetak obavijesti.');
  await page.getByRole('button', { name: 'Dodaj objavu' }).click();
  await page.locator('[data-lang="hr"][data-path="body"]').fill('Tekst objave.');
  await page.locator('select[data-path="status"]').selectOption('aktivno');
  await page.locator('select[data-path="category"]').selectOption('obavijest');
  // Prethodna obavijest ostaje vidljiva 6 sekundi; čeka se nova, nakon završetka ovog spremanja
  await page.locator('#toast').evaluate((el) => { el.hidden = true; });
  await page.getByRole('button', { name: 'Spremi' }).click();
  await page.locator('#toast').waitFor();
  const uiPost = read('news/hr/novogodisnja-obavijest.json');
  ok(uiPost.status === 'aktivno' && uiPost.category === 'obavijest' && uiPost.body.join() === 'Tekst objave.', 'sučelje: nova objava je dodana i uređena');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Obriši objavu' }).click();
  await page.waitForURL(/#\/cjelina\/aktualno$/);
  await page.locator('#no-entries').waitFor();
  ok(!existsSync(path.join(root, 'src/content/news/hr/novogodisnja-obavijest.json')), 'sučelje: objava je obrisana nakon potvrde');

  // Sama promjena #adrese ne učitava stranicu ponovno, pa bi provjera gledala prethodni prikaz
  const open = async (hash) => {
    await page.goto('about:blank');
    await page.goto(`${origin}/${hash}`);
    await page.locator('h1').waitFor();
    await page.waitForLoadState('networkidle');
  };
  await page.setViewportSize({ width: 375, height: 812 });
  for (const hash of ['#/pregled', '#/cjelina/ponude', '#/cjelina/aktualno', '#/unos/wellness', '#/unos/soba/apartman']) {
    await open(hash);
    const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll('h1').length }));
    ok(r.over <= 0 && r.h1 === 1, `sučelje: ${hash} na 375 px bez vodoravnog pomicanja`);
  }
  if (process.argv.includes('--screens')) {
    const out = path.join(REPO, 'test-results', 'admin');
    mkdirSync(out, { recursive: true });
    for (const [name, width, hash] of [['pregled', 1440, '#/pregled'], ['ponuda', 1440, '#/unos/ponuda/proljetni-meni'], ['wellness', 1440, '#/unos/wellness'], ['wellness-mobitel', 375, '#/unos/wellness']]) {
      await page.setViewportSize({ width, height: 900 });
      await open(hash);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
    }
  }
  ok(problems.length === 0, `sučelje: nema grešaka u konzoli ${problems.join(' | ')}`);

  // ---------------------------------------------------------------- 4) objava
  const dist = path.join(REPO, 'dist');
  if (existsSync(dist)) {
    const leaked = readdirSync(dist, { recursive: true }).filter((f) => /(^|[\\/])(server\.mjs|model\.mjs|fields\.mjs|prijevodi\.json)$/.test(f));
    ok(leaked.length === 0, `dist/ ne sadrži stari lokalni panel ${leaked.join(', ')}`);
    ok(existsSync(path.join(dist, 'admin', 'index.html')) && existsSync(path.join(dist, 'admin', 'config.yml')), 'dist/admin/ je Sveltia CMS, ne stari panel');
  }
} finally {
  await browser?.close();
  server?.close();
  rmSync(root, { recursive: true, force: true });
}
console.log(failed ? `\n✗ ${failed} neuspjelih provjera` : '\n✓ Sve provjere admin panela prolaze.');
process.exitCode = failed ? 1 : 0;
