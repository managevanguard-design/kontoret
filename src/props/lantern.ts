import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh } from "../engine/geometry";

export function createWashiLantern(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "lamp_washi_lantern";

  const cord = cyl(0.007, 0.007, 1.15, mats.obsidian, 8);
  cord.position.y = 1.55;
  g.add(cord);

  const cap = cyl(0.12, 0.15, 0.06, mats.obsidian, 20);
  cap.position.y = 0.98;
  g.add(cap);

  const points: THREE.Vector2[] = [];
  const ribs = 22;
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const y = t * 0.92;
    const belly = Math.sin(t * Math.PI);
    const rib = 1 + 0.04 * Math.sin(t * ribs * Math.PI * 2);
    const r = (0.16 + belly * 0.28) * rib;
    points.push(new THREE.Vector2(r, y));
  }
  const ribCanvas = document.createElement("canvas");
  ribCanvas.width = 64;
  ribCanvas.height = 256;
  const ctx = ribCanvas.getContext("2d")!;
  for (let y = 0; y < 256; y++) {
    const band = y % 12 < 3 ? 0.62 : 1;
    const v = Math.floor(255 * band);
    ctx.fillStyle = `rgb(${v},${Math.floor(v * 0.86)},${Math.floor(v * 0.62)})`;
    ctx.fillRect(0, y, 64, 1);
  }
  const ribTex = new THREE.CanvasTexture(ribCanvas);
  ribTex.wrapS = THREE.RepeatWrapping;
  ribTex.wrapT = THREE.RepeatWrapping;
  ribTex.colorSpace = THREE.SRGBColorSpace;
  const paperMat = mats.washi.clone();
  paperMat.map = ribTex;
  paperMat.emissiveMap = ribTex;
  paperMat.emissive = new THREE.Color(0xffc48a);
  paperMat.emissiveIntensity = 0.95;
  paperMat.opacity = 0.96;
  const paper = mesh(new THREE.LatheGeometry(points, 56), paperMat, { name: "lantern_emissive", cast: false });
  paper.position.y = 0.08;
  g.add(paper);

  const bottom = cyl(0.13, 0.1, 0.045, mats.obsidian, 20);
  bottom.position.y = 0.06;
  g.add(bottom);

  return g;
}
