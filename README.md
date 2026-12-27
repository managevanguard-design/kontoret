# Kontoret 3D

Peters kontor som Windows-app: gå ind i garagen, sæt musik på, og tag elevatoren op til spillene.
Etage 0 (Garage & Lobby) og Etage 1 (Night Ferry Games). Altid nat. **Issue #2 er den fælles kilde til opgaver og assets.**

## Kør

```bash
npm install
npm run electron:dev   # under udvikling
npm run build:win      # laver .exe i release/
npm test               # prøver kontrollaget uden net og uden Claude-forbrug
```

| Tast | Handling |
| --- | --- |
| WASD, Shift, mus | Gå, løb, se |
| E | Brug bord, elevator eller jukebox |
| N | Næste bord, der venter |
| M eller Tab | Overblik |
| 0 / 1 | Etage |
| F9 | Guardian Angels-audit |
| F11 | Fuld skærm |

## Sådan arbejder et bord

Hvert bord er en mappe, som Claude, Grok og Lokal PC deler. Man vælger pr. opgave.

- **Claude**: den lokale Claude Code på ejerens eget login. Én ad gangen. Den må læse og rette i spillets mappe. Alt andet spørger den om i panelet.
- **Grok**: webhook, ellers en fil i `grok-bridge/outbox/`. Leverancer kopieres til `<spil>/_incoming/grok/<taskId>/`.
- **Lokal PC**: åbner mappen, og opgaven venter, til man trykker Færdig.
- **Forbrugsgrænse**: køen bliver liggende og fortsætter selv. Egnede opgaver kan sendes til Grok.
- **Udgivelse, priser, beskeder og køb** kræver altid Godkend.

Spilmapper findes selv i `Downloads/pf-studio/pf-studio/produktion`. Ellers sæt `gamesRoot` eller `projectWorkspaces` i `kontoret.config.json` (se eksemplet).

## Koden

| Fil | Ansvar |
| --- | --- |
| `src/shared/` | Borde, typer og lampefarver, fælles for vindue og Electron |
| `electron/control.ts` | Kø, godkendelser, filer. Eneste skriver af `kontoret-state.json` og `tasks.json` |
| `electron/claudeRunner.ts` | Samtalen med Claude Code |
| `electron/guardianAudit.ts` | Regler for audit |
| `src/floors/`, `src/props/` | De to rum og deres møbler |
| `src/ui/` | Panelet og skærmene på bordene |

## Møbler fra Grok

Læg `.glb` i `public/assets/models/`, i meter og med gulvet i Y = 0. Pladserne er klar:
`sofa`, `armchair`, `coffee_table`, `plant`, `desk`, `desk_chair`, `desk_lamp`, `lantern`, `jukebox`, `arcade`.
En skærm til et bord hedder `public/assets/screens/screen_<spil>.png`. En `desk.glb` skal have fladerne `screen_main` og `screen_side`.

## Afvigelser fra specifikation v1.1

- Beskeden til Claude går gennem stdin og ikke kommandolinjen, så tegn i teksten aldrig kan blive til kommandoer.
- `acceptEdits` bruges ikke, fordi den også godkender sletning. Rettelser i spillets mappe er tilladt; resten spørger.
- Ingen prøvebesked efter en forbrugspause. Den næste opgave i køen er selv prøven.
- Findes der en `ANTHROPIC_API_KEY` på pc’en, bruges den ikke. Kontoret kører kun på abonnementet.
