import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh } from "../engine/geometry";

/** Wide rice-paper lantern. Origin in the middle of the paper, with the cord going up. */
export function createWashiLantern(mats: MaterialLibrary, cord = 1): THREE.Group {
  const g = new THREE.Group(), n = 26, pts: THREE.Vector2[] = [];
  for (let i = 0; i <= n * 4; i++) {
    const t = i / (n * 4), body = t < 0.8 ? Math.sin(Math.PI * (0.13 + (t / 0.8) * 0.75)) ** 0.7 * 0.5 : 0.27 - 0.11 * ((t - 0.8) / 0.2) ** 2;
    pts.push(new THREE.Vector2(body - 0.007 * Math.abs(Math.sin(t * n * Math.PI)), -0.28 + t * 0.62));
  }
  const c = document.createElement("canvas"); c.width = 8; c.height = 512; const x = c.getContext("2d")!;
  for (let y = 0; y < 512; y++) { const rib = (y / 512) * n % 1 < 0.1 ? 0.62 : 1, k = rib * (0.72 + 0.28 * Math.sin((y / 512) * Math.PI)); x.fillStyle = `rgb(${255 * k | 0},${222 * k | 0},${168 * k | 0})`; x.fillRect(0, y, 8, 1); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  g.add(mesh(new THREE.LatheGeometry(pts, 72), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffd9a0, emissiveMap: tex, emissiveIntensity: 0.95, roughness: 0.9, side: THREE.DoubleSide }), { name: "lantern_emissive", cast: false, receive: false }));
  for (const [r, y] of [[0.16, 0.345], [0.2, -0.285]]) { const o = cyl(r, r, 0.018, mats.obsidian, 36); o.position.y = y; o.castShadow = false; g.add(o); }
  const line = cyl(0.005, 0.005, cord, mats.obsidian, 8); line.position.y = 0.35 + cord / 2; line.castShadow = false; g.add(line);
  return g;
}
