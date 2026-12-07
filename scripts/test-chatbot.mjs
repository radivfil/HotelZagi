// Provjera chatbota:
//  1) baza znanja: ispravna, bez cijena i neslužbenih kontakata, hrvatski tekst jednak Excelu
//  2) testna pitanja (scripts/lib/chatbot-questions.mjs): očekivani odgovor ili „ne zna”
//  3) sučelje na hr, en i pl: razgovor, tipkovnica, fokus, privatnost, bez prekrivanja rezervacije
//  4) mobitel (iPhone i Android): cijeli zaslon, polje iznad virtualne tipkovnice, font ≥ 16 px
// Pokretanje: kao test:booking (dev poslužitelj ili poslužen dist/). `-- --screens` sprema snimke u test-results/chatbot,
// a `-- --questions` ispisuje samo rezultate pitanja i ne treba poslužitelj.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, devices, webkit } from 'playwright';
import { createBot } from '../src/chatbot/engine.ts';
import { WAITING, forBrowser, validate } from '../src/chatbot/knowledge/validate.ts';
import { BASE, hideDevToolbar, requireServer } from './lib/base.mjs';
import { EXTRA, QUESTIONS } from './lib/chatbot-questions.mjs';
import { readSheet } from './lib/xlsx.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const json = (p) => JSON.parse(readFileSync(path.join(ROOT, p), 'utf8'));
const LANGS = ['hr', 'en', 'pl'];
let failed = 0;
const ok = (cond, msg) => {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};

// ---------------------------------------------------------------- 1) baza
const entries = json('src/chatbot/knowledge/baza.json');
const { phones, emails } = json('src/content/settings/global.json');
const contacts = { phones: Object.values(phones), emails: Object.values(emails) };
const problems = validate(entries, contacts);
ok(problems.length === 0, `baza: ${entries.length} stavki, ispravna ${problems.join('; ')}`);
const bad = (odgovor) => validate([{ ...entries[0], hr: { ...entries[0].hr, odgovor } }, ...entries.slice(1)], contacts).length === 1;
ok(bad('Nazovite +385 91 000 0000.') && bad('Nazovite 091/000-0000.') && bad('M: +385.91.000.000') && bad('Pišite na netko@example.com.') && bad('Soba je 50 €.'), 'baza: neslužbeni telefon, e-mail ili cijena zaustavljaju build');
if (existsSync(path.join(ROOT, 'brief', 'chatbot.xlsx'))) {
  const differ = readSheet(path.join(ROOT, 'brief', 'chatbot.xlsx'), 'baza').filter((r) => {
    const e = entries.find((x) => x.id === r.id);
    return !e || e.hr.pitanje !== r.pitanje_hr || e.hr.odgovor !== r.odgovor_hr.replace(/\r\n?/g, '\n') || e.status !== r.status;
  });
  // Nakon izmjena u panelu razlika je očekivana, zato je ovo samo obavijest
  console.log(differ.length ? `ℹ od Excela se razlikuju: ${differ.map((r) => r.id).join(', ')}` : '✓ baza: hrvatski tekst i status jednaki su Excelu');
}
const numbers = (s) => (s.match(/\d+/g) ?? []).join(' ');
const numberDiff = entries.filter((e) => e.hr.odgovor && ['en', 'pl'].some((l) => [...new Set(numbers(e.hr.odgovor).split(' '))].some((n) => n && !numbers(e[l].odgovor).split(' ').includes(n) && !(e.id === 'q023' && n === '9'))));
ok(numberDiff.length === 0, `baza: brojevi iz hrvatskih odgovora su i u prijevodima ${numberDiff.map((e) => e.id).join(', ')}`);

// ---------------------------------------------------------------- 2) pitanja
const bots = Object.fromEntries(LANGS.map((l) => [l, createBot(forBrowser(entries, l).items, l)]));
const result = (lang, q) => {
  const r = bots[lang].ask(q);
  return r.type === 'answer' ? r.item.id : r.type === 'pending' ? `čeka:${r.item.id}` : r.type === 'unknown' ? 'ne zna' : r.type;
};
const run = (list) => list.map(([lang, q, expected]) => ({ lang, q, expected, got: result(lang, q) })).map((r) => ({ ...r, pass: r.expected.split('|').includes(r.got) }));
for (const r of run(QUESTIONS)) ok(r.pass, `${r.lang} „${r.q}” → ${r.got}${r.pass ? '' : ` (očekivano ${r.expected})`}`);
const extra = run(EXTRA);
ok(extra.every((r) => r.pass), `dodatna pitanja: ${extra.filter((r) => r.pass).length}/${extra.length} ${extra.filter((r) => !r.pass).map((r) => `${r.lang} „${r.q}” → ${r.got}`).join('; ')}`);
for (const l of LANGS) {
  const { items } = forBrowser(entries, l);
  const lost = items.filter((i) => bots[l].ask(i.q).item?.id !== i.id);
  ok(lost.length === 0, `${l}: svako pitanje iz baze pronalazi svoj odgovor ${lost.map((i) => i.id).join(', ')}`);
}
ok(entries.filter((e) => e.status === WAITING).every((e) => LANGS.every((l) => bots[l].ask(e[l].pitanje).type === 'pending')), 'stavke koje čekaju hotel nemaju odgovor ni na jednom jeziku');
ok(['Bok', 'Dobar dan!', 'Hvala'].map((q) => bots.hr.ask(q).type).join() === 'greeting,greeting,thanks', 'pozdrav i zahvala');

// ---------------------------------------------------------------- 3) i 4) sučelje
if (!process.argv.includes('--questions')) {
  await requireServer();
  const browser = await chromium.launch();
  const screens = process.argv.includes('--screens');
  const shot = (page, name) => screens && page.screenshot({ path: path.join(ROOT, 'test-results', 'chatbot', `${name}.png`) });

  async function open(context, lang, slug = '') {
    await hideDevToolbar(context);
    const page = await context.newPage();
    page.requests = [];
    page.errors = [];
    page.on('request', (r) => page.requests.push(r.url()));
    page.on('pageerror', (e) => page.errors.push(String(e)));
    await page.goto(`${BASE}/${lang}/${slug}`, { waitUntil: 'networkidle' });
    return page;
  }
  const ui = (page) => ({ toggle: page.locator('[data-chat-toggle]'), dialog: page.locator('[data-chat-dialog]'), input: page.locator('[data-chat-input]'), log: page.locator('[data-chat-log]'), last: page.locator('.chat__msg--bot').last() });
  const ASK = { hr: ['Do kada radi wellness subotom?', '10:00 do 23:00'], en: ['When is the spa open on Saturday?', '10:00 to 23:00'], pl: ['Do której czynne jest wellness w sobotę?', '10:00–23:00'] };
  const OFF = { hr: 'Tko je predsjednik Francuske?', en: 'Who is the president of France?', pl: 'Kto wygrał mistrzostwa świata?' };

  for (const lang of LANGS) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await open(context, lang);
    const { toggle, dialog, input, log, last } = ui(page);
    const isData = (u) => /\/chatbot\/\w+\.json$/.test(new URL(u).pathname);
    ok(!page.requests.some(isData), `${lang} računalo: baza se ne učitava dok se chatbot ne otvori`);
    await toggle.focus();
    await page.keyboard.press('Enter');
    ok((await dialog.isVisible()) && (await input.evaluate((el) => el === document.activeElement)) && (await toggle.getAttribute('aria-expanded')) === 'true', `${lang} računalo: otvara se tipkovnicom, fokus je u polju za unos`);
    await page.locator('.chat__questions button').first().waitFor();
    await shot(page, `${lang}-racunalo-pocetak`);
    const before = page.requests.length;
    await page.keyboard.type(ASK[lang][0]);
    await page.keyboard.press('Enter');
    await page.waitForFunction((t) => [...document.querySelectorAll('.chat__msg--bot')].at(-1).textContent.includes(t), ASK[lang][1]);
    await page.keyboard.type(OFF[lang]);
    await page.keyboard.press('Enter');
    await page.waitForFunction((n) => document.querySelectorAll('.chat__msg--bot').length === n, 3);
    const fallback = entries.find((e) => e.id === 'q033')[lang].odgovor;
    ok((await last.innerText()).includes(fallback) && (await last.locator('a[href="tel:+385992348086"]').count()) === 1 && (await last.locator('a[href="mailto:recepcija@zagi.hr"]').count()) === 1, `${lang} računalo: izvan teme kaže da ne zna i daje poveznice na recepciju`);
    await page.keyboard.type('<img src=x onerror=alert(1)>');
    await page.keyboard.press('Enter');
    await page.waitForFunction((n) => document.querySelectorAll('.chat__msg--bot').length === n, 4);
    ok((await log.locator('img').count()) === 0, `${lang} računalo: upisani HTML ostaje običan tekst`);
    await page.locator('.chat__questions button').first().click();
    await page.locator('.chat__book').waitFor();
    const book = await page.locator('.chat__book').evaluate((a) => ({ href: a.href, target: a.target, rel: a.rel }));
    ok(book.href.includes(`jez=${lang === 'hr' ? 'hr' : 'en'}`) && book.target === '_blank' && book.rel === 'noopener', `${lang} računalo: predloženo pitanje o rezervaciji nudi gumb za WebBooking`);
    ok(await log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 2), `${lang} računalo: razgovor je pomaknut na zadnju poruku`);
    await shot(page, `${lang}-racunalo-razgovor`);
    const stored = await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length);
    ok(page.requests.length === before && stored === 0, `${lang} računalo: pitanja se ne šalju na mrežu i ništa se ne sprema`);
    ok(page.requests.every((u) => u.startsWith(new URL(BASE).origin) || /^(data|blob):/.test(u)), `${lang} računalo: nema zahtjeva prema drugim poslužiteljima`);
    // Okretanje uređaja / sužavanje prozora: razgovor ostaje, a način prikaza se mijenja
    const count = await log.locator('.chat__msg').count();
    const modes = [];
    for (const width of [600, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      modes.push(await dialog.evaluate((d) => `${d.open}-${d.matches(':modal')}`));
    }
    ok(modes.join() === 'true-true,true-false' && (await log.locator('.chat__msg').count()) === count, `${lang} računalo: promjena širine zadržava otvoren razgovor`);
    await page.keyboard.press('Escape');
    ok(!(await dialog.isVisible()) && (await toggle.evaluate((el) => el === document.activeElement)), `${lang} računalo: Escape zatvara i vraća fokus na gumb`);
    ok(page.errors.length === 0, `${lang} računalo: nema JS grešaka ${page.errors.join(' | ')}`);
    await context.close();
  }

  // Gumb nikad ne prekriva rezervaciju, kontrole slidera ni slanje obrasca, na cijeloj duljini stranice
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    const hits = [];
    for (const slug of ['', 'smjestaj/', 'restoran/', 'kontakt/', 'rezervacija/']) {
      const page = await open(context, 'hr', slug);
      hits.push(...(await page.evaluate(async (slug) => {
        const out = [];
        let [steps, away] = [0, 0];
        const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const overflow = document.documentElement.scrollWidth - innerWidth;
        if (overflow > 0) out.push(`${slug || 'naslovnica'}: vodoravni višak ${overflow} px`);
        for (let y = 0; y <= document.documentElement.scrollHeight - innerHeight + 99; y += 100) {
          window.scrollTo({ top: y, behavior: 'instant' });
          await frame();
          steps++;
          if (getComputedStyle(document.querySelector('[data-chat-toggle]')).visibility === 'hidden') {
            away++;
            continue;
          }
          const c = document.querySelector('[data-chat-toggle]').getBoundingClientRect();
          // Gumb u donjoj traci ne prekriva ništa novo: sadržaj ispod trake ionako se ne vidi
          const bar = document.querySelector('.mobile-cta')?.getBoundingClientRect();
          const docked = bar?.height && c.top >= bar.top && c.bottom <= bar.bottom;
          for (const el of document.querySelectorAll(docked ? '.mobile-cta a' : '[data-booking-link], .booking-bar, [data-controls] button, form [type="submit"], .mobile-cta a')) {
            if (el.closest('.chat')) continue;
            const r = el.getBoundingClientRect();
            if (el.checkVisibility() && r.width && r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top) out.push(`${slug || 'naslovnica'} y=${y}: ${el.className || el.localName}`);
          }
        }
        // Skriven smije biti samo iznimno, inače provjera ne bi ništa značila
        if (away > steps / 4) out.push(`${slug || 'naslovnica'}: gumb je skriven na ${away} od ${steps} položaja`);
        return out;
      }, slug)));
      await page.close();
    }
    if (width >= 768) {
      const page = await open(context, 'hr');
      await page.locator('[data-chat-toggle]').click();
      await page.waitForTimeout(100);
      hits.push(...(await page.evaluate(() => {
        const d = document.querySelector('[data-chat-dialog]').getBoundingClientRect();
        const out = d.height < 320 ? [`prozor je visok samo ${Math.round(d.height)} px`] : [];
        for (const el of document.querySelectorAll('.site-header__book, .booking-bar')) {
          const r = el.getBoundingClientRect();
          if (r.top < innerHeight && r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top) out.push(`otvoren prozor prekriva ${el.className}`);
        }
        return out;
      })));
      await page.close();
    }
    ok(hits.length === 0, `gumb i prozor na ${width}×${height} ne prekrivaju rezervaciju ni druge važne gumbe ${hits.slice(0, 4).join(' | ')}`);
    await context.close();
  }

  const safari = await webkit.launch().catch(() => null);
  if (!safari) console.log('ℹ WebKit nije instaliran: iPhone se provjerava u Chromiumu (zaslon, dodir i oznaka preglednika), ne u Safarijevu pogonu');
  for (const [name, engine, device] of [['iPhone', safari ?? browser, devices['iPhone 13']], ['Android', browser, devices['Pixel 7']]]) {
    const { defaultBrowserType, ...options } = device;
    const context = await engine.newContext(options);
    const page = await open(context, 'pl');
    const { toggle, dialog, input, log } = ui(page);
    await shot(page, `${name}-gumb`);
    await toggle.tap();
    await page.locator('.chat__questions button').first().waitFor();
    const size = () => dialog.evaluate((d) => { const r = d.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width - innerWidth, h: r.height - innerHeight, modal: d.matches(':modal') }; });
    const s = await size();
    ok(s.x === 0 && s.y === 0 && Math.abs(s.w) < 1 && Math.abs(s.h) < 1 && s.modal, `${name}: prozor je preko cijelog zaslona, a ostatak stranice miruje`);
    ok((await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) >= 16, `${name}: font polja za unos je barem 16 px`);
    await shot(page, `${name}-otvoren`);
    for (const q of ['Jakie pokoje są dostępne?', 'parking', 'Czy można przyjechać z psem?']) {
      await input.fill(q);
      await input.press('Enter');
    }
    await page.waitForFunction(() => document.querySelectorAll('.chat__msg--bot').length === 4);
    // Playwright nema pravu virtualnu tipkovnicu: smanjuje se visualViewport, kao što to rade iOS i Android
    const keyboard = (height, top) => page.evaluate(([height, top]) => {
      Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => height });
      Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, get: () => top });
      visualViewport.dispatchEvent(new Event('resize'));
    }, [height, top]);
    for (const [height, top] of [[360, 0], [330, 40]]) {
      await keyboard(height, top);
      const k = await page.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const log = document.querySelector('[data-chat-log]');
        return { form: r('[data-chat-form]'), head: r('.chat__head'), log: log.clientHeight, end: log.scrollHeight - log.scrollTop - log.clientHeight };
      });
      ok(k.form.bottom <= top + height && k.head.top >= top && k.log >= 80 && k.end < 2, `${name}: uz tipkovnicu (${height} px, pomak ${top} px) vide se polje i zadnja poruka, razgovor ima ${Math.round(k.log)} px`);
    }
    await shot(page, `${name}-tipkovnica`);
    ok(await log.evaluate((el) => { el.scrollTop = 0; return el.scrollTop === 0 && el.scrollHeight > el.clientHeight; }), `${name}: razgovor se može pomicati`);
    await page.locator('[data-chat-close]').tap();
    const restored = await page.waitForFunction(() => !document.documentElement.classList.contains('chat-fullscreen'), null, { timeout: 3000 }).then(() => true, () => false);
    ok(restored && !(await dialog.isVisible()), `${name}: zatvaranje vraća stranicu`);
    ok(page.errors.length === 0, `${name}: nema JS grešaka ${page.errors.join(' | ')}`);
    await context.close();
  }
  await safari?.close();
  await browser.close();
}

console.log(failed ? `\n✗ ${failed} neuspjelih provjera` : '\n✓ Sve provjere chatbota prolaze.');
process.exitCode = failed ? 1 : 0;
