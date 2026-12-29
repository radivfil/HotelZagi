# Chatbot (faza 1)

Odgovara isključivo gotovim odgovorima iz `knowledge/baza.json` i objavljenim objavama iz Aktualnog (naslov, datum, sažetak), koje se pri buildu dodaju u `/chatbot/<jezik>.json`. Pretraživanje radi u pregledniku gosta: nema AI modela, vanjskih usluga, kolačića ni spremanja razgovora. Kad ne nađe dovoljno dobro podudaranje, kaže da ne zna i uputi na recepciju.

**Isključivanje:** `PUBLIC_CHATBOT_ENABLED=false` u `.env`. Tada na stranici nema gumba, prozora ni baze. Odjeljak o virtualnom asistentu na stranicama Privatnost treba pritom urediti ručno.

## Kako dodati ili promijeniti pitanje

**Izmjena postojećeg pitanja:** `npm run admin` → Chatbot. Izmjena hrvatskog odgovora označi EN i PL za provjeru, a do potvrde bot koristi stari prijevod.

**Novo pitanje:** dodajte stavku na kraj `knowledge/baza.json`, sa sljedećim slobodnim brojem:

```json
{
  "id": "q042",
  "kategorija": "Usluge",
  "status": "Potvrđeno",
  "izvor": "recepcija, telefonski",
  "datum_provjere": "2026-12-07",
  "hr": { "pitanje": "…?", "odgovor": "…", "kljucne_rijeci": ["izraz", "drugi izraz"] },
  "en": { "pitanje": "", "odgovor": "", "kljucne_rijeci": [] },
  "pl": { "pitanje": "", "odgovor": "", "kljucne_rijeci": [] },
  "pregled": { "en": "treba pregled", "pl": "treba pregled" }
}
```

Bez prijevoda se pitanje koristi samo na hrvatskom.

**Više pitanja odjednom:** dopunite list „baza” u `brief/chatbot.xlsx`, pa pokrenite `npm run chatbot:import`. Dodaju se samo nove oznake. `npm run chatbot:import -- --update` prepisuje i postojeći hrvatski tekst, pa i izmjene napravljene u panelu. Ključne izraze nakon uvoza dodajte u panelu.

Nakon izmjene: `npm run test:chatbot -- --questions`, zatim build i objava.

## Polja

| Polje | Značenje |
| --- | --- |
| `status` | `Potvrđeno`, `Potvrditi s hotelom` (koristi se, ali čeka potvrdu) ili `čeka odgovor hotela` (odgovor mora biti prazan; bot upućuje na recepciju) |
| `kljucne_rijeci` | kratki izrazi kako gosti pitaju; padeži i jedna tipfelerska pogreška prepoznaju se sami |
| `gumb_rezervacija` | `true` uz odgovor prikazuje gumb za WebBooking |
| `pregled` | je li prijevod jezično pregledan |

Build se zaustavlja ako je u bazi cijena, ili telefon ili e-mail koji nije među službenim kontaktima u `src/content/settings/global.json`. Na pitanje o cijeni odgovara samo stavka kojoj je „cijena” u pitanju ili ključnim izrazima.

Stavka `q033` je opći odgovor kad bot ne zna i ne smije se obrisati.

## Datoteke

| Datoteka | Sadržaj |
| --- | --- |
| `knowledge/baza.json` | pitanja i odgovori |
| `knowledge/validate.ts` | oblik i provjera baze |
| `engine.ts` | pretraživanje i pragovi |
| `client.ts`, `Chatbot.astro` | prozorčić |
| `texts.ts` | tekstovi sučelja i predložena pitanja |
| `../pages/chatbot/[lang].json.ts` | baza za preglednik, bez izvora i statusa |
| `../../scripts/lib/chatbot-questions.mjs` | testna pitanja |
