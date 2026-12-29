// Adresa poslužene stranice iz BASE_URL i BASE_PATH (podmapa smije biti u jednoj ili u obje varijabli).
const ORIGIN = (process.env.BASE_URL ?? 'http://localhost:4321').replace(/\/+$/, '');
// Git Bash na Windowsima pretvara /HotelZagi u C:/Program Files/Git/HotelZagi – vrati izvornu podmapu
const BASE_PATH = (process.env.BASE_PATH ?? '').replace(/^[a-z]:[\\/].*[\\/]Git(?=[\\/])/i, '').replace(/^[\\/]+|[\\/]+$/g, '');
export const BASE = !BASE_PATH || new URL(ORIGIN).pathname === `/${BASE_PATH}` ? ORIGIN : `${ORIGIN}/${BASE_PATH}`;

/** Bez ispravnog poslužitelja sve bi provjere tiho gledale 404 stranicu. */
export async function requireServer() {
  for (const lang of ['hr', 'en', 'pl']) {
    const status = await fetch(`${BASE}/${lang}/`).then((r) => r.status, (e) => e.cause?.code ?? e.message);
    if (status !== 200) {
      console.error(`✗ ${BASE}/${lang}/ vraća ${status} umjesto 200 – problem je u poslužitelju ili podmapi, ne u stranici.`);
      console.error('  Provjerite BASE_URL i BASE_PATH te je li dist/ izgrađen s istom podmapom. Za serve.mjs zadajte punu putanju do dist/.');
      process.exit(1);
    }
  }
}

/** Astrova razvojna traka postoji samo uz `npm run dev` i na mobitelu prekriva donju traku. */
export const hideDevToolbar = (context) =>
  context.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = 'astro-dev-toolbar { display: none !important; }';
    document.head.append(style);
  }));
