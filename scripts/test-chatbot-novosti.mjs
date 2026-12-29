// Objave iz Aktualnog u lokalnoj bazi chatbota i JSON-u za Worker.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { cijeneIzObjava, javneObjave, zaPreglednik, blokNovosti, procistiNovosti } from '../src/chatbot/knowledge/novosti-lib.mjs';
import { privatniKontakt } from './lib/privatni-kontakt.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
let failed = 0;
const ok = (cond, msg) => {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};

const g = JSON.parse(readFileSync(path.join(ROOT, 'src', 'content', 'settings', 'global.json'), 'utf8'));
const kontakti = { telefoni: Object.values(g.phones), emailovi: Object.values(g.emails) };
const direktor = privatniKontakt(ROOT);

const unosi = {
  hr: [
    { slug: 'proba', data: { title: 'Probna objava za test', date: '2026-12-29', summary: 'Sažetak probne objave za chatbot.', body: ['Tekst.'], category: 'novost', featured: false, status: 'aktivno' } },
    { slug: 'skrivena', data: { title: 'Skrivena objava testa', date: '2026-12-28', summary: 'Ova objava ne smije u chatbot.', body: [], category: 'novost', featured: false, status: 'skriveno' } },
    { slug: 'cijena', data: { title: 'Objava s cijenom testa', date: '2026-12-27', summary: 'Ulaznica za večeru iznosi 15 € po osobi.', body: [], category: 'ponuda', featured: false, status: 'aktivno' } },
  ],
  en: [{ slug: 'proba', data: { title: 'Test news post', date: '2026-12-29', summary: 'Summary of the test news post.', body: [], category: 'novost', featured: false, status: 'aktivno' } }],
  pl: [],
};

const posts = javneObjave(unosi, kontakti, direktor);
ok(posts.some((p) => p.slug === 'proba') && !posts.some((p) => p.slug === 'skrivena'), 'skrivene objave nisu u javnom popisu');
const hr = zaPreglednik(posts, 'hr');
ok(hr.some((i) => i.id === 'news-proba' && i.q === 'Probna objava za test' && i.a.includes('2026-12-29') && i.a.includes('Sažetak')), 'lokalna baza: naslov, datum i sažetak na hrvatskom');
ok(zaPreglednik(posts, 'en').some((i) => i.q === 'Test news post') && zaPreglednik(posts, 'pl').length === 0, 'lokalna baza: samo jezik na kojem objava postoji');
ok(cijeneIzObjava(posts).some((s) => s.includes('15 €')), 'cijena iz objave izdvaja se kao potvrđena samo za tekst te objave');
ok(blokNovosti(posts).includes('Probna objava za test') && blokNovosti(posts).includes('15 €'), 'blok znanja sadrži naslov i tekst objave');

const losTelefon = javneObjave({ hr: [{ slug: 'tel', data: { title: 'Objava s tuđim brojem', date: '2026-12-29', summary: 'Nazovite +385 91 000 0000 za više.', body: [], status: 'aktivno', category: 'novost' } }], en: [], pl: [] }, kontakti, direktor);
ok(losTelefon.length === 0, 'objava s neslužbenim telefonom ne ulazi u JSON');

const ocisceno = procistiNovosti({ posts: [{ slug: 'x', status: 'aktivno', date: '2026-12-29', hr: { title: 'Naslov', summary: 'Sažetak objave.', body: [] } }, { slug: 'y', status: 'skriveno', hr: { title: 'Skriveno', summary: 'Ne smije proći.', body: [] } }] }, kontakti, direktor);
ok(ocisceno.posts.length === 1 && ocisceno.posts[0].slug === 'x', 'Workerov filtar odbacuje skrivene objave');

const newsDir = path.join(ROOT, 'src', 'content', 'news');
const stvarne = ['hr', 'en', 'pl'].flatMap((l) => (existsSync(path.join(newsDir, l)) ? readdirSync(path.join(newsDir, l)).filter((f) => f.endsWith('.json')) : []));
ok(stvarne.length === 0, `u repozitoriju trenutačno nema objava (${stvarne.length}); testovi koriste uzorke`);

const distHr = path.join(ROOT, 'dist', 'chatbot', 'hr.json');
const distNovosti = path.join(ROOT, 'dist', 'chatbot', 'novosti.json');
if (existsSync(distHr) && existsSync(distNovosti)) {
  const lokalno = JSON.parse(readFileSync(distHr, 'utf8'));
  const json = JSON.parse(readFileSync(distNovosti, 'utf8'));
  ok(Array.isArray(lokalno.items) && Array.isArray(json.posts), 'build: /chatbot/hr.json i /chatbot/novosti.json postoje');
  ok(json.posts.every((p) => p.status !== 'skriveno'), 'build: skrivene objave nisu u novosti.json');
  const raw = readFileSync(distNovosti, 'utf8') + readFileSync(distHr, 'utf8');
  ok(!direktor.sadrzi(raw), 'build: osobni kontakt direktora nije u JSON-u chatbota');
} else {
  console.log('ℹ dist/chatbot nije izgrađen: provjera builda preskočena');
}

console.log(failed ? `\n✗ ${failed} neuspjelih provjera` : '\n✓ Sve provjere objava u chatbotu prolaze.');
process.exitCode = failed ? 1 : 0;
