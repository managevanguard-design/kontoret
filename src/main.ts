import * as THREE from "three";
import { loadMaterials } from "./engine/materials";
import { createStudioEnvironment } from "./engine/environment";
import { createPostFx } from "./engine/postfx";
import { loadTexture } from "./engine/assets";
import { buildFloor0 } from "./floors/floor0";
import { applyDeskStatus, buildFloor1 } from "./floors/floor1";
import { FirstPerson } from "./player/controls";
import { Hud } from "./ui/hud";
import { JukeboxPlayer } from "./audio/jukebox";
import { pulseJukebox } from "./props/jukebox";
import { setElevatorOpen } from "./props/elevator";
import { DeskStore, statusLabel } from "./state/desks";
import { LocalClaudeBridge } from "./bridge/claudeBridge";
import { GrokBridge } from "./bridge/grokBridge";
import { maybeScheduleVisit, triggerGuardianVisit } from "./bridge/guardianAngels";
import type { DeskStatus } from "./vite-env";

const shot = new URLSearchParams(location.search).get("shot");
const canvas = document.getElementById("scene") as HTMLCanvasElement;
const hudRoot = document.getElementById("hud") as HTMLElement;

window.__KONTORET_ERRORS__ = [];
window.addEventListener("error", (e) => window.__KONTORET_ERRORS__?.push(String(e.message)));
window.addEventListener("unhandledrejection", (e) => window.__KONTORET_ERRORS__?.push(String(e.reason)));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.42;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x12151a);
scene.fog = new THREE.Fog(0x16181c, 26, 56);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 80);
const player = new FirstPerson(camera, canvas);
const store = new DeskStore();
const jukebox = new JukeboxPlayer();
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock();

let floor: 0 | 1 = 0;
let floor0: Awaited<ReturnType<typeof buildFloor0>> | null = null;
let floor1: Awaited<ReturnType<typeof buildFloor1>> | null = null;
let postfx: ReturnType<typeof createPostFx> | null = null;
let waitingCursor = 0;
let fpsAccum = 0;
let fpsFrames = 0;
let quality: "high" | "medium" | "low" = "high";

const hud = new Hud(hudRoot, {
  onFloor: (f) => void goFloor(f),
  onSend: (deskId, prompt) => void sendDeskPrompt(deskId, prompt),
  onApprove: (deskId) => setDesk(deskId, "working", "Godkendt"),
  onPause: (deskId) => setDesk(deskId, "paused", "Bord i pause"),
  onJukeboxFiles: (files) => void jukebox.addFiles(files).then(() => hud.showJukebox(jukebox)),
});

if (shot) hud.setShotMode(true);

async function boot(): Promise<void> {
  const mats = await loadMaterials("./assets");
  floor0 = await buildFloor0(mats);
  floor1 = await buildFloor1(mats, store.desks);
  scene.add(floor0.group);
  scene.add(floor1.group);
  floor1.group.visible = false;

  scene.environment = createStudioEnvironment(renderer);
  scene.add(new THREE.AmbientLight(0x1c1612, 0.16));
  scene.add(new THREE.HemisphereLight(0x1e2a3d, 0x1c1612, 0.64));

  postfx = createPostFx(renderer, scene, camera);
  if (shot) postfx.setQuality("medium");
  if (shot === "floor1" || shot === "desk") {
    floor = 1;
    floor0.group.visible = false;
    floor1.group.visible = true;
    hud.setFloor(1);
  }
  applySpawn();
  bindInput();
  bindBridges();
  bindDrop();

  if (!shot && maybeScheduleVisit()) startGuardianVisit();

  window.__KONTORET_READY__ = true;
  animate();
}

function applySpawn(): void {
  const current = floor === 0 ? floor0 : floor1;
  if (!current) return;
  if (shot === "floor0" || (shot && floor === 0 && shot !== "floor1" && shot !== "desk")) {
    camera.fov = 70;
    camera.updateProjectionMatrix();
    camera.position.set(-0.15, 1.38, 5.55);
    camera.lookAt(-0.75, 1.14, -1.7);
    player.enabled = false;
    return;
  }
  if (shot === "floor1") {
    camera.fov = 66;
    camera.updateProjectionMatrix();
    camera.position.set(-4.55, 1.46, 4.35);
    camera.lookAt(-0.75, 1.18, -0.7);
    player.enabled = false;
    return;
  }
  if (shot === "desk") {
    camera.fov = 50;
    camera.updateProjectionMatrix();
    camera.position.set(-1.85, 1.38, 0.28);
    camera.lookAt(-2.58, 1.08, -1.38);
    player.enabled = false;
    return;
  }
  camera.position.copy(current.spawn);
  camera.lookAt(current.lookAt);
  player.setBounds(floor === 0 ? -7.5 : -6.8, floor === 0 ? 7.5 : 6.8, floor === 0 ? -5.1 : -5.3, floor === 0 ? 5.1 : 5.3);
}

async function goFloor(next: 0 | 1): Promise<void> {
  if (!floor0 || !floor1 || next === floor) return;
  setElevatorOpen(floor === 0 ? floor0.elevator : floor1.elevator, true);
  floor = next;
  floor0.group.visible = floor === 0;
  floor1.group.visible = floor === 1;
  hud.setFloor(floor);
  hud.hidePanels();
  applySpawn();
  window.setTimeout(() => {
    if (floor0 && floor1) {
      setElevatorOpen(floor0.elevator, false);
      setElevatorOpen(floor1.elevator, false);
    }
  }, 700);
}

function bindInput(): void {
  canvas.addEventListener("click", () => {
    if (shot) return;
    if (hud.panelOpen || hud.jukeOpen || hud.inboxOpen) return;
    player.lock();
  });
  player.controls.addEventListener("lock", () => hud.setLocked(true));
  player.controls.addEventListener("unlock", () => hud.setLocked(false));

  window.addEventListener("keydown", (e) => {
    if (e.code === "Digit0") void goFloor(0);
    if (e.code === "Digit1") void goFloor(1);
    if (e.code === "Tab") {
      e.preventDefault();
      hud.toggleInbox(store.inbox);
    }
    if (e.code === "KeyN") focusNextWaiting();
    if (e.code === "F9") startGuardianVisit();
    if (e.code === "KeyE") interact();
    if (e.code === "Escape") hud.hidePanels();
  });
}

function bindDrop(): void {
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) void jukebox.addFiles(files);
  });
}

function bindBridges(): void {
  const claude = new LocalClaudeBridge();
  claude.onStatus((deskId, status) => {
    const mapped: DeskStatus = status.state === "idle" ? "paused" : status.state;
    setDesk(deskId, mapped, status.summary);
  });
  void claude.start();

  const grok = new GrokBridge({ webhookUrl: "", secret: "" });
  grok.onStatus((deskId, status) => {
    const mapped: DeskStatus = status.state === "idle" ? "paused" : status.state;
    setDesk(deskId, mapped, status.summary);
  });
  grok.onAsset((deskId, assetPath) => {
    void loadTexture(assetPath.replace(/^\.\/assets\//, ""), true).then((tex) => {
      const rig = floor1?.desks.find((d) => d.deskId === deskId);
      if (!rig) return;
      const screen = rig.desk.getObjectByName("screen_main") as THREE.Mesh | undefined;
      if (screen) {
        screen.material = new THREE.MeshStandardMaterial({
          map: tex,
          emissive: 0xffffff,
          emissiveMap: tex,
          emissiveIntensity: 0.5,
        });
      }
      if (floor1 && deskId === "nf_grok_visuals") {
        const mat = floor1.pinboard.material as THREE.MeshStandardMaterial;
        mat.map = tex;
        mat.needsUpdate = true;
      }
    }).catch(() => undefined);
  });
  void grok.start();

  if (window.kontoret) {
    void window.kontoret.getConfig();
    void window.kontoret.listJukeboxFolder().then(async (paths) => {
      const items = [];
      for (const p of paths) {
        const buf = await window.kontoret!.readLocalFile(p);
        const blob = new Blob([buf]);
        items.push({ name: p.split(/[\\/]/).pop() ?? "spor", url: URL.createObjectURL(blob) });
      }
      await jukebox.addUrls(items);
    });
  }
}

function setDesk(deskId: string, status: DeskStatus, summary: string): void {
  store.update(deskId, { status, summary });
  const rig = floor1?.desks.find((d) => d.deskId === deskId);
  if (rig) applyDeskStatus(rig, status);
}

async function sendDeskPrompt(deskId: string, prompt: string): Promise<void> {
  const desk = store.get(deskId);
  if (!desk) return;
  setDesk(deskId, "working", "Sender note");
  if (desk.owner === "grok") {
    const grok = new GrokBridge({ webhookUrl: "", secret: "" });
    await grok.sendPrompt({
      deskId,
      floor: 1,
      project: desk.project,
      prompt,
      replyFolder: `Kontoret/grok-bridge/${deskId}/`,
    });
  } else {
    const claude = new LocalClaudeBridge();
    await claude.sendNote(deskId, prompt);
  }
}

function focusNextWaiting(): void {
  const waiting = store.waiting();
  if (!waiting.length) return;
  waitingCursor = (waitingCursor + 1) % waiting.length;
  const desk = waiting[waitingCursor];
  void goFloor(1).then(() => {
    const rig = floor1?.desks.find((d) => d.deskId === desk.deskId);
    if (!rig) return;
    camera.position.set(rig.desk.position.x, 1.65, rig.desk.position.z + 1.8);
    camera.lookAt(rig.desk.position.x, 1.1, rig.desk.position.z);
    hud.showDesk(desk);
  });
}

function startGuardianVisit(): void {
  const visit = triggerGuardianVisit();
  store.pushInbox(visit.card);
  hud.refreshInbox(store.inbox);
  const angels = floor === 0 ? floor0?.angels : floor1?.angels;
  if (!angels) return;
  angels.visible = true;
  window.setTimeout(() => {
    angels.visible = false;
  }, 12000);
}

function currentInteractives(): THREE.Object3D[] {
  return floor === 0 ? floor0?.interactives ?? [] : floor1?.interactives ?? [];
}

function hovered(): THREE.Object3D | null {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(currentInteractives(), true);
  if (!hits.length || hits[0].distance > 3.4) return null;
  let obj: THREE.Object3D | null = hits[0].object;
  while (obj && !obj.userData.interactive) obj = obj.parent;
  return obj;
}

function interact(): void {
  const obj = hovered();
  if (!obj) return;
  if (obj.userData.interactive === "elevator") {
    void goFloor(floor === 0 ? 1 : 0);
    return;
  }
  if (obj.userData.interactive === "music_player") {
    player.controls.unlock();
    hud.showJukebox(jukebox);
    return;
  }
  if (obj.userData.interactive === "desk") {
    const deskId = String(obj.userData.deskId ?? "");
    const desk = store.get(deskId);
    if (!desk) return;
    player.controls.unlock();
    hud.showDesk(desk);
  }
}

function updateHint(): void {
  const obj = hovered();
  if (!obj) {
    hud.setHint("");
    return;
  }
  if (obj.userData.interactive === "elevator") hud.setHint("E Elevator");
  else if (obj.userData.interactive === "music_player") hud.setHint("E Jukebox");
  else if (obj.userData.interactive === "desk") {
    const desk = store.get(String(obj.userData.deskId ?? ""));
    hud.setHint(desk ? `E ${desk.title} · ${statusLabel(desk.status)}` : "E Bord");
  } else hud.setHint("");
}

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  player.update(dt);
  updateHint();

  if (floor0) pulseJukebox(floor0.jukebox, jukebox.level(), jukebox.playing);

  fpsAccum += dt;
  fpsFrames += 1;
  if (fpsAccum >= 1.5) {
    const fps = fpsFrames / fpsAccum;
    fpsAccum = 0;
    fpsFrames = 0;
    const next = fps < 28 ? "low" : fps < 42 ? "medium" : "high";
    if (next !== quality && postfx) {
      quality = next;
      postfx.setQuality(quality);
    }
  }

  postfx?.render();
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postfx?.setSize(window.innerWidth, window.innerHeight);
});

void boot().catch((err) => {
  console.error(err);
  window.__KONTORET_ERRORS__?.push(String(err));
});
