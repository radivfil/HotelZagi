# PROGRESS – finalizacija weba Hotela Zagi

Ovdje se vodi evidencija po zadacima Z1–Z9: što je napravljeno (uz commit), što nije, što je blokirano i što čeka vlasnika.

## Z1 – Provjera grane

Datum: 7. 12. 2026.

- Radna grana je `finalizacija`, otvorena od `main` na commitu `677448e`.
- Annotated tag `demo-v1` postoji na `677448e`. To je sigurna točka za povratak (stanje prije finalizacije).
- Radni direktorij bio je čist.
- Ništa nije poslano na GitHub: grana `finalizacija` i tag `demo-v1` postoje samo lokalno.

## Kako provjeravamo

| Naredba | Vrsta |
| --- | --- |
| `npm run check` | provjera koda (`astro check`) |
| `npm run build` | izrada stranica u `dist/` |
| `npm run test:invisible` | test nevidljivih znakova |
| `npm run test:paths` | test putanja |
| `npm run test:hero` | test slidera |
| `npm run test:dashes` | test crtica |

Build se radi kao u CI-ju, s ovim varijablama okruženja:

```
SITE_URL=https://radivfil.github.io
BASE_PATH=/HotelZagi
DEMO_MODE=true
```

Testovi preglednika trebaju pokrenut statični poslužitelj za `dist/`, a njegova se adresa zadaje u `BASE_URL`. CI koristi `npx astro preview --port 4321` i `BASE_URL=http://localhost:4321`.

Početno stanje (`demo-v1`): check 0 grešaka, build 24 stranice, svi testovi prolaze.

## Materijali u mapi brief/

Vlasnik je 7. 12. 2026. dostavio `brief/izmjene.md` i `brief/admin.md`. Ostali materijali (`tekstovi.md`, `slike/`, `webbooking.md`, `chatbot.*`) stižu naknadno.

Posljedice:

- **Z3** (sadržaj i slike): izmjene iz `brief/izmjene.md` čekaju svoj red; novi tekstovi i fotografije čekaju materijale.
- **Z4**: samo jedno mjesto u konfiguraciji za WebBooking, uz TODO.
- **Z5** (admin): više nije preskočen; `brief/admin.md` je stigao i zadatak čeka svoj red.
- **Z6**: samo kostur i primjer strukture baze znanja, jasno označen kao primjer.

## Z2 – Poljski jezik

Datum: 7. 12. 2026. Commit: `feat(i18n): poljski jezik (pl) – rute, prijevodi, meta i hreflang (Z2)`.

> **Poljski prijevod treba pregledati izvorni govornik prije objave.** Posebno: nazivi jela (štrukli, mlinci, buncek, zlevanka), wellness slogani, zdravstvene tvrdnje i pravni tekstovi.

Napravljeno:

- Poljski je uključen uz hrvatski i engleski: izbornik jezika, rute, `lang`, `hreflang` (hr, en, pl, `x-default` → hr), `og:locale` `pl_PL`, sitemap, robots.txt i tekst na 404 stranici.
- Preveden je sav postojeći sadržaj (`src/content/*/pl/`) i sučelje (`src/i18n/ui/pl.ts`). Nijedna stranica ne koristi rezervni jezik.
- Datumi, brojevi i valuta prate jezik (novo polje `intl` u `src/i18n/config.ts`); dodana su poljska pravila za kratke riječi i navodnike.
- Izbornik jezika je sužen na zaslonima užim od 375 px da tri jezika stanu u zaglavlje.
- Testovi: `test:paths` obilazi i `/pl/` te provjerava `lang`, `hreflang` i jednak broj stranica po jeziku; `test:dashes` ima tri poljske stranice; `test:hero` provjerava preklapanje i na `/pl/`.

Poljske rute:

| Stranica | Ruta |
| --- | --- |
| Naslovnica | `/pl/` |
| Smještaj | `/pl/noclegi/` |
| Wellness | `/pl/wellness/` |
| Restoran | `/pl/restauracja/` |
| Kongresna dvorana | `/pl/sala-konferencyjna/` |
| O nama | `/pl/o-nas/` |
| Galerija | `/pl/galeria/` |
| Kontakt | `/pl/kontakt/` |
| Privatnost | `/pl/polityka-prywatnosci/` |
| Kolačići | `/pl/pliki-cookie/` |
| Rezervacija | `/pl/rezerwacja/` |

Provjereno:

- `npm run check`: 0 grešaka, 0 upozorenja.
- `npm run build` bez CI varijabli: 35 stranica, po 11 za svaki jezik. U HR i EN stranicama jedine su razlike dodani poljski jezik i novi naziv CSS datoteke.
- `npm run test:invisible`: prolazi.

Nije provjereno (radi nadzornik):

- Build s `SITE_URL`, `BASE_PATH` i `DEMO_MODE=true`, i time `noindex` na svim stranicama. Izvršitelj nije imao dopuštenje za postavljanje varijabli okruženja. Logika za noindex nije mijenjana.
- Testovi preglednika. Posebno pogledati zaglavlje na 320 px i na 1024 px: zbog trećeg jezika glavni izbornik na 1024 px može prijeći u hamburger i na HR/EN.

TODO:

- TODO: potvrditi s hotelom podržava li WebBooking poljski (parametar jezika). Do tada poljske stranice šalju `jez=en`.
- TODO: potvrditi podržava li budući chatbot poljski. Do tada bi mu se za poljski slao `en` (`CHATBOT.languages`).
- TODO: nema poljske brošure. Koriste se postojeći PDF-ovi koji sadrže engleski (HR/EN i HR/EN/DE), a jezik je naveden u opisu.
- Cijene, nazivi soba i „OPG Čmarec” preneseni su kao u hrvatskom izvorniku. Izmjene iz `brief/izmjene.md` u Z3 treba napraviti i u `pl`.

## Z3

Čeka.

## Z4

Čeka.

## Z5

Čeka.

## Z6

Čeka.

## Z7

Čeka.

## Z8

Čeka.

## Z9

Čeka.

## Čeka vlasnika / hotel

- Pregled poljskog prijevoda (izvorni govornik).
- Potvrda podržava li WebBooking poljski.

## Prijedlozi (ne raditi bez odobrenja)

- Naziv države u adresi („Hrvatska” u `settings/global.json`) prevesti po jeziku; sada je isti na HR, EN i PL.
- Naziv restorana u strukturiranim podacima („Restoran Hotel Zagi”) prevesti po jeziku; sada je isti na HR, EN i PL.
