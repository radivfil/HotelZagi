// Osobni kontakt direktora (brief/podaci-tvrtke.md, „## Kontakt direktora”) ne smije biti nigdje u chatbotu.
// Broj se uspoređuje samo po znamenkama, uz bilo kakve razmake i separatore (kao scripts/test-admin-demo.mjs).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export function privatniKontakt(root) {
  const file = path.join(root, 'brief', 'podaci-tvrtke.md');
  if (!existsSync(file)) return null;
  const odjeljak = readFileSync(file, 'utf8').split('## Kontakt direktora')[1]?.split('\n## ')[0] ?? '';
  const telefon = odjeljak.match(/M: ([+\d. ]+)/)?.[1].replace(/\D/g, '').replace(/^385/, '') ?? '';
  const email = odjeljak.match(/E: (\S+)/)?.[1] ?? '';
  if (!email) throw new Error('brief/podaci-tvrtke.md: e-mail direktora nije pronađen u očekivanom obliku');
  const uzorak = telefon.length < 8 ? null : new RegExp([...telefon].join('[\\s./()+-]*'));
  return { sadrzi: (tekst) => (uzorak?.test(tekst) ?? false) || tekst.toLowerCase().includes(email.toLowerCase()) };
}
