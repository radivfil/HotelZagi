# Podaci tvrtke

Izvor: potpis u e-mailu direktora od 9. 11. 2026. (`email-klijent-2026-11-09.md`). Podaci su potvrđeni od hotela.
Namjena: Z7 i Z8 (JSON-LD, impressum, kontakt).

## Tvrtka

| Podatak | Vrijednost |
| --- | --- |
| Naziv | ZAGI GRUPA d.o.o. |
| Adresa | Milana Prpića 46, HR-49243 Oroslavje |
| OIB | 90507583878 |
| Telefon | +385 49 284 666 |
| Recepcija | +385 99 2348 086 |
| Restoran | +385 99 228 3919 |
| Web | www.zagi.hr |
| E-mail | info@zagi.hr |
| E-mail recepcije | recepcija@zagi.hr |

## Kontakt direktora

> Osobni kontakt direktora ne objavljivati na stranici bez njegove potvrde.

- Petar Čmarec, direktor
- M: [UKLONJENO]
- E: petar@zagi.hr

## Nedostaje (TODO: potvrditi s hotelom)

- TODO: podaci o upisu u sudski registar (MBS, sud)
- TODO: temeljni kapital
- TODO: uprava / ovlaštene osobe za impressum
- TODO: radno vrijeme recepcije i restorana

## Usporedba s podacima na stranici

Stanje 7. 12. 2026. Uspoređeno s `src/content/settings/global.json`, `src/content/settings/{hr,en,pl}/site.json` i stranicama privatnosti i kontakta. Kod nije mijenjan.

Odstupanja:

- **Broj restorana:** +385 99 228 3919 u potpisu je broj restorana. Na stranici je to `phones.mobile` s neutralnom oznakom „Mobitel” (EN „Mobile”, PL „Telefon komórkowy”), a u podnožju stoji bez oznake. U `TODO.md` je za taj broj zapisan nesklad izvora (wellness brošura ga navodi kao recepciju, zagi.hr kao restoran); potpis potvrđuje restoran.
- **Pisanje naziva:** u potpisu „ZAGI GRUPA d.o.o.”, na stranici „Zagi Grupa d.o.o.”. TODO: potvrditi s hotelom službeni oblik za impressum.

Razlike samo u zapisu, vrijednost je ista:

- Broj recepcije: u potpisu +385 99 2348 086, na stranici +385 99 234 8086.
- OIB: u `global.json` polje `vatId` je `HR90507583878` (s prefiksom HR); u podnožju se ispisuje bez prefiksa.

Podudara se: adresa, glavni telefon, info@zagi.hr, recepcija@zagi.hr i web.
