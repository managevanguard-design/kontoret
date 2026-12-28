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

- **Claude**: den lokale Claude Code på ejerens eget login. Op til to spil ad gangen, ét pr. mappe (`claudeMaxConcurrent`). Den må læse og rette i spillets mappe. Alt andet spørger den om i panelet.
- **Grok**: webhook, ellers en fil i `grok-bridge/outbox/`. Leverancer kopieres til `<spil>/_incoming/grok/<taskId>/`.
- **Mangler Grok webhook?** Vælg Grok på bordet, og tryk "Åbn indstillinger". Udfyld `grokWebhookUrl`, gem, og tryk "Tjek igen".
- **Mangler Grok nøgle?** Webhooken kræver også miljøvariablen `ROUTINE_WEBHOOK_SECRET`. På Windows læses den også fra brugerens miljø, så "Tjek igen" rækker, når Explorer ikke er genstartet.
- **Starter værkstedet ikke?** Se `logs/vaerksted-launch.log` i `%APPDATA%\Kontoret`.
- **Lokal PC**: åbner mappen, og opgaven venter, til man trykker Færdig.
- **Forbrugsgrænse**: køen bliver liggende og fortsætter selv. Egnede opgaver kan sendes til Grok.
- **Udgivelse, priser, beskeder og køb** kræver altid Godkend.

Spilmapper findes selv i `Downloads/pf-studio/pf-studio/produktion`. Ellers sæt `gamesRoot` eller `projectWorkspaces` i `kontoret.config.json` (se eksemplet).

## Fremdrift på bordet

Trin og procent læses fra spillets egne filer efter de ni trin i `MASTER_PIPELINE.md` (`electron/progress.ts`):

1. `TRIN_4.md` betyder, at trin 4 er bygget og venter på sin port. Trin 1-3 tæller som færdige.
2. Ellers bruges fluebenene i værkstedets `studie.json` og `rapporter/<spil>/status.json`.
3. Ellers tæller mapperne `design`, `matematik`, `grafik` og `frontend`.

Kun trin med bestået port giver procent. Bordlampen er tændt, når bordet har et spil, og pulserer, når en opgave kører.

Overblik åbnes med M, Tab eller messingtavlen ved elevatoren i lobbyen.

## Knapperne på et spilbord (0.4.2)

- **Start produktion** laver spilmappen i `produktion` og sender trin 1. **Aktuel status** viser det ene næste skridt.
- Trin, porte og hjælper ligger i `src/shared/pipelineOrchestrator.ts`. Næste skridt regnes ud i `src/shared/gamestart.ts`.
- "Godkend og fortsæt" starter trinnet efter det, der ventede.
- Stormwatch-kontrollen (`scanStormwatch` i `electron/progress.ts`) læser spillets CSS, HTML og JS og spærrer trin 9, til fundene er rettet. Filerne læses kun igen, når en af dem er ændret.
- Egne beskeder ligger under **Avanceret**.

## Godkendelser under et trin

Normalt arbejde i spillets mappe og `pf-studio` godkender Kontoret selv (`electron/autoAllow.ts`). Der spørges stadig ved sletning, `git push`, netværk, nye pakker fra internettet, filer uden for projektet og filer, der styrer tilladelser (`.claude`, `.git`).
Et script, Claude selv har skrevet i projektet, kan køre uden at spørge.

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
- **Claude-forbrug** læses fra Claude Codes egne sessionsfiler og fra de kørsler, Kontoret selv starter. Login-filer bliver aldrig åbnet.
- Alt ligger i `%APPDATA%/Kontoret/usage-state.json`.

## Møbler, teksturer og lys

- De 13 CC0-modeller er fjernet i 0.4.0, fordi de ikke passede til stilen. De ligger stadig i git-historikken.
- Boards på hjul og plakater: `public/assets/boards/board_<deskId>.webp` og `public/assets/posters/poster_<deskId>.webp`. Skift en fil med samme navn for at skifte billedet.
- Bag ruderne er kun mørk nat. Byen med de farvede lys er spejlingen i glasset.
- Teksturerne er 2K WebP i `public/assets/materials/`. Natspejlingen er `public/assets/hdri/shanghai_bund_2k.hdr`.
- Af de 5 valgfrie modeller bruges den buede jukebox og kruset. Alt er CC0 eller lavet til Kontoret.
- `?shot=floor0&cam=x,y,z,tx,ty,tz` tager et billede fra et bestemt sted.

## Afvigelser fra specifikation v1.1

- Beskeden til Claude går gennem stdin og ikke kommandolinjen, så tegn i teksten aldrig kan blive til kommandoer.
- `acceptEdits` bruges ikke, fordi den også godkender sletning. Rettelser i spillets mappe er tilladt; resten spørger.
- Ingen prøvebesked efter en forbrugspause. Den næste opgave i køen er selv prøven.
- Findes der en `ANTHROPIC_API_KEY` på pc’en, bruges den ikke. Kontoret kører kun på abonnementet.

## v0.4.7: porten efter hvert trin

- Et trin er bygget, når `TRIN_n.md` findes, eller når hjælperen har meldt det færdigt. Så venter det på Peters ja og kan ikke køres igen ved en fejl. Et ja huskes i `kontoret-memory.json` (`passed`, `built`).
- Kortet viser hele spørgsmålet og har et svarfelt. Svaret går tilbage til samme trin.
- Trin 3: beskeden til Grok kan kopieres, og "Grok har leveret" lukker trinnet, hvis Grok ikke selv skriver `status.json`.
- Trin 7 er grønt, når matematikpunkterne i værkstedets rapport er grønne. Resten hører til trin 8.
- Prøver: `npm test` (styringslaget og alle ni trin) og `node scripts/test-app.mjs [sti til Kontoret.exe]` (de rigtige knapper). `.github/workflows/windows.yml` kører begge på Windows ved hvert push og bygger den bærbare app.

## v0.4.12: pipelinen kører selv

- Du trykker "Start produktion". Derefter kører Kontoret selv trin for trin og stopper kun ved trin 2 (matematik), trin 3 (stil) og trin 9 (indsendelse). Ændr det med `pauseSteps` i `kontoret.config.json`, eller slå det helt fra med `"autoAccept": false`.
- Slutter Claude, før `TRIN_n.md` er skrevet, gør Kontoret trinnet færdigt (højst to gange). Ryger forbindelsen, prøves der én gang til.
- Finder værkstedet røde punkter, retter Claude dem, og værkstedet kører igen (højst to gange). Det samme gælder Stormwatch-fejl før trin 9.
- En kommando, Kontoret ikke godkender, går først tilbage til Claude, som finder en anden vej. Du spørges kun, hvis Claude sender præcis den samme igen.
- Værkstedet og Grok skriver ikke altid selv `TRIN_n.md`. Så noterer Kontoret det, de meldte.
- Efter "Send svar" venter trinnet altid på dig.

## v0.4.13: nøgle, live-fremdrift og to Claude-spil

- På Windows læses `ROUTINE_WEBHOOK_SECRET` også fra brugerens miljø, når Explorer ikke er genstartet. "Tjek igen" henter den.
- Mens et trin kører, viser bordet og Studio status en lille fremdriftslinje med hvad der sker, og hvor længe det har kørt.
- Claude kan arbejde på to forskellige spil ad gangen (`claudeMaxConcurrent`, standard 2). Samme mappe kører stadig kun én opgave.
- Studio status viser Claudes 5-timers og 7-dages kvote, dagens tokens og pris. Er kvoten næsten brugt, kører kun ét spil ad gangen.
- Når Claude holder pause eller Grok er på rød, kan lokale jobs og trin 7-8 stadig køre. Bordet viser kun den lokale fortsættelse, mens AI ikke kan tage trinnet.
- Bordet og Studio status er strammet op: ét hovedtryk, tynd fremdrift, og detaljer gemt under Detaljer.
