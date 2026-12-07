# Admin panel

Uređuje pet cjelina iz `brief/admin.md` (Restoran, Smještaj, Wellness, Aktualne ponude i Jelovnik) te bazu znanja chatbota. Kako dodati novo pitanje piše u `src/chatbot/README.md`.

```bash
npm run admin          # http://localhost:4500 (drugi port: ADMIN_PORT)
npm run admin:status   # ispis prijevoda koje treba ažurirati
npm run test:admin     # provjera na privremenoj kopiji sadržaja
```

Panel radi samo na računalu na kojem je pokrenut i zapisuje u `src/content/` i `public/uploads/`. Nema prijavu, pa ga ne izlažite na mrežu. Ne ulazi u `dist/` i ne objavljuje ništa.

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

## Datoteke

| Datoteka | Sadržaj |
| --- | --- |
| `fields.mjs` | popis polja koja se smiju uređivati; novo polje dodaje se ovdje |
| `model.mjs` | čitanje, provjera unosa, spremanje i oznake |
| `server.mjs` | lokalni poslužitelj |
| `ui/` | sučelje |
| `prijevodi.json` | stanje potvrđenih prijevoda (commita se) |

Kad dodate novo prevedeno polje, označeno je kao „Treba ažurirati” dok ga netko ne potvrdi.
