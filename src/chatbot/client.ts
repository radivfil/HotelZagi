/**
 * Ponašanje prozorčića. Razgovor postoji samo u otvorenoj stranici i ništa se ne sprema.
 * Bez `api` ništa se ne šalje. S `api` (puni URL Workera) pitanja idu Workeru, a uz bilo kakvu grešku
 * ili { offline: true } odgovara lokalna baza kao i bez Workera.
 */
import { createBot, type Item } from './engine';
import type { Texts } from './texts';

interface Config {
  lang: string;
  data: string;
  /** Puni URL endpointa Workera (npr. https://…workers.dev/api/chat) ili '' */
  api: string;
  booking: { href: string; target?: string; rel?: string };
  suggested: string[];
  texts: Texts;
}
interface Data {
  fallback: string;
  items: Item[];
}

const root = document.querySelector<HTMLElement>('[data-chat]');
if (root) init(root);

function init(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-chat-${name}]`)!;
  const { lang, data, api, booking, suggested, texts }: Config = JSON.parse(root.dataset.chat!);
  const toggle = $<HTMLButtonElement>('toggle');
  const dialog = $<HTMLDialogElement>('dialog');
  const log = $('log');
  const form = $<HTMLFormElement>('form');
  const input = $<HTMLInputElement>('input');
  const small = window.matchMedia('(max-width: 47.99em)');
  /** Prozor preko cijelog zaslona: mobitel uspravno i položeno. Isti uvjet je u Chatbot.astro. */
  const full = window.matchMedia('(max-width: 47.99em), (max-width: 59.99em) and (max-height: 30em) and (pointer: coarse)');
  const touch = window.matchMedia('(pointer: coarse)');
  let ready: Promise<{ bot: ReturnType<typeof createBot>; data: Data }> | undefined;

  // ---------------------------------------------------------------- razgovor

  const load = () =>
    (ready ??= fetch(data)
      .then((r) => (r.ok ? (r.json() as Promise<Data>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => ({ bot: createBot(d.items, lang), data: d }))
      .catch((e) => {
        ready = undefined; // sljedeći pokušaj učitava ponovno
        throw e;
      }));

  const toEnd = () => (log.scrollTop = log.scrollHeight);

  /** Telefoni i e-mailovi u odgovoru postaju poveznice; sve ostalo je običan tekst. */
  function linked(text: string) {
    const out = document.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(/\+385[\d ]{8,}\d|[\w.+-]+@[\w-]+\.\w+/g)) {
      const a = document.createElement('a');
      a.textContent = m[0];
      a.href = m[0].includes('@') ? `mailto:${m[0]}` : `tel:${m[0].replace(/ /g, '')}`;
      out.append(text.slice(last, m.index), a);
      last = m.index + m[0].length;
    }
    out.append(text.slice(last));
    return out;
  }

  function say(who: 'you' | 'bot', text: string, ...extra: (Node | false | undefined)[]) {
    const msg = document.createElement('div');
    msg.className = `chat__msg chat__msg--${who}`;
    const name = document.createElement('span');
    name.className = 'visually-hidden';
    name.textContent = `${texts[who]} `;
    const p = document.createElement('p');
    p.append(name, who === 'bot' ? linked(text) : text);
    msg.append(p, ...extra.filter((n) => !!n));
    log.append(msg);
    toEnd();
  }

  function questions(title: string, items: Item[]) {
    const box = document.createElement('div');
    box.className = 'chat__questions';
    const p = document.createElement('p');
    p.textContent = title;
    box.append(
      p,
      ...items.map((item) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = item.q;
        b.addEventListener('click', () => {
          void ask(item.q);
          // Gumb ostaje u razgovoru; na mobitelu fokus ne ide u polje da se ne otvori tipkovnica
          if (!full.matches) input.focus();
        });
        return b;
      }),
    );
    return box;
  }

  function bookButton() {
    const a = document.createElement('a');
    a.className = 'chat__book';
    a.textContent = texts.book;
    Object.assign(a, booking);
    return a;
  }

  /** Razgovor za Worker (samo u memoriji otvorene stranice); pozdrav i prijedlozi nisu dio njega. */
  const history: { role: 'user' | 'assistant'; text: string }[] = [];
  const answer = (text: string, ...extra: (Node | false | undefined)[]) => {
    history.push({ role: 'assistant', text: text.slice(0, 1200) });
    say('bot', text, ...extra);
  };

  /** Odgovor Workera ili null; tada odgovara lokalna baza. Poruke o ograničenju broja pitanja također se prikazuju. */
  async function remote(): Promise<{ answer: string; book: boolean } | null> {
    const typing = document.createElement('div');
    typing.className = 'chat__msg chat__msg--bot chat__typing';
    const p = document.createElement('p');
    p.textContent = texts.typing;
    typing.append(p);
    log.append(typing);
    toEnd();
    try {
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang, messages: history.slice(-40) }),
        credentials: 'omit',
        signal: AbortSignal.timeout(20000),
      });
      const d = await r.json().catch(() => null);
      if (d && typeof d.answer === 'string' && d.answer.trim() && ((r.ok && d.error !== 'model') || d.limited)) return { answer: d.answer, book: r.ok && d.book === true };
    } catch {
      // mreža, CORS ili istek roka: lokalna baza
    } finally {
      typing.remove();
    }
    return null;
  }

  async function reply(question: string) {
    history.push({ role: 'user', text: question.slice(0, 300) });
    const ai = api ? await remote() : null;
    if (ai) return answer(ai.answer, ai.book && bookButton());
    try {
      const { bot, data } = await load();
      const reply = bot.ask(question);
      if (reply.type === 'answer') answer(reply.item.a!, reply.item.book && bookButton());
      else if (reply.type === 'greeting' || reply.type === 'thanks') answer(texts[reply.type]);
      else answer(data.fallback, reply.type === 'unknown' && reply.similar.length > 0 && questions(texts.similar, reply.similar));
    } catch {
      say('bot', texts.error);
    }
  }

  /** Odgovori stižu redom kojim su pitanja postavljena. */
  let pending = Promise.resolve();
  function ask(question: string) {
    say('you', question);
    return (pending = pending.then(() => reply(question)));
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    input.value = '';
    void ask(question);
  });

  // ---------------------------------------------------------------- otvaranje i zatvaranje

  const page = document.documentElement;
  let logHeight = 0;
  const setVar = (name: string, px?: number) => (px === undefined ? dialog.style.removeProperty(name) : dialog.style.setProperty(name, `${px}px`));

  /**
   * Prozor prati vidljivi dio zaslona, pa polje za unos ostaje iznad tipkovnice. Bez tipkovnice vrijedi CSS (cijeli zaslon).
   * Na tabletu prozor zadržava izgled kao na računalu, ali se podigne iznad tipkovnice.
   */
  function fit() {
    const vv = window.visualViewport;
    // Uvećan prikaz (dva prsta) također smanjuje vidljivi dio, ali to nije tipkovnica
    if (!vv || !dialog.open || vv.scale > 1.01) return;
    const covered = page.clientHeight - vv.height;
    const typing = document.activeElement === input;
    const keyboard = covered > 150;
    // iOS nakon zatvaranja tipkovnice zna zadržati mali pomak; tada se vraća cijeli zaslon
    const follow = full.matches && covered > 1 && (typing || keyboard);
    setVar('--chat-top', follow ? vv.offsetTop : undefined);
    setVar('--chat-height', follow ? vv.height : undefined);
    setVar('--chat-keyboard', !full.matches && touch.matches && typing && keyboard ? Math.max(0, covered - vv.offsetTop) : undefined);
    // Dok je tipkovnica otvorena, mjesto napomene o privatnosti dobiva razgovor
    dialog.toggleAttribute('data-keyboard', full.matches && keyboard);
    // Samo kad se visina promijeni, da gost može mirno čitati starije poruke
    if ((full.matches || touch.matches) && log.clientHeight !== logHeight) toEnd();
    logHeight = log.clientHeight;
  }

  /** Tipkovnica izlazi postupno, a iOS ne javi uvijek završnu visinu, pa se mjeri i nakon animacije. */
  function settle() {
    for (const ms of [0, 100, 300, 600, 1000]) setTimeout(fit, ms);
  }

  /** iOS pri unosu pomiče stranicu i uz overflow: hidden, zato se ona učvrsti na mjestu (.chat-fullscreen). */
  let scrollBack: number | undefined;
  function lock() {
    scrollBack = window.scrollY;
    page.style.setProperty('--chat-scroll', `${-scrollBack}px`);
    page.classList.add('chat-fullscreen');
  }
  function unlock() {
    if (scrollBack === undefined) return;
    page.classList.remove('chat-fullscreen');
    page.style.removeProperty('--chat-scroll');
    window.scrollTo({ top: scrollBack, behavior: 'instant' });
    scrollBack = undefined;
  }

  function show() {
    // Preko cijelog zaslona je modalan (ostatak stranice miruje), a na računalu nije
    if (full.matches) {
      lock();
      dialog.showModal();
    } else dialog.show();
    toggle.setAttribute('aria-expanded', 'true');
    fit();
    (full.matches ? $('close') : input).focus();
    if (!log.childElementCount) {
      say('bot', texts.greeting);
      load().then(
        ({ data }) => {
          const items = suggested.flatMap((id) => data.items.find((i) => i.id === id && i.a) ?? []);
          // Ako je gost već nešto pitao, prijedlozi više ne trebaju
          if (log.childElementCount === 1) {
            log.append(questions(texts.suggested, items));
            toEnd();
          }
        },
        () => {},
      );
    }
  }

  function restore() {
    unlock();
    toggle.setAttribute('aria-expanded', 'false'); // time gumb opet postaje vidljiv i može primiti fokus
    toggle.focus({ preventScroll: true });
  }
  function hide() {
    dialog.close();
    restore();
  }

  toggle.addEventListener('click', show);
  $('close').addEventListener('click', hide);
  // Zatvaranje mimo naših gumba (npr. tipka „natrag” na Androidu); događaj stiže s odgodom
  dialog.addEventListener('close', () => toggle.getAttribute('aria-expanded') === 'true' && !dialog.open && restore());
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    hide();
  });
  // Na samoj stranici o privatnosti poveznica vodi na odjeljak ispod prozora
  root.querySelector('.chat__privacy a')!.addEventListener('click', () => full.matches && hide());
  input.addEventListener('focus', () => {
    toEnd();
    settle();
  });
  input.addEventListener('blur', settle);
  // Povlačenje izvan razgovora pomicalo bi cijeli prozor iza tipkovnice
  dialog.addEventListener(
    'touchmove',
    (e) => {
      const scrollable = log.contains(e.target as Node) && log.scrollHeight > log.clientHeight;
      if (full.matches && e.touches.length === 1 && e.cancelable && !scrollable) e.preventDefault();
    },
    { passive: false },
  );
  full.addEventListener('change', () => {
    // Okretanje uređaja: ponovno otvori u odgovarajućem načinu, razgovor ostaje
    if (!dialog.open) return;
    const typing = document.activeElement === input;
    hide();
    show();
    if (typing) input.focus();
  });
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);

  // ---------------------------------------------------------------- gumb ne smije prekriti rezervaciju

  const GAP = 12;
  const bar = document.querySelector('.mobile-cta');
  const critical = [...document.querySelectorAll<HTMLElement>('.booking-bar, [data-controls], main [data-booking-link], main form [type="submit"]')];
  let queued = false;
  function avoid() {
    queued = false;
    if (dialog.open) {
      // Otvoren prozor stoji iznad trake za rezervaciju kad je ona pri dnu zaslona
      const top = document.querySelector('.booking-bar')?.getBoundingClientRect().top ?? 0;
      const raise = top > window.innerHeight * 0.6 && top < window.innerHeight ? window.innerHeight - top - 4 : 0;
      dialog.style.setProperty('--chat-raise', `${Math.max(0, raise)}px`);
      return;
    }
    // Na mobitelu je gumb dio donje trake i ne pomiče se; bez mjerenja rasporeda, koje usporava učitavanje
    if (small.matches && bar) {
      root.removeAttribute('data-away');
      root.style.removeProperty('--chat-lift');
      return;
    }
    const size = toggle.offsetHeight;
    const bottom = window.innerHeight - parseFloat(getComputedStyle(root).bottom);
    const left = toggle.getBoundingClientRect().left;
    const rects = critical.map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.right > left - GAP && r.bottom > 0 && r.top < bottom + GAP);
    let lift = 0;
    for (const r of rects.sort((a, b) => b.top - a.top)) {
      if (r.top < bottom - lift + GAP && r.bottom > bottom - lift - size - GAP) lift = bottom - r.top + GAP;
    }
    // Obrazac za rezervaciju na uskom zaslonu može ispuniti sve: gumb se tada skloni dok se ne oslobodi mjesto
    const fits = lift <= bottom - size - 100;
    root.toggleAttribute('data-away', !fits);
    if (fits) root.style.setProperty('--chat-lift', `${lift}px`);
  }
  const queue = () => {
    if (!queued) requestAnimationFrame(avoid);
    queued = true;
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  window.addEventListener('load', queue);
  toggle.addEventListener('click', queue);
  dialog.addEventListener('close', queue);
  queue();
}
