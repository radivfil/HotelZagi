/**
 * Čitanje i spremanje sadržaja te oznake „treba ažurirati”.
 *
 * Za svako prevedeno polje admin/prijevodi.json čuva otisak hrvatskog teksta prema kojem je prijevod
 * zadnji put potvrđen. Ako se sadašnji hrvatski tekst razlikuje od tog otiska, prijevod treba ažurirati.
 * Zato se oznaka pojavi i kad netko hrvatski tekst promijeni izravno u datoteci, mimo panela.
 * Stranica čita samo src/content, pa do potvrde prikazuje stari prijevod.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { validate, BUFFET_PRICES } from '../src/chatbot/knowledge/validate.ts';
import { LANGS, SECTIONS, TRANSLATIONS, formatHours } from './fields.mjs';

/** Greška koju korisnik može ispraviti; poruka se prikazuje u panelu. */
export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const NAMES = { hr: 'hrvatski', en: 'engleski', pl: 'poljski' };
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const get = (obj, p) => p.split('.').reduce((o, k) => o?.[k], obj);

function set(obj, p, value) {
  const keys = p.split('.');
  const last = keys.pop();
  const parents = [];
  let o = obj;
  for (const k of keys) {
    if (o[k] === undefined) {
      if (value === undefined) return;
      o[k] = {};
    }
    parents.push([o, k]);
    o = o[k];
  }
  if (value !== undefined) {
    o[last] = value;
    return;
  }
  delete o[last];
  // ukloni prazan roditelj (npr. schedule bez dana i vremena)
  const [parent, key] = parents.at(-1) ?? [];
  if (parent && !Array.isArray(parent) && Object.keys(o).length === 0) delete parent[key];
}

const isEmpty = (v) => v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
/** Uklanja nevidljive znakove iz zalijepljenog teksta (nerazdvojive razmake dodaje sama stranica). */
const clean = (s) => s.normalize('NFC').replace(/[​-‍⁠﻿­]/g, '').replace(/[  \t]/g, ' ').replace(/‑/g, '-').trim();
const PRICE = /\d\s*(€|eur\b|eura\b|kn\b)|€\s*\d/i;

function parseText(field, raw) {
  if (typeof raw !== 'string' || raw.length > 20000) throw new UserError(`${field.label}: neispravan unos.`);
  const value = field.lines ? raw.split(/\r?\n/).map(clean).filter(Boolean) : clean(raw.replace(/\s*\r?\n\s*/g, field.multiline ? '\n' : ' '));
  if (PRICE.test(Object.values(BUFFET_PRICES).reduce((s, phrase) => s.replaceAll(phrase, ''), [value].flat().join('\n')))) throw new UserError(`${field.label}: cijene se ne objavljuju na stranici bez potvrde vlasnika.`);
  return value;
}

function parseNeutral(field, raw) {
  const fail = (why) => new UserError(`${field.label}: ${why}`);
  if (field.input === 'checkbox') {
    if (typeof raw !== 'boolean') throw fail('neispravan unos.');
    return raw;
  }
  const value = String(raw ?? '').trim();
  if (!value) {
    if (field.optional) return undefined;
    throw fail('polje je obavezno.');
  }
  if (field.input === 'select' && !Object.hasOwn(field.options, value)) throw fail('nepoznata vrijednost.');
  if (field.input === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw fail('upišite vrijeme u obliku 11:00.');
  if (field.input === 'date' && !(/^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value))) throw fail('neispravan datum.');
  if (field.input === 'number') {
    const n = Number(value);
    if (!Number.isInteger(n) || n < field.min || n > 999) throw fail(`upišite cijeli broj od ${field.min} do 999.`);
    return n;
  }
  return value;
}

/** Ograničenja iz sheme kolekcije news (src/content.config.ts), da build ne padne zbog unosa iz panela. */
function checkNews(doc, lang) {
  if (String(doc.title ?? '').length > 120) throw new UserError(`Naslov (${lang}): najviše 120 znakova.`);
  if (String(doc.title ?? '').length < 3) throw new UserError(`Naslov (${lang}): barem 3 znaka.`);
  if (String(doc.summary ?? '').length > 300) throw new UserError(`Sažetak (${lang}): najviše 300 znakova.`);
  if (String(doc.summary ?? '').length < 3) throw new UserError(`Sažetak (${lang}): barem 3 znaka.`);
}

const slugify = (s) =>
  s.toLowerCase().replace(/đ/g, 'd').replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');

export function createModel(root) {
  const contentDir = path.join(root, 'src', 'content');
  const uploadsDir = path.join(root, 'public', 'uploads');
  const stateFile = path.join(root, 'admin', 'prijevodi.json');

  const fileFor = (source, name, lang) => path.join(contentDir, source.file.replace('{lang}', lang).replace('*', name ?? ''));
  const readText = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
  const readState = () => JSON.parse(readText(stateFile) ?? '{}');
  /** Zapis kroz privremenu datoteku, da prekid ne ostavi pola JSON-a. */
  const write = (file, data) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, data);
    renameSync(`${file}.tmp`, file);
  };
  const writeJson = (file, data) => write(file, `${JSON.stringify(data, null, 2)}\n`);

  // Baza znanja chatbota: jedna datoteka s popisom stavki { id, status …, hr: {}, en: {}, pl: {} }
  const readItems = (source) => JSON.parse(readText(path.join(root, source.items)) ?? '[]');
  const itemDoc = ({ status, datum_provjere, gumb_rezervacija, ...item }, lang) => ({ status, datum_provjere, gumb_rezervacija, ...item[lang] });
  function updatedItems(entry, stale) {
    const items = readItems(entry.source);
    const item = items.find((i) => i.id === entry.name);
    const { status, datum_provjere, gumb_rezervacija } = entry.docs.hr;
    Object.assign(item, { status, datum_provjere: datum_provjere ?? '' });
    if (gumb_rezervacija) item.gumb_rezervacija = true;
    else delete item.gumb_rezervacija;
    for (const l of LANGS) item[l] = { pitanje: entry.docs[l].pitanje ?? '', odgovor: entry.docs[l].odgovor ?? '', kljucne_rijeci: entry.docs[l].kljucne_rijeci ?? [] };
    for (const l of TRANSLATIONS) item.pregled[l] = stale(l) ? 'treba pregled' : 'pregledano';
    const { phones, emails } = JSON.parse(readText(path.join(contentDir, 'settings', 'global.json')));
    const problem = validate(items, { phones: Object.values(phones), emails: Object.values(emails) }).find((p) => p.startsWith(`${entry.name}:`));
    if (problem) throw new UserError(`Pitanje ${problem}.`);
    return items;
  }

  /** Svi unosi. Oznake dolaze samo s popisa datoteka, pa zahtjev ne može zadati proizvoljnu putanju. */
  function entries() {
    return SECTIONS.flatMap((section) =>
      section.sources.flatMap((source) => {
        if (source.items) return readItems(source).map((i) => ({ id: `${source.id}/${i.id}`, name: i.id, section, source }));
        if (!source.file.includes('*')) return [{ id: source.id, section, source }];
        const dir = path.dirname(fileFor(source, 'x', 'hr'));
        if (!existsSync(dir)) return [];
        return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ id: `${source.id}/${f.slice(0, -5)}`, name: f.slice(0, -5), section, source }));
      }),
    );
  }

  function load(id) {
    const entry = entries().find((e) => e.id === id);
    if (!entry) throw new UserError('Unos ne postoji.', 404);
    const confirmed = readState()[id] ?? {};
    if (entry.source.items) {
      const item = readItems(entry.source).find((i) => i.id === entry.name);
      return { ...entry, docs: Object.fromEntries(LANGS.map((l) => [l, itemDoc(item, l)])), confirmed, version: hash([item, confirmed]) };
    }
    const raw = Object.fromEntries(LANGS.map((l) => [l, readText(fileFor(entry.source, entry.name, l))]));
    const docs = Object.fromEntries(LANGS.map((l) => [l, raw[l] === undefined ? undefined : JSON.parse(raw[l])]));
    return { ...entry, docs, confirmed, version: hash([raw, confirmed]) };
  }

  const groupsOf = (entry) => entry.source.spec(entry.docs.hr);
  /** Opis slike je tekstualno polje: prevodi se i označava kao svako drugo. */
  const altField = (f) => ({ type: 'text', path: `${f.path}.alt`, label: `${f.label}: opis slike`, image: f.path, optional: true });
  const textFields = (groups) =>
    groups.flatMap((g) => g.fields.flatMap((f) => (f.type === 'text' ? [f] : f.type === 'image' ? [altField(f)] : [])).map((f) => ({ ...f, label: `${g.title} – ${f.label}` })));
  /** Izvornik za usporedbu; uz opis slike ide i sama slika, pa nova slika traži provjeru prijevoda opisa. */
  const sourceHash = (doc, f) => {
    const value = get(doc, f.path);
    return hash([isEmpty(value) ? null : value, f.image ? (get(doc, `${f.image}.src`) ?? null) : null]);
  };
  const isStale = (entry, lang, f) => {
    if (f.untracked) return false; // ključni izrazi nisu prijevod
    const bothEmpty = isEmpty(get(entry.docs.hr, f.path)) && isEmpty(get(entry.docs[lang], f.path));
    return !bothEmpty && entry.confirmed[lang]?.[f.path] !== sourceHash(entry.docs.hr, f);
  };

  const titleOf = (entry) => entry.source.title ?? entry.docs.hr[entry.source.titlePath];

  function status(entry) {
    const fields = textFields(groupsOf(entry));
    return Object.fromEntries(
      TRANSLATIONS.map((lang) => [
        lang,
        entry.docs[lang] ? { missing: false, stale: fields.filter((f) => isStale(entry, lang, f)).map((f) => ({ path: f.path, label: f.label })) } : { missing: true, stale: [] },
      ]),
    );
  }

  return {
    /** Izbornik i pregled polja koja treba ažurirati, po jeziku. */
    overview() {
      const all = entries().map((e) => load(e.id));
      return SECTIONS.map((section) => ({
        id: section.id,
        title: section.title,
        images: all.filter((e) => e.section === section).flatMap((e) => groupsOf(e).flatMap((g) => g.fields)).filter((f) => f.type === 'image').length,
        entries: all
          .filter((e) => e.section === section)
          // Objave: najnovije prve; ostalo po redoslijedu
          .sort((a, b) => Number(!a.source.title) - Number(!b.source.title) || String(b.docs.hr.date ?? '').localeCompare(String(a.docs.hr.date ?? '')) || (a.docs.hr.order ?? 0) - (b.docs.hr.order ?? 0))
          .map((e) => ({
            id: e.id,
            title: titleOf(e),
            offerStatus: e.source.id === 'ponuda' ? e.docs.hr.status : undefined,
            newsStatus: e.source.id === 'objava' ? e.docs.hr.status : undefined,
            date: e.source.id === 'objava' ? e.docs.hr.date : undefined,
            status: status(e),
          })),
      }));
    },

    entry(id) {
      const entry = load(id);
      const view = (f) => ({
        ...f,
        values: Object.fromEntries(LANGS.map((l) => [l, [get(entry.docs[l], f.path) ?? ''].flat().join('\n')])),
        stale: TRANSLATIONS.filter((l) => entry.docs[l] && isStale(entry, l, f)),
      });
      return {
        id,
        title: titleOf(entry),
        section: entry.section.id,
        version: entry.version,
        missing: TRANSLATIONS.filter((l) => !entry.docs[l]),
        groups: groupsOf(entry).map((g) => ({
          title: g.title,
          fields: g.fields.map((f) => {
            if (f.type === 'text') return view(f);
            if (f.type === 'image') return { ...f, src: get(entry.docs.hr, `${f.path}.src`), alt: view(altField(f)) };
            return { ...f, value: get(entry.docs.hr, f.path) ?? (f.input === 'checkbox' ? false : '') };
          }),
        })),
      };
    },

    /**
     * Sprema samo poslane izmjene: { version, texts: {hr, en, pl}, confirm: {en: [], pl: []}, neutral, images }.
     * Prvo se sve provjeri, a tek onda zapisuje. Prijevod bez potvrde osobe se odbija.
     */
    async save(id, { version, texts = {}, confirm = {}, neutral = {}, images = {} }) {
      const entry = load(id);
      if (version !== entry.version) throw new UserError('Sadržaj je u međuvremenu promijenjen. Osvježite stranicu i ponovite izmjenu.', 409);
      const before = structuredClone(entry.docs);
      const { docs } = entry;
      const groups = groupsOf(entry);
      const all = groups.flatMap((g) => g.fields);
      const fields = textFields(groups);
      const pick = (list, p) => {
        const f = list.find((x) => x.path === p);
        if (!f) throw new UserError(`Nepoznato polje: ${p}`);
        return f;
      };
      const confirmed = Object.fromEntries(TRANSLATIONS.map((l) => [l, new Set(confirm[l] ?? [])]));
      for (const l of TRANSLATIONS) confirmed[l].forEach((p) => pick(fields, p));

      // Prvi prijevod nove ponude: datoteka nastaje tek kad su potvrđena sva popunjena polja
      const created = TRANSLATIONS.filter((l) => !docs[l] && (Object.values(texts[l] ?? {}).some((v) => String(v).trim()) || confirmed[l].size));
      for (const l of created) {
        docs[l] = structuredClone(docs.hr);
        for (const f of fields) set(docs[l], f.path, f.keepEmpty ? [] : undefined);
      }
      const active = LANGS.filter((l) => docs[l]);

      for (const l of active) {
        for (const [p, raw] of Object.entries(texts[l] ?? {})) {
          const f = pick(fields, p);
          const value = parseText(f, raw);
          const old = get(docs[l], p);
          if (same(value, old) || (isEmpty(value) && isEmpty(old))) continue;
          if (l !== 'hr' && !f.untracked && !confirmed[l].has(p)) throw new UserError(`${f.label} (${NAMES[l]}): označite da ste prijevod provjerili.`);
          set(docs[l], p, isEmpty(value) && !f.keepEmpty ? undefined : value);
        }
      }

      for (const [p, raw] of Object.entries(neutral)) {
        const value = parseNeutral(pick(all.filter((f) => f.type === 'neutral'), p), raw);
        for (const l of active) set(docs[l], p, value);
      }
      if (docs.hr.validFrom && docs.hr.validTo && docs.hr.validTo < docs.hr.validFrom) throw new UserError('„Vrijedi do” ne može biti prije „Vrijedi od”.');
      if (entry.source.id === 'objava') for (const l of active) checkNews(docs[l], NAMES[l]);
      docs.hr.hours?.forEach((h, i) => {
        const old = before.hr.hours[i];
        if (h.opens === old.opens && h.closes === old.closes) return;
        if (h.closes <= h.opens) throw new UserError(`${h.days}: kraj radnog vremena mora biti nakon početka.`);
        for (const l of active) docs[l].hours[i].time = formatHours[l](h.opens, h.closes);
      });

      const uploads = [];
      for (const [p, base64] of Object.entries(images)) {
        const f = pick(all.filter((x) => x.type === 'image'), p);
        let jpeg;
        try {
          const input = sharp(Buffer.from(String(base64), 'base64'), { limitInputPixels: 60e6 });
          const { format, width } = await input.metadata();
          if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error(format);
          if (width < 600) throw new UserError(`${f.label}: slika je premala (${width} px). Potrebno je barem 600 px širine.`);
          // Nova datoteka bez EXIF podataka (lokacija, uređaj), okrenuta kako treba
          jpeg = await input.rotate().resize({ width: 2400, withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 86 }).toBuffer();
        } catch (e) {
          throw e instanceof UserError ? e : new UserError(`${f.label}: datoteka nije ispravna JPG, PNG ili WebP slika.`);
        }
        const name = `${slugify(id)}-${slugify(p.replace(/\.?image$/, '')) || 'glavna'}-${createHash('sha256').update(jpeg).digest('hex').slice(0, 8)}.jpg`;
        uploads.push([path.join(uploadsDir, f.dir, name), jpeg]);
        for (const l of active) set(docs[l], `${p}.src`, `/uploads/${f.dir}/${name}`);
      }

      for (const l of active) {
        for (const f of fields) {
          const value = get(docs[l], f.path);
          const changed = !same(value, get(before[l], f.path));
          // Nova jezična datoteka objavljuje se samo cijela
          if (created.includes(l) && !isEmpty(get(docs.hr, f.path)) && (isEmpty(value) || !confirmed[l].has(f.path))) {
            throw new UserError(`${f.label} (${NAMES[l]}): ponuda se na tom jeziku objavljuje tek kad su prevedena i potvrđena sva polja.`);
          }
          if (f.image) {
            if (get(docs[l], `${f.image}.src`) ? String(value ?? '').length < 3 : !isEmpty(value)) {
              throw new UserError(`${f.label} (${NAMES[l]}): ${isEmpty(value) || value.length < 3 ? 'upišite opis slike, barem 3 znaka' : 'najprije odaberite sliku'}.`);
            }
          } else if (!f.optional && isEmpty(value) && changed) throw new UserError(`${f.label} (${NAMES[l]}): polje je obavezno.`);
        }
      }

      const state = readState();
      const marks = structuredClone(state[id] ?? {});
      for (const l of TRANSLATIONS) for (const p of confirmed[l]) (marks[l] ??= {})[p] = sourceHash(docs.hr, pick(fields, p));

      if (entry.source.items) {
        const after = { ...entry, confirmed: marks };
        writeJson(path.join(root, entry.source.items), updatedItems(entry, (l) => fields.some((f) => isStale(after, l, f))));
      }
      for (const [file, data] of uploads) write(file, data);
      for (const l of active) if (!entry.source.items && !same(docs[l], before[l])) writeJson(fileFor(entry.source, entry.name, l), docs[l]);
      if (!same(marks, state[id] ?? {})) writeJson(stateFile, { ...state, [id]: marks });
      return { images: uploads.length };
    },

    /** Nova ponuda nastaje arhivirana i samo na hrvatskom; objavljuje se promjenom statusa. */
    createOffer({ title, summary }) {
      const source = SECTIONS.flatMap((s) => s.sources).find((s) => s.id === 'ponuda');
      const data = { title: parseText({ label: 'Naslov' }, title ?? ''), summary: parseText({ label: 'Kratki opis' }, summary ?? '') };
      const base = slugify(data.title);
      if (!base || !data.summary) throw new UserError('Upišite naslov i kratki opis ponude.');
      const taken = new Set(entries().filter((e) => e.source === source).map((e) => e.name));
      let name = base;
      for (let i = 2; taken.has(name); i++) name = `${base}-${i}`;
      const order = Math.max(0, ...[...taken].map((n) => load(`ponuda/${n}`).docs.hr.order ?? 0)) + 1;
      writeJson(fileFor(source, name, 'hr'), { id: name, type: 'ostalo', ...data, details: [], status: 'arhivirano', featured: false, order, example: false });
      return { id: `ponuda/${name}` };
    },

    /** Nova objava za Aktualno: nastaje skrivena i samo na hrvatskom, s današnjim datumom; objavljuje se promjenom oznake aktivnosti. */
    createNews({ title, summary }) {
      const source = SECTIONS.flatMap((s) => s.sources).find((s) => s.id === 'objava');
      const data = { title: parseText({ label: 'Naslov' }, title ?? ''), summary: parseText({ label: 'Sažetak' }, summary ?? '') };
      const base = slugify(data.title);
      if (!base || !data.summary) throw new UserError('Upišite naslov i sažetak objave.');
      checkNews(data, NAMES.hr);
      const taken = new Set(entries().filter((e) => e.source === source).map((e) => e.name));
      let name = base;
      for (let i = 2; taken.has(name); i++) name = `${base}-${i}`;
      const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zagreb' }).format(new Date());
      writeJson(fileFor(source, name, 'hr'), { title: data.title, date, summary: data.summary, body: [], category: 'novost', featured: false, status: 'skriveno' });
      return { id: `objava/${name}` };
    },

    /** Brisanje objave na svim jezicima (s oznakama prijevoda). Fotografija ostaje u public/uploads/news/. */
    deleteNews(id, { version } = {}) {
      const entry = load(id);
      if (entry.source.id !== 'objava') throw new UserError('Brisati se mogu samo objave iz cjeline Aktualno.');
      if (version !== entry.version) throw new UserError('Sadržaj je u međuvremenu promijenjen. Osvježite stranicu i ponovite brisanje.', 409);
      for (const l of LANGS) rmSync(fileFor(entry.source, entry.name, l), { force: true });
      const state = readState();
      if (state[id]) {
        delete state[id];
        writeJson(stateFile, state);
      }
      return { ok: true };
    },

    /** Početno stanje: sadašnji prijevodi vrijede kao usklađeni sa sadašnjim hrvatskim tekstom. */
    baseline() {
      if (existsSync(stateFile)) throw new UserError('admin/prijevodi.json već postoji; početno stanje se ne prepisuje.');
      const state = {};
      for (const { id } of entries()) {
        const entry = load(id);
        state[id] = {};
        for (const l of TRANSLATIONS.filter((x) => entry.docs[x])) {
          const fields = textFields(groupsOf(entry)).filter((f) => !isEmpty(get(entry.docs.hr, f.path)) && !isEmpty(get(entry.docs[l], f.path)));
          state[id][l] = Object.fromEntries(fields.map((f) => [f.path, sourceHash(entry.docs.hr, f)]));
        }
      }
      writeJson(stateFile, state);
    },
  };
}
