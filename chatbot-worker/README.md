# Chatbot Hotela Zagi – „mozak” (Cloudflare Worker)

Zaseban Cloudflare Worker koji odgovara na pitanja iz prozorčića chatbota pomoću Anthropic Messages API-ja
(model `claude-haiku-5-5`, `effort: low`, najviše 800 izlaznih tokena). Astro ga ne gradi i nije dio weba.

**Objava, domena i ključevi su Filipova odluka.** Iz koda se ništa ne objavljuje.

## Kako radi

- Prozorčić (`src/chatbot/client.ts`) šalje razgovor (samo iz memorije otvorene stranice) na `POST /api/chat`.
- Worker modelu šalje sustavske upute (`prompt/system.md`) s blokom znanja: potvrđena pitanja i odgovori,
  stavke „Potvrditi s hotelom” označene kao nepotvrđene, javni tekst weba i službeni kontakti iz `global.json`.
  Pri zahtjevu dohvaća i objavljene objave s weba (`/chatbot/novosti.json`, ishodište `SITE_ORIGIN` u `wrangler.toml`,
  zadano `https://hotel-zagi-web.pages.dev`). Objave se spremaju oko 5 minuta. Ako dohvat ne uspije, ostaje ugrađeno znanje.
  Cijena iz objave smije proći samo u tekstu te objave.
  Upute se šalju kao cache blok, pa su ponovljeni pozivi jeftiniji.
- Model odgovara samo iz znanja; cijene i raspoloživost ne daje, za rezervaciju dodaje oznaku `[[REZERVACIJA]]`,
  a Worker je uklanja i prozorčić pokazuje gumb za WebBooking.
- Odgovor s cijenom ili neslužbenim kontaktom Worker zamjenjuje rečenicom sa službenim kontaktima.
- Bez tajne `ANTHROPIC_API_KEY` Worker vraća `{ offline: true }`; uz bilo kakvu grešku prozorčić odgovara iz lokalne baze.
- Razgovor se ne sprema i ne bilježi. U zapisnik ide samo `{ event, stop_reason, output_tokens }`.

## Ograničenja

- CORS: samo izvori iz `DOPUSTENI_IZVORI` (`wrangler.toml`); ostali dobivaju 403. Produkcijski izvor dodaje se pri objavi.
- Najviše 15 pitanja po razgovoru, 300 znakova po pitanju, 40 poruka po zahtjevu.
- Meko dnevno ograničenje: 60 pitanja po IP adresi (sprema se samo SHA-256 od IP|dan|sol, nikad sama adresa).
- Mjesečni trošak: najviše dvadeset eura (`mjesecnoEur`; zaustavlja se na 95 %), računa se iz potrošnje tokena i cijena u `src/app.mjs`.
  Model bez upisane cijene se ne pokreće.
- Brojila su u memoriji izolata (bez KV): pri više izolata ili ponovnom pokretanju kreću ispočetka, pa su „meka”.

## Znanje

Gradi se iz `src/` u `chatbot-worker/generated/znanje.json` (mapa nije u gitu):

```sh
npm run chatbot:worker:build
```

Build pada ako u znanju ostane cijena, telefon ili e-mail koji nije službeni ili osobni kontakt direktora.
Pojedinačni tekst s weba koji sadrži cijenu izbacuje se uz ispis. **Znanje treba izgraditi prije svakog
`wrangler deploy`** jer ga Worker uvozi (`../generated/znanje.json`). Nakon izmjene baze ili sadržaja weba
ponovno izgraditi i objaviti.

## Provjera (bez mreže)

```sh
npm run test:chatbot-worker
```

Test gradi znanje i provjerava CORS, ograničenja, oblik zahtjeva prema Anthropicu (lažni fetch), greške,
oznaku rezervacije i sustavske upute.

## Objava (za održavatelje; NE pokreće se iz koda)

```sh
npm run chatbot:worker:build          # u korijenu repozitorija
cd chatbot-worker
wrangler deploy
wrangler secret put ANTHROPIC_API_KEY # ključ je samo tajna Workera, nikad u datoteci
```

Zatim u okruženju builda weba postaviti **puni URL endpointa** (prozorčić ga poziva točno takvog, ništa ne dodaje):

```
PUBLIC_CHATBOT_API_URL=https://hotel-zagi-chatbot.<subdomena>.workers.dev/api/chat
```

Prazna varijabla = prozorčić radi samo s lokalnom bazom, bez ijednog mrežnog poziva.
Prije javnog uključivanja AI načina treba dopuniti i pravno pregledati odjeljak o virtualnom asistentu u Privatnosti.
