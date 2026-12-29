/**
 * Baza znanja za preglednik: /chatbot/hr.json, en.json i pl.json. Učitava se tek kad gost otvori chatbot.
 * Uz PUBLIC_CHATBOT_ENABLED=false datoteke ne nastaju. Neispravna baza zaustavlja build.
 */
import type { APIRoute } from 'astro';
import baza from '@/chatbot/knowledge/baza.json';
import { forBrowser, validate, type Entry, type Lang } from '@/chatbot/knowledge/validate';
import { CHATBOT } from '@/config/site';
import { getGlobal } from '@/lib/content';

const entries = baza as Entry[];

export const getStaticPaths = () => (CHATBOT.enabled ? ['hr', 'en', 'pl'].map((lang) => ({ params: { lang } })) : []);

export const GET: APIRoute = async ({ params }) => {
  const { phones, emails } = await getGlobal();
  const problems = validate(entries, { phones: Object.values(phones), emails: Object.values(emails) });
  if (problems.length) throw new Error(`Baza znanja chatbota nije ispravna:\n${problems.join('\n')}`);
  return new Response(JSON.stringify(forBrowser(entries, params.lang as Lang)), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
