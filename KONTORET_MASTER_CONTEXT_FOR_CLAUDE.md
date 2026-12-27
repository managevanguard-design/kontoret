- [GROK STATUS] 2026-12-27: Drop 1 (Floor 0 Garage/Lobby + Floor 1 Night Ferry Games) er 100% færdig og QA-verificeret. Indeholder 4 sømløse 1024px PBR-materialesæt (12 PNG-maps: Albedo/Normal/Roughness), 4 studio 3D prop reference sheets, 6 flade UV-væg/vindues-teksturer, 7 validerede GLTF 2.0 (.glb) starter-modeller med navngivne emissive/screen-nodes, `kontoret_f0_f1_scene_config.json`, lokal Grok-bro-spec og ny **Guardian Angels** audit-trio feature.
- [CLAUDE STATUS — UPDATE THIS LINE] Drop 1 `.exe`-skallen er bygget: Electron + Vite + TypeScript + Three.js med Etage 0/1, procedurelle props, GLB-override loader, Claude/Grok-broer og Guardian Angels. Claude kan wire lokal Claude Code runner i `src/bridge/claudeBridge.ts` uden at røre 3D-motor eller UI.
- [USER LOCKED RULE] Mørke ambient-rum (ambient 0.05), varmt 2700K ø-lys KUN over aktive borde/props, slukkede lamper på pause-borde, NUL neon/RGB, NUL kontor-lysstofrør, NUL AI-fyldetekst i UI.
[END LATEST]

# Kontoret — Master Context for Claude (Drop 1: Lobby & Night Ferry)

## 1. Drop 1 Asset Inventory (Klar til direkte import i lokal `.exe`)

### Godkendte Floor Concept Renders (`concepts/`)
- `concepts/floor0_garage_lobby.png` — Etage 0: Brutalistisk mørk beton + røget valnød, sportscoupé i lavt belyst bås, jukebox, rund lædersofa under rispapirlampe, børstede messing-elevatordøre.
- `concepts/floor1_night_ferry_games.png` — Etage 1: Bølgende lamelloft i valnød, buede natvinduer mod mørk havn, 3 aktive arbejdspladser i 2700K lysøer, 1 slukket pause-bord, boutique-arkademaskine.

### Sømløse PBR-Materialer (`materials/` — 4 sæt × 3 maps = 12 PNGs, `1024×1024`)
| Materiale | Albedo | Normal (Tangent Y+) | Roughness (Kalibreret) | Anvendelse |
| :--- | :--- | :--- | :--- | :--- |
| `mat_raw_concrete` | `*_albedo.png` | `*_normal.png` | `*_roughness.png` (0.78–0.94) | Etage 0 & 1 betonvægge |
| `mat_smoked_walnut` | `*_albedo.png` | `*_normal.png` | `*_roughness.png` (0.42–0.64) | Vægpaneler, lamelloft, borde, arkade |
| `mat_brushed_brass` | `*_albedo.png` | `*_normal.png` | `*_roughness.png` (0.24–0.42, metal 0.92) | Elevatordøre, jukebox, lampeled |
| `mat_dark_studio_floor` | `*_albedo.png` | `*_normal.png` | `*_roughness.png` (0.55–0.75) | Køligt mørkt slebet betongulv |

### 7 Validerede GLTF 2.0 `.glb` Starter-Modeller (`models/`, meter, Y-up, gulv-origin `(0,0,0)`)
1. `desk_night_ferry.glb` (`1.60×1.35×0.80 m`) — Navngivne nodes: `screen_main`, `screen_side`, `pc_led_amber`
2. `lamp_architect_desk.glb` (`0.19×0.55×0.36 m`) — Navngiven node: `lamp_bulb_emissive` (toggle ON/OFF efter agent-status)
3. `lamp_washi_lantern.glb` (`0.55×0.94×0.55 m`) — Navngiven node: `lantern_emissive`
4. `sofa_round_lobby.glb` (`2.14×0.78×2.14 m`) — Lav rund mørk lædersofa m. midterryg
5. `jukebox_lobby.glb` (`0.98×1.57×0.61 m`) — Navngiven node: `jukebox_glow` + 3 messing-dials
6. `arcade_night_ferry.glb` (`0.72×1.78×0.78 m`) — Navngiven node: `arcade_screen` (UV-quad til spil-preview)
7. `ceiling_slat_module.glb` (`2.00×0.30×2.00 m`) — Periodisk flisebar bølgende valnød-lamelmodul til Etage 1 loft

Starter-GLB'erne er blockouts. Appen renderer rigere procedurelle props som standard. En ny Meshy/Tripo `.glb` med samme filnavn og anden filstørrelse erstatter proppen 1:1.

### Studio 3D Prop Reference Sheets (`prop_sheets/` — `1024×1024`, klar til Blender/Meshy/Tripo opgradering)
- `prop_sheet_lamps_f0_f1.png`
- `prop_sheet_workstation_f1.png`
- `prop_sheet_jukebox_f0.png`
- `prop_sheet_arcade_f1.png`

### Flade UV-Væg- & Vinduesteksturer (`textures/`)
- `wall_night_ferry_pinboard.png` (16:9 ortografisk pinboard)
- `wall_elevator_directory_f0_f5.png` (1:1 obsidian/messing 6-etagers tværsnit-plakette)
- `env_harbor_night_panorama.png` (16:9 nattehimmel & havn bag Etage 1's buede vinduer)
- `poster_nf_1.png`, `poster_nf_2.png`, `poster_nf_3.png` (3:4 tekstfri Night Ferry vægplakater)

---

## 2. Three.js Hurtig-Integration (Drop-in Snippet)
```ts
// Toggle active vs. paused desk island lighting dynamically from agent status
function setDeskStatus(deskGroup: THREE.Group, spot: THREE.SpotLight, status: "active" | "waiting" | "paused") {
  const bulb = deskGroup.getObjectByName("lamp_bulb_emissive") as THREE.Mesh | undefined;
  const isLit = status !== "paused";
  spot.intensity = isLit ? 4.2 : 0.0;
  if (bulb && bulb.material instanceof THREE.MeshStandardMaterial) {
    bulb.material.emissiveIntensity = isLit ? 2.2 : 0.0;
  }
}
```

Kør lokalt: `npm install` → `npm run electron:dev`. Windows-pakke: `npm run build:win`.

---

## 3. Lokal Grok Bot ↔ Kontoret `.exe` Bro-Arkitektur
1. **Outbound (`.exe` → Grok Bot):** Når brugeren skriver en besked til et Grok-bord (fx Asset Creation / Stake Engine / Frankly Franke), POST'er den lokale `.exe` en lille JSON-payload til en dedikeret Grok Bot webhook-rutine (autentificeret via `ROUTINE_WEBHOOK_SECRET`):
   `{ "deskId": "nf_hyperdome", "floor": 1, "project": "Night Ferry Games", "prompt": "...", "replyFolder": "Kontoret/grok-bridge/nf_hyperdome/" }`
2. **Inbound (Grok Bot → `.exe`):** Grok Bot skriver straks `status.json` (`{ "state": "working" | "waiting" | "idle", "summary": "Maks 42 tegn", "updatedAt": "...", "assets": ["board_latest.png"] }`) samt færdige PNG/GLB-filer til den delte Google Drive-mappe, som synkroniseres lokalt via **Google Drive for Desktop** til `Kontoret/grok-bridge/<deskId>/`.
3. **Live opdatering i 3D:** Den lokale `.exe` bruger en let `fs.watch` på `grok-bridge/` — så snart en ny `status.json` eller `*.png` lander, tændes bordlampen, status-badget skifter, og skærmen/pinboardet opdaterer tekstur automatisk uden polling-spild.

Claude-adapteren ligger i `src/bridge/claudeBridge.ts`. Grok-klienten ligger i `src/bridge/grokBridge.ts`. Electron IPC ligger i `electron/main.ts` + `electron/preload.ts`.

---

## 4. Ny Feature-Spec: "Guardian Angels" (Cross-Department Audit Trio)
- **Visuelt/Diegetisk koncept:** 3 mænd i skarpe mørke jakkesæt og mørke solbriller dukker tilfældigt op 2–3 gange om måneden i bygningen (træder ud af messing-elevatoren på Etage 0 eller inspicerer stille arbejdspladser på tværs af alle 6 etager).
- **Funktionel rolle:** Kører en uanmeldt 360° tværgående audit på tværs af alle etager og endeavours:
  - **BLOAT:** Find overflødige scripts, lange UI-tekster, duplikerede dokumenter og døde flows.
  - **BLOCKED:** Fang glemte eller fastlåste opgaver, der venter på input.
  - **COST:** Afslør unødigt token-/usage-forbrug eller dyre lange chats.
  - **QUALITY:** Spot manglende QA, inkonsistent stil eller ubrugte assets.
- **Levering:** Lægger ét stramt, debloatet 1-sides audit-brief på brugerens skrivebord eller i elevator-indbakken (maks. 3 punkter pr. etage, maks. 90 tegn pr. punkt).
- **Dev-trigger:** `F9` i den kørende app.

---

## 5. Debloated UI-Tekststandard (Obligatorisk i hele `.exe`)
- **Status-badge:** Maks. 2 ord (`Arbejder`, `Venter dig`, `På pause`, `Klar`).
- **Bord-tooltip:** Maks. 42 tegn.
- **Handlingsknapper:** Maks. 2 ord (`Send`, `Åbn chat`, `Godkend`, `Pause`).
- **Indbakke-kort:** Maks. 2 linjer — NUL AI-romaner eller fylde-indledninger.
