// Provjera pravnih stranica i tvrdnji u njima:
//  - svaka stranica (i 404) u podnožju ima poveznice na impressum, privatnost i kolačiće na svom jeziku
//  - impressum ima podatke iz brief/podaci-tvrtke.md i Sudskog registra, bez oznaka TODO
//  - pravne stranice nose oznaku predloška, dok se ne ukloni `draft` u sadržaju
//  - web stvarno ne postavlja kolačiće, ništa ne sprema i ne poziva druge poslužitelje
//  - obrasci: svrha i poveznica na privatnost, privola, zamka za spam; u demu ništa ne šalju s weba,
//    a spojeni (PUBLIC_FORM_ACTION) šalju POST na endpoint i kod greške nude recepciju i telefon
//  - osobni kontakt direktora nije nigdje u dist/
// Pokretanje: kao test:booking (poslužen dist/ iz istog builda).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { BASE, hideDevToolbar, requireServer } from './lib/base.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const LEGAL = { hr: ['impressum', 'privatnost', 'kolacici'], en: ['imprint', 'privacy', 'cookies'], pl: ['dane-firmy', 'polityka-prywatnosci', 'pliki-cookie'] };
const FORMS = { hr: ['kontakt', 'restoran', 'wellness', 'kongresna-dvorana'], en: ['contact', 'restaurant', 'wellness', 'conference-hall'], pl: ['kontakt', 'restauracja', 'wellness', 'sala-konferencyjna'] };
let failed = 0;
const ok = (problems, msg) => {
  if (problems.length) failed++;
  console.log(`${problems.length ? '✗' : '✓'} ${msg}${problems.length ? `\n    ${problems.slice(0, 8).join('\n    ')}` : ''}`);
};

await requireServer();
const files = readdirSync(DIST, { recursive: true }).map((f) => f.split(path.sep).join('/'));
// Demo panela (admin-demo/) i Sveltia (/admin/) nisu stranice weba i nemaju podnožje
const pages = files.filter((f) => f.endsWith('.html') && f !== 'index.html' && !f.startsWith('admin-demo/') && !f.startsWith('admin/'));
const contentOf = (lang, key) => JSON.parse(readFileSync(path.join(ROOT, 'src', 'content', 'pages', lang, `${key}.json`), 'utf8'));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
await hideDevToolbar(context);
const page = await context.newPage();
const external = new Set();
const origin = new URL(BASE).origin;
// Iznimka: ugrađeni WebBookingPro (odobren) smije se učitati samo na stranicama rezervacije
const BOOKING_PAGES = /^\/(?:[^/]+\/)*(?:hr\/rezervacija|en\/booking|pl\/rezerwacja)\/$/;
const WBP_HOSTS = ['booking.webbookingpro.com', 'secure.webbookingpro.com', 'cdn.webbookingpro.com'];
const isWbp = (r) => WBP_HOSTS.includes(new URL(r.url()).hostname) && BOOKING_PAGES.test(new URL(r.frame().url()).pathname);
const stanje = globalThis.__zagiForm ?? (globalThis.__zagiForm = { formAction: '' });
page.on('request', (r) => !r.url().startsWith(origin) && !/^(data|blob):/.test(r.url()) && !isWbp(r) && external.add(r.url()));
const errors = { links: [], stored: [], overflow: [], forms: [], sent: [] };

for (const file of pages) {
  const lang = LEGAL[file.split('/')[0]] ? file.split('/')[0] : 'hr';
  await page.goto(`${BASE}/${file.replace(/index\.html$/, '')}`, { waitUntil: 'networkidle' });
  const r = await page.evaluate(() => ({
    footer: [...document.querySelectorAll('footer a')].map((a) => a.pathname),
    stored: localStorage.length + sessionStorage.length + document.cookie.length,
    over: document.documentElement.scrollWidth - innerWidth,
  }));
  for (const slug of LEGAL[lang]) if (!r.footer.some((p) => p.endsWith(`/${lang}/${slug}/`))) errors.links.push(`${file}: nema /${lang}/${slug}/`);
  if (r.stored) errors.stored.push(file);
  if (r.over > 0) errors.overflow.push(`${file}: ${r.over} px`);
}
ok(errors.links, `${pages.length} stranica ima u podnožju impressum, privatnost i kolačiće na svom jeziku`);
ok([...errors.stored, ...(await context.cookies()).map((c) => `kolačić ${c.name}`)], 'nijedna stranica ne postavlja kolačiće ni sprema podatke u preglednik');
ok([...external].filter((u) => !(stanje.formAction && u === stanje.formAction)), 'nijedna stranica ne poziva druge poslužitelje');
ok(errors.overflow, 'nema vodoravnog pomicanja na 375 px');

// ---------------------------------------------------------------- impressum i predlošci
const brief = readFileSync(path.join(ROOT, 'brief', 'podaci-tvrtke.md'), 'utf8');
const field = (name) => brief.match(new RegExp(`^\\| ${name} \\| (.+?) \\|$`, 'm'))[1];
const squash = (s) => s.replace(/\s+/g, ' ').toLowerCase();
for (const lang of Object.keys(LEGAL)) {
  await page.goto(`${BASE}/${lang}/${LEGAL[lang][0]}/`);
  const text = squash(await page.locator('.company').innerText());
  const expected = ['ZAGI GRUPA d.o.o. za ugostiteljstvo', field('OIB'), field('Telefon'), field('E-mail'), ...field('Adresa').replace('HR-', '').split(', '), 'Trgovački sud u Zagrebu', '081403011', 'HRK 20.000,00', 'EUR 2.654,46', 'Petar Čmarec', 'Kristina Čmarec'];
  const rows = await page.locator('.company > div').count();
  const todo = await page.locator('.company__todo').count();
  ok([...expected.filter((e) => !text.includes(squash(e))), ...(rows === 9 && todo === 0 ? [] : [`redaka ${rows}, TODO ${todo}`])], `${lang}: impressum ima podatke iz briefa i Sudskog registra, bez oznaka TODO`);
  const wrong = [];
  for (const [i, key] of ['imprint', 'privacy', 'cookies'].entries()) {
    await page.goto(`${BASE}/${lang}/${LEGAL[lang][i]}/`);
    if (key === 'imprint' && (await page.locator('[data-legal-draft]').count()) !== 0) wrong.push('impressum: ostala je oznaka predloška');
    if ((await page.locator('[data-legal-draft]').count() > 0 && await page.locator('[data-legal-draft]').isVisible()) !== !!contentOf(lang, key).draft) wrong.push(key);
    if (/TODO/.test(await page.locator('main').innerText()) && !contentOf(lang, key).draft) wrong.push(`${key}: TODO bez oznake predloška`);
  }
  ok(wrong, `${lang}: oznaka predloška prati sadržaj, a TODO ne ostaje bez nje`);
}

// ---------------------------------------------------------------- obrasci
// Način rada se čita iz samog builda: data-demo = demo (mailto), inače spojen na PUBLIC_FORM_ACTION.
let connected = 0;
let demo = 0;
stanje.formAction = '';
const PRIVACY = { hr: 'privatnost', en: 'privacy', pl: 'polityka-prywatnosci' };
for (const [lang, slugs] of Object.entries(FORMS)) {
  for (const slug of slugs) {
    await page.goto(`${BASE}/${lang}/${slug}/`, { waitUntil: 'networkidle' });
    const form = page.locator('[data-inquiry]');
    const at = `${lang}/${slug}`;
    if (!(await form.locator(`.inquiry__consent a[href$='/${lang}/${LEGAL[lang][1]}/']`).count()) || !(await form.locator('[name="consent"][required]').count()) || !(await form.locator('.inquiry__hp input').count())) errors.forms.push(at);
    await form.locator('[name="name"]').fill('Test');
    await form.locator('[name="email"]').fill('test@example.com');
    await form.locator('[name="message"]').fill('Test');
    await form.locator('[type="submit"]').click();
    if (await form.locator('[data-demo-box]').isVisible()) errors.forms.push(`${at}: prolazi bez privole`);
    await form.locator('[name="consent"]').check();
    const requests = [];
    const listen = (r) => requests.push(r.url());
    page.on('request', listen);
    if (await form.getAttribute('data-demo')) {
      demo++;
      await form.locator('[type="submit"]').click();
      await form.locator('[data-demo-box]').waitFor();
      const to = 'recepcija@zagi.hr';
      if (!(await form.locator('[data-mail-link]').getAttribute('href')).startsWith(`mailto:${to}?`)) errors.sent.push(`${at}: pogrešan primatelj`);
      if (requests.length) errors.sent.push(`${at}: ${requests}`);
    } else {
      connected++;
      // Spojeni obrazac: endpoint se lažira, ništa ne ide na mrežu
      stanje.formAction = await form.getAttribute('action');
      if (!/^https:\/\//.test(stanje.formAction ?? '')) errors.sent.push(`${at}: action nije https adresa (${stanje.formAction})`);
      let odgovor = { status: 200, body: { ok: true } };
      const poslano = [];
      await page.route(stanje.formAction, (route) => {
        poslano.push({ method: route.request().method(), body: route.request().postData() ?? '' });
        return route.fulfill({ status: odgovor.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(odgovor.body) });
      });
      await form.locator('[type="submit"]').click();
      await form.locator('[data-status][data-state="success"]').waitFor().catch(() => errors.sent.push(`${at}: nema poruke o uspjehu`));
      if (poslano.length !== 1 || poslano[0].method !== 'POST') errors.sent.push(`${at}: očekivan jedan POST na ${stanje.formAction}, dobiveno ${JSON.stringify(poslano.map((p) => p.method))}`);
      else if (!poslano[0].body.includes('name="consent"') || !poslano[0].body.includes('name="form"')) errors.sent.push(`${at}: POST nema polja obrasca`);
      if (await form.locator('[data-demo-box]').isVisible()) errors.sent.push(`${at}: prikazan demo okvir iako je obrazac spojen`);
      // Greška poslužitelja: poruka i zamjenski kontakt (recepcija + telefon)
      odgovor = { status: 502, body: { ok: false, error: 'slanje_nije_uspjelo' } };
      await form.locator('[name="name"]').fill('Test');
      await form.locator('[name="email"]').fill('test@example.com');
      await form.locator('[name="message"]').fill('Test');
      await form.locator('[name="consent"]').check();
      await form.locator('[type="submit"]').click();
      await form.locator('[data-status][data-state="error"]').waitFor().catch(() => errors.sent.push(`${at}: nema poruke o grešci`));
      const fb = form.locator('[data-fallback]');
      if (!(await fb.isVisible())) errors.sent.push(`${at}: nema zamjenskog kontakta nakon greške`);
      else if (!(await fb.locator('a[href="mailto:recepcija@zagi.hr"]').count()) || !(await fb.locator('a[href="tel:+385992348086"]').count())) errors.sent.push(`${at}: zamjenski kontakt nema recepcija@zagi.hr ili +385 99 234 8086`);
      await page.unroute(stanje.formAction);
    }
    page.off('request', listen);
  }
  // Privatnost opisuje stvarni način rada obrasca
  await page.goto(`${BASE}/${lang}/${PRIVACY[lang]}/`, { waitUntil: 'networkidle' });
  const privacy = await page.locator('main').innerText();
  if (connected && !demo) {
    if (!/Resend/.test(privacy)) errors.sent.push(`${lang}: privatnost ne spominje Resend iako je obrazac spojen`);
  } else if (demo && !connected && /Resend/.test(privacy)) errors.sent.push(`${lang}: privatnost spominje Resend iako je obrazac u demu`);
}
if (connected && demo) errors.sent.push('dio obrazaca je u demu, a dio spojen');
{
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const p = await plain.newPage();
  await p.goto(`${BASE}/hr/kontakt/`, { waitUntil: 'networkidle' });
  p.on('request', (r) => {
    if (connected && stanje.formAction && r.url() === stanje.formAction && r.method() === 'POST') return; // bez JS-a spojeni obrazac šalje izravno na action
    errors.sent.push(`bez JavaScripta: ${r.method()} ${r.url()}`);
  });
  await p.locator('[data-inquiry] [name="name"]').fill('Test');
  await p.locator('[data-inquiry] [type="submit"]').click();
  await p.waitForTimeout(500);
  await plain.close();
}
ok(errors.forms, 'obrasci: obavezna privola sa svrhom, poveznica na privatnost i zamka za spam');
ok(errors.sent, connected ? `obrasci su spojeni na ${stanje.formAction}: šalju POST, javljaju uspjeh, a kod greške nude recepcija@zagi.hr i +385 99 234 8086` : 'obrasci u demu ništa ne šalju s weba, nego otvaraju e-mail na recepcija@zagi.hr');
await browser.close();

// ---------------------------------------------------------------- osobni kontakt direktora (čita se iz briefa)
const personal = brief.split('## Kontakt direktora')[1].split('\n## ')[0];
const phone = (personal.match(/M: ([+\d. ]+)/)?.[1] ?? '').replace(/\D/g, '').replace(/^385/, '');
const email = personal.match(/E: (\S+)/)[1];
const phonePattern = phone.length < 8 ? null : new RegExp([...phone].join('[\\s./()-]*'));
const leaks = files.filter((f) => /\.(html|js|json|css|txt|xml)$/.test(f) && existsSync(path.join(DIST, f))).filter((f) => {
  const s = readFileSync(path.join(DIST, f), 'utf8');
  return (phonePattern?.test(s) ?? false) || s.includes(email);
});
ok(leaks, 'osobni telefon i e-mail direktora nisu u dist/');

console.log(failed ? `\n✗ ${failed} neuspjelih provjera` : '\n✓ Sve provjere pravnih stranica prolaze.');
process.exitCode = failed ? 1 : 0;
