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
import { createStudioScreen, type StudioScreen } from "../ui/studioBoard";
import type { DeskView, Lamp } from "../shared/types";
import type { DeskRig, FloorBuild } from "./types";

const WARM = 0xffb86b;
/** The lift keeps its light, dimmed to this share of its old strength */
const ELEVATOR_DIM = 0.4;
/** Brightness of the picture, colour and strength of its light on the desk (spec section 7) */
const SCREEN: Record<string, [number, number, number]> = { nf_hyperdome: [1.35, 0xffb347, 0.55], nf_redline: [1.4, 0xff5a3c, 0.5], nf_malecon: [1.3, 0xffa45c, 0.55], nf_stormwatch: [1.45, 0x9fb6d6, 0.45] };
/** bx, bz: where the desk's board on wheels stands */
const LAYOUT: { deskId: string; x: number; z: number; ry: number; bx: number; bz: number }[] = [
  // Boards on wheels stand well away from their desk, so there is a free passage between desk and board
  { deskId: "nf_hyperdome", x: -2.9, z: 0.35, ry: 0.16, bx: -6.05, bz: -0.4 },
  { deskId: "nf_redline", x: -2.5, z: -3.1, ry: 0.1, bx: -5.75, bz: -3.1 },
  { deskId: "nf_malecon", x: 0.9, z: -3.4, ry: 0, bx: 0.9, bz: -5.15 },
  { deskId: "nf_stormwatch", x: 4.1, z: -2.7, ry: -0.14, bx: 4.1, bz: -5.15 },
  { deskId: "nf_grok_visuals", x: 0.75, z: 0.1, ry: 0, bx: 2.5, bz: 2.75 },
  { deskId: "nf_paused", x: 4.2, z: 0.9, ry: -0.2, bx: 4.2, bz: 3.45 },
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

  // Curated gallery: every concept print hangs straight, framed alike, centred on one eye-level line
  await gallery(group, mats, L, D);

  // The pinboard on the left wall gives way to the studio status screen: same wall, between the arcade and the lift corner.
  const studio: StudioScreen = createStudioScreen(mats);
  put(studio.group, L + 0.1, 1.9, 3.72, Math.PI / 2);
  const pinboard: THREE.Mesh | null = null;

  const arcade = await resolveSlot("arcade", () => createArcade(mats)); put(arcade, L + 0.62, 0, 1.35, Math.PI / 2);
  // The only room light on Floor 1 is the lift, and it is dimmed. Everything else comes from the desks.
  arcade.traverse((o) => { const m = (o as THREE.Mesh).material; for (const x of [m].flat()) if (x instanceof THREE.MeshStandardMaterial) x.emissiveIntensity = 0; });
  const elevator = createElevator(mats); put(elevator, 0, 0, D / 2 - 0.2, Math.PI);
  const glow = new Set<THREE.MeshStandardMaterial>(); // the two doors share a material, which must be dimmed once
  elevator.traverse((o) => { for (const x of [(o as THREE.Mesh).material].flat()) if (x instanceof THREE.MeshStandardMaterial && x.emissiveIntensity > 0) glow.add(x); });
  for (const x of glow) x.emissiveIntensity *= ELEVATOR_DIM;
  const el = new THREE.SpotLight(WARM, 11 * ELEVATOR_DIM, 5, 0.45, 0.7, 2); el.position.set(0, 3.5, 3.4); el.target.position.set(0, 1, D / 2); group.add(el, el.target);
  const angels = createGuardianTrio(mats); put(angels, 0, 0, 4.6);

  const colliders: FloorBuild["colliders"] = [[L, L + 1.15, 0.9, 1.8]], desks: DeskRig[] = [], interactives: THREE.Object3D[] = [elevator, studio.panel];
  // Dark woven rugs: one under each desk and a runner from the lift
  const weave = mats.rug.clone(); weave.color.setHex(0x8d7a6c); weave.envMapIntensity = 0.08;
  const rug = (w: number, d: number, x: number, z: number, ry: number) => { const o = put(tiledBox(w, 0.014, d, weave, 2.4, x), x, 0.007, z, ry); o.castShadow = false; };
  rug(1.4, 3.1, 0, 3.75, 0);
  for (const p of LAYOUT) {
    rug(2.9, 2.35, p.x + 0.38 * Math.sin(p.ry), p.z + 0.38 * Math.cos(p.ry), p.ry);
    const stand = createRollingBoard(mats, await loadTexture(`boards/moodboard_${p.deskId}.webp`)); stand.userData = { interactive: "board", deskId: p.deskId }; put(stand, p.bx, 0, p.bz, Math.atan2(p.x - p.bx, p.z + 0.85 - p.bz)); colliders.push([p.bx - 0.55, p.bx + 0.55, p.bz - 0.45, p.bz + 0.45]); interactives.push(stand);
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
    bounds: [L + 0.45, W / 2 - 0.75, -D / 2 + 0.5, D / 2 - 0.6], colliders, elevator, angels, jukebox: null, desks, pinboard, interactives, studio,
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
  const glass = mesh(new THREE.PlaneGeometry(D, H), new THREE.MeshPhysicalMaterial({ color: 0x0b1422, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 1.15, clearcoat: 0.6, clearcoatRoughness: 0.08 }), { cast: false, receive: false }); glass.name = "city_glass"; glass.position.set(X + 0.02, H / 2, 0); glass.rotation.y = -Math.PI / 2; group.add(glass);
}


/** A print that is lit by the room, not by itself */
function dimPrint(map: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map, color: 0xb7a898, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.82, envMapIntensity: 0.08 });
}

type GalleryPiece = { file: string; w: number; h: number };
type GalleryWall = { ry: number; fixed: number; from: number; to: number; pieces: string[] };
const GALLERY_H = 0.92, GALLERY_Y = 1.8, FRAME = 0.12;

/**
 * Straight, evenly spaced rows of framed concept prints, all centred on one horizontal line at eye level.
 * `from`/`to` is the free stretch of wall along its own axis; each row is centred in its stretch.
 */
async function gallery(group: THREE.Group, mats: MaterialLibrary, L: number, D: number): Promise<void> {
  const pieces: Record<string, GalleryPiece> = {};
  const piece = async (file: string): Promise<GalleryPiece> => {
    if (!pieces[file]) { const map = await loadTexture(file), img = map.image as { width: number; height: number }; pieces[file] = { file, w: (GALLERY_H * img.width) / img.height, h: GALLERY_H }; (pieces[file] as GalleryPiece & { map?: THREE.Texture }).map = map; }
    return pieces[file];
  };
  // Left concrete wall (three portraits), the walnut slat wall at the back (four prints), and the lift wall in two groups, one each side of the lift
  const walls: GalleryWall[] = [
    { ry: Math.PI / 2, fixed: L + 0.1, from: -D / 2 + 0.45, to: 0.55, pieces: ["posters/poster_nf_hyperdome.webp", "posters/poster_nf_redline.webp", "posters/poster_nf_malecon.webp"] },
    { ry: 0, fixed: -D / 2 + 0.2, from: L + 0.6, to: 6.6, pieces: ["boards/board_nf_hyperdome.webp", "posters/poster_nf_redline.webp", "screens/screen_malecon.png", "boards/board_nf_stormwatch.webp"] },
    { ry: Math.PI, fixed: D / 2 - 0.1, from: -6.7, to: -1.55, pieces: ["posters/poster_nf_stormwatch.webp", "screens/screen_hyperdome.png", "posters/poster_nf_paused.webp"] },
    { ry: Math.PI, fixed: D / 2 - 0.1, from: 1.55, to: 6.7, pieces: ["boards/board_nf_grok_visuals.webp", "posters/poster_nf_grok_visuals.webp", "screens/screen_redline.png"] },
  ];
  for (const wall of walls) {
    const items = await Promise.all(wall.pieces.map(piece));
    const outer = items.map((p) => p.w + FRAME), span = outer.reduce((a, b) => a + b, 0), gap = (wall.to - wall.from - span) / (items.length + 1);
    let cursor = wall.from + gap;
    for (const [i, p] of items.entries()) {
      const u = cursor + outer[i] / 2; cursor += outer[i] + gap;
      const f = new THREE.Group(), map = (p as GalleryPiece & { map?: THREE.Texture }).map!;
      const at = (o: THREE.Mesh, px: number, py: number, pz: number) => { o.position.set(px, py, pz); f.add(o); };
      at(box(p.w + FRAME, p.h + FRAME, 0.04, mats.obsidian), 0, 0, 0.02); at(box(p.w + 0.03, p.h + 0.03, 0.006, mats.brass), 0, 0, 0.042);
      at(mesh(new THREE.PlaneGeometry(p.w, p.h), dimPrint(map), { cast: false }), 0, 0, 0.047);
      // The left wall row runs along z; the back wall and the lift wall rows run along x
      if (wall.ry === Math.PI / 2) f.position.set(wall.fixed, GALLERY_Y, u); else f.position.set(u, GALLERY_Y, wall.fixed);
      f.rotation.y = wall.ry; group.add(f);
    }
  }
  void mats;
}

const TINT: Record<Lamp, number> = { off: WARM, warm: WARM, amber_pulse: 0xf59e0b, soft_white: 0xffe0b2, green: 0x32e875 };
export function applyLamp(rig: DeskRig, d: DeskView, t: number, calm: boolean): void {
  // A desk with a game always has its lamp on. It breathes and shines brighter while somebody works.
  const wave = calm ? 0.5 : 0.5 + 0.5 * Math.sin((t / 2.4) * Math.PI * 2);
  const on = d.lamp === "off" ? (d.active ? 0.62 : 0) : d.lamp === "amber_pulse" ? 0.45 + 0.4 * wave : d.lamp === "warm" ? 1 + 0.3 * wave : d.lamp === "green" ? 1.2 : 0.95, c = TINT[d.lamp];
  rig.spot.color.setHex(c); rig.glow.color.setHex(c); rig.spot.intensity = 34 * on; rig.glow.intensity = 9 + 78 * on; rig.haze.material.uniforms.o.value = 0.05 * on; rig.bounce.intensity = on ? rig.bounceOn : 0;
  const m = rig.bulb?.material; if (m instanceof THREE.MeshStandardMaterial) { m.emissive.setHex(c); m.emissiveIntensity = 3 * on; }
}
