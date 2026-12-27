# KONTORET 3D — SOURCE OF TRUTH (Active Assets, Scope Lock & Claude/Grok Sync)
**Last updated:** 2026-12-27 20:07 CET (maintained by Grok Bot — always read this before sourcing assets or changing scope)

This file matches [GitHub Issue #2](https://github.com/managevanguard-design/kontoret/issues/2).

---

## 1. IMMEDIATE STOP RULES FOR CLAUDE CODE (DO NOT DUPLICATE)
- **STOP SEARCHING FOR CAR ASSETS — THE CAR IS SCRAPPED.** Owner decision (2026-12-27 20:05 CET): Remove the broken procedural car from Floor 0 completely. Do NOT search for or add any car model.
- **STOP SEARCHING FOR SOFA / FURNITURE / LAMP ASSETS.** Grok Bot owns all 3D asset sourcing and is actively downloading, scale-normalizing (meters, `Y=0`), and packaging clean **CC0 `.glb`** furniture & lighting models (Floor 0 lounge sofa, armchair, coffee table, lamps, plants; Floor 1 desk chairs, lamps, desk props) matched 1:1 to the two concept renders. The finished Drive ZIP link & exact `.glb` filenames will be added to Section 3 below as soon as the pack finishes.
- **SCOPE LOCK — FLOORS 0 & 1 ONLY.** Wait with Floors 2–5. All code, layout, lighting, and polish work goes strictly to **Floor 0 (Garage & Lobby, no car)** and **Floor 1 (Night Ferry Games)**, matching the two approved concept renders as closely as possible.
- **PERMANENT NIGHT MODE.** Never add daylight or a day/night cycle. Dark architectural rooms + warm 2700K light islands always.

---

## 2. CLEAR ROLE SPLIT (SO CLAUDE & GROK NEVER STEP ON EACH OTHER)
- **Grok Bot owns:** Sourcing & normalizing `.glb` models, PBR textures, monitor screen art, concept renders, wall boards, and keeping this GitHub Source of Truth (`Issue #2` + `ASSETS_AND_SCOPE.md`) up to date.
- **Claude Code owns:** Three.js scene/lighting/layout code, removing the Floor 0 car, wiring the GLB loader (`public/assets/models/`) for Grok's incoming `.glb` pack, implementing `CONTROL_LAYER_SPEC.md` v1.1 (3-way shared access: Local PC + Claude + Grok), and Windows `.exe` builds (`npm run build:win`).

---

## 3. ACTIVE ASSETS & SPECS (VERIFIED LINKS)
| Asset Pack / Spec | Status | Where it lives | Notes |
|---|---|---|---|
| **Drop 1 Asset Pack** (Floor 0 & 1 PBR, props, floorplan blueprint) | READY | [Google Drive Folder](https://drive.google.com/drive/folders/1hP6-7QpmLpMB33Oex0NASOFHZ-hwo0sn) | Already integrated in PR #1 (`cursor/kontoret-3d-drop1-6d99`) |
| **Floor 1 Dev Monitor Screens** (`screen_hyperdome/redline/malecon/stormwatch.png`) | READY | In PR #1 (`public/assets/screens/`) & [Drop 2 Drive](https://drive.google.com/drive/folders/13jw6nwiQ4PZgPH-ct_uQ5WK-QCX0Vn8L) | Mapped to Floor 1 dual monitors in v2 |
| **CC0 `.glb` Furniture & Lighting Pack** (Floor 0 & 1 — sofa, armchair, coffee table, desk chair, lamps, plants; **NO car**) | IN PROGRESS (Grok packaging now) | Link will be posted here in minutes | Drop directly into `public/assets/models/` once linked |
| **Control Layer Spec v1.1** (3-way shared access, no locked projects, local Claude CLI + Grok bridge + Guardian Angels) | READY | [CONTROL_LAYER_SPEC.md (Google Drive)](https://docs.google.com/document/d/1jC0Ebg9sF6xamyzJ3aJ4okNf4xJArc-w/edit?usp=drivesdk) | Every project desk open to Local PC + Claude + Grok |
| **Master Context Doc** | READY | [KONTORET_MASTER_CONTEXT_FOR_CLAUDE](https://docs.google.com/document/d/1OJLbWCTAzwqRZvIkQmMRzK1N_sO4DPzLJpSUYCn_kKM/edit?usp=drivesdk) | High-level project context |
| **Drop 2 (Floors 2–5 PBR & Guardian Angels)** | ON HOLD (Floors 2–5 paused) | [Google Drive Folder](https://drive.google.com/drive/folders/13jw6nwiQ4PZgPH-ct_uQ5WK-QCX0Vn8L) | Do not build Floors 2–5 until Floors 0 & 1 are locked |

---

## 4. WHAT CLAUDE SHOULD DO RIGHT NOW
1. Remove the broken procedural car from Floor 0 completely.
2. Tighten Floor 0 and Floor 1 room layouts so they match the two approved concept renders (lounge island under paper lantern, jukebox, walnut elevator core, Floor 1 walnut slat walls, beamed ceiling, night-harbor windows, desk islands).
3. Ensure `public/assets/models/` GLB override slots exist for the incoming CC0 `.glb` furniture pack (`sofa`, `armchair`, `coffee_table`, `desk_chair`, `desk_lamp`, `plant`).
4. Implement `CONTROL_LAYER_SPEC.md` v1.1 (3-way shared project access, real `claude -p` local CLI runner without `--bare`, Grok bridge with `_incoming/grok/<taskId>/`, and compact Danish `E`-key card).
