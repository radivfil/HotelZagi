# Pravila za Claude Code (cloud) – Hotel Zagi

Ova pravila vrijede za svaku sesiju u ovom repozitoriju. Ako zadatak traži nešto što ih krši, stani i pitaj Filipa.

## Osobni podaci
- Direktorov privatni mobitel nikad ne smije u sadržaj stranice, bazu znanja chatbota, `dist/`, bilješke ni commit poruke. Broj je namjerno uklonjen iz povijesti (zamijenjen s `[UKLONJENO]`); ne vraćaj ga.
- Ne mijenjaj telefonske brojeve koji su već na stranici i ne mijenjaj fotografiju ZD-4.

## Sadržaj
- Ne izmišljaj podatke o hotelu: cijene, radno vrijeme, jelovnik, impressum i slično. Ako podatak nedostaje, upiši prijedlog u `PROGRESS.md` i pitaj.
- Ne dodaj zadatke ni ideje na svoju ruku; prijedloge upiši u `PROGRESS.md`.

## Tehnička pravila
- `noindex` ostaje uključen.
- Bez analitike, kolačića i vanjskih skripti bez odobrenja.
- Nikad ne diraj `.env` ni `.github/`, niti domenu, DNS i račune.
- Ne spajaj u `main` bez Filipa; ne radi commit izravno na `main`.
- Nikad force-push, brisanje grana ili tagova i prepisivanje povijesti.
- Ne radi deploy na produkciju. Pregledi (preview) na Cloudflare Pages dopušteni su samo ako ih Filip traži.
