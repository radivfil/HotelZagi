/**
 * Zajednička pravila: cijena, telefon i e-mail koji nisu službeni kontakt hotela.
 * Koriste ih graditelj znanja (zaustavlja build) i Worker (zamjenjuje sumnjiv odgovor modela).
 * Ista pravila kao src/chatbot/knowledge/validate.ts.
 */

export const CIJENA = /\d\s*(€|eur\b|eura\b|euro\b|kn\b|hrk\b)|€\s*\d|\b(eur|hrk)\s*\d/i;
export const TELEFON = /(?:\+|\b0)\d[\d\s./()-]{6,}\d/g;
export const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Samo znamenke, bez međunarodnog i nacionalnog prefiksa (plus ili dvije nule, pozivni broj Hrvatske, vodeća nula). */
export const znamenke = (s) => String(s).replace(/\D/g, '').replace(/^00/, '').replace(/^385/, '').replace(/^0/, '');

/**
 * Problemi u tekstu: cijena, telefon ili e-mail izvan službenih kontakata.
 * @param {string} tekst
 * @param {{ telefoni: string[], emailovi: string[] }} kontakti
 * @param {string[]} [dopusteneCijene]
 * @returns {string[]}
 */
export function problemi(tekst, kontakti, dopusteneCijene = []) {
  const out = [];
  const telefoni = new Set(kontakti.telefoni.map(znamenke));
  const emailovi = new Set(kontakti.emailovi.map((e) => e.toLowerCase()));
  const bezCijene = dopusteneCijene.reduce((s, f) => f ? s.replaceAll(f, '') : s, tekst);
  if (CIJENA.test(bezCijene)) out.push('cijena');
  for (const [n] of tekst.matchAll(TELEFON)) if (!telefoni.has(znamenke(n))) out.push('telefon');
  for (const [m] of tekst.matchAll(EMAIL)) if (!emailovi.has(m.toLowerCase())) out.push('e-mail');
  return out;
}
