/**
 * Ulaz Cloudflare Workera. Aplikacija se gradi jednom po izolatu (pri prvom zahtjevu).
 * Bez tajne ANTHROPIC_API_KEY radi offline: /api/chat vraća { offline: true } i prozorčić koristi lokalnu bazu.
 * POST /api/upit šalje upite s obrazaca recepciji preko Resenda (tajna RESEND_API_KEY_ZAGI; vidi src/upit.mjs).
 * Znanje se gradi prije objave: npm run chatbot:worker:build (u korijenu repozitorija).
 */
import znanje from '../generated/znanje.json' with { type: 'json' };
import predlozak from '../prompt/system.md';
import { anthropicModel, memorijskoSpremiste, offlineModel } from './adapters.mjs';
import { CIJENE, ZADANI_MODEL, createApp } from './app.mjs';
import { createUpit } from './upit.mjs';

let app;
let upit;
function izgradi(env) {
  const naziv = env.ANTHROPIC_MODEL || ZADANI_MODEL;
  const model = env.ANTHROPIC_API_KEY ? anthropicModel({ kljuc: env.ANTHROPIC_API_KEY, model: naziv, effort: 'low' }) : offlineModel;
  return createApp({
    model,
    znanje,
    predlozak,
    cijene: CIJENE[naziv],
    izvori: String(env.DOPUSTENI_IZVORI ?? '').split(','),
    sol: String(env.SOL_IP ?? ''),
    spremiste: memorijskoSpremiste(),
  });
}

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === '/api/upit') {
      upit ??= createUpit({
        izvori: String(env.DOPUSTENI_IZVORI ?? '').split(','),
        sol: String(env.SOL_IP ?? ''),
        kljuc: env.RESEND_API_KEY_ZAGI,
        honeypot: env.FORM_HONEYPOT || 'website_url',
      });
      return upit.fetch(request);
    }
    app ??= izgradi(env);
    return app.fetch(request);
  },
};
