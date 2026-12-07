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

## Nedostaje mapa brief/

U repozitoriju trenutačno nema mape `brief/` (`izmjene.md`, `tekstovi.md`, `slike/`, `admin.md`, `webbooking.md`, `chatbot.*`). Vlasnik je najavio da materijali stižu naknadno. 7. 12. 2026. vlasnik je dostavio brief/izmjene.md i brief/admin.md; ostali materijali (tekstovi, fotografije, webbooking.md, chatbot.*) stižu naknadno.

Posljedice:

- **Z3** (sadržaj i slike): čeka materijale.
- **Z4**: samo jedno mjesto u konfiguraciji za WebBooking, uz TODO.
- **Z5**: preskočen dok ne stigne `admin.md`.
- **Z6**: samo kostur i primjer strukture baze znanja, jasno označen kao primjer.

## Z2 – Poljski jezik

Čeka.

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

Čeka.

## Prijedlozi (ne raditi bez odobrenja)

Čeka.
