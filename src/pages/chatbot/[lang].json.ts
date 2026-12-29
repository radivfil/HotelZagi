/**
 * Baza znanja za preglednik: /chatbot/hr.json, en.json i pl.json. Učitava se tek kad gost otvori chatbot.
 * Uz pitanja i odgovore uključuje objavljene objave iz Aktualnog (naslov, datum, sažetak) na tom jeziku.
 * Uz PUBLIC_CHATBOT_ENABLED=false datoteke ne nastaju. Neispravna baza zaustavlja build.
 */
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import baza from '@/chatbot/knowledge/baza.json';
import { javneObjave, LANGS, zaPreglednik } from '@/chatbot/knowledge/novosti-lib.mjs';
import { forBrowser, validate, type Entry, type Lang } from '@/chatbot/knowledge/validate';
import { CHATBOT } from '@/config/site';
import { getGlobal } from '@/lib/content';

const entries = baza as Entry[];

export const getStaticPaths = () => (CHATBOT.enabled ? ['hr', 'en', 'pl'].map((lang) => ({ params: { lang } })) : []);

export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang as Lang;
  const { phones, emails } = await getGlobal();
  const problems = validate(entries, { phones: Object.values(phones), emails: Object.values(emails) });
  if (problems.length) throw new Error(`Baza znanja chatbota nije ispravna:\n${problems.join('\n')}`);
  const kontakti = { telefoni: Object.values(phones), emailovi: Object.values(emails) };
  const hasPosts = Object.keys(import.meta.glob('/src/content/news/*/*.json')).length > 0;
  const all = hasPosts ? await getCollection('news') : [];
  const unosi = Object.fromEntries(
    LANGS.map((l) => [l, all.filter((e) => e.id.startsWith(`${l}/`)).map((e) => ({ slug: e.id.split('/')[1], data: e.data }))]),
  );
  const payload = forBrowser(entries, lang);
  payload.items = [...payload.items, ...zaPreglednik(javneObjave(unosi, kontakti), lang)];
  return new Response(JSON.stringify(payload), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
