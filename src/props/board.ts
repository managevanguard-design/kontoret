import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, mesh } from "../engine/geometry";

/** A 16:9 board in a dark steel frame on four castors. The picture faces +z. */
export function createRollingBoard(mats: MaterialLibrary, map: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), W = 1.36, H = (W * 9) / 16, Y = 1.3;
  const add = (o: THREE.Mesh, x: number, y: number, z: number) => { o.position.set(x, y, z); g.add(o); return o; };
  add(box(W + 0.05, H + 0.05, 0.022, mats.obsidian), 0, Y, 0);
  add(mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.07, roughness: 0.6 }), { cast: false }), 0, Y, 0.013);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.045);
    add(box(0.028, 1.62, 0.028, mats.steel), x, 0.89, 0); add(box(0.034, 0.03, 0.5, mats.steel), x, 0.095, 0);
    add(cyl(0.02, 0.02, 0.03, mats.brass, 16), x + s * 0.02, Y, 0).rotation.z = Math.PI / 2;
    for (const z of [-0.23, 0.23]) { add(cyl(0.034, 0.034, 0.022, mats.rubber, 18), x, 0.034, z).rotation.z = Math.PI / 2; add(box(0.03, 0.05, 0.02, mats.steel), x, 0.06, z); }
  }
  for (const y of [0.3, 1.7]) add(box(W + 0.09, 0.024, 0.024, mats.steel), 0, y, 0);
  add(box(W, 0.018, 0.07, mats.walnut), 0, Y - H / 2 - 0.04, 0.035); // tray
  return g;
}
