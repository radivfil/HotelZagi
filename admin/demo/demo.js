/**
 * Demo panela bez poslužitelja. Učitava se prije app.js i preuzima njegove pozive na /api/*:
 * čita iz snapshot.json, a izmjene čuva samo u localStorage ovog preglednika. Ništa se ne šalje na mrežu.
 * Pravila spremanja su ista kao u lokalnom panelu (potvrda prijevoda, obavezna polja, bez cijena).
 */
const KEY = 'zagi-admin-demo';
const LANGS = ['hr', 'en', 'pl'];
const TRANSLATIONS = ['en', 'pl'];
const NAMES = { hr: 'hrvatski', en: 'engleski', pl: 'poljski' };

class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const realFetch = window.fetch.bind(window);
let loading;
const snapshot = () =>
  (loading ??= realFetch('snapshot.json')
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .catch(() => {
      loading = undefined;
      throw new UserError('Sadržaj se ne može učitati. Provjerite internetsku vezu i osvježite stranicu.', 503);
    }));

// ---------------------------------------------------------------- izmjene u pregledniku
// { offers: [id], news: [id], deleted: [id], entries: { [id]: { version, texts: {hr, en, pl}, neutral, images, confirmed: {en, pl}, created: [jezik] } } }

function readState() {
  try {
    const state = JSON.parse(localStorage.getItem(KEY));
    if (state?.entries && Array.isArray(state.offers)) return { news: [], deleted: [], ...state };
  } catch {}
  return { offers: [], news: [], deleted: [], entries: {} };
}

function writeState(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    throw new UserError('Preglednik ne može spremiti izmjenu: pohrana je puna ili isključena. Pokušajte bez nove fotografije ili vratite izvorno stanje.');
  }
}

const emptyChange = () => ({ version: 0, texts: { hr: {}, en: {}, pl: {} }, neutral: {}, images: {}, confirmed: { en: {}, pl: {} }, created: [] });

/** Kratki otisak hrvatskog izvornika (uz opis slike i same slike), za oznaku „treba ažurirati”. */
function fingerprint(text, src) {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify([text, src ?? ''])) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(36);
}

/** Sva tekstualna polja unosa, uključujući opise slika. */
const textsOf = (entry) => entry.groups.flatMap((g) => g.fields.filter((f) => f.type !== 'neutral').map((f) => (f.type === 'image' ? { f: f.alt, image: f, group: g } : { f, group: g })));
const fieldsOf = (entry, type) => entry.groups.flatMap((g) => g.fields).filter((f) => f.type === type);
const neutralOf = (entry, path) => fieldsOf(entry, 'neutral').find((f) => f.path === path)?.value;
const labelOf = ({ f, group }) => `${group.title} – ${f.label}`;

/** Unos iz snimka s primijenjenim izmjenama. */
function view(snap, state, id, change = state.entries[id] ?? emptyChange()) {
  const base = state.deleted.includes(id)
    ? undefined
    : Object.hasOwn(snap.entries, id)
      ? snap.entries[id]
      : state.offers.includes(id)
        ? snap.newOffer
        : state.news.includes(id)
          ? snap.newNews
          : undefined;
  if (!base) throw new UserError('Unos ne postoji.', 404);
  const entry = { ...structuredClone(base), id, version: change.version };
  entry.missing = entry.missing.filter((l) => !change.created.includes(l));
  const original = new Map(textsOf(entry).map(({ f, image }) => [f, fingerprint(f.values.hr, image?.src)]));
  for (const f of fieldsOf(entry, 'image')) f.src = change.images[f.path] ?? f.src;
  for (const f of fieldsOf(entry, 'neutral')) f.value = change.neutral[f.path] ?? f.value;
  for (const { f, image, group } of textsOf(entry)) {
    const oldHr = f.values.hr;
    for (const l of LANGS) f.values[l] = change.texts[l][f.path] ?? f.values[l];
    const now = fingerprint(f.values.hr, image?.src);
    f.stale = TRANSLATIONS.filter((l) => {
      if (f.untracked || entry.missing.includes(l) || (!f.values.hr && !f.values[l])) return false;
      return (change.confirmed[l][f.path] ?? (f.stale.includes(l) ? null : original.get(f))) !== now;
    });
    // Nazivi jela, sadržaja i odjeljaka ujedno su naslovi skupina
    if (oldHr && /^(dishes\.items|facilities|sections)\.\d+\.(name|heading)$/.test(f.path)) group.title = group.title.replace(oldHr, () => f.values.hr);
    if (f.path === entry.titlePath) entry.title = f.values.hr;
  }
  return entry;
}

function overview(snap, state) {
  return snap.overview.map((section) => {
    const ids = section.entries.map((e) => e.id);
    if (section.id === 'ponude') ids.push(...state.offers.filter((id) => !ids.includes(id)));
    if (section.id === 'aktualno') ids.push(...state.news.filter((id) => !ids.includes(id)));
    const entries = ids.filter((id) => !state.deleted.includes(id)).map((id) => view(snap, state, id));
    return {
      id: section.id,
      title: section.title,
      images: entries.flatMap((e) => fieldsOf(e, 'image')).length,
      entries: entries
        .sort((a, b) => Number(!!a.titlePath) - Number(!!b.titlePath) || String(neutralOf(b, 'date') ?? '').localeCompare(String(neutralOf(a, 'date') ?? '')) || (neutralOf(a, 'order') ?? 0) - (neutralOf(b, 'order') ?? 0))
        .map((e) => ({
          id: e.id,
          title: e.title,
          offerStatus: e.id.startsWith('ponuda/') ? neutralOf(e, 'status') : undefined,
          newsStatus: e.id.startsWith('objava/') ? neutralOf(e, 'status') : undefined,
          date: e.id.startsWith('objava/') ? neutralOf(e, 'date') : undefined,
          status: Object.fromEntries(TRANSLATIONS.map((l) => [l, { missing: e.missing.includes(l), stale: textsOf(e).filter(({ f }) => f.stale.includes(l)).map((t) => ({ path: t.f.path, label: labelOf(t) })) }])),
        })),
    };
  });
}

// ---------------------------------------------------------------- provjera unosa

const clean = (s) => s.normalize('NFC').replace(/[​-‍⁠﻿­]/g, '').replace(/[  \t]/g, ' ').replace(/‑/g, '-').trim();

function parseText(f, label, raw) {
  const value = f.lines ? raw.split(/\r?\n/).map(clean).filter(Boolean).join('\n') : clean(raw.replace(/\s*\r?\n\s*/g, f.multiline ? '\n' : ' '));
  if (value.length > 20000) throw new UserError(`${label}: tekst je predugačak.`);
  if (/\d\s*(€|eur\b|eura\b|euro\b|kn\b)|€\s*\d/i.test(["Nedjeljni švedski stol košta 28 € po osobi.","The Sunday buffet costs 28 € per person.","Niedzielny szwedzki stół kosztuje 28 € od osoby."].reduce((s, phrase) => s.replaceAll(phrase, ''), value))) throw new UserError(`${label}: cijene se ne objavljuju na stranici bez potvrde vlasnika.`);
  return value;
}

function parseNeutral(f, raw) {
  if (f.input === 'checkbox') return raw === true;
  const value = String(raw ?? '').trim();
  if (!value) {
    if (f.optional) return '';
    throw new UserError(`${f.label}: polje je obavezno.`);
  }
  if (f.input !== 'number') return value; // izbornik, datum i vrijeme ograničava sam preglednik
  const n = Number(value);
  if (!Number.isInteger(n) || n < f.min || n > 999) throw new UserError(`${f.label}: upišite cijeli broj od ${f.min} do 999.`);
  return n;
}

/** Smanjena kopija fotografije koja stane u localStorage; original ne napušta uređaj. */
async function shrink(f, base64) {
  let bitmap;
  try {
    const type = { '/9j/': 'image/jpeg', iVBO: 'image/png', UklG: 'image/webp' }[base64.slice(0, 4)];
    if (!type) throw new Error('vrsta');
    bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type }));
  } catch {
    throw new UserError(`${f.label}: datoteka nije ispravna JPG, PNG ili WebP slika.`);
  }
  if (bitmap.width < 600) throw new UserError(`${f.label}: slika je premala (${bitmap.width} px). Potrebno je barem 600 px širine.`);
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = Math.max(1, Math.round((bitmap.height * 800) / bitmap.width));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.75);
}

/** Pravila baze znanja: status prati odgovor, a kontakti su samo službeni. */
function checkQuestion(snap, entry) {
  const value = (path, l) => textsOf(entry).find(({ f }) => f.path === path).f.values[l];
  const status = neutralOf(entry, 'status');
  const answer = value('odgovor', 'hr');
  if ((status === 'čeka odgovor hotela') === !!answer) throw new UserError(`Status „${status}” ne odgovara ${answer ? 'upisanom' : 'praznom'} odgovoru.`);
  const digits = (s) => s.replace(/\D/g, '').replace(/^00/, '').replace(/^385/, '').replace(/^0/, '');
  const phones = snap.contacts.phones.map(digits);
  for (const l of LANGS) {
    const all = ['pitanje', 'odgovor', 'kljucne_rijeci'].map((p) => value(p, l)).join('\n');
    if ((all.match(/(?:\+|\b0)\d[\d\s./()-]{6,}\d/g) ?? []).some((n) => !phones.includes(digits(n)))) throw new UserError(`Telefon nije službeni kontakt hotela (${NAMES[l]}).`);
    if ((all.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).some((m) => !snap.contacts.emails.includes(m))) throw new UserError(`E-mail nije službeni kontakt hotela (${NAMES[l]}).`);
  }
}

/** Ista ograničenja kao checkNews u admin/model.mjs (shema kolekcije news). */
function checkNews(entry, l) {
  const value = (path) => textsOf(entry).find(({ f }) => f.path === path).f.values[l];
  for (const [path, label, max] of [['title', 'Naslov', 120], ['summary', 'Sažetak', 300]]) {
    const v = value(path);
    if (v.length > max) throw new UserError(`${label} (${NAMES[l]}): najviše ${max} znakova.`);
    if (v.length < 3) throw new UserError(`${label} (${NAMES[l]}): barem 3 znaka.`);
  }
}

// ---------------------------------------------------------------- spremanje

async function save(snap, id, body) {
  const images = {};
  const initial = view(snap, readState(), id);
  for (const [path, base64] of Object.entries(body.images)) images[path] = await shrink(fieldsOf(initial, 'image').find((f) => f.path === path), base64);

  // Od ovdje bez čekanja, da se druga kartica ne umiješa između čitanja i zapisa
  const state = readState();
  const before = view(snap, state, id);
  if (body.version !== before.version) throw new UserError('Sadržaj je u međuvremenu promijenjen. Osvježite stranicu i ponovite izmjenu.', 409);
  const change = structuredClone(state.entries[id] ?? emptyChange());
  const confirmed = { en: new Set(body.confirm.en), pl: new Set(body.confirm.pl) };
  const created = before.missing.filter((l) => confirmed[l].size || Object.values(body.texts[l]).some((v) => v.trim()));
  const active = LANGS.filter((l) => !before.missing.includes(l) || created.includes(l));
  change.created.push(...created);
  change.version++;

  for (const l of active) {
    for (const t of textsOf(before)) {
      const { f } = t;
      if (!Object.hasOwn(body.texts[l], f.path)) continue;
      const value = parseText(f, labelOf(t), body.texts[l][f.path]);
      if (value === f.values[l]) continue;
      if (l !== 'hr' && !f.untracked && !confirmed[l].has(f.path)) throw new UserError(`${labelOf(t)} (${NAMES[l]}): označite da ste prijevod provjerili.`);
      change.texts[l][f.path] = value;
    }
  }
  for (const f of fieldsOf(before, 'neutral')) if (Object.hasOwn(body.neutral, f.path)) change.neutral[f.path] = parseNeutral(f, body.neutral[f.path]);
  Object.assign(change.images, images);

  const after = view(snap, state, id, change);
  const from = neutralOf(after, 'validFrom');
  const to = neutralOf(after, 'validTo');
  if (from && to && to < from) throw new UserError('„Vrijedi do” ne može biti prije „Vrijedi od”.');
  for (const f of fieldsOf(after, 'neutral')) {
    if (/^hours\.\d+\.opens$/.test(f.path) && neutralOf(after, f.path.replace('opens', 'closes')) <= f.value) throw new UserError(`${f.label.replace(/: od$/, '')}: kraj radnog vremena mora biti nakon početka.`);
  }
  const old = new Map(textsOf(before).map(({ f }) => [f.path, f.values]));
  for (const l of active) {
    for (const t of textsOf(after)) {
      const { f, image } = t;
      const value = f.values[l];
      const label = `${labelOf(t)} (${NAMES[l]})`;
      if (created.includes(l) && f.values.hr && (!value || !confirmed[l].has(f.path))) throw new UserError(`${label}: ponuda se na tom jeziku objavljuje tek kad su prevedena i potvrđena sva polja.`);
      if (image) {
        if (image.src && value.length < 3) throw new UserError(`${label}: upišite opis slike, barem 3 znaka.`);
        if (!image.src && value) throw new UserError(`${label}: najprije odaberite sliku.`);
      } else if (!f.optional && !value && old.get(f.path)[l]) throw new UserError(`${label}: polje je obavezno.`);
      if (l !== 'hr' && confirmed[l].has(f.path)) change.confirmed[l][f.path] = fingerprint(f.values.hr, image?.src);
    }
  }
  if (id.startsWith('pitanje/')) checkQuestion(snap, after);
  if (id.startsWith('objava/')) for (const l of active) checkNews(after, l);

  state.entries[id] = change;
  writeState(state);
  return { ok: true, warning: 'Spremljeno samo u ovom pregledniku. Stranica hotela nije promijenjena.' };
}

function createOffer(snap, body) {
  const title = parseText({}, 'Naslov', body.title);
  const summary = parseText({}, 'Kratki opis', body.summary);
  const slug = title.toLowerCase().replace(/đ/g, 'd').replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '');
  if (!slug || !summary) throw new UserError('Upišite naslov i kratki opis ponude.');
  const state = readState();
  const offers = overview(snap, state).find((s) => s.id === 'ponude').entries.map((e) => e.id).filter((id) => id.startsWith('ponuda/'));
  let id = `ponuda/${slug}`;
  for (let i = 2; offers.includes(id); i++) id = `ponuda/${slug}-${i}`;
  const change = emptyChange();
  Object.assign(change.texts.hr, { title, summary });
  change.neutral.order = Math.max(0, ...offers.map((o) => neutralOf(view(snap, state, o), 'order') || 0)) + 1;
  state.offers.push(id);
  state.entries[id] = change;
  writeState(state);
  return { id };
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zagreb' }).format(new Date());

function createNews(snap, body) {
  const title = parseText({}, 'Naslov', body.title);
  const summary = parseText({}, 'Sažetak', body.summary);
  const slug = title.toLowerCase().replace(/đ/g, 'd').replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '');
  if (!slug || !summary) throw new UserError('Upišite naslov i sažetak objave.');
  if (title.length > 120) throw new UserError('Naslov: najviše 120 znakova.');
  if (summary.length > 300) throw new UserError('Sažetak: najviše 300 znakova.');
  const state = readState();
  const taken = [...Object.keys(snap.entries), ...state.news].filter((id) => id.startsWith('objava/'));
  let id = `objava/${slug}`;
  for (let i = 2; taken.includes(id); i++) id = `objava/${slug}-${i}`;
  const change = emptyChange();
  Object.assign(change.texts.hr, { title, summary });
  change.neutral.date = today();
  state.news.push(id);
  state.deleted = state.deleted.filter((d) => d !== id);
  state.entries[id] = change;
  writeState(state);
  return { id };
}

function deleteNews(snap, id, body) {
  if (!id?.startsWith('objava/')) throw new UserError('Brisati se mogu samo objave iz cjeline Aktualno.');
  const state = readState();
  if (body?.version !== view(snap, state, id).version) throw new UserError('Sadržaj je u međuvremenu promijenjen. Osvježite stranicu i ponovite brisanje.', 409);
  if (state.news.includes(id)) state.news = state.news.filter((n) => n !== id);
  else state.deleted.push(id);
  delete state.entries[id];
  writeState(state);
  return { ok: true };
}

// ---------------------------------------------------------------- zamjena za poslužitelj

window.fetch = async (input, init) => {
  if (typeof input !== 'string' || !input.startsWith('/api/')) return realFetch(input, init);
  const url = new URL(input, location.origin);
  const id = url.searchParams.get('id');
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  try {
    const snap = await snapshot();
    const body = init?.body && JSON.parse(init.body);
    if (url.pathname === '/api/overview') return json(overview(snap, readState()));
    if (url.pathname === '/api/offer') return json(createOffer(snap, body));
    if (url.pathname === '/api/news') return json(createNews(snap, body));
    if (url.pathname === '/api/news-delete') return json(deleteNews(snap, id, body));
    return json(body ? await save(snap, id, body) : view(snap, readState(), id));
  } catch (e) {
    if (!(e instanceof UserError)) console.error(e);
    return json({ error: e instanceof UserError ? e.message : 'Neočekivana greška u demo panelu. Osvježite stranicu ili vratite izvorno stanje.' }, e.status ?? 500);
  }
};

let resetting = false;
// Registrirano prije app.js: nakon potvrđenog vraćanja preglednik ne pita još jednom za nespremljene izmjene
addEventListener('beforeunload', (ev) => resetting && ev.stopImmediatePropagation());
document.getElementById('demo-reset').addEventListener('click', () => {
  if (!confirm('Obrisati sve izmjene iz ovog preglednika i vratiti izvorno stanje?')) return;
  const { offers, news } = readState();
  try {
    localStorage.removeItem(KEY);
  } catch {}
  resetting = true;
  // Ponuda dodana u demu više ne postoji
  if (offers.some((id) => decodeURIComponent(location.hash) === `#/unos/${id}`)) history.replaceState(null, '', '#/cjelina/ponude');
  // Isto za objavu dodanu u demu
  if (news.some((id) => decodeURIComponent(location.hash) === `#/unos/${id}`)) history.replaceState(null, '', '#/cjelina/aktualno');
  location.reload();
});
