import * as THREE from "three";
import { JukeboxPlayer } from "./audio/jukebox";
import { visitDue } from "./bridge/guardianAngels";
import { nightEnvironment } from "./engine/environment";
import { loadMaterials } from "./engine/materials";
import { createPostFx, type PostFx } from "./engine/postfx";
import { buildFloor0 } from "./floors/floor0";
import { applyLamp, buildFloor1 } from "./floors/floor1";
import type { FloorBuild } from "./floors/types";
import { FirstPerson } from "./player/controls";
import { setElevatorOpen } from "./props/elevator";
import { pulseJukebox } from "./props/jukebox";
import { deskById } from "./shared/registry";
import { STEPS, type Finding, type KontoretState, type Lamp } from "./shared/types";
import { Hud, readTracks } from "./ui/hud";
import { StudioOverlay, drawStudio, studioModel, type StudioData } from "./ui/studioBoard";
import type { DeskDetail } from "./shared/types";

const query = new URLSearchParams(location.search), shot = query.get("shot");
/** ?shot=floor0&cam=x,y,z,tx,ty,tz photographs a corner */
const cam = query.get("cam")?.split(",").map(Number);
const canvas = document.getElementById("scene") as HTMLCanvasElement;
const errors: string[] = (window.__KONTORET_ERRORS__ = []);
window.addEventListener("error", (e) => errors.push(String(e.message)));
window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // nothing that casts a shadow moves

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07090c);
scene.environmentIntensity = 0.3;
const ambient = new THREE.AmbientLight(0x1a1e26, 0.04), hemisphere = new THREE.HemisphereLight(0x1e2430, 0x0b0d10, 0.06);
scene.add(ambient, hemisphere);

const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.06, 80);
const player = new FirstPerson(camera, canvas);
const jukebox = new JukeboxPlayer();
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ray = new THREE.Raycaster(), centre = new THREE.Vector2(0, 0), clock = new THREE.Clock();
let floor: 0 | 1 = shot === "floor1" ? 1 : 0;
let floors: [FloorBuild, FloorBuild] | null = null;
let postfx: PostFx | null = null;
let state: KontoretState | null = null;
let cursor = -1, moving = false, aim: THREE.Object3D | null = null, aimAt = 0;

const studioOverlay = new StudioOverlay(document.getElementById("hud") as HTMLElement);
studioOverlay.onClose = () => { if (!shot) player.lock(); };
const studioData: StudioData = { state: null, details: {}, sys: null, native: Boolean(window.kontoret?.systemStats) };
let studioKey = "", studioAt = 0, studioBusy = false;

const hud = new Hud(document.getElementById("hud") as HTMLElement, { onDesk: goToDesk, onFloor: (f) => void ride(f), onAudit: () => guardian("knap"), onClose: () => { if (!shot) player.lock(); } }, jukebox);

async function boot(): Promise<void> {
  const [mats, env] = await Promise.all([loadMaterials("./assets"), nightEnvironment(renderer)]);
  scene.environment = env;
  scene.environmentRotation.y = Math.PI; // the skyline belongs behind the windows, not behind the concrete wall
  floors = [await buildFloor0(mats), await buildFloor1(mats)];
  for (const b of floors) b.group.traverse((o) => { if ((o as THREE.Light).isLight) (o as THREE.Light).intensity *= 1.45; }); // the lamps make up for the darker exposure
  scene.add(floors[0].group, floors[1].group);
  postfx = createPostFx(renderer, scene, camera);
  if (shot) { hud.shotMode(); demo(); } else postfx.setQuality("medium");
  enter(floor);
  bindInput();
  if (window.kontoret) {
    const s = await window.kontoret.getState(); apply(s); window.kontoret.onState(apply);
    void window.kontoret.listJukebox().then((l) => readTracks(l, jukebox)).then((t) => jukebox.addUrls(t));
    if (!shot && visitDue(s.guardian.lastVisitAt)) void guardian("besøg");
  } else hud.setFloor(floor);
  window.__KONTORET_READY__ = true;
  animate();
}

/** Desks for screenshots and the browser preview: every game has its lamp on, and one is being worked on */
function demo(): void {
  const step: Record<string, number> = { nf_redline: 4, nf_malecon: 6, nf_stormwatch: 5, nf_paused: 9 };
  const lamps = { nf_malecon: "warm" } as Record<string, "warm" | "amber_pulse" | undefined>;
  const desks = Object.fromEntries((floors?.[1].desks ?? []).map(({ deskId }) => { const lamp: Lamp = lamps[deskId] ?? "off"; return [deskId, { id: deskId, title: deskById(deskId)!.title, kind: "project", floor: 1, lamp, badge: lamp === "off" ? "Ledig" : lamp === "warm" ? "Arbejder" : "Venter dig", summary: "", active: deskId !== "nf_grok_visuals", progress: step[deskId] ? { step: step[deskId], name: STEPS[step[deskId] - 1], done: Array.from({ length: step[deskId] - 1 }, (_x, i) => i + 1), pct: Math.round(((step[deskId] - 1) / 9) * 100), waits: false, note: "", paused: false } : null, state: lamp === "off" ? "paused" : lamp === "warm" ? "working" : "waiting" }]; }));
  apply({ desks, approvals: [], usage: { grokCapacity: "green", queue: [] }, localPc: { openTasks: 0 }, claude: { installed: true, loggedIn: true, cooldown: false, runningTaskIds: [], queued: 0 } } as unknown as KontoretState);
}

function apply(s: KontoretState): void {
  state = s; studioData.state = s;
  for (const r of floors?.[1].desks ?? []) if (s.desks[r.deskId]) r.screens.draw(s.desks[r.deskId]);
  hud.update(s, floor);
}

/** The night city lives in the reflection of the windows, so it keeps its strength when the room gets darker */
function keepCity(root: THREE.Object3D): void {
  const m = (root.getObjectByName("city_glass") as THREE.Mesh | undefined)?.material;
  if (m instanceof THREE.MeshStandardMaterial) { m.envMap = scene.environment; m.envMapRotation.copy(scene.environmentRotation); m.envMapIntensity = 0.24; m.needsUpdate = true; }
}

function enter(f: 0 | 1): void {
  if (!floors) return;
  floor = f; scene.environmentIntensity = f ? 0.05 : 0.12; // Floor 1: only the dimmed lift and the desks light the room
  // The shared fill stays as it was on Floor 0 and is switched off on Floor 1
  ambient.intensity = f ? 0 : 0.04; hemisphere.intensity = f ? 0 : 0.06;
  if (f) keepCity(floors[1].group);
  floors.forEach((b, i) => { b.group.visible = i === f; });
  renderer.shadowMap.needsUpdate = true;
  const b = floors[f];
  camera.position.copy(shot ? b.shot.from : b.spawn); camera.lookAt(shot ? b.shot.to : b.lookAt);
  if (cam?.length === 6) { camera.position.set(cam[0], cam[1], cam[2]); camera.lookAt(cam[3], cam[4], cam[5]); }
  player.enabled = !shot; player.setRoom(b.bounds, b.colliders); hud.setFloor(f);
}

async function ride(f: 0 | 1): Promise<void> {
  if (!floors || f === floor || moving) return;
  moving = true; setElevatorOpen(floors[floor].elevator, true); document.body.classList.add("dark");
  await new Promise((r) => setTimeout(r, 420));
  setElevatorOpen(floors[floor].elevator, false); enter(f); document.body.classList.remove("dark"); moving = false;
}

function goToDesk(id: string): void {
  const go = () => {
    const r = floors?.[1].desks.find((d) => d.deskId === id); if (!r) return;
    const at = r.desk.localToWorld(new THREE.Vector3(0.75, 0, 1.55));
    camera.position.set(at.x, 1.65, at.z); camera.lookAt(r.desk.localToWorld(new THREE.Vector3(0, 1.05, -0.2)));
    player.controls.unlock(); hud.showDesk(id);
  };
  if (floor === 1) go(); else void ride(1).then(go);
}

function nextWaiting(): void {
  const l = Object.values(state?.desks ?? {}).filter((d) => d.state === "waiting"); if (!l.length) return;
  cursor = (cursor + 1) % l.length; goToDesk(l[cursor].id);
}

async function guardian(trigger: string): Promise<Finding[]> {
  const f = (await window.kontoret?.audit(trigger))?.findings.slice(0, 6) ?? [];
  hud.setFindings(f);
  if (floors) for (const b of floors) { b.angels.visible = true; setTimeout(() => { b.angels.visible = false; }, 12_000); }
  return f;
}

function hovered(): THREE.Object3D | null {
  if (!floors) return null;
  ray.setFromCamera(centre, camera); ray.far = 3.2;
  let o: THREE.Object3D | null = ray.intersectObjects(floors[floor].interactives, true)[0]?.object ?? null;
  while (o && !o.userData.interactive) o = o.parent;
  return o;
}

function use(): void {
  const o = hovered(); if (!o) return;
  player.controls.unlock();
  if (o.userData.interactive === "elevator") hud.showLift(floor);
  else if (o.userData.interactive === "music_player") hud.showJukebox();
  else if (o.userData.interactive === "board") hud.showBoard(String(o.userData.deskId));
  else if (o.userData.interactive === "studio-screen") { studioOverlay.show(); void refreshStudio(true); }
    else hud.showDesk(String(o.userData.deskId));
}

function bindInput(): void {
  canvas.addEventListener("click", () => { if (shot || !hud.started) return; if (studioOverlay.open) studioOverlay.close(); else if (hud.open) hud.close(); else if (player.controls.isLocked && hovered()) use(); else player.lock(); });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Escape" && studioOverlay.open) return studioOverlay.close();
    if (e.code === "Escape" && hud.open) return hud.close();
    if (shot || !hud.started || e.ctrlKey || e.metaKey || /TEXTAREA|INPUT/.test((e.target as HTMLElement).tagName)) return;
    if (e.code === "KeyM" || e.code === "Tab") { e.preventDefault(); if (hud.open) hud.close(); else { player.controls.unlock(); hud.showOverview(); } }
    else if (e.code === "F9") void guardian("F9").then(() => { player.controls.unlock(); hud.showOverview(); });
    else if (e.code === "KeyN") nextWaiting();
    else if (hud.open || studioOverlay.open) return;
    else if (e.code === "Digit0") void ride(0); else if (e.code === "Digit1") void ride(1); else if (e.code === "KeyE") use();
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => { e.preventDefault(); void jukebox.addFiles([...(e.dataTransfer?.files ?? [])]); });
  document.addEventListener("visibilitychange", () => clock.getDelta());
}

let ratio = renderer.getPixelRatio(), slow = 0, frames = 0;
function animate(): void {
  requestAnimationFrame(animate);
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05), t = clock.elapsedTime;
  if (!floors || document.hidden) return;
  player.update(dt);
  if (t - aimAt > 0.1) {
    aimAt = t; aim = hud.open || studioOverlay.open || !hud.started ? null : hovered();
    const k = aim?.userData.interactive, d = k === "desk" ? state?.desks[String(aim!.userData.deskId)] : null;
    hud.setHint(!aim ? "" : k === "elevator" ? "E  Elevator" : k === "music_player" ? "E  Jukebox" : k === "board" ? "E  Board" : k === "studio-screen" ? "E  Studio status" : `E  ${deskById(String(aim.userData.deskId))?.title ?? "Bord"}${d && d.kind === "project" ? ` · ${d.badge}` : ""}`);
  }
  if (floor === 0 && floors[0].jukebox) pulseJukebox(floors[0].jukebox, jukebox.level(), jukebox.playing);
  if (floor === 1 && state) for (const r of floors[1].desks) if (state.desks[r.deskId]) applyLamp(r, state.desks[r.deskId], t, calm);
  if (floor === 1 && t - studioAt > 2) { studioAt = t; void refreshStudio(false); }
  // Keep it smooth: fewer pixels first, then no glow. The room itself never changes.
  if (raw < 0.3) { slow += raw; if (++frames === 90) { if (slow / 90 > 0.024) { if (ratio > 0.8) renderer.setPixelRatio((ratio = Math.max(0.75, ratio * 0.8))), resize(); else postfx?.setQuality("low"); } slow = frames = 0; } }
  postfx?.render();
}
function resize(): void {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight); postfx?.composer.setPixelRatio(ratio); postfx?.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener("resize", resize);

window.addEventListener("kontoret-gamestart", () => { if (state) apply(state); });


/** Reads the computer and the desk tasks, then redraws the wall screen only when something changed */
async function refreshStudio(force: boolean): Promise<void> {
  const screen = floors?.[1].studio; if (!screen || studioBusy) return;
  studioBusy = true;
  try {
    const api = window.kontoret;
    if (api?.systemStats) { try { studioData.sys = await api.systemStats(); } catch { studioData.sys = null; } }
    if (api) {
      const ids = Object.keys(state?.desks ?? {});
      const got = await Promise.all(ids.map(async (id) => [id, await api.deskDetail(id).catch(() => null)] as const));
      for (const [id, d] of got) if (d) studioData.details[id] = d as DeskDetail;
    }
    studioData.state = state;
    let model;
    try { model = studioModel(studioData); } catch (e) { errors.push(String(e)); return; }
    const key = JSON.stringify({ ...model, stamp: "" });
    if (!force && key === studioKey && !studioOverlay.open) return;
    studioKey = key;
    drawStudio(screen.canvas, model);
    screen.texture.needsUpdate = true;
    if (studioOverlay.open || force) studioOverlay.update(model);
  } finally { studioBusy = false; }
}

void boot().catch((e) => { console.error(e); errors.push(String(e)); });
