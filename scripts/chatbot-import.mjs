// Uvoz baze znanja iz Excela u src/chatbot/knowledge/baza.json.
//   npm run chatbot:import               dodaje samo nove stavke (postojeće ne dira)
//   npm run chatbot:import -- --update   prepisuje i hrvatski tekst, status, izvor i datum postojećih stavki
// Prijevodi i ključne riječi u bazi ostaju, osim ako Excel ima popunjen EN ili PL stupac.
// Kad se hrvatski tekst promijeni, prijevod opet dobiva oznaku „treba pregled”.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { excelDate, readSheet } from './lib/xlsx.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const TARGET = path.join(ROOT, 'src', 'chatbot', 'knowledge', 'baza.json');
const update = process.argv.includes('--update');
const current = new Map((existsSync(TARGET) ? JSON.parse(readFileSync(TARGET, 'utf8')) : []).map((e) => [e.id, e]));
const clean = (s = '') => s.replace(/\r\n?/g, '\n').replace(/[​-‍⁠﻿]/g, '').replace(/[  ]/g, ' ').trim();

const rows = readSheet(path.join(ROOT, 'brief', 'chatbot.xlsx'), 'baza');
let [added, changed] = [0, 0];
for (const r of rows) {
  const old = current.get(r.id);
  if (old && !update) continue;
  const text = (l) => ({
    pitanje: clean(r[`pitanje_${l}`]) || old?.[l]?.pitanje || '',
    odgovor: l === 'hr' ? clean(r.odgovor_hr) : clean(r[`odgovor_${l}`]) || old?.[l]?.odgovor || '',
    kljucne_rijeci: old?.[l]?.kljucne_rijeci ?? [],
  });
  const hr = text('hr');
  const sameHr = !old?.hr || (old.hr.pitanje === hr.pitanje && old.hr.odgovor === hr.odgovor);
  const translated = { en: text('en'), pl: text('pl') };
  const review = (l) => (sameHr && old?.[l]?.pitanje === translated[l].pitanje && old[l].odgovor === translated[l].odgovor && old.pregled?.[l]) || 'treba pregled';
  const entry = {
    id: r.id,
    kategorija: r.kategorija,
    status: r.status,
    izvor: clean(r.izvor),
    datum_provjere: excelDate(r.datum_provjere),
    ...(old?.gumb_rezervacija && { gumb_rezervacija: true }),
    hr,
    ...translated,
    pregled: { en: review('en'), pl: review('pl') },
  };
  if (!old) added++;
  else if (JSON.stringify(old) !== JSON.stringify(entry)) changed++;
  current.set(r.id, entry);
}
writeFileSync(TARGET, `${JSON.stringify([...current.values()], null, 2)}\n`);
console.log(`[chatbot] ${rows.length} redaka u Excelu: ${added} novih, ${changed} promijenjenih, ukupno ${current.size} stavki u bazi.`);
const missing = [...current.values()].filter((e) => ['en', 'pl'].some((l) => !e[l].pitanje || (e.hr.odgovor && !e[l].odgovor)));
if (missing.length) console.log(`[chatbot] Nedostaje prijevod: ${missing.map((e) => e.id).join(', ')}`);
