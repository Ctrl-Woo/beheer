# Woo-zaaksysteem

Een open model voor het bewaken van termijnen in Woo-verzoeken en AVG-verzoeken aan bestuursorganen. Van verzoek tot hoger beroep: welke termijn loopt, wie is aan zet en wat kun je doen.

Je legt gebeurtenissen vast. De rekenmotor leidt daar de termijnen uit af en toont bij elke termijn de berekening met het wetsartikel.

**Er staan geen echte zaken in deze repository.** De voorbeeldzaken zijn verzonnen.

## Gebruiken

- **Op de website:** open `app.html`. Alles blijft in je eigen browser. Maak geregeld een back-up met de knop bovenaan.
- **Op je eigen computer:** download de repository als zip, pak hem uit en open `app.html`. Internet is niet nodig.
- **Met Claude:** zie [claude/LEESMIJ.md](claude/LEESMIJ.md). Dan staan je gegevens in een eigen, afgeschermde pagina die Claude kan bijwerken.

## Bestanden

| Bestand | Inhoud |
|---|---|
| `index.html` | uitleg van het model |
| `engine.js` | de rekenmotor: alle termijnregels, zonder afhankelijkheden |
| `app.html`, `app.js`, `stijl.css` | de schermen |
| `lokaal.js` | opslag in de browser, back-up en voorbeeldzaken |
| `test.js` | tests van de rekenmotor: `node test.js` |
| `claude/` | de versie voor Claude |
| `LICENSE` | de licentie: EUPL 1.2 |

## De rekenmotor los gebruiken

```js
const T = require('./engine.js');
const procedure = { soort: 'primair', events: [{ soort: 'ontvangst', datum: '2026-06-01' }] };
T.bereken(procedure, { regime: 'woo' }, '2026-06-10').termijnen[0].einde; // '2026-06-29'
```

## Fout gevonden?

Meld het als issue: welke gebeurtenissen, welke uitkomst je verwachtte en op grond van welk artikel. **Zet geen persoonsgegevens of zaakgegevens in een issue.** Issues zijn openbaar.

## Beperkingen

- Hulpmiddel, geen juridisch advies. Controleer elke termijn zelf.
- AVG-verzoeken aan private partijen vallen buiten het model.
- De gegevens in de browser zijn niet versleuteld. Gebruik het niet op een gedeelde computer.
- Sites van hetzelfde GitHub-account delen één browseropslag. Zet onder dit account dus geen sites met code die je niet vertrouwt.
- Het adresboek start leeg. Voeg zelf de adressen toe die je nodig hebt.

## Licentie

Licensed under the EUPL. Versie 1.2, zie [LICENSE](LICENSE). Je mag de code gebruiken, aanpassen en verspreiden. Verspreid je een aangepaste versie, dan geldt daarvoor in de regel dezelfde licentie.
