// Provjera endpointa za upite s obrazaca (POST /api/upit u chatbot-worker/src/upit.mjs), bez mreže: lažni fetch prema Resendu.
import { readFileSync } from 'node:fs';
import { createUpit, POSILJATELJ, PRIMATELJ, RESEND_URL } from '../chatbot-worker/src/upit.mjs';

let [passed, failed] = [0, 0];
const ok = (cond, msg) => {
  if (cond) passed++;
  else failed++;
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};
const IZVOR = 'https://hotel-zagi-pregled-g01w.pages.dev';
const zapisi = [];
const pozivi = [];
let odgovorResend = () => new Response(JSON.stringify({ id: 'test' }), { status: 200 });
const lazniFetch = async (url, init) => {
  pozivi.push({ url, init, body: JSON.parse(init.body) });
  return odgovorResend();
};
const upit = createUpit({ izvori: [IZVOR, 'https://hotel-zagi-web.pages.dev'], sol: 'test', kljuc: 'test-kljuc', fetchImpl: lazniFetch, zapis: (z) => zapisi.push(z) });
const polja = (extra = {}) => ({ form: 'restaurant', language: 'hr', name: 'Ana Horvat', email: 'ana@example.com', phone: '+385 91 111 2222', date: '2027-01-10', guests: '4', event_type: 'Rođendan', message: 'Molim ponudu za ručak.', consent: 'yes', website_url: '', ...extra });
const zahtjev = (data, { origin = IZVOR, method = 'POST', url = 'https://w.example/api/upit' } = {}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(data)) fd.append(k, v);
  return new Request(url, { method, body: method === 'POST' ? fd : undefined, headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': '203.0.113.5' } });
};
const posalji = async (data, opts) => {
  const r = await upit.fetch(zahtjev(data, opts));
  return { status: r.status, d: await r.json(), h: r.headers };
};

{
  const r = await posalji(polja());
  const p = pozivi.at(-1);
  ok(r.status === 200 && r.d.ok === true && r.h.get('access-control-allow-origin') === IZVOR, 'ispravan upit: 200 { ok: true } s CORS zaglavljem');
  ok(p?.url === RESEND_URL && p.init.headers.Authorization === 'Bearer test-kljuc', 'poziva Resend API s ključem');
  ok(p.body.from === POSILJATELJ && POSILJATELJ === 'Hotel Zagi – web obrazac <obrazac@zagi.hr>' && JSON.stringify(p.body.to) === JSON.stringify([PRIMATELJ]) && PRIMATELJ === 'recepcija@zagi.hr', 'šalje s obrazac@zagi.hr na recepcija@zagi.hr');
  ok(p.body.reply_to === 'ana@example.com', 'reply_to je e-mail gosta');
  ok(p.body.subject === 'Restoran – Ana Horvat', `predmet sadrži obrazac i ime (${p.body.subject})`);
  ok(['Ime i prezime: Ana Horvat', 'Telefon: +385 91 111 2222', 'Datum: 2027-01-10', 'Broj osoba: 4', 'Vrsta događaja: Rođendan', 'Molim ponudu za ručak.'].every((s) => p.body.text.includes(s)) && p.body.html.includes('Rođendan'), 'tekst i HTML sadrže sva polja');
}
for (const [form, naziv] of [['contact', 'Kontakt'], ['conference', 'Kongresna dvorana'], ['wellness', 'Wellness']]) {
  await posalji(polja({ form }));
  ok(pozivi.at(-1).body.subject === `${naziv} – Ana Horvat`, `obrazac ${form}: predmet „${naziv} – …”`);
}
{
  await posalji(polja({ name: '<b>Ana</b>', message: '<script>x</script>' }));
  const b = pozivi.at(-1).body;
  ok(!b.html.includes('<script>') && b.html.includes('&lt;script&gt;') && !b.html.includes('<b>Ana'), 'HTML e-maila escapira unos gosta');
}
{
  const prije = pozivi.length;
  const r = await posalji(polja({ website_url: 'http://spam.example' }));
  ok(r.status === 400 && r.d.ok === false && pozivi.length === prije, 'ispunjena zamka za spam: odbijeno, ništa se ne šalje');
  for (const [extra, opis] of [[{ consent: '' }, 'bez privole'], [{ email: 'nije-email' }, 'neispravan e-mail'], [{ name: '' }, 'bez imena'], [{ message: '' }, 'bez poruke'], [{ form: 'drugo' }, 'nepoznat obrazac'], [{ message: 'x'.repeat(5001) }, 'preduga poruka'], [{ name: 'x'.repeat(121) }, 'predugo ime'], [{ phone: 'abc' }, 'neispravan telefon']]) {
    const n = pozivi.length;
    const g = await posalji(polja(extra));
    ok(g.status === 400 && g.d.ok === false && pozivi.length === n, `${opis}: 400, ništa se ne šalje`);
  }
}
{
  const r = await posalji(polja(), { origin: 'https://tudja.example' });
  ok(r.status === 403 && !r.h.get('access-control-allow-origin'), 'nedopušten izvor: 403');
  const bez = await posalji(polja(), { origin: null });
  ok(bez.status === 403, 'bez izvora: 403');
  const prod = await posalji(polja(), { origin: 'https://hotel-zagi-web.pages.dev' });
  ok(prod.status === 200, 'produkcijski projekt hotel-zagi-web.pages.dev je dopušten izvor');
  const o = await upit.fetch(new Request('https://w.example/api/upit', { method: 'OPTIONS', headers: { Origin: IZVOR } }));
  ok(o.status === 204, 'OPTIONS s dopuštenog izvora: 204');
  const g = await posalji(polja(), { method: 'GET' });
  ok(g.status === 405, 'GET: 405');
  const j = await upit.fetch(new Request('https://w.example/api/upit', { method: 'POST', body: '{}', headers: { Origin: IZVOR, 'content-type': 'application/json' } }));
  ok(j.status === 415, 'JSON tijelo: 415');
}
{
  odgovorResend = () => new Response(JSON.stringify({ statusCode: 403, name: 'validation_error', message: 'The zagi.hr domain is not verified.' }), { status: 403 });
  const r = await posalji(polja());
  ok(r.status === 502 && r.d.ok === false && r.d.error === 'slanje_nije_uspjelo', 'Resend odbija (403): 502 { ok: false }');
  odgovorResend = () => new Response(JSON.stringify({ id: 'test' }), { status: 200 });
}
{
  const ogranicen = createUpit({ izvori: [IZVOR], sol: 'test', kljuc: 'k', fetchImpl: lazniFetch, zapis: () => {}, opcije: { dnevnoPoIp: 2 } });
  const s = [];
  for (let i = 0; i < 3; i++) s.push((await ogranicen.fetch(zahtjev(polja()))).status);
  ok(s[0] === 200 && s[1] === 200 && s[2] === 429, `dnevno ograničenje po IP adresi (${s.join(', ')})`);
  const bezKljuca = createUpit({ izvori: [IZVOR], sol: 'test', fetchImpl: lazniFetch, zapis: () => {} });
  ok((await bezKljuca.fetch(zahtjev(polja()))).status === 503, 'bez Resend ključa: 503');
}
{
  // Ulaz Workera usmjerava /api/upit prije chat aplikacije
  const src = readFileSync(new URL('../chatbot-worker/src/worker.mjs', import.meta.url), 'utf8');
  ok(/pathname === '\/api\/upit'/.test(src) && /env\.RESEND_API_KEY_ZAGI/.test(src) && src.indexOf('/api/upit') < src.indexOf('app ??= izgradi'), 'worker.mjs usmjerava /api/upit i čita tajnu RESEND_API_KEY_ZAGI');
  const toml = readFileSync(new URL('../chatbot-worker/wrangler.toml', import.meta.url), 'utf8');
  ok(/DOPUSTENI_IZVORI = "[^"]*https:\/\/hotel-zagi-pregled-g01w\.pages\.dev/.test(toml) && toml.includes('https://hotel-zagi-web.pages.dev'), 'wrangler.toml dopušta pregled i produkcijski projekt');
}
{
  const tekst = JSON.stringify(zapisi);
  ok(zapisi.length > 0 && !tekst.includes('ana@example.com') && !tekst.includes('Ana') && !tekst.includes('ručak') && !tekst.includes('203.0.113.5'), 'zapisnik ne sadrži osobne podatke ni IP adresu');
}

console.log(`\n${failed ? '✗' : '✓'} Endpoint obrazaca: ${passed} prolazi, ${failed} ne prolazi.`);
process.exitCode = failed ? 1 : 0;
