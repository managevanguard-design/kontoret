import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, mesh, tiledBox } from "../engine/geometry";
import { lightCone } from "../engine/environment";
import { loadSlot, loadTexture, resolveSlot } from "../engine/assets";
import { DESK_H, createChair, createWorkstation } from "../props/desk";
import { createArchitectLamp } from "../props/lamp";
import { createRollingBoard } from "../props/board";
import { createArcade } from "../props/arcade";
import { createElevator } from "../props/elevator";
import { createGuardianTrio } from "../props/angels";
import { DeskScreens } from "../ui/screens";
import type { DeskView, Lamp } from "../shared/types";
import type { DeskRig, FloorBuild } from "./types";

const WARM = 0xffb86b;
/** Brightness of the picture, colour and strength of its light on the desk (spec section 7) */
const SCREEN: Record<string, [number, number, number]> = { nf_hyperdome: [1.35, 0xffb347, 0.55], nf_redline: [1.4, 0xff5a3c, 0.5], nf_malecon: [1.3, 0xffa45c, 0.55], nf_stormwatch: [1.45, 0x9fb6d6, 0.45] };
/** bx, bz: where the desk's board on wheels stands */
const LAYOUT: { deskId: string; x: number; z: number; ry: number; bx: number; bz: number }[] = [
  { deskId: "nf_hyperdome", x: -2.9, z: 0.35, ry: 0.16, bx: -4.95, bz: -0.55 },
  { deskId: "nf_redline", x: -2.5, z: -3.1, ry: 0.1, bx: -4.55, bz: -4.1 },
  { deskId: "nf_malecon", x: 0.9, z: -3.4, ry: 0, bx: 2.5, bz: -4.55 },
  { deskId: "nf_stormwatch", x: 4.1, z: -2.7, ry: -0.14, bx: 5.95, bz: -3.75 },
  { deskId: "nf_grok_visuals", x: 0.75, z: 0.1, ry: 0, bx: 2.45, bz: -0.85 },
  { deskId: "nf_paused", x: 4.2, z: 0.9, ry: -0.2, bx: 6.0, bz: -0.15 },
];

/** Night Ferry Games: rolling walnut ceiling, concrete wall with posters, arched windows on the harbour. Always night. */
export async function buildFloor1(mats: MaterialLibrary): Promise<FloorBuild> {
  const group = new THREE.Group();
  const W = 14.5, D = 11.5, H = 4.1, L = -W / 2;
  const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T => { o.position.set(x, y, z); o.rotation.y = ry; group.add(o); return o; };

  const floor = mesh(new THREE.PlaneGeometry(W + 1, D), mats.floor); floor.rotation.x = -Math.PI / 2; group.add(floor);
  // Floor 1 gets its own wall copies: the shared materials stay untouched on floor 0.
  // Low environment reflection: the night HDRI is bright at grazing angles, so from across the room the corners
  // mirrored it and looked lit, while up close (seen straight on) the reflection faded and the same corners went dark.
  const wallMat = mats.concrete.clone(); wallMat.envMapIntensity = 0.05; wallMat.roughness = 1;
  const slatMat = mats.walnutWall.clone(); slatMat.envMapIntensity = 0.08;
  put(tiledBox(0.2, H, D, wallMat), L, H / 2, 0); put(tiledBox(W + 1, H, 0.2, wallMat), 0, H / 2, -D / 2); put(tiledBox(W + 1, H, 0.2, wallMat), 0, H / 2, D / 2);
  // Vertical walnut slats on the end wall, floor to ceiling
  const slats = new THREE.InstancedMesh(slatGeometry(H), slatMat, 96), m4 = new THREE.Matrix4();
  for (let i = 0; i < 96; i++) slats.setMatrixAt(i, m4.makeTranslation(L + 0.3 + i * 0.146, H / 2, -D / 2 + 0.13)); slats.castShadow = slats.receiveShadow = true; group.add(slats);
  ceiling(group, mats, W, D, H); await windows(group, mats, W, D, H);

  // Framed posters: three on the concrete wall, three on the wall with the lift
  const HANG: [string, number, number, number][] = [["nf_hyperdome", L + 0.1, -3.55, Math.PI / 2], ["nf_redline", L + 0.1, -2.1, Math.PI / 2], ["nf_malecon", L + 0.1, -0.65, Math.PI / 2], ["nf_stormwatch", -4.9, D / 2 - 0.1, Math.PI], ["nf_paused", -3.4, D / 2 - 0.1, Math.PI], ["nf_grok_visuals", 3.6, D / 2 - 0.1, Math.PI]];
  for (const [id, x, z, ry] of HANG) {
    const map = await loadTexture(`posters/poster_${id}.webp`), img = map.image as { width: number; height: number }, w = 1.0, h = (w * img.height) / img.width, f = new THREE.Group();
    const at = (o: THREE.Mesh, px: number, py: number, pz: number) => { o.position.set(px, py, pz); f.add(o); };
    at(box(w + 0.12, h + 0.12, 0.04, mats.obsidian), 0, 0, 0.02); at(box(w + 0.03, h + 0.03, 0.006, mats.brass), 0, 0, 0.042);
    at(mesh(new THREE.PlaneGeometry(w, h), dimPrint(map), { cast: false }), 0, 0, 0.047);
    put(f, x, 1.85, z, ry);
  }
  const pool = (i: number, dist: number, ang: number, x: number, y: number, z: number, tx: number, ty: number, tz: number, c = WARM) => { const s = new THREE.SpotLight(c, i, dist, ang, 0.85, 2); s.position.set(x, y, z); s.target.position.set(tx, ty, tz); group.add(s, s.target); };
  // Poster accent lights, dimmed so the prints sit in the room instead of glowing
  for (const z of [-3.55, -2.1, -0.65]) pool(2.0, 4.5, 0.42, L + 1.25, 3.4, z, L, 1.75, z, 0xffd0a0);
  pool(5.2, 5, 0.62, -4.15, 3.4, D / 2 - 1.5, -4.15, 1.75, D / 2, 0xffd0a0); pool(2.6, 4.5, 0.42, 3.6, 3.4, D / 2 - 1.3, 3.6, 1.75, D / 2, 0xffd0a0);
  // Light grazing down the walnut slats
  for (const x of [-5.6, -0.9, 4.3]) pool(24, 5.5, 0.68, x, 3.3, -D / 2 + 0.95, x, 0.9, -D / 2 + 0.1);

  const pinTex = await loadTexture("textures/wall_night_ferry_pinboard.png");
  const pinboard = mesh(new THREE.PlaneGeometry(2.3, 1.29), new THREE.MeshStandardMaterial({ map: pinTex, color: 0xcbbba8, roughness: 0.85, envMapIntensity: 0.1 }), { cast: false });
  put(box(0.05, 1.37, 2.38, mats.obsidian), L + 0.12, 1.75, 3.75); put(pinboard, L + 0.15, 1.75, 3.75, Math.PI / 2);
  const pin = new THREE.SpotLight(0xffd0a0, 8, 5, 0.55, 0.8, 2); pin.position.set(L + 1.8, 3.4, 3.75); pin.target.position.set(L, 1.7, 3.75); group.add(pin, pin.target);

  // Unframed concept prints pinned straight onto the walls, with brass tacks or tape corners and a slight tilt
  await pinnedPrints(group, mats, L, D);

  // Warm fill in the corners, so they stay cozy up close as well as from across the room
  for (const [x, z] of [[L + 1.3, -D / 2 + 1.3], [L + 1.3, D / 2 - 1.3], [W / 2 - 1.8, -D / 2 + 1.4], [W / 2 - 1.8, D / 2 - 1.5]] as const) {
    const fill = new THREE.PointLight(0xffbe82, 3.2, 8.5, 1.15); fill.position.set(x, 2.35, z); group.add(fill);
  }

  const arcade = await resolveSlot("arcade", () => createArcade(mats)); put(arcade, L + 0.62, 0, 1.35, Math.PI / 2);
  for (const [x, z] of [[-3, -1.4], [2.6, -1.2]]) { const up = new THREE.PointLight(0xffa75a, 3.6, 4.6, 2); up.position.set(x, 2.55, z); group.add(up); } // lamplight thrown back up on the slats
  const elevator = createElevator(mats); put(elevator, 0, 0, D / 2 - 0.2, Math.PI);
  const el = new THREE.SpotLight(WARM, 11, 5, 0.45, 0.7, 2); el.position.set(0, 3.5, 3.4); el.target.position.set(0, 1, D / 2); group.add(el, el.target);
  const angels = createGuardianTrio(mats); put(angels, 0, 0, 4.6);

  const colliders: FloorBuild["colliders"] = [[L, L + 1.15, 0.9, 1.8]], desks: DeskRig[] = [], interactives: THREE.Object3D[] = [elevator];
  // Dark woven rugs: one under each desk and a runner from the lift
  const weave = mats.rug.clone(); weave.color.setHex(0x8d7a6c); weave.envMapIntensity = 0.08;
  const rug = (w: number, d: number, x: number, z: number, ry: number) => { const o = put(tiledBox(w, 0.014, d, weave, 2.4, x), x, 0.007, z, ry); o.castShadow = false; };
  rug(1.4, 3.1, 0, 3.75, 0);
  for (const p of LAYOUT) {
    rug(2.9, 2.35, p.x + 0.38 * Math.sin(p.ry), p.z + 0.38 * Math.cos(p.ry), p.ry);
    const stand = createRollingBoard(mats, await loadTexture(`boards/board_${p.deskId}.webp`)); stand.userData = { interactive: "board", deskId: p.deskId }; put(stand, p.bx, 0, p.bz, Math.atan2(p.x - p.bx, p.z + 0.85 - p.bz)); colliders.push([p.bx - 0.55, p.bx + 0.55, p.bz - 0.45, p.bz + 0.45]); interactives.push(stand);
    let desk = await resolveSlot("desk", () => createWorkstation(mats));
    if (!["screen_main", "screen_side"].every((n) => (desk.getObjectByName(n) as THREE.Mesh | undefined)?.isMesh)) desk = createWorkstation(mats);
    desk.traverse((o) => { if (/^screen_(main|side)$/.test(o.name)) (o as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 }); }); // each desk its own picture
    desk.userData = { interactive: "desk", deskId: p.deskId }; put(desk, p.x, 0, p.z, p.ry);
    const chair = await resolveSlot("desk_chair", () => createChair(mats)); chair.position.set(-0.12, 0, 0.85); chair.rotation.y = 0.25 * Math.sin(p.x * 3); desk.add(chair);
    const lamp = await resolveSlot("desk_lamp", () => createArchitectLamp(mats)); lamp.position.set(-0.8, DESK_H, 0.02); lamp.rotation.y = -0.35; desk.add(lamp);
    lamp.scale.setScalar(1.35); desk.updateWorldMatrix(true, true);
    const bulb = (lamp.getObjectByName("lamp_bulb_emissive") as THREE.Mesh | undefined) ?? null, tip = desk.worldToLocal((bulb ?? lamp).getWorldPosition(new THREE.Vector3()));
    const spot = new THREE.SpotLight(WARM, 0, 4.5, 1.12, 0.75, 2); spot.position.copy(tip); spot.target.position.set(-0.25, 0, 0.3); spot.castShadow = true; spot.shadow.mapSize.set(512, 512); spot.shadow.bias = -0.0006; spot.shadow.normalBias = 0.02; spot.shadow.radius = 4; desk.add(spot, spot.target);
    const glow = new THREE.SpotLight(WARM, 0, 5.5, 0.64, 1, 2); glow.position.set(0.1, 3.1, 0.3); glow.target.position.set(0.1, 0, 0.45); desk.add(glow, glow.target);
    const haze = lightCone(0.08, 0.4, tip.y - DESK_H - 0.03, 0); haze.position.copy(tip); desk.add(haze);
    const mug = await loadSlot("mug"); if (mug && p.deskId !== "nf_paused") { mug.position.set(0.5, DESK_H, 0.26); mug.rotation.y = p.x * 2; desk.add(mug); }
    const file = __SCREENS__.find((f) => f.toLowerCase().startsWith(`screen_${p.deskId.replace("nf_", "")}`));
    const screens = new DeskScreens(desk.getObjectByName("screen_main") as THREE.Mesh, desk.getObjectByName("screen_side") as THREE.Mesh, file ? await loadTexture(`screens/${file}`) : null);
    const [k, tint, bi] = SCREEN[p.deskId] ?? [1.35, 0xffb347, 0.5], bounce = new THREE.PointLight(tint, 0, 1.8, 2); bounce.position.set(0.3, DESK_H + 0.2, 0.12); desk.add(bounce); screens.artPower = k;
    desks.push({ deskId: p.deskId, desk, haze, bounce, bounceOn: file ? bi * 1.6 : 0, bulb, spot, glow, screens });
    interactives.push(desk); colliders.push([p.x - 1.02, p.x + 1.02, p.z - 0.55, p.z + 0.55]);
  }
  return {
    group, spawn: new THREE.Vector3(-0.6, 1.65, 4.3), lookAt: new THREE.Vector3(0.6, 1.2, -1.6), shot: { from: new THREE.Vector3(0.6, 1.8, 5.0), to: new THREE.Vector3(-0.55, 1.5, -1.0) },
    bounds: [L + 0.45, W / 2 - 0.75, -D / 2 + 0.5, D / 2 - 0.6], colliders, elevator, angels, jukebox: null, desks, pinboard, interactives,
  };
}

/** One slat cut from the middle of a board, so no joint runs down its front */
function slatGeometry(H: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.055, H, 0.05), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.12 + uv.getX(i) * 0.03, (uv.getY(i) * H) / 1.9);
  return g;
}

function ceiling(group: THREE.Group, mats: MaterialLibrary, W: number, D: number, H: number): void {
  const back = mesh(new THREE.PlaneGeometry(W + 1, D), new THREE.MeshStandardMaterial({ color: 0x080706, roughness: 1 }), { cast: false }); back.rotation.x = Math.PI / 2; back.position.y = H; group.add(back);
  const wave = (x: number, z: number) => H - 0.52 + 0.3 * Math.sin(x * 0.5 + z * 0.42) + 0.16 * Math.sin(z * 0.75 - x * 0.3 + 1.1);
  for (let i = 0; i < 58; i++) {
    const z0 = -D / 2 + 0.2 + i * ((D - 0.4) / 57), g = new THREE.BoxGeometry(W, 0.2, 0.05, 48, 1, 1), p = g.attributes.position, uv = g.attributes.uv;
    for (let v = 0; v < p.count; v++) { const x = p.getX(v), bend = 0.35 * Math.sin(x * 0.45 + 0.6); p.setY(v, p.getY(v) + wave(x, z0)); p.setZ(v, p.getZ(v) + z0 + bend * Math.cos((z0 / D) * Math.PI)); }
    for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * 6, (uv.getY(v) * 0.075 + 0.0125 + (i % 11) / 11));
    g.computeVertexNormals(); const s = mesh(g, mats.walnutBeam, { cast: false }); group.add(s);
  }
}

async function windows(group: THREE.Group, mats: MaterialLibrary, W: number, D: number, H: number): Promise<void> {
  // Behind the glass there is only night. The city with its coloured lights is what the glass itself shows.
  const c = document.createElement("canvas"); c.width = 4; c.height = 256; const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#02040c"); g.addColorStop(0.55, "#060d22"); g.addColorStop(0.7, "#040919"); g.addColorStop(1, "#010309"); x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const sky = mesh(new THREE.PlaneGeometry(30, 15), new THREE.MeshBasicMaterial({ map, color: 0xffffff, fog: false }), { cast: false, receive: false }); sky.position.set(W / 2 + 7, 1.7, 0); sky.rotation.y = -Math.PI / 2; group.add(sky);
  // Cleaner, darker frames. The night city behind the glass is unchanged.
  const steel = new THREE.MeshStandardMaterial({ color: 0x0c0e11, roughness: 0.38, metalness: 0.72, envMapIntensity: 0.35 }), X = W / 2 - 0.1, n = 6, step = D / n;
  for (let i = 0; i <= n; i++) { const m = box(0.14, H, 0.09, steel); m.position.set(X, H / 2, -D / 2 + i * step); group.add(m); }
  for (const [y, h] of [[0.09, 0.18], [1.0, 0.045], [2.55, 0.045]]) { const m = box(0.1, h, D, steel); m.position.set(X, y, 0); group.add(m); }
  for (let i = 0; i < n; i++) { const a = mesh(new THREE.TorusGeometry(step / 2 - 0.03, 0.028, 10, 40, Math.PI), steel); a.scale.y = 1.35; a.rotation.y = Math.PI / 2; a.position.set(X, 2.55, -D / 2 + (i + 0.5) * step); group.add(a); }
  // Inner sill and head trim, a thin walnut ledge under the glass
  const sill = box(0.28, 0.045, D - 0.1, mats.walnut); sill.position.set(X - 0.12, 0.2, 0); group.add(sill);
  const head = box(0.16, 0.05, D - 0.1, steel); head.position.set(X - 0.04, H - 0.06, 0); group.add(head);
  const glass = mesh(new THREE.PlaneGeometry(D, H), new THREE.MeshPhysicalMaterial({ color: 0x0b1422, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 1.15, clearcoat: 0.6, clearcoatRoughness: 0.08 }), { cast: false, receive: false }); glass.position.set(X + 0.02, H / 2, 0); glass.rotation.y = -Math.PI / 2; group.add(glass);
  const moon = new THREE.DirectionalLight(0x6f8fc4, 0.06); moon.position.set(12, 9, 2); moon.target.position.set(0, 0, -1); group.add(moon, moon.target); // cold light from the harbour
}


/** A print that is lit by the room, not by itself */
function dimPrint(map: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map, color: 0xb7a898, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.82, envMapIntensity: 0.08 });
}

type PinSpot = { file: string; x: number; y: number; z: number; ry: number; w: number; tilt: number; hold: "tack" | "tape" };
async function pinnedPrints(group: THREE.Group, mats: MaterialLibrary, L: number, D: number): Promise<void> {
  const spots: PinSpot[] = [
    { file: "boards/board_nf_hyperdome.webp", x: L + 0.46, y: 2.05, z: -D / 2 + 0.2, ry: 0, w: 0.72, tilt: -0.035, hold: "tack" },
    { file: "posters/poster_nf_redline.webp", x: L + 1.55, y: 1.72, z: -D / 2 + 0.2, ry: 0, w: 0.52, tilt: 0.04, hold: "tape" },
    { file: "screens/screen_malecon.png", x: L + 2.45, y: 2.15, z: -D / 2 + 0.2, ry: 0, w: 0.62, tilt: -0.02, hold: "tack" },
    { file: "boards/board_nf_stormwatch.webp", x: L + 3.45, y: 1.78, z: -D / 2 + 0.2, ry: 0, w: 0.7, tilt: 0.03, hold: "tape" },
    { file: "posters/poster_nf_malecon.webp", x: L + 0.12, y: 2.55, z: 1.55, ry: Math.PI / 2, w: 0.46, tilt: 0.045, hold: "tack" },
    { file: "screens/screen_redline.png", x: L + 0.12, y: 1.15, z: 2.35, ry: Math.PI / 2, w: 0.58, tilt: -0.03, hold: "tape" },
    { file: "boards/board_nf_grok_visuals.webp", x: 1.85, y: 2.35, z: D / 2 - 0.12, ry: Math.PI, w: 0.66, tilt: -0.025, hold: "tack" },
    { file: "posters/poster_nf_stormwatch.webp", x: 5.15, y: 1.85, z: D / 2 - 0.12, ry: Math.PI, w: 0.48, tilt: 0.035, hold: "tape" },
    { file: "screens/screen_hyperdome.png", x: -1.55, y: 2.45, z: D / 2 - 0.12, ry: Math.PI, w: 0.55, tilt: 0.02, hold: "tack" },
  ];
  const tack = new THREE.MeshStandardMaterial({ color: 0xc8a165, roughness: 0.35, metalness: 0.8 });
  const tape = new THREE.MeshStandardMaterial({ color: 0xd8c7a4, roughness: 0.9, transparent: true, opacity: 0.72 });
  for (const s of spots) {
    const map = await loadTexture(s.file), img = map.image as { width: number; height: number };
    const w = s.w, h = (w * img.height) / img.width, g = new THREE.Group();
    const paper = mesh(new THREE.PlaneGeometry(w, h), dimPrint(map), { cast: false });
    paper.position.z = 0.004; g.add(paper);
    if (s.hold === "tack") {
      const t = mesh(new THREE.SphereGeometry(0.018, 10, 8), tack, { cast: false }); t.position.set(0, h / 2 - 0.035, 0.016); g.add(t);
    } else {
      for (const sx of [-1, 1]) { const t = mesh(new THREE.PlaneGeometry(0.11, 0.035), tape, { cast: false }); t.position.set(sx * (w / 2 - 0.05), h / 2 - 0.01, 0.008); t.rotation.z = sx * 0.5; g.add(t); }
    }
    g.position.set(s.x, s.y, s.z); g.rotation.y = s.ry; g.rotation.z = s.tilt; group.add(g);
  }
  void mats;
}

const TINT: Record<Lamp, number> = { off: WARM, warm: WARM, amber_pulse: 0xf59e0b, soft_white: 0xffe0b2 };
export function applyLamp(rig: DeskRig, d: DeskView, t: number, calm: boolean): void {
  // A desk with a game always has its lamp on. It breathes and shines brighter while somebody works.
  const wave = calm ? 0.5 : 0.5 + 0.5 * Math.sin((t / 2.4) * Math.PI * 2);
  const on = d.lamp === "off" ? (d.active ? 0.62 : 0) : d.lamp === "amber_pulse" ? 0.45 + 0.4 * wave : d.lamp === "warm" ? 1 + 0.3 * wave : 0.95, c = TINT[d.lamp];
  rig.spot.color.setHex(c); rig.glow.color.setHex(c); rig.spot.intensity = 34 * on; rig.glow.intensity = 9 + 78 * on; rig.haze.material.uniforms.o.value = 0.05 * on; rig.bounce.intensity = on ? rig.bounceOn : 0;
  const m = rig.bulb?.material; if (m instanceof THREE.MeshStandardMaterial) { m.emissive.setHex(c); m.emissiveIntensity = 3 * on; }
}
