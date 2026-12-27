import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, mesh, roundedBox, tiledBox } from "../engine/geometry";
import { lightCone } from "../engine/environment";
import { loadTexture, resolveSlot } from "../engine/assets";
import { createJukebox } from "../props/jukebox";
import { createRoundSofa } from "../props/sofa";
import { createWashiLantern } from "../props/lantern";
import { createElevator } from "../props/elevator";
import { createGuardianTrio } from "../props/angels";
import type { FloorBuild } from "./types";

const WARM = 0xffb86b;

/** Garage and lobby: raw concrete with an empty bay on the left, walnut lounge on the right. Always night. */
export async function buildFloor0(mats: MaterialLibrary): Promise<FloorBuild> {
  const group = new THREE.Group();
  const W = 16, D = 11, H = 3.6, B = -D / 2;
  const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T => { o.position.set(x, y, z); o.rotation.y = ry; group.add(o); return o; };
  const slab = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => put(m === mats.concrete ? tiledBox(w, h, d, mats.concrete) : box(w, h, d, m), x, y, z);

  const floor = mesh(new THREE.PlaneGeometry(W, D), dimFloor(mats)); floor.rotation.x = -Math.PI / 2; group.add(floor);
  const ceiling = mesh(new THREE.PlaneGeometry(W, D), mats.concrete); ceiling.rotation.x = Math.PI / 2; ceiling.position.y = H; group.add(ceiling);
  slab(W, H, 0.2, mats.concrete, 0, H / 2, B); slab(W, H, 0.2, mats.concrete, 0, H / 2, -B);
  slab(0.2, H, D, mats.concrete, -W / 2, H / 2, 0); slab(0.2, H, D, mats.concrete, W / 2, H / 2, 0);

  // Garage bay: pillar, heavy beams and a closed gate
  slab(0.75, H, 0.95, mats.concrete, -1.95, H / 2, -0.9);
  slab(5.8, 0.6, 0.75, mats.concrete, -5.2, H - 0.3, -0.8);
  slab(5.8, 0.45, 0.6, mats.concrete, -5.2, H - 0.22, -3.1);
  slab(0.75, 0.6, 4.4, mats.concrete, -1.95, H - 0.3, -3.4);
  slab(0.3, H, 4.2, mats.concrete, -1.72, H / 2, -3.4);
  const gate = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.5, metalness: 0.6 });
  for (let i = 0; i < 17; i++) slab(4.1, 0.142, 0.05, gate, -5.1, 0.09 + i * 0.152, B + 0.14 + (i % 2) * 0.006);
  for (const x of [-7.23, -2.97]) slab(0.14, 2.75, 0.12, mats.steel, x, 1.375, B + 0.16);
  slab(4.5, 0.2, 0.2, mats.steel, -5.1, 2.76, B + 0.18);

  // Cove light along the foot of the bay and across its threshold
  const cove = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb070, emissiveIntensity: 1.5 });
  const strip = (w: number, d: number, x: number, z: number) => { const s = put(box(w, 0.018, d, cove), x, 0.012, z); s.castShadow = false; };
  strip(0.03, 4.3, -W / 2 + 0.16, -3.2); strip(0.03, 4.0, -1.9, -3.4); strip(5.4, 0.03, -5.1, -0.42);

  // Walnut lounge walls in tall panels with shadow gaps
  const panel = (w: number, x: number, z: number, ry: number) => put(tiledBox(w - 0.018, H, 0.06, mats.walnutWall, 1.9, x + z), x, H / 2, z, ry);
  for (let i = 0; i < 5; i++) panel(1.12, -0.98 + i * 1.12, B + 0.14, 0);
  panel(1.0, 7.42, B + 0.14, 0); slab(2.4, H - 2.72, 0.06, mats.walnut, 5.76, H - (H - 2.72) / 2, B + 0.14);
  for (let i = 0; i < 6; i++) panel(1.25, W / 2 - 0.14, -4.72 + i * 1.25, Math.PI / 2);
  slab(W / 2 + 1.5, 0.05, 6, new THREE.MeshStandardMaterial({ color: 0x0d0c0b, roughness: 0.95 }), 3.25, H - 0.03, -2.4);

  const elevator = createElevator(mats); put(elevator, 5.72, 0, B + 0.2);
  // The brass board beside the lift opens the overview (it took over from the PC desk)
  const map = await loadTexture("textures/wall_elevator_directory_f0_f5.png"), board = new THREE.Group(); board.userData = { interactive: "desk", deskId: "f0_master" };
  const plate = mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshStandardMaterial({ map, emissive: 0xffd9a8, emissiveMap: map, emissiveIntensity: 0.35, roughness: 0.6 }), { cast: false }); plate.position.z = 0.014;
  board.add(box(0.67, 0.67, 0.025, mats.brass), plate); put(board, 4.2, 1.55, B + 0.185);

  const jukebox = await resolveSlot("jukebox", () => createJukebox(mats));
  jukebox.userData.interactive = "music_player"; put(jukebox, 0.35, 0, B + 0.52);

  // Lounge island below the lantern
  const S = { x: 2.7, z: -0.7 };
  const rug = mesh(new THREE.CircleGeometry(2.1, 72), mats.rug, { cast: false }); rug.rotation.x = -Math.PI / 2; rug.position.set(S.x, 0.006, S.z); group.add(rug);
  put(await resolveSlot("sofa", () => createRoundSofa(mats)), S.x, 0, S.z);
  put(await resolveSlot("lantern", () => createWashiLantern(mats, H - 2.12 - 0.35)), S.x, 2.12, S.z);
  const haze = lightCone(0.28, 1.2, 1.7, 0.04); haze.position.set(S.x, 1.84, S.z); group.add(haze);
  const colliders: FloorBuild["colliders"] = [[S.x - 1.2, S.x + 1.2, S.z - 1.2, S.z + 1.2], [-2.4, -1.5, -5.5, -0.35], [-0.2, 0.9, B, B + 0.95]];
  // Back wall: one small paper lamp, hung low over a walnut bench
  const P = { x: 3.0, z: 4.75 }, small = createWashiLantern(mats, (H - 1.72) / 0.5 - 0.35); small.scale.setScalar(0.5); put(small, P.x, 1.72, P.z);
  put(roundedBox(1.9, 0.07, 0.42, 0.01, mats.walnut), P.x, 0.42, P.z); for (const x of [-0.78, 0.78]) put(box(0.05, 0.39, 0.36, mats.obsidian), P.x + x, 0.195, P.z);
  colliders.push([P.x - 1, P.x + 1, P.z - 0.3, -B]);
  const angels = createGuardianTrio(mats); put(angels, 5.7, 0, -4.2);

  const light = <T extends THREE.Light>(l: T, x: number, y: number, z: number): T => { l.position.set(x, y, z); group.add(l); return l; };
  const spot = (i: number, dist: number, ang: number, from: [number, number, number], to: [number, number, number], shadow = false) => {
    const s = light(new THREE.SpotLight(WARM, i, dist, ang, 0.7, 2), ...from); s.target.position.set(...to); group.add(s.target);
    if (shadow) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.02; }
    return s;
  };
  const lamp = light(new THREE.PointLight(WARM, 15, 10, 2), S.x, 1.74, S.z); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.002; lamp.shadow.normalBias = 0.03; lamp.shadow.radius = 5;
  light(new THREE.PointLight(0xffa552, 1.3, 3.2, 2), 0.35, 1.0, B + 1.5);
  spot(15, 6, 0.42, [5.72, 3.4, -3.3], [5.72, 1.0, B], true);
  light(new THREE.PointLight(0xffb070, 2.6, 4.6, 2), -7.1, 0.75, -3.2); light(new THREE.PointLight(0xffb070, 2.2, 4.4, 2), -2.7, 0.75, -3.4); light(new THREE.PointLight(0xffb070, 1.7, 4, 2), -5.1, 0.5, -0.1);
  spot(9, 6, 0.7, [-5.1, 3.1, -2.2], [-5.1, 1.2, B]);
  for (const x of [-0.6, 1.9, 3.7]) spot(4, 5, 0.6, [x, 3.45, B + 1.1], [x, 0.8, B]); // wash down the walnut
  spot(20, 6.5, 0.5, [-3.6, 3.3, 1.6], [-1.95, 1.3, -0.9]); // catches the concrete pillar
  light(new THREE.PointLight(WARM, 2.4, 3.6, 2), P.x, 1.45, P.z - 0.1);

  return {
    group, spawn: new THREE.Vector3(-2.6, 1.65, 4.4), lookAt: new THREE.Vector3(1.6, 1.25, -2.4), shot: { from: new THREE.Vector3(-0.9, 1.5, 4.7), to: new THREE.Vector3(0.15, 1.35, -2.6) },
    bounds: [-7.6, 7.6, -5.1, 5.1], colliders, elevator, angels, jukebox, desks: [], pinboard: null, interactives: [jukebox, elevator, board],
  };
}

/** The same concrete, but with a soft sheen instead of a mirror */
function dimFloor(mats: MaterialLibrary): THREE.MeshStandardMaterial {
  const m = mats.floor.clone(); m.color.setHex(0x8f8880); m.roughness = 1.9; m.envMapIntensity = 0.12; m.normalScale.set(0.3, 0.3); return m;
}
