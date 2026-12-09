/**
 * Vanjski svijet Workera: model (Anthropic, lažni za testove, offline) i spremište s istekom (u memoriji, bez KV).
 * Model ima oblik { odgovori({ sustav, poruke, maxIzlaz }) → { tekst, ulazniTokeni, izlazniTokeni, cacheCitanjeTokeni, cacheZapisTokeni, razlogZavrsetka } }.
 */

export const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

/**
 * Anthropic Messages API. Ključ se šalje samo u zaglavlju x-api-key i nikad ne ulazi u poruke grešaka.
 * @param {{ kljuc: string, model: string, dohvati?: typeof fetch, rokMs?: number, effort?: string }} o
 */
export function anthropicModel({ kljuc, model, dohvati = fetch, rokMs = 25000, effort = 'low' }) {
  if (!kljuc) throw new Error('anthropicModel: nema ključa');
  if (!model) throw new Error('anthropicModel: nema modela');
  return {
    stvaran: true,
    naziv: model,
    async odgovori({ sustav, poruke, maxIzlaz }) {
      const res = await dohvati(ANTHROPIC_URL, {
        method: 'POST',
        headers: { 'x-api-key': kljuc, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          max_tokens: maxIzlaz,
          output_config: { effort },
          system: [{ type: 'text', text: sustav, cache_control: { type: 'ephemeral' } }],
          messages: poruke,
        }),
        signal: AbortSignal.timeout(rokMs),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const type = typeof data?.error?.type === 'string' ? data.error.type.replace(/[^\w-]/g, '') : '';
        throw new Error(`Anthropic API: HTTP ${res.status}${type ? ` (${type})` : ''}`);
      }
      const blokovi = Array.isArray(data?.content) ? data.content : [];
      const u = data?.usage ?? {};
      return {
        tekst: blokovi.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join(''),
        ulazniTokeni: u.input_tokens ?? 0,
        izlazniTokeni: u.output_tokens ?? 0,
        cacheCitanjeTokeni: u.cache_read_input_tokens ?? 0,
        cacheZapisTokeni: u.cache_creation_input_tokens ?? 0,
        razlogZavrsetka: data?.stop_reason ?? null,
      };
    },
  };
}

/**
 * Lažni model za testove: bilježi pozive, odgovor daje funkcija (ili zadani tekst).
 * @param {(ulaz: { sustav: string, poruke: object[], maxIzlaz: number }) => (string | object | Promise<string | object>)} [odgovor]
 */
export function lazniModel(odgovor = () => 'Testni odgovor.') {
  const pozivi = [];
  return {
    stvaran: false,
    naziv: 'lazni',
    pozivi,
    async odgovori(ulaz) {
      pozivi.push(ulaz);
      const r = await odgovor(ulaz);
      const o = typeof r === 'string' ? { tekst: r } : r;
      return { ulazniTokeni: 100, izlazniTokeni: 50, cacheCitanjeTokeni: 0, cacheZapisTokeni: 0, razlogZavrsetka: 'end_turn', ...o };
    },
  };
}

/** Bez ključa: endpoint odgovara { offline: true } i prozorčić koristi lokalnu bazu. */
export const offlineModel = { offline: true, stvaran: false, naziv: 'offline' };

/** Spremište s istekom u memoriji jednog izolata (meko ograničenje: izolata može biti više i mogu se ugasiti). */
export function memorijskoSpremiste({ sada = () => Date.now() } = {}) {
  const mapa = new Map();
  const ziv = (k) => {
    const z = mapa.get(k);
    if (z && z.istek <= sada()) {
      mapa.delete(k);
      return undefined;
    }
    return z;
  };
  /** Memorija izolata je ograničena: istekli zapisi van, a u krajnjem slučaju najstariji. */
  const pocisti = () => {
    if (mapa.size <= 20000) return;
    for (const k of [...mapa.keys()]) ziv(k);
    for (const k of mapa.keys()) {
      if (mapa.size <= 15000) break;
      mapa.delete(k);
    }
  };
  return {
    get: (k) => ziv(k)?.vrijednost,
    set(k, vrijednost, ttlMs) {
      mapa.set(k, { vrijednost, istek: sada() + ttlMs });
      pocisti();
    },
    /** Uvećaj broj; istek se postavlja samo pri prvom zapisu. */
    dodaj(k, iznos, ttlMs) {
      const z = ziv(k);
      const nova = (z?.vrijednost ?? 0) + iznos;
      mapa.set(k, { vrijednost: nova, istek: z?.istek ?? sada() + ttlMs });
      pocisti();
      return nova;
    },
  };
}
