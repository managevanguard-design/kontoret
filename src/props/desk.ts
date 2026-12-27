import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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

const hide = new THREE.MeshStandardMaterial({ color: 0x1a1613, roughness: 0.52, metalness: 0, envMapIntensity: 0.5 });
const alu = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.32, metalness: 0.85, envMapIntensity: 0.8 });

/** Studio chair: one ribbed leather sling between two dark rails. Origin on the floor, back towards +z. */
export function createChair(mats: MaterialLibrary): THREE.Group {
  const c = new THREE.Group(), W = 0.47;
  const add = (m: THREE.Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); c.add(m); return m; };
  const side = new THREE.CatmullRomCurve3([[-0.275, 0.425], [-0.24, 0.462], [-0.05, 0.452], [0.13, 0.445], [0.215, 0.5], [0.255, 0.64], [0.29, 0.82], [0.335, 1.02]].map(([z, y]) => new THREE.Vector3(z, y, 0)));
  const n = 220, ribs = 15, up: THREE.Vector2[] = [], down: THREE.Vector2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = side.getPointAt(t), d = side.getTangentAt(t), k = 0.012 + 0.016 * Math.abs(Math.sin(Math.PI * ribs * t)) ** 0.55;
    up.push(new THREE.Vector2(p.x - d.y * k, p.y + d.x * k)); down.push(new THREE.Vector2(p.x + d.y * 0.011, p.y - d.x * 0.011));
  }
  const sling = new THREE.ExtrudeGeometry(new THREE.Shape([...up, ...down.reverse()]), { depth: W - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.005, bevelSegments: 2, steps: 1 });
  sling.rotateY(-Math.PI / 2); sling.translate(W / 2 - 0.01, 0, 0);
  add(mesh(toCreasedNormals(sling, 0.7), hide), 0, 0, 0);
  const tube = (pts: THREE.Vector3[], r: number, m: THREE.Material) => add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, 10), m), 0, 0, 0);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.012);
    tube(side.getSpacedPoints(24).map((p) => new THREE.Vector3(x, p.y, p.x)), 0.012, alu);
    tube([[0, 0.45, -0.13], [0.035, 0.55, -0.145], [0.04, 0.645, -0.11], [0.04, 0.665, 0.02], [0.035, 0.665, 0.16], [0, 0.67, 0.262]].map(([o, y, z]) => new THREE.Vector3(x + s * o, y, z)), 0.01, alu);
    add(roundedBox(0.04, 0.02, 0.22, 0.008, hide), x + s * 0.04, 0.68, 0.0);
  }
  for (const z of [-0.12, 0.1]) add(box(W, 0.02, 0.035, alu), 0, 0.425, z);
  add(box(0.09, 0.03, 0.28, alu), 0, 0.405, -0.01);
  add(cyl(0.024, 0.024, 0.2, alu, 20), 0, 0.31, 0); add(cyl(0.036, 0.04, 0.13, mats.obsidian, 20), 0, 0.17, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3, leg = mesh(new THREE.CylinderGeometry(0.013, 0.024, 0.29, 12), alu); leg.rotation.set(Math.PI / 2 + 0.13, a, 0, "YXZ");
    add(leg, Math.sin(a) * 0.155, 0.1, Math.cos(a) * 0.155);
    const w = cyl(0.028, 0.028, 0.04, mats.rubber, 16); w.rotation.set(0, a, Math.PI / 2, "YXZ"); add(w, Math.sin(a) * 0.295, 0.028, Math.cos(a) * 0.295);
    add(cyl(0.008, 0.008, 0.05, alu, 8), Math.sin(a) * 0.295, 0.065, Math.cos(a) * 0.295);
  }
  return c;
}
