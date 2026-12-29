# Admin panel

Uređuje pet cjelina iz `brief/admin.md` (Restoran, Smještaj, Wellness, Aktualne ponude i Jelovnik) te bazu znanja chatbota. Kako dodati novo pitanje piše u `src/chatbot/README.md`.

```bash
npm run admin          # http://localhost:4500 (drugi port: ADMIN_PORT)
npm run admin:status   # ispis prijevoda koje treba ažurirati
npm run test:admin     # provjera na privremenoj kopiji sadržaja
```

Panel radi samo na računalu na kojem je pokrenut i zapisuje u `src/content/` i `public/uploads/`. Nema prijavu, pa ga ne izlažite na mrežu. Ne ulazi u `dist/` i ne objavljuje ništa. Za pregled na internetu postoji zaseban demo (vidi niže).

Za osoblje hotela na webu služi Sveltia CMS na `/admin/` (`public/admin/`). Uputa: [docs/UREDNIK.md](../docs/UREDNIK.md). Stari lokalni panel ostaje u mapi `admin/` i nije dostupan na `/admin/`.

## Uređivanje

1. Otvorite cjelinu i unos. Svako polje ima hrvatski, engleski i poljski stupac.
2. Promijenite hrvatski tekst i kliknite **Spremi**. Engleski i poljski dobivaju oznaku „Treba ažurirati”, a stranica zadržava stari prijevod.
3. Kad prijevod ispravite, označite **Prijevod je provjeren** i spremite. Bez te oznake panel odbija izmjenu prijevoda.
4. **Treba ažurirati** u izborniku prikazuje sva označena polja, po jeziku.

Nakon uređivanja pregledajte stranicu (`npm run dev`), pa commitajte izmjene u `src/content/`, `src/chatbot/knowledge/`, `public/uploads/`, `src/data/images.json` i `admin/prijevodi.json`.

- **Nova ponuda** nastaje arhivirana i samo na hrvatskom. Vidljiva je kad joj promijenite status, i to samo na jezicima na kojima je cijela prevedena i potvrđena.
- **Fotografije** imaju fiksna mjesta: postojeća se zamjenjuje, a soba ili ponuda bez fotografije može dobiti glavnu. Prima se JPG, PNG ili WebP širine barem 600 px. Nova slika traži provjeru opisa na svim jezicima.
- **Radno vrijeme wellnessa** upisuje se jednom, a prikaz se slaže za svaki jezik.
- **Cijene** panel odbija dok ih vlasnik ne odobri.
- SEO tekstovi, brošure, telefoni i ostale stranice ne uređuju se ovdje.

## Kako radi oznaka

`prijevodi.json` za svako prevedeno polje čuva otisak hrvatskog teksta prema kojem je prijevod potvrđen. Kad se hrvatski tekst razlikuje od otiska, prijevod treba ažurirati. Oznaka se zato pojavi i nakon ručne izmjene JSON datoteke. Datoteku ne uređujte ručno.

## Demo na internetu

Uz `DEMO_MODE=true` `npm run build` nakon stranice izradi i `dist/admin-demo/`, dostupan na `/admin-demo/`. To je isto sučelje bez poslužitelja i prijave, namijenjeno pregledu na mobitelu. Bez `DEMO_MODE=true` ne nastaje.

- Prikazuje snimak sadržaja iz trenutka builda (`snapshot.json`). Arhivirane i istekle ponude nisu u njemu jer nisu ni na stranici.
- **Spremi** i **Dodaj ponudu** zapisuju samo u `localStorage` tog preglednika. Stranica se ne mijenja, a izmjene se ne vide na drugom uređaju.
- **Vrati izvorno stanje** briše sve izmjene iz preglednika.
- Nova fotografija sprema se smanjena na 800 px. Pohrana preglednika je ograničena (obično oko 5 MB); kad se napuni, panel to javi.
- Pravila za unos iz `model.mjs` ponovljena su u `demo/demo.js`. Kad mijenjate jedno, uskladite i drugo.
- Snimak je javan svakome tko zna adresu. Uz pitanja chatbota sadrži i status potvrde i datum provjere.

Provjera: `npm run test:admin-demo`, uz poslužen `dist/` kao za ostale testove preglednika.

## Datoteke

| Datoteka | Sadržaj |
| --- | --- |
| `fields.mjs` | popis polja koja se smiju uređivati; novo polje dodaje se ovdje |
| `model.mjs` | čitanje, provjera unosa, spremanje i oznake |
| `server.mjs` | lokalni poslužitelj |
| `ui/` | sučelje |
| `demo/` | zamjena za poslužitelj i stilovi za demo na internetu; gradi ga `scripts/build-admin-demo.mjs` |
| `prijevodi.json` | stanje potvrđenih prijevoda (commita se) |

Kad dodate novo prevedeno polje, označeno je kao „Treba ažurirati” dok ga netko ne potvrdi.
