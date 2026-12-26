/**
 * Sustavske upute za model (predložak prompt/system.md) i gotove poruke Workera na hr / en / pl.
 * Predložak se predaje izvana: Worker ga uvozi kao tekst (pravilo u wrangler.toml), a testovi čitaju datoteku.
 */

export const JEZICI = ['hr', 'en', 'pl'];
export const jezik = (l) => (JEZICI.includes(l) ? l : 'en');

const OZNAKE = {
  hr: { main: 'Centrala', reception: 'Recepcija', restaurant: 'Restoran', info: 'Opće informacije', management: 'Uprava' },
  en: { main: 'Main line', reception: 'Reception', restaurant: 'Restaurant', info: 'General enquiries', management: 'Management' },
  pl: { main: 'Centrala', reception: 'Recepcja', restaurant: 'Restauracja', info: 'Informacje ogólne', management: 'Zarząd' },
};

/**
 * @param {string} predlozak sadržaj prompt/system.md
 * @param {{ znanje: { kontakti: { telefoni: {oznaka: string, broj: string}[], emailovi: {oznaka: string, adresa: string}[] }, blok: string }, lang: string, danas: string }} o
 */
export function sastaviPrompt(predlozak, { znanje, lang, danas }) {
  const o = OZNAKE[jezik(lang)];
  const vrijednosti = {
    DANAS: danas,
    JEZIK: { hr: 'hr (Croatian)', en: 'en (English)', pl: 'pl (Polish)' }[jezik(lang)],
    TELEFONI: znanje.kontakti.telefoni.map((t) => `- ${o[t.oznaka] ?? t.oznaka}: ${t.broj}`).join('\n'),
    EMAILOVI: znanje.kontakti.emailovi.map((e) => `- ${o[e.oznaka] ?? e.oznaka}: ${e.adresa}`).join('\n'),
    ZNANJE: znanje.blok,
  };
  let out = predlozak;
  for (const [k, v] of Object.entries(vrijednosti)) out = out.split(`{{${k}}}`).join(v);
  if (/\{\{[A-Z]+\}\}/.test(out)) throw new Error('prompt: ostao je nepopunjen {{…}}');
  return out;
}

/** Recepcija (telefon i e-mail) za gotove poruke; rezerva je prvi navedeni kontakt. */
function recepcija(kontakti) {
  const tel = (kontakti.telefoni.find((t) => t.oznaka === 'reception') ?? kontakti.telefoni[0]).broj;
  const mail = (kontakti.emailovi.find((e) => e.oznaka === 'reception') ?? kontakti.emailovi[0]).adresa;
  return { tel, mail };
}

const PORUKE = {
  hr: {
    nepoznato: ({ tel, mail }) => `Nemam potvrđenu informaciju o tome. Molimo nazovite recepciju na ${tel} ili pišite na ${mail}.`,
    conversation: ({ tel, mail }) => `Ovaj je razgovor dosegnuo najveći broj pitanja. Za daljnja pitanja nazovite recepciju na ${tel} ili pišite na ${mail}.`,
    daily: ({ tel, mail }) => `Danas je postavljeno mnogo pitanja pa virtualni asistent privremeno ne odgovara. Nazovite recepciju na ${tel} ili pišite na ${mail}.`,
    monthly: ({ tel, mail }) => `Virtualni asistent trenutačno nije dostupan. Nazovite recepciju na ${tel} ili pišite na ${mail}.`,
    model: ({ tel, mail }) => `Odgovor se trenutačno ne može pripremiti. Pokušajte ponovno ili nazovite recepciju na ${tel} ili pišite na ${mail}.`,
  },
  en: {
    nepoznato: ({ tel, mail }) => `I don't have confirmed information about that. Please call reception on ${tel} or write to ${mail}.`,
    conversation: ({ tel, mail }) => `This conversation has reached the maximum number of questions. For further questions, please call reception on ${tel} or write to ${mail}.`,
    daily: ({ tel, mail }) => `Many questions have been asked today, so the virtual assistant is temporarily not answering. Please call reception on ${tel} or write to ${mail}.`,
    monthly: ({ tel, mail }) => `The virtual assistant is not available at the moment. Please call reception on ${tel} or write to ${mail}.`,
    model: ({ tel, mail }) => `An answer cannot be prepared right now. Please try again, or call reception on ${tel} or write to ${mail}.`,
  },
  pl: {
    nepoznato: ({ tel, mail }) => `Nie mam potwierdzonej informacji na ten temat. Prosimy zadzwonić do recepcji pod numer ${tel} lub napisać na ${mail}.`,
    conversation: ({ tel, mail }) => `Ta rozmowa osiągnęła maksymalną liczbę pytań. W razie dalszych pytań prosimy zadzwonić do recepcji pod numer ${tel} lub napisać na ${mail}.`,
    daily: ({ tel, mail }) => `Dzisiaj zadano wiele pytań, dlatego wirtualny asystent chwilowo nie odpowiada. Prosimy zadzwonić do recepcji pod numer ${tel} lub napisać na ${mail}.`,
    monthly: ({ tel, mail }) => `Wirtualny asystent jest obecnie niedostępny. Prosimy zadzwonić do recepcji pod numer ${tel} lub napisać na ${mail}.`,
    model: ({ tel, mail }) => `Nie można teraz przygotować odpowiedzi. Prosimy spróbować ponownie lub zadzwonić do recepcji pod numer ${tel} lub napisać na ${mail}.`,
  },
};

/**
 * @param {'nepoznato' | 'conversation' | 'daily' | 'monthly' | 'model'} vrsta
 * @param {string} lang
 * @param {{ telefoni: {oznaka: string, broj: string}[], emailovi: {oznaka: string, adresa: string}[] }} kontakti
 */
export const poruka = (vrsta, lang, kontakti) => PORUKE[jezik(lang)][vrsta](recepcija(kontakti));
