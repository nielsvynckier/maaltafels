# Maaltafels

Oefenapp voor maal- en deeltafels (tafels 1 t.e.m. 10), gemaakt voor de iPad.

- Kies op het startscherm welke tafels al gekend zijn.
- De app toont en leest een willekeurige maal- of deelsom voor.
- Antwoorden met je stem (of met de cijfertoetsen als reserve).
- Juist: groen + ster. Fout: oranje/rood kruis, en de som komt na **Stop** nog één keer terug.
- Op het einde: sterren, score en de sommen die na de herkansing nog fout waren.

## Gebruik op de iPad

Open de site in **Safari** (spraakherkenning heeft internet nodig en vraagt de eerste keer toestemming voor de microfoon).
Via *Deel → Zet op beginscherm* krijg je een icoon op het beginscherm.

## Lokaal testen

```bash
python3 -m http.server 8765
```

Getallenherkenning testen:

```bash
node tests/numbers.test.js
```
