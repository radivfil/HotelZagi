// Provjera WebBooking poveznica na hr, en i pl (mobitel i računalo):
//  - svaka poveznica na rezervaciju ima ispravnu adresu i jezik, target="_blank" i rel="noopener"
//  - gumb „Rezerviraj” je vidljiv, dovoljno velik i ništa ga ne prekriva; nema vodoravnog pomicanja
//  - klik i booking traka otvaraju novu karticu s datumima, a stranica hotela ostaje otvorena
// WebBooking se pritom NE poziva: zahtjevi prema njemu presreću se i dobivaju praznu stranicu.
// Pokretanje: `npm run test:booking` uz dev poslužitelj ili poslužen dist/. Podmapa se zadaje
// kroz BASE_PATH=/HotelZagi ili izravno u BASE_URL=http://localhost:4331/HotelZagi/.
import { chromium } from 'playwright';

const ORIGIN = (process.env.BASE_URL ?? 'http://localhost:4321').replace(/\/+$/, '');
// Git Bash na Windowsima pretvara /HotelZagi u C:/Program Files/Git/HotelZagi – vrati izvornu podmapu
const BASE_PATH = (process.env.BASE_PATH ?? '').replace(/^[a-z]:[\\/].*[\\/]Git(?=[\\/])/i, '').replace(/^[\\/]+|[\\/]+$/g, '');
const BASE = !BASE_PATH || new URL(ORIGIN).pathname === `/${BASE_PATH}` ? ORIGIN : `${ORIGIN}/${BASE_PATH}`;

// Bez ispravnog poslužitelja sve bi provjere tiho gledale 404 stranicu
for (const lang of ['hr', 'en', 'pl']) {
  const status = await fetch(`${BASE}/${lang}/`).then((r) => r.status, (e) => e.cause?.code ?? e.message);
  if (status !== 200) {
    console.error(`✗ ${BASE}/${lang}/ vraća ${status} umjesto 200 – problem je u poslužitelju ili podmapi, ne u gumbima.`);
    console.error('  Provjerite BASE_URL i BASE_PATH te je li dist/ izgrađen s istom podmapom. Za serve.mjs zadajte punu putanju do dist/.');
    process.exit(1);
  }
}
const BOOKING_URL = process.env.PUBLIC_WEBBOOKING_URL || 'https://www.zagi.hr/booknow.php';
// Jezik koji WebBooking prima; pl ide na en dok hotel ne potvrdi podršku (BOOKING.languages)
const LANGS = { hr: 'hr', en: 'en', pl: 'en' };
const ROOMS = { hr: 'smjestaj', en: 'accommodation', pl: 'noclegi' };
const BOOKING_PAGE = { hr: 'rezervacija', en: 'booking', pl: 'rezerwacja' };
const VIEWPORTS = [
  { name: 'mobitel 320', viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true },
  { name: 'mobitel 390', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: 'računalo 1440', viewport: { width: 1440, height: 900 } },
];

const browser = await chromium.launch();
let failed = 0;
const ok = (cond, msg) => {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};
const iso = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
const isBooking = (url) => url.href.startsWith(BOOKING_URL);

for (const { name, ...options } of VIEWPORTS) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
  // Astrova razvojna traka postoji samo uz `npm run dev` i na mobitelu prekriva donju traku
  await context.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = 'astro-dev-toolbar { display: none !important; }';
    document.head.append(style);
  }));
  await context.route(isBooking,(route) => route.fulfill({ contentType: 'text/html', body: '<title>WebBooking</title>' }));

  for (const [lang, bookingLang] of Object.entries(LANGS)) {
    const page = await context.newPage();
    for (const path of [`/${lang}/`, `/${lang}/${ROOMS[lang]}/`, `/${lang}/${BOOKING_PAGE[lang]}/`]) {
      const res = await page.goto(BASE + path, { waitUntil: 'networkidle' });
      const r = await page.evaluate(({ url, bookingLang }) => {
        const links = [...document.querySelectorAll('a')].filter((a) => a.href.startsWith(url) || a.hasAttribute('data-booking-link'));
        const bad = links.filter((a) => {
          const q = new URL(a.href).searchParams;
          return !a.href.startsWith(`${url}?`) || q.get('jez') !== bookingLang || a.target !== '_blank' || !a.relList.contains('noopener');
        });
        return { count: links.length, bad: bad.map((a) => a.outerHTML.slice(0, 160)), overflow: document.documentElement.scrollWidth - innerWidth };
      }, { url: BOOKING_URL, bookingLang });
      ok(res.status() === 200 && r.count > 0 && r.bad.length === 0 && r.overflow <= 0,
        `${name} ${path}: ${r.count} poveznica, neispravnih ${r.bad.length}, vodoravni višak ${Math.max(0, r.overflow)} px ${r.bad.join(' ')}`);
    }

    // stalno vidljiv gumb: donja traka na mobitelu, zaglavlje na računalu
    await page.goto(`${BASE}/${lang}/`, { waitUntil: 'networkidle' });
    const button = page.locator(options.isMobile ? '.mobile-cta__book' : '.site-header__book');
    const { fits, cover } = await button.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { fits: b.height >= 44 && b.right <= innerWidth && b.bottom <= innerHeight, cover: el.contains(top) ? '' : (top?.localName ?? 'izvan zaslona') };
    });
    ok(fits && !cover, `${name} /${lang}/: gumb za rezervaciju je vidljiv, ≥ 44 px i nije prekriven${cover && ` (prekriva ga: ${cover})`}`);
    if (cover) continue; // klik bi samo čekao do isteka vremena

    const [tab] = await Promise.all([context.waitForEvent('page'), button.click()]);
    await tab.waitForURL(isBooking);
    ok((await tab.evaluate(() => window.opener)) === null && page.url() === `${BASE}/${lang}/`, `${name} /${lang}/: klik otvara WebBooking u novoj kartici, stranica hotela ostaje`);
    await tab.close();

    // booking traka s datumima
    const bar = page.locator('.hero [data-booking-form]');
    await bar.locator('[data-checkin]').fill(iso(30));
    await bar.locator('[data-checkout]').fill(iso(32));
    const [barTab] = await Promise.all([context.waitForEvent('page'), bar.locator('[type="submit"]').click()]);
    await barTab.waitForURL(isBooking);
    const q = new URL(barTab.url()).searchParams;
    ok(q.get('jez') === bookingLang && q.get('checkin_date') === iso(30) && q.get('checkout_date') === iso(32) && q.get('adults') === '2'
      && (await barTab.evaluate(() => window.opener)) === null && page.url() === `${BASE}/${lang}/`,
      `${name} /${lang}/: booking traka šalje jezik, datume i goste u novu karticu`);
    await barTab.close();
    await page.close();
  }
  await context.close();
}

await browser.close();
if (failed) {
  console.log(`\n✗ ${failed} neuspjelih provjera`);
  process.exitCode = 1;
} else console.log('\n✓ Sve provjere WebBooking poveznica prolaze.');
