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

## Forbrug (kontrollag v1.2)

- **Gratis først:** mens du skriver, vælger kortet Lokal PC, Claude eller Grok efter ordene i opgaven (`src/shared/router.ts`). Et klik på en anden pille vinder altid.
- **Lokal PC** kan køre spillets egne `npm`-scripts og værkstedets "Kør det hele" uden AI.
- **Trafiklys:** klik på Grok i Overblik (M). Gul sparer på Grok. Rød spørger før tunge opgaver. Grok bliver aldrig spurgt om sin kvote.
- **Claude-pause** ses i svaret fra Claude Code. Opgaver går i kø og flyttes kun til Grok, hvis du beder om det.
- Alt ligger i `%APPDATA%/Kontoret/usage-state.json`.

## Møbler, teksturer og lys

- Modellerne i `public/assets/models/` hedder det samme som i Groks pakker, men er komprimeret (1K WebP, planter og bøger med færre trekanter). Nye filer: `npx @gltf-transform/cli resize`, `webp` og eventuelt `simplify`.
- Teksturerne er 2K WebP i `public/assets/materials/`. Natspejlingen er `public/assets/hdri/shanghai_bund_2k.hdr`.
- Af de 5 valgfrie modeller bruges den buede jukebox og kruset. Alt er CC0 eller lavet til Kontoret.
- `?shot=floor0&cam=x,y,z,tx,ty,tz` tager et billede fra et bestemt sted.

## Afvigelser fra specifikation v1.1

- Beskeden til Claude går gennem stdin og ikke kommandolinjen, så tegn i teksten aldrig kan blive til kommandoer.
- `acceptEdits` bruges ikke, fordi den også godkender sletning. Rettelser i spillets mappe er tilladt; resten spørger.
- Ingen prøvebesked efter en forbrugspause. Den næste opgave i køen er selv prøven.
- Findes der en `ANTHROPIC_API_KEY` på pc’en, bruges den ikke. Kontoret kører kun på abonnementet.
