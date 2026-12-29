const LANG = { hr: 'Hrvatski', en: 'Engleski', pl: 'Poljski' };
const OFFER_STATUS = { aktivno: 'Aktivno', uskoro: 'Uskoro', arhivirano: 'Arhivirano' };
const NEWS_STATUS = { aktivno: 'Aktivno', zavrseno: 'Završeno', skriveno: 'Skriveno' };
const isNews = (id) => id.startsWith('objava/');
/** 2026-12-26 → 26. 12. 2026. */
const hrDate = (iso) => (iso ? iso.split('-').map(Number).reverse().join('. ') + '.' : '');
const $ = (id) => document.getElementById(id);
let dirty = false;
let current = location.hash;
let renders = 0;

/** Stvara element; tekst uvijek ide kao tekst, nikad kao HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node && k !== 'list') node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c !== undefined && c !== false && c !== null));
  return node;
}

async function api(path, body) {
  const res = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {
    throw new Error('Panel nije dostupan. Provjerite je li još pokrenut.');
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), 6000);
}

const entryHref = (id) => `#/unos/${id}`;
const countOf = (entry, lang) => entry.status[lang].stale.length + Number(entry.status[lang].missing);
const badge = (text, kind = 'stale') => el('span', { className: `badge badge--${kind}` }, text);

function renderNav(sections, active) {
  const total = sections.flatMap((s) => s.entries).reduce((n, e) => n + countOf(e, 'en') + countOf(e, 'pl'), 0);
  const item = (href, label, id, extra) => el('a', { href, 'aria-current': id === active ? 'page' : undefined }, label, extra);
  $('nav').replaceChildren(
    item('#/pregled', 'Treba ažurirati', 'pregled', el('span', { className: 'count', id: 'stale-count' }, String(total))),
    ...sections.map((s) => item(`#/cjelina/${s.id}`, s.title, s.id)),
  );
}

// ---------------------------------------------------------------- pregled prijevoda

function overviewPage(sections) {
  const column = (lang) => {
    const items = sections.flatMap((s) => s.entries.filter((e) => countOf(e, lang)).map((e) => ({ s, e })));
    return el(
      'section',
      { className: 'panel', 'data-overview': lang },
      el('h2', {}, LANG[lang]),
      items.length
        ? el('ul', { className: 'stale-list' }, items.map(({ s, e }) =>
            el('li', {},
              el('a', { href: entryHref(e.id) }, `${s.title}: ${e.title}`),
              el('p', { className: 'hint' }, e.status[lang].missing ? 'Nema prijevoda. Ponuda se na ovom jeziku ne prikazuje.' : e.status[lang].stale.map((f) => f.label).join(', ')))))
        : el('p', {}, 'Svi prijevodi su usklađeni.'),
    );
  };
  return [
    el('h1', {}, 'Treba ažurirati'),
    el('p', { className: 'lead' }, 'Ovdje su prijevodi čiji se hrvatski tekst promijenio. Stranica do vaše potvrde prikazuje stari prijevod.'),
    el('div', { className: 'two' }, column('en'), column('pl')),
  ];
}

// ---------------------------------------------------------------- cjelina

function sectionPage(section) {
  const rows = section.entries.map((e) =>
    el('li', {},
      el('a', { href: entryHref(e.id) }, e.title),
      e.offerStatus && badge(OFFER_STATUS[e.offerStatus], e.offerStatus === 'aktivno' ? 'ok' : 'plain'),
      e.newsStatus && badge(NEWS_STATUS[e.newsStatus], e.newsStatus === 'aktivno' ? 'ok' : 'plain'),
      e.date && el('span', { className: 'hint' }, hrDate(e.date)),
      ['en', 'pl'].map((l) => e.status[l].missing ? badge(`${l.toUpperCase()}: nema prijevoda`) : e.status[l].stale.length > 0 && badge(`${l.toUpperCase()}: ažurirati ${e.status[l].stale.length}`))));
  const news = section.id === 'aktualno';
  return [
    el('h1', {}, section.title),
    news && el('p', { className: 'lead' }, 'Objave za stranicu Aktualno: novosti, obavijesti, događanja i ponude. Objavu sakrijete oznakom „Skriveno”, a trajno je uklanjate gumbom „Obriši objavu” na dnu objave.'),
    !news && section.images > 0 && el('p', { className: 'lead' }, `Mjesta za fotografije u ovoj cjelini: ${section.images}`),
    rows.length ? el('ul', { className: 'entries' }, rows) : el('p', { className: 'hint', id: 'no-entries' }, 'Još nema objava. Stranica Aktualno prikazuje aktualne ponude restorana ili poruku da trenutačno nema novosti.'),
    section.id === 'ponude' && newOfferForm(),
    news && newNewsForm(),
  ].filter(Boolean);
}

function newOfferForm() {
  const error = el('p', { className: 'error', role: 'alert' });
  const form = el('form', { className: 'panel', id: 'new-offer' },
    el('h2', {}, 'Nova ponuda'),
    el('p', { className: 'hint' }, 'Nova ponuda nije vidljiva na stranici dok joj ne promijenite status. Prikazuje se samo na jezicima na kojima je prevedena.'),
    el('label', {}, 'Naslov', el('input', { name: 'title', required: true, maxLength: 120 })),
    el('label', {}, 'Kratki opis', el('textarea', { name: 'summary', required: true, rows: 2 })),
    error,
    el('button', { className: 'btn' }, 'Dodaj ponudu'));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.textContent = '';
    try {
      const { id } = await api('/api/offer', Object.fromEntries(new FormData(form)));
      dirty = false;
      location.hash = entryHref(id);
    } catch (e) {
      error.textContent = e.message;
    }
  });
  return form;
}

function newNewsForm() {
  const error = el('p', { className: 'error', role: 'alert' });
  const form = el('form', { className: 'panel', id: 'new-news' },
    el('h2', {}, 'Nova objava'),
    el('p', { className: 'hint' }, 'Nova objava nastaje skrivena, s današnjim datumom. Na stranici se vidi kad joj oznaku aktivnosti promijenite u „Aktivno” ili „Završeno”, i to samo na jezicima na kojima je prevedena.'),
    el('label', {}, 'Naslov', el('input', { name: 'title', required: true, maxLength: 120 })),
    el('label', {}, 'Sažetak', el('textarea', { name: 'summary', required: true, rows: 2, maxLength: 300 })),
    error,
    el('button', { className: 'btn' }, 'Dodaj objavu'));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.textContent = '';
    try {
      const { id } = await api('/api/news', Object.fromEntries(new FormData(form)));
      dirty = false;
      location.hash = entryHref(id);
    } catch (e) {
      error.textContent = e.message;
    }
  });
  return form;
}

/** Trajno brisanje objave (svi jezici), uz potvrdu. */
function deleteNewsButton(entry) {
  const error = el('p', { className: 'error', role: 'alert' });
  const button = el('button', { type: 'button', className: 'btn btn--danger', id: 'delete-news' }, 'Obriši objavu');
  button.addEventListener('click', async () => {
    if (!confirm(`Trajno obrisati objavu „${entry.title}” na svim jezicima? Ako je želite samo maknuti sa stranice, odaberite oznaku „Skriveno”.`)) return;
    error.textContent = '';
    try {
      await api(`/api/news-delete?id=${encodeURIComponent(entry.id)}`, { version: entry.version });
      dirty = false;
      toast('Objava je obrisana.');
      location.hash = '#/cjelina/aktualno';
    } catch (e) {
      error.textContent = e.message;
    }
  });
  return el('section', { className: 'panel danger' }, el('h2', {}, 'Brisanje'), el('p', { className: 'hint' }, 'Briše objavu na hrvatskom, engleskom i poljskom.'), error, button);
}

// ---------------------------------------------------------------- uređivanje unosa

const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('Slika se ne može pročitati.'));
    reader.readAsDataURL(file);
  });

function entryPage(entry) {
  const change = { texts: { hr: {}, en: {}, pl: {} }, confirm: { en: new Set(), pl: new Set() }, neutral: {}, images: {} };
  const textPaths = [];
  const error = el('p', { className: 'error', role: 'alert' });
  const saveBtn = el('button', { className: 'btn', type: 'submit', disabled: true }, 'Spremi');
  const touch = () => {
    dirty = [change.texts.hr, change.texts.en, change.texts.pl, change.neutral, change.images].some((o) => Object.keys(o).length) || change.confirm.en.size + change.confirm.pl.size > 0;
    saveBtn.disabled = !dirty;
  };

  /** Jedno polje u tri stupca. `sourceChanged` javlja i za novu sliku. */
  function textRow(f) {
    textPaths.push(f.path);
    const refresh = [];
    let sourceChanged = false;
    const update = () => refresh.forEach((fn) => fn());
    const cell = (lang) => {
      const missing = entry.missing.includes(lang);
      const input = el(f.long || f.lines ? 'textarea' : 'input', { value: f.values[lang], 'aria-label': `${f.label} (${LANG[lang].toLowerCase()})`, lang, 'data-path': f.path, 'data-lang': lang });
      if (f.long || f.lines) input.rows = Math.min(12, Math.max(2, f.values.hr.split('\n').length + Math.ceil(f.values.hr.length / 60)));
      const mark = badge('Treba ažurirati');
      const check = el('input', { type: 'checkbox', 'data-confirm': f.path, 'data-lang': lang });
      const checkLabel = el('label', { className: 'check' }, check, 'Prijevod je provjeren');
      input.addEventListener('input', () => {
        if (input.value === f.values[lang]) delete change.texts[lang][f.path];
        else change.texts[lang][f.path] = input.value;
        update();
        touch();
      });
      check.addEventListener('change', () => {
        change.confirm[lang][check.checked ? 'add' : 'delete'](f.path);
        update();
        touch();
      });
      const tracked = lang !== 'hr' && !missing && !f.untracked;
      if (tracked) {
        refresh.push(() => {
          const needs = f.stale.includes(lang) || sourceChanged || f.path in change.texts.hr;
          const show = needs || f.path in change.texts[lang];
          mark.hidden = !needs || check.checked;
          checkLabel.hidden = !show;
          if (!show && check.checked) {
            check.checked = false;
            change.confirm[lang].delete(f.path);
          }
        });
      }
      return el('div', { className: 'cell' }, el('span', { className: 'lang', 'aria-hidden': 'true' }, LANG[lang]), input, ...(tracked ? [mark, checkLabel] : []));
    };
    const row = el('div', { className: 'field', role: 'group', 'aria-label': f.label },
      el('p', { className: 'field__label' }, f.label, f.lines && el('span', { className: 'hint' }, ' (svaka stavka u svom retku)')),
      el('div', { className: 'three' }, cell('hr'), cell('en'), cell('pl')));
    update();
    return { row, setSourceChanged: (v) => { sourceChanged = v; update(); } };
  }

  function neutralRow(f) {
    let input;
    if (f.input === 'select') input = el('select', {}, Object.entries(f.options).map(([value, label]) => el('option', { value, selected: value === f.value }, label)));
    else input = el('input', { type: f.input, ...(f.input === 'checkbox' ? { checked: f.value } : { value: f.value }), ...(f.min !== undefined && { min: f.min }) });
    input.dataset.path = f.path;
    input.addEventListener('input', () => {
      const value = f.input === 'checkbox' ? input.checked : input.value;
      if (String(value) === String(f.value)) delete change.neutral[f.path];
      else change.neutral[f.path] = value;
      touch();
    });
    return el('label', { className: f.input === 'checkbox' ? 'check neutral' : 'neutral' }, f.input === 'checkbox' ? [input, f.label] : [f.label, input]);
  }

  function imageRow(f) {
    const alt = textRow(f.alt);
    const preview = el('img', { src: f.src ?? '', alt: f.alt.values.hr, hidden: !f.src });
    const empty = el('p', { className: 'noimg', hidden: !!f.src }, 'Još nema fotografije');
    const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'data-image': f.path });
    input.addEventListener('change', async () => {
      const [file] = input.files;
      if (preview.src.startsWith('blob:')) URL.revokeObjectURL(preview.src);
      if (file) {
        change.images[f.path] = file;
        preview.src = URL.createObjectURL(file);
      } else {
        delete change.images[f.path];
        preview.src = f.src ?? '';
      }
      preview.hidden = !file && !f.src;
      empty.hidden = !preview.hidden;
      alt.setSourceChanged(!!file);
      touch();
    });
    return el('div', { className: 'image' }, el('div', { className: 'image__pick' }, preview, empty, el('label', {}, `${f.label}: ${f.src ? 'zamijeni' : 'dodaj'}`, input)), alt.row);
  }

  const groups = entry.groups.map((g) => {
    const neutrals = g.fields.filter((f) => f.type === 'neutral');
    return el('section', { className: 'panel' }, el('h2', {}, g.title),
      neutrals.length > 0 && el('div', { className: 'neutrals' }, neutrals.map(neutralRow)),
      g.fields.filter((f) => f.type !== 'neutral').map((f) => (f.type === 'image' ? imageRow(f) : textRow(f).row)));
  });

  // Nova ponuda: cijeli prijevod potvrđuje se odjednom
  const firstTranslation = entry.missing.map((lang) => {
    const check = el('input', { type: 'checkbox', 'data-confirm-all': lang });
    check.addEventListener('change', () => {
      change.confirm[lang] = new Set(check.checked ? textPaths : []);
      touch();
    });
    return el('div', { className: 'notice' },
      el('p', {}, `${LANG[lang]}: ${isNews(entry.id) ? 'objava' : 'ponuda'} još nema prijevod i na tom se jeziku ne prikazuje. Popunite sva polja koja su popunjena na hrvatskom, pa potvrdite.`),
      el('label', { className: 'check' }, check, `Cijeli prijevod je provjeren (${LANG[lang].toLowerCase()})`));
  });

  const form = el('form', { className: 'editor', noValidate: true }, firstTranslation, groups, el('div', { className: 'savebar' }, error, saveBtn));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.textContent = '';
    saveBtn.disabled = true;
    saveBtn.textContent = 'Spremanje…';
    try {
      const images = {};
      for (const [path, file] of Object.entries(change.images)) images[path] = await toBase64(file);
      const { warning } = await api(`/api/entry?id=${encodeURIComponent(entry.id)}`, {
        version: entry.version,
        texts: change.texts,
        neutral: change.neutral,
        images,
        confirm: { en: [...change.confirm.en], pl: [...change.confirm.pl] },
      });
      dirty = false;
      const y = scrollY;
      await render();
      scrollTo(0, y);
      toast(warning ?? 'Spremljeno na ovom računalu. Na stranici će se vidjeti nakon objave.');
    } catch (e) {
      error.textContent = e.message;
      saveBtn.textContent = 'Spremi';
      saveBtn.disabled = false;
    }
  });
  return [el('h1', {}, entry.title), form, isNews(entry.id) && deleteNewsButton(entry)].filter(Boolean);
}

// ---------------------------------------------------------------- navigacija

async function render() {
  const turn = ++renders;
  const [, page = 'pregled', ...rest] = decodeURIComponent(location.hash).split('/');
  const id = rest.join('/');
  let view;
  let active = page === 'cjelina' ? id : 'pregled';
  try {
    const sections = await api('/api/overview');
    if (page === 'unos') {
      const entry = await api(`/api/entry?id=${encodeURIComponent(id)}`);
      active = entry.section;
      view = entryPage(entry);
    } else if (page === 'cjelina') {
      const section = sections.find((s) => s.id === id);
      view = section ? sectionPage(section) : [el('h1', {}, 'Cjelina ne postoji')];
    } else view = overviewPage(sections);
    if (turn !== renders) return;
    renderNav(sections, active);
  } catch (e) {
    view = [el('h1', {}, 'Nešto nije u redu'), el('p', { className: 'error', role: 'alert' }, e.message)];
  }
  if (turn !== renders) return;
  $('main').replaceChildren(...view);
}

addEventListener('hashchange', async () => {
  if (location.hash === current) return;
  if (dirty && !confirm('Imate nespremljene izmjene. Želite li ih odbaciti?')) {
    history.replaceState(null, '', current || '#/pregled');
    return;
  }
  dirty = false;
  current = location.hash;
  await render();
  scrollTo(0, 0);
  $('main').focus({ preventScroll: true });
});
addEventListener('beforeunload', (ev) => dirty && ev.preventDefault());
render();
