/**
 * Objavljene objave iz Aktualnog za Worker chatbota: /chatbot/novosti.json.
 * Gradi se sa stranicom. Skrivene objave nisu uključene. Neispravan kontakt izostavlja objavu.
 */
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { javneObjave, LANGS } from '@/chatbot/knowledge/novosti-lib.mjs';
import { getGlobal } from '@/lib/content';

export const GET: APIRoute = async () => {
  const { phones, emails } = await getGlobal();
  const kontakti = { telefoni: Object.values(phones), emailovi: Object.values(emails) };
  const hasPosts = Object.keys(import.meta.glob('/src/content/news/*/*.json')).length > 0;
  const all = hasPosts ? await getCollection('news') : [];
  const unosi = Object.fromEntries(
    LANGS.map((lang) => [
      lang,
      all.filter((e) => e.id.startsWith(`${lang}/`)).map((e) => ({ slug: e.id.split('/')[1], data: e.data })),
    ]),
  );
  const posts = javneObjave(unosi, kontakti);
  return new Response(JSON.stringify({ posts }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
