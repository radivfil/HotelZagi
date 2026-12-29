/**
 * Pretraživanje baze znanja u pregledniku. Bez AI modela i bez mreže: bot vraća ISKLJUČIVO gotove
 * odgovore iz baze, pa ne može ništa izmisliti. Ako podudaranje nije dovoljno dobro, kaže da ne zna.
 *
 * Ocjena stavke = 0,6 × koliko je pitanja gosta stavka prepoznala + 0,4 × koliko je pokriven njezin najbolji izraz.
 * Rijetke riječi nose više; riječ koje nema nigdje u bazi vrijedi kao najrjeđa i snižava ocjenu.
 * (Datoteku izravno učitava i scripts/test-chatbot.mjs, zato nema uvoza ni posebne TypeScript sintakse.)
 */
export interface Item {
  id: string;
  /** Pitanje na jeziku stranice */
  q: string;
  /** Odgovor; null = hotel još nije odgovorio */
  a: string | null;
  /** Ključni izrazi */
  k: string[];
  /** Uz odgovor ponudi gumb za WebBooking */
  book?: boolean;
}
export type Reply =
  | { type: 'answer'; item: Item }
  /** Pitanje je prepoznato, ali hotel još nije dao odgovor */
  | { type: 'pending'; item: Item }
  | { type: 'greeting' }
  | { type: 'thanks' }
  /** Ne zna; `similar` su pitanja iz baze koja bi mogla pomoći */
  | { type: 'unknown'; similar: Item[] };

const ANSWER = 0.62;
const SIMILAR = 0.45;

const words = (s: string) => new Set(s.split(' '));
/** Riječi bez značenja za pretragu, već bez dijakritike. */
const STOP: Record<string, Set<string>> = {
  hr: words('a ako ali bi bih bismo biti bez da do dali dobar dan gdje hotel hotela hotelu hotelski hotelska zagi i ih ili im ima imaju imam imate imali iz ja je jel jeli jesu jeste kad kada kako kakav kakva kakvo kakve kakvi kod koja koje koji kojem koju kolika koliki koliko li me mene mi mogu moze mozemo mozete moguce molim na nam nas nasa naseg ne nema neki neka nesto nije no nudi nudite o od oko ovdje po pod postoji postoje prema pri s sa se si smo ste sto sta su sve svi ta tamo te ti to tu u uz va vam vas vasa vasem vi vrijeme za zanima zelim zelimo zeli znam recite reci'),
  en: words('a about also am an and any are at be been by can could do does for from get give go good had has have hello hi hotel hotels how i if in is it its ll like me my near need not of offer offered on or our please s say should so some t tell than that the there these they this time to us want was we what when where which who will with would you your zagi ve re much many'),
  pl: words('a aby ale bo by byc chce chcemy co czy dla do dzien dobry gdzie hotel hotelu hotelowy hotelowa i ich ile im in jak jaka jaki jakie jakies ja jest jestem ma macie maja mam mamy mi mnie moge mozna mozemy na nam nas nie o od oferuje oferujecie oraz panstwo panstwa po pod posiada prosze przy sa sie ta tam te ten to tu u w we z za ze zagi znajduje'),
};
const GREETING = words('bok cao pozdrav zdravo hej hi hello hey czesc witam siema');
const GREETING_PHRASE = /^(dobar dan|dobro jutro|dobra vecer|good (morning|afternoon|evening)|dzien dobry|dobry wieczor)$/;
const THANKS = /^(puno |velika )?hvala( vam| ti| puno| lijepa)*$|^(many )?(thanks|thank you)( very much| a lot)?$|^(bardzo )?dziekuje( bardzo)?$|^dzieki$/;

export const normalize = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/wi[\s-]?fi/g, 'wifi').replace(/check[\s-]?(in|out)/g, 'check$1').replace(/[^a-z0-9]+/g, ' ').trim();

/** Svi izrazi za cijenu svode se na jednu riječ. */
const PRICE = 'cijena';
const PRICE_WORDS = /\b(how much|kosta(ju|lo)?|cijen\w*|cjenik\w*|costs?|prices?|pricing|rates?|kosztuj\w*|koszt\w*|cen(a|y|e|ie)|cennik\w*)\b/g;

const tokenize = (s: string, lang: string) => [...new Set(normalize(s).replace(PRICE_WORDS, PRICE).split(' '))].filter((w) => w.length > 1 && !/^\d+$/.test(w) && !STOP[lang]?.has(w));

/** Najviše jedna pogreška u tipkanju: zamjena, višak, manjak ili dva zamijenjena slova. */
function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** Isti korijen (soba/sobe/sobu, parking/parkinga) ili pogreška u tipkanju. */
export function similarWords(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  const diff = Math.abs(a.length - b.length);
  let p = 0;
  while (p < min && a[p] === b[p]) p++;
  if (min === 3) return p === 3 && diff <= 1;
  if (min < 3) return false;
  if (min <= 5 ? p >= min - 1 && diff <= (min === 5 ? 3 : 2) : p >= min - 2 && diff <= 4) return true;
  return min >= 5 && a[0] === b[0] && oneTypo(a, b);
}

export function createBot(items: Item[], lang: string) {
  const index = items.map((item) => {
    const phrases = [item.q, ...item.k].map((p) => tokenize(p, lang)).filter((p) => p.length);
    return { item, phrases, vocabulary: [...new Set(phrases.flat())] };
  });
  const rarest = Math.log(1 + items.length);
  const weights = new Map<string, number>();
  const weight = (word: string) => {
    let w = weights.get(word);
    if (w === undefined) {
      const n = index.filter((d) => d.vocabulary.some((v) => similarWords(v, word))).length;
      weights.set(word, (w = n ? Math.log(1 + items.length / n) : rarest));
    }
    return w;
  };
  const sum = (list: string[]) => list.reduce((n, w) => n + weight(w), 0);

  return {
    rank(question: string) {
      const query = tokenize(question, lang);
      if (!query.length) return [];
      // Udio riječi iz `list` koje postoje u `other`; slična riječ vrijedi nešto manje od iste
      const covered = (list: string[], other: string[]) =>
        list.reduce((n, w) => n + weight(w) * (other.includes(w) ? 1 : other.some((o) => similarWords(o, w)) ? 0.9 : 0), 0) / sum(list);
      return index
        .map(({ item, phrases, vocabulary }) => {
          const known = covered(query, vocabulary);
          const phrase = Math.max(0, ...phrases.map((p) => covered(p, query)));
          // Bez ijedne zajedničke riječi nema ni ocjene; potpuniji izraz odlučuje kod izjednačenja
          const exact = Math.max(0, ...phrases.map((p) => (p.every((v) => query.some((w) => similarWords(v, w))) ? p.length : 0)));
          // Na pitanje o cijeni smije odgovoriti samo stavka koja govori o cijeni; ostale se najviše predlažu
          const offPrice = query.includes(PRICE) && !vocabulary.includes(PRICE);
          return { item, score: known ? (0.6 * known + 0.4 * phrase) * (offPrice ? 0.6 : 1) : 0, exact };
        })
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score || b.exact - a.exact);
    },

    ask(question: string): Reply {
      const text = normalize(question);
      if (GREETING.has(text) || GREETING_PHRASE.test(text)) return { type: 'greeting' };
      if (THANKS.test(text)) return { type: 'thanks' };
      const found = (item: Item): Reply => ({ type: item.a ? 'answer' : 'pending', item });
      // Doslovno pitanje ili ključni izraz iz baze
      const literal = text && items.find((i) => [i.q, ...i.k].some((p) => normalize(p) === text));
      if (literal) return found(literal);
      const ranked = this.rank(question);
      const [best] = ranked;
      if (best && best.score >= ANSWER) return found(best.item);
      return { type: 'unknown', similar: ranked.filter((r) => r.score >= SIMILAR && r.item.a).slice(0, 3).map((r) => r.item) };
    },
  };
}
