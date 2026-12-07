import type { APIRoute } from 'astro';
import { SITE } from '@/config/site';
import { enabledLocales } from '@/i18n/config';
import { pathFor } from '@/i18n/routes';
import { withBase } from '@/lib/url';

/**
 * robots.txt – uz DEMO_MODE=true blokira indeksiranje (dodatna mjera; glavna zaštita je meta robots noindex).
 * Napomena: na GitHub Pages project site adresi (korisnik.github.io/repo/) robots.txt nema učinka,
 * jer tražilice čitaju samo korijenski korisnik.github.io/robots.txt.
 */
export const GET: APIRoute = () => {
  const body = SITE.demo
    ? ['User-agent: *', 'Disallow: /', ''].join('\n')
    : ['User-agent: *', 'Allow: /', ...enabledLocales.map((l) => `Disallow: ${pathFor('booking', l.code)}`), '', `Sitemap: ${SITE.url}${withBase('/sitemap-index.xml')}`, ''].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
