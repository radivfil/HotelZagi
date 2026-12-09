/**
 * Ulaz Cloudflare Workera. Aplikacija se gradi jednom po izolatu (pri prvom zahtjevu).
 * Bez tajne ANTHROPIC_API_KEY radi offline: /api/chat vraća { offline: true } i prozorčić koristi lokalnu bazu.
 * Znanje se gradi prije objave: npm run chatbot:worker:build (u korijenu repozitorija).
 */
import znanje from '../generated/znanje.json' with { type: 'json' };
import predlozak from '../prompt/system.md';
import { anthropicModel, memorijskoSpremiste, offlineModel } from './adapters.mjs';
import { CIJENE, ZADANI_MODEL, createApp } from './app.mjs';

let app;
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
    app ??= izgradi(env);
    return app.fetch(request);
  },
};
