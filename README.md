# Kontoret 3D

**Read [`ASSETS_AND_SCOPE.md`](./ASSETS_AND_SCOPE.md) first.** It is the live source of truth for assets, the Floor 0/1 scope lock, permanent night mode, and the Claude/Grok role split. Canonical copy: [GitHub Issue #2](https://github.com/managevanguard-design/kontoret/issues/2).

Lokal Electron + Vite + TypeScript + Three.js app for **Drop 1**: Etage 0 (Garage & Lobby) og Etage 1 (Night Ferry Games).

## Kør lokalt (3 trin)

1. `npm install`
2. `npm run electron:dev`
3. Klik i vinduet, gå med **WASD**, **E** for jukebox/borde/elevator, **0/1** for etager, **Tab** for indbakke, **N** for næste ventende bord.

Browser-preview uden Electron: `npm run dev`.

## Byg Windows `.exe`

```bash
npm run build:win
```

Output lander i `release/` som NSIS-installer og portable `.exe`.

## Styring

| Tast | Handling |
| --- | --- |
| WASD | Gå |
| Shift | Gå raskt |
| Mus | Se (Pointer Lock) |
| E | Interager |
| 0 / 1 | Etage 0 / 1 |
| N | Næste bord der venter |
| Tab | Indbakke |
| F9 | Guardian Angels (dev) |

Jukebox afspiller lokale MP3/WAV/OGG via filvælger eller drag-and-drop. Filer bliver på maskinen.

## Broer

- `src/bridge/claudeBridge.ts` — lokal Claude-adapter og `claude-bridge/<deskId>/`
- `src/bridge/grokBridge.ts` — webhook + `grok-bridge/<deskId>/status.json`
- `src/bridge/guardianAngels.ts` — audit-trio

Kopiér `kontoret.config.example.json` til `kontoret.config.json` og sæt `grokWebhookUrl`. Hemmeligheden læses fra env `ROUTINE_WEBHOOK_SECRET`.

## Custom GLB

Læg en ny `public/assets/models/<name>.glb` ind. Hvis filstørrelsen afviger fra Drop 1 starter-blockout, loader appen den 1:1 i stedet for den procedurelle prop.

## Scripts

- `npm run dev` — Vite
- `npm run build` — TypeScript + Vite + Electron bundle
- `npm run preview` — Vite preview
- `npm run electron:dev` — Vite + Electron
- `npm run build:win` — Windows NSIS + portable
