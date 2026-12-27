import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, mesh, tiledBox } from "../engine/geometry";
import { lightCone } from "../engine/environment";
import { furnish, loadSlot, loadTexture, resolveSlot } from "../engine/assets";
import { DESK_H, createChair, createWorkstation } from "../props/desk";
import { createArchitectLamp } from "../props/lamp";
import { createArcade } from "../props/arcade";
import { createElevator } from "../props/elevator";
import { createGuardianTrio } from "../props/angels";
import { DeskScreens } from "../ui/screens";
import type { DeskView, Lamp } from "../shared/types";
import type { DeskRig, FloorBuild } from "./types";

const WARM = 0xffb86b;
/** Brightness of the picture, colour and strength of its light on the desk (spec section 7) */
const SCREEN: Record<string, [number, number, number]> = { nf_hyperdome: [1.35, 0xffb347, 0.55], nf_redline: [1.4, 0xff5a3c, 0.5], nf_malecon: [1.3, 0xffa45c, 0.55], nf_stormwatch: [1.45, 0x9fb6d6, 0.45] };
const LAYOUT: { deskId: string; x: number; z: number; ry: number }[] = [
  { deskId: "nf_hyperdome", x: -2.9, z: 0.35, ry: 0.16 },
  { deskId: "nf_redline", x: -2.5, z: -3.1, ry: 0.1 },
  { deskId: "nf_malecon", x: 0.9, z: -3.4, ry: 0 },
  { deskId: "nf_stormwatch", x: 4.1, z: -2.7, ry: -0.14 },
  { deskId: "nf_grok_visuals", x: 0.75, z: 0.1, ry: 0 },
  { deskId: "nf_paused", x: 4.2, z: 0.9, ry: -0.2 },
];

/** Night Ferry Games: rolling walnut ceiling, concrete wall with posters, arched windows on the harbour. Always night. */
export async function buildFloor1(mats: MaterialLibrary): Promise<FloorBuild> {
  const group = new THREE.Group();
  const W = 14.5, D = 11.5, H = 4.1, L = -W / 2;
  const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T => { o.position.set(x, y, z); o.rotation.y = ry; group.add(o); return o; };

  const floor = mesh(new THREE.PlaneGeometry(W + 1, D), mats.floor); floor.rotation.x = -Math.PI / 2; group.add(floor);
  put(tiledBox(0.2, H, D, mats.concrete), L, H / 2, 0); put(tiledBox(W + 1, H, 0.2, mats.concrete), 0, H / 2, -D / 2); put(tiledBox(W + 1, H, 0.2, mats.concrete), 0, H / 2, D / 2);
  // Vertical walnut slats on the end wall, floor to ceiling
  const slats = new THREE.InstancedMesh(slatGeometry(H), mats.walnutWall, 96), m4 = new THREE.Matrix4();
  for (let i = 0; i < 96; i++) slats.setMatrixAt(i, m4.makeTranslation(L + 0.3 + i * 0.146, H / 2, -D / 2 + 0.13)); slats.castShadow = slats.receiveShadow = true; group.add(slats);
  ceiling(group, mats, W, D, H); await windows(group, W, D, H);

  const art = await Promise.all([1, 2, 3].map((i) => loadTexture(`textures/poster_nf_${i}.png`)));
  art.forEach((map, i) => {
    const z = -3.3 + i * 1.35; put(box(0.05, 1.32, 1.0, mats.obsidian), L + 0.13, 1.85, z);
    put(mesh(new THREE.PlaneGeometry(0.93, 1.24), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }), { cast: false }), L + 0.16, 1.85, z, Math.PI / 2);
    const s = new THREE.SpotLight(0xffd0a0, 16, 4.5, 0.42, 0.8, 2); s.position.set(L + 1.3, 3.5, z); s.target.position.set(L, 1.75, z); group.add(s, s.target);
  });
  const pinboard = mesh(new THREE.PlaneGeometry(2.3, 1.29), new THREE.MeshStandardMaterial({ map: await loadTexture("textures/wall_night_ferry_pinboard.png"), roughness: 0.7 }), { cast: false });
  put(box(0.05, 1.37, 2.38, mats.obsidian), L + 0.12, 1.75, 3.75); put(pinboard, L + 0.15, 1.75, 3.75, Math.PI / 2);
  const pin = new THREE.SpotLight(0xffd0a0, 24, 5, 0.6, 0.8, 2); pin.position.set(L + 1.8, 3.4, 3.75); pin.target.position.set(L, 1.7, 3.75); group.add(pin, pin.target);

  const arcade = await resolveSlot("arcade", () => createArcade(mats)); put(arcade, L + 0.62, 0, 1.35, Math.PI / 2);
  const ag = new THREE.PointLight(WARM, 1.3, 2.6, 2); ag.position.set(L + 1.5, 1.35, 1.35); group.add(ag);
  for (const [x, z] of [[-3, -1.2], [1.6, -1.6], [3.6, 0.8]]) { const up = new THREE.PointLight(0xffa75a, 5, 5.5, 2); up.position.set(x, 2.35, z); group.add(up); } // lamplight thrown back up on the slats
  const elevator = createElevator(mats); put(elevator, 0, 0, D / 2 - 0.2, Math.PI);
  const el = new THREE.SpotLight(WARM, 14, 5, 0.6, 0.7, 2); el.position.set(0, 3.5, 3.4); el.target.position.set(0, 1, D / 2); group.add(el, el.target);
  const angels = createGuardianTrio(mats); put(angels, 0, 0, 4.6);

  const colliders: FloorBuild["colliders"] = [[L, L + 1.15, 0.9, 1.8]], desks: DeskRig[] = [], interactives: THREE.Object3D[] = [elevator];
  for (const p of LAYOUT) {
    let desk = await resolveSlot("desk", () => createWorkstation(mats));
    if (!["screen_main", "screen_side"].every((n) => (desk.getObjectByName(n) as THREE.Mesh | undefined)?.isMesh)) desk = createWorkstation(mats);
    desk.traverse((o) => { if (/^screen_(main|side)$/.test(o.name)) (o as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 }); }); // each desk its own picture
    desk.userData = { interactive: "desk", deskId: p.deskId }; put(desk, p.x, 0, p.z, p.ry);
    const chair = await resolveSlot("desk_chair", () => createChair(mats)); chair.position.set(-0.12, 0, 0.85); chair.rotation.y = 0.25 * Math.sin(p.x * 3); desk.add(chair);
    const lamp = await resolveSlot("desk_lamp", () => createArchitectLamp(mats)); lamp.position.set(-0.8, DESK_H, 0.02); lamp.rotation.y = -0.35; desk.add(lamp);
    let bulb = (lamp.getObjectByName("lamp_bulb_emissive") as THREE.Mesh | undefined) ?? null;
    const packLamp = !bulb; // the model from the pack points along -z, and all desks share its material
    if (packLamp) {
      lamp.position.set(-0.72, DESK_H, 0.05); lamp.rotation.y = -Math.PI / 2;
      lamp.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /_light$/.test((m.material as THREE.Material).name)) { m.material = (m.material as THREE.Material).clone(); bulb = m; } });
    }
    const [bx, by, bz] = packLamp ? [-0.53, DESK_H + 0.76, 0.06] : [-0.6, DESK_H + 0.78, 0.12];
    const extra = await loadSlot((["desk_plant", "books", "pipe_lamp"] as const)[LAYOUT.indexOf(p) % 3]); // something small at the right end
    if (extra) { extra.position.set(0.79, DESK_H, -0.12); extra.rotation.y = p.x; if (LAYOUT.indexOf(p) % 3 === 1) extra.rotation.y = -Math.PI / 2; desk.add(extra); }
    const spot = new THREE.SpotLight(WARM, 0, 4.5, 1.12, 0.75, 2); spot.position.set(bx, by, bz); spot.target.position.set(-0.25, 0, 0.3); spot.castShadow = true; spot.shadow.mapSize.set(512, 512); spot.shadow.bias = -0.0006; spot.shadow.normalBias = 0.02; spot.shadow.radius = 4; desk.add(spot, spot.target);
    const glow = new THREE.PointLight(WARM, 0, 6.5, 2); glow.position.set(-0.3, DESK_H + 1.15, 0.45); desk.add(glow);
    const haze = packLamp ? lightCone(0.06, 0.4, 0.72, 0.12) : lightCone(0.05, 0.42, 0.5, 0.12); haze.position.set(packLamp ? bx : -0.7, DESK_H + (packLamp ? 0.73 : 0.42), 0.06); desk.add(haze);
    const mug = await loadSlot("mug"); if (mug && p.deskId !== "nf_paused") { mug.position.set(0.5, DESK_H, 0.26); mug.rotation.y = p.x * 2; desk.add(mug); }
    const file = __SCREENS__.find((f) => f.toLowerCase().startsWith(`screen_${p.deskId.replace("nf_", "")}`));
    const screens = new DeskScreens(desk.getObjectByName("screen_main") as THREE.Mesh, desk.getObjectByName("screen_side") as THREE.Mesh, file ? await loadTexture(`screens/${file}`) : null);
    const [k, tint, bi] = SCREEN[p.deskId] ?? [1.35, 0xffb347, 0.5], bounce = new THREE.PointLight(tint, 0, 1.8, 2); bounce.position.set(0.3, DESK_H + 0.2, 0.12); desk.add(bounce); screens.artPower = k;
    desks.push({ deskId: p.deskId, desk, haze, bounce, bounceOn: file ? bi * 1.6 : 0, bulb, spot, glow, screens });
    interactives.push(desk); colliders.push([p.x - 1.02, p.x + 1.02, p.z - 0.55, p.z + 0.55]);
  }
  await furnish(group, [
    ["floor_plant", -6.6, 0, -5.1, 0.4, 0.32], ["floor_plant", 6.1, 0, 4.9, 2, 0.32], ["floor_plant", -6.6, 0, 5.1, 3.4, 0.32],
    ["arm_chair", 5.4, 0, 3.9, -2.5, 0.45], ["side_table", 6.1, 0, 3.1, -Math.PI / 2, 0.3], ["pipe_lamp", 6.1, 0.551, 3.1, -2.2, 0], ["ottoman", -5.6, 0, 4.4, 0.5, 0.4],
  ], colliders);
  const read = new THREE.PointLight(WARM, 3.2, 3.6, 2); read.position.set(5.75, 1.05, 3.3); group.add(read); // reading corner

  return {
    group, spawn: new THREE.Vector3(-0.6, 1.65, 4.3), lookAt: new THREE.Vector3(0.6, 1.2, -1.6), shot: { from: new THREE.Vector3(0.6, 1.8, 5.0), to: new THREE.Vector3(-0.55, 1.5, -1.0) },
    bounds: [L + 0.45, W / 2 - 0.75, -D / 2 + 0.5, D / 2 - 0.6], colliders, elevator, angels, jukebox: null, desks, masterScreen: null, pinboard, interactives,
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

async function windows(group: THREE.Group, W: number, D: number, H: number): Promise<void> {
  const map = await loadTexture("textures/env_harbor_night_panorama.png");
  const sky = mesh(new THREE.PlaneGeometry(30, 15), new THREE.MeshBasicMaterial({ map, color: 0xffffff, fog: false }), { cast: false, receive: false }); sky.position.set(W / 2 + 7, 1.7, 0); sky.rotation.y = -Math.PI / 2; group.add(sky);
  const steel = new THREE.MeshStandardMaterial({ color: 0x14171b, roughness: 0.45, metalness: 0.6 }), X = W / 2 - 0.1, n = 6, step = D / n;
  for (let i = 0; i <= n; i++) { const m = box(0.16, H, 0.12, steel); m.position.set(X, H / 2, -D / 2 + i * step); group.add(m); }
  for (const [y, h] of [[0.09, 0.18], [1.0, 0.06], [2.55, 0.06]]) { const m = box(0.12, h, D, steel); m.position.set(X, y, 0); group.add(m); }
  for (let i = 0; i < n; i++) { const a = mesh(new THREE.TorusGeometry(step / 2 - 0.04, 0.04, 10, 40, Math.PI), steel); a.scale.y = 1.35; a.rotation.y = Math.PI / 2; a.position.set(X, 2.55, -D / 2 + (i + 0.5) * step); group.add(a); }
  const glass = mesh(new THREE.PlaneGeometry(D, H), new THREE.MeshStandardMaterial({ color: 0x0a1220, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1 }), { cast: false, receive: false }); glass.position.set(X + 0.02, H / 2, 0); glass.rotation.y = -Math.PI / 2; group.add(glass);
  const moon = new THREE.DirectionalLight(0x6f8fc4, 0.2); moon.position.set(12, 9, 2); moon.target.position.set(0, 0, -1); group.add(moon, moon.target); // cold light from the harbour
}

const TINT: Record<Lamp, number> = { off: WARM, warm: WARM, amber_pulse: 0xf59e0b, soft_white: 0xffe0b2 };
export function applyLamp(rig: DeskRig, d: DeskView, t: number, calm: boolean): void {
  const on = d.lamp === "off" ? 0 : d.lamp === "amber_pulse" ? (calm ? 0.7 : 0.62 + 0.3 * Math.sin((t / 2.4) * Math.PI * 2)) : 1;
  rig.spot.color.setHex(TINT[d.lamp]); rig.glow.color.setHex(TINT[d.lamp]); rig.spot.intensity = 36 * on; rig.glow.intensity = 7.5 * on; rig.haze.material.uniforms.o.value = 0.05 * on; rig.bounce.intensity = d.lamp === "off" ? 0 : rig.bounceOn;
  const m = rig.bulb?.material; if (m instanceof THREE.MeshStandardMaterial) { m.emissive.setHex(TINT[d.lamp]); m.emissiveIntensity = 2.6 * on; }
}
