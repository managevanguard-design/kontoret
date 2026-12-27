import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, mesh, roundedBox } from "../engine/geometry";

export const DESK_H = 0.75;

/** Walnut desk on a steel frame with two screens. The front, where the chair stands, is +z. */
export function createWorkstation(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const add = (m: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => { m.position.set(x, y, z); g.add(m); return m; };

  add(roundedBox(1.9, 0.042, 0.86, 0.01, mats.walnut, "desk_top"), 0, DESK_H - 0.021, 0);
  for (const x of [-0.88, 0.88]) {
    for (const z of [-0.36, 0.36]) add(box(0.045, 0.7, 0.045, mats.steel), x, 0.355, z);
    add(box(0.045, 0.035, 0.7, mats.steel), x, 0.018, 0);
    add(box(0.045, 0.035, 0.7, mats.steel), x, 0.69, 0);
  }
  add(box(1.72, 0.035, 0.035, mats.steel), 0, 0.69, -0.36);
  add(roundedBox(0.4, 0.52, 0.56, 0.008, mats.walnut), 0.58, 0.41, -0.04);
  for (let i = 0; i < 3; i++) { add(box(0.38, 0.004, 0.006, mats.obsidian), 0.58, 0.3 + i * 0.17, 0.245); add(box(0.1, 0.01, 0.014, mats.brass), 0.58, 0.34 + i * 0.16, 0.25); }

  add(box(0.86, 0.004, 0.36, mats.wool), 0, DESK_H + 0.002, 0.17);
  add(roundedBox(0.42, 0.016, 0.135, 0.006, mats.obsidian, "keyboard"), -0.08, DESK_H + 0.014, 0.2);
  const keys = mesh(new THREE.PlaneGeometry(0.4, 0.115), new THREE.MeshStandardMaterial({ map: keyTexture(), roughness: 0.7 }), { cast: false });
  keys.rotation.x = -Math.PI / 2; add(keys, -0.08, DESK_H + 0.0255, 0.2);
  const mouse = mesh(new THREE.SphereGeometry(0.034, 18, 12), mats.obsidian); mouse.scale.set(0.95, 0.5, 1.5); add(mouse, 0.27, DESK_H + 0.014, 0.21);

  for (const s of [-1, 1]) {
    const m = new THREE.Group();
    m.position.set(s * 0.325, DESK_H, -0.17); m.rotation.y = -s * 0.17;
    const put = (o: THREE.Mesh, x: number, y: number, z: number) => { o.position.set(x, y, z); m.add(o); };
    put(roundedBox(0.24, 0.012, 0.18, 0.004, mats.obsidian), 0, 0.007, -0.03);
    put(box(0.045, 0.26, 0.02, mats.obsidian), 0, 0.14, -0.06);
    put(roundedBox(0.64, 0.385, 0.026, 0.008, mats.obsidian), 0, 0.355, -0.02);
    put(mesh(new THREE.PlaneGeometry(0.615, 0.346), screenMaterial(), { cast: false, name: s < 0 ? "screen_main" : "screen_side" }), 0, 0.358, 0.0005);
    g.add(m);
  }
  return g;
}

const screenMaterial = () => new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85, metalness: 0 });

let keyTex: THREE.CanvasTexture | null = null;
function keyTexture(): THREE.CanvasTexture {
  if (keyTex) return keyTex;
  const c = document.createElement("canvas"); c.width = 512; c.height = 148;
  const x = c.getContext("2d")!; x.fillStyle = "#0c0d10"; x.fillRect(0, 0, 512, 148);
  for (let r = 0; r < 5; r++) for (let k = 0; k < 15; k++) {
    if (r === 4 && k > 3 && k < 10) { if (k === 4) { x.fillStyle = "#23262c"; x.fillRect(4 + 4 * 34, 4 + 4 * 29, 200, 25); } continue; }
    x.fillStyle = "#23262c"; x.fillRect(4 + k * 34, 4 + r * 29, 30, 25);
  }
  keyTex = new THREE.CanvasTexture(c); keyTex.colorSpace = THREE.SRGBColorSpace; keyTex.anisotropy = 8;
  return keyTex;
}

/** Task chair until desk_chair.glb arrives. Origin on the floor, back towards +z. */
export function createChair(mats: MaterialLibrary): THREE.Group {
  const c = new THREE.Group();
  const add = (m: THREE.Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); c.add(m); return m; };
  const pad = (w: number, h: number, d: number, bend: number): THREE.Mesh => { // a cushion with rounded edges and a curved surface
    const g = new THREE.BoxGeometry(w, h, d, 14, 14, 4), p = g.attributes.position, r = 0.06;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i), hx = w / 2 - r, hy = h / 2 - r, core = new THREE.Vector3(THREE.MathUtils.clamp(v.x, -hx, hx), THREE.MathUtils.clamp(v.y, -hy, hy), 0), e = v.clone().sub(core); e.z = 0;
      if (e.length() > r) v.set(core.x + (e.x / e.length()) * r, core.y + (e.y / e.length()) * r, v.z);
      v.z += bend * (v.x / (w / 2)) ** 2;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return mesh(g, mats.charcoal);
  };
  const seat = pad(0.48, 0.47, 0.07, -0.025); seat.rotation.x = -Math.PI / 2; add(seat, 0, 0.47, 0);
  const back = pad(0.45, 0.56, 0.05, -0.06); back.rotation.x = 0.14; add(back, 0, 0.86, 0.25);
  const spine = box(0.06, 0.42, 0.025, mats.obsidian); spine.rotation.x = 0.14; add(spine, 0, 0.66, 0.265);
  add(box(0.06, 0.025, 0.2, mats.obsidian), 0, 0.42, 0.17);
  add(cyl(0.028, 0.028, 0.24, mats.steel, 16), 0, 0.31, 0);
  add(cyl(0.05, 0.06, 0.05, mats.obsidian, 20), 0, 0.17, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3, leg = box(0.045, 0.03, 0.29, mats.obsidian);
    leg.rotation.set(0.12, a, 0, "YXZ"); add(leg, Math.sin(a) * 0.15, 0.115, Math.cos(a) * 0.15);
    const w = cyl(0.03, 0.03, 0.045, mats.rubber, 14); w.rotation.set(0, a, Math.PI / 2, "YXZ"); add(w, Math.sin(a) * 0.29, 0.03, Math.cos(a) * 0.29);
  }
  for (const s of [-1, 1]) { add(roundedBox(0.06, 0.025, 0.25, 0.01, mats.obsidian), s * 0.28, 0.68, 0.03); add(box(0.025, 0.22, 0.04, mats.obsidian), s * 0.28, 0.57, 0.06); }
  return c;
}
