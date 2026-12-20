// Provjera ugrađenog WebBookinga (WebBookingPro) na hr, en i pl (mobitel i računalo):
//  - svaki gumb „Rezerviraj” vodi na našu stranicu rezervacije (/hr/rezervacija/, /en/booking/,
//    /pl/rezerwacja/) u istoj kartici, sa source=novi-web; nijedan gumb ne vodi na stari booknow.php
//    (iznimka je samo rezervna poveznica ispod widgeta)
//  - gumb „Rezerviraj” je vidljiv, dovoljno velik i ništa ga ne prekriva; nema vodoravnog pomicanja
//  - klik i booking traka otvaraju stranicu rezervacije u istoj kartici; booking traka prenosi datume
//    i goste u window.wbpSettings
//  - stranica rezervacije postavlja wbpSettings (hotelId, jezik, darktheme: '0') i #wbproot je pune širine
// WebBooking se pritom NE poziva: zahtjevi prema booking.webbookingpro.com i booknow.php presreću se.
// Pokretanje: `npm run test:booking` uz dev poslužitelj ili poslužen dist/. Podmapa se zadaje
// kroz BASE_PATH=/HotelZagi ili izravno u BASE_URL=http://localhost:4331/HotelZagi/.
import { chromium } from 'playwright';
import { BASE, hideDevToolbar, requireServer } from './lib/base.mjs';

await requireServer();
const OLD_BOOKING_URL = process.env.PUBLIC_WEBBOOKING_URL || 'https://www.zagi.hr/booknow.php';
const WBP_HOST = 'booking.webbookingpro.com';
const HOTEL_ID = process.env.PUBLIC_WBP_HOTEL_ID || '33419';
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

for (const { name, ...options } of VIEWPORTS) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
  await hideDevToolbar(context);
  const oldHits = [];
  await context.route((url) => url.href.startsWith(OLD_BOOKING_URL), (route) => {
    oldHits.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<title>booknow.php</title>' });
  });
  // Prazan manifest: widget se ne učitava, ostaje samo naš okvir
  await context.route((url) => url.hostname === WBP_HOST, (route) =>
    route.request().url().endsWith('asset-manifest.json')
      ? route.fulfill({ contentType: 'application/json', body: '{"entrypoints":[]}' })
      : route.fulfill({ status: 204, body: '' }));

  for (const [lang, bookingLang] of Object.entries(LANGS)) {
    const bookingPath = `${BASE}/${lang}/${BOOKING_PAGE[lang]}/`;
    const page = await context.newPage();
    for (const path of [`/${lang}/`, `/${lang}/${ROOMS[lang]}/`, `/${lang}/${BOOKING_PAGE[lang]}/`]) {
      const res = await page.goto(BASE + path, { waitUntil: 'networkidle' });
      const r = await page.evaluate(({ oldUrl, bookingPath }) => {
        const links = [...document.querySelectorAll('a[data-booking-link]')];
        const bad = links.filter((a) => {
          const u = new URL(a.href);
          return u.origin + u.pathname !== bookingPath || u.searchParams.get('source') !== 'novi-web' || a.target === '_blank';
        });
        // Stari booknow.php smije ostati samo kao rezervna poveznica ispod widgeta
        const old = [...document.querySelectorAll('a')].filter((a) => a.href.startsWith(oldUrl) && !a.closest('.wbp__fallback'));
        const forms = [...document.querySelectorAll('form[data-booking-form]')].filter((f) => {
          const u = new URL(f.action);
          return u.origin + u.pathname !== bookingPath || f.target === '_blank';
        });
        return {
          count: links.length,
          bad: [...bad, ...old, ...forms].map((el) => el.outerHTML.slice(0, 160)),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      }, { oldUrl: OLD_BOOKING_URL, bookingPath });
      ok(res.status() === 200 && r.count > 0 && r.bad.length === 0 && r.overflow <= 0,
        `${name} ${path}: ${r.count} poveznica na rezervaciju, neispravnih ${r.bad.length}, vodoravni višak ${Math.max(0, r.overflow)} px ${r.bad.join(' ')}`);
    }

    // stranica rezervacije: wbpSettings i #wbproot pune širine
    await page.goto(bookingPath, { waitUntil: 'networkidle' });
    const wbp = await page.evaluate(() => {
      const root = document.getElementById('wbproot');
      const w = root?.getBoundingClientRect();
      return { settings: window.wbpSettings ?? null, width: w ? Math.round(w.width) : 0, left: w ? Math.round(w.left) : -1, vw: document.documentElement.clientWidth };
    });
    const s = wbp.settings ?? {};
    ok(s.hotelId === HOTEL_ID && s.language === bookingLang && s.darktheme === '0' && s.currency === 'EUR' && s.source === 'novi-web',
      `${name} ${bookingPath.slice(BASE.length)}: wbpSettings ${JSON.stringify(s)}`);
    ok(wbp.width === wbp.vw && wbp.left === 0, `${name} ${bookingPath.slice(BASE.length)}: #wbproot je pune širine (${wbp.width} / ${wbp.vw} px)`);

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

    const pagesBefore = context.pages().length;
    await Promise.all([page.waitForURL((u) => u.href.startsWith(bookingPath)), button.click()]);
    ok(context.pages().length === pagesBefore, `${name} /${lang}/: klik otvara stranicu rezervacije u istoj kartici`);

    // booking traka s datumima
    await page.goto(`${BASE}/${lang}/`, { waitUntil: 'networkidle' });
    const bar = page.locator('.hero [data-booking-form]');
    await bar.locator('[data-checkin]').fill(iso(30));
    await bar.locator('[data-checkout]').fill(iso(32));
    await Promise.all([page.waitForURL((u) => u.href.startsWith(bookingPath)), bar.locator('[type="submit"]').click()]);
    await page.waitForLoadState('networkidle');
    const q = new URL(page.url()).searchParams;
    const merged = await page.evaluate(() => window.wbpSettings ?? {});
    ok(q.get('checkin_date') === iso(30) && q.get('checkout_date') === iso(32) && q.get('adults') === '2' && q.get('source') === 'novi-web'
      && merged.checkin_date === iso(30) && merged.checkout_date === iso(32) && merged.adults === '2'
      && context.pages().length === pagesBefore,
      `${name} /${lang}/: booking traka u istoj kartici šalje datume i goste u wbpSettings`);
    await page.close();
  }
  ok(oldHits.length === 0, `${name}: nijedan klik ne otvara stari booknow.php${oldHits.length ? ` (${oldHits.join(', ')})` : ''}`);
  await context.close();
}

await browser.close();
if (failed) {
  console.log(`\n✗ ${failed} neuspjelih provjera`);
  process.exitCode = 1;
} else console.log('\n✓ Sve provjere ugrađenog WebBookinga prolaze.');
