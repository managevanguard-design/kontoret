import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh } from "../engine/geometry";

export function createWashiLantern(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "lamp_washi_lantern";

  const cord = cyl(0.006, 0.006, 0.85, mats.obsidian, 8);
  cord.position.y = 1.35;
  g.add(cord);

  const cap = cyl(0.09, 0.11, 0.05, mats.obsidian, 20);
  cap.position.y = 0.92;
  g.add(cap);

  const points: THREE.Vector2[] = [];
  const ribs = 18;
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    const y = t * 0.78;
    const belly = Math.sin(t * Math.PI);
    const rib = 1 + 0.035 * Math.sin(t * ribs * Math.PI * 2);
    const r = (0.12 + belly * 0.2) * rib;
    points.push(new THREE.Vector2(r, y));
  }
  const ribCanvas = document.createElement("canvas");
  ribCanvas.width = 64;
  ribCanvas.height = 256;
  const ctx = ribCanvas.getContext("2d")!;
  for (let y = 0; y < 256; y++) {
    const band = y % 14 < 3 ? 0.55 : 1;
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
  paperMat.emissiveIntensity = 0.72;
  const paper = mesh(new THREE.LatheGeometry(points, 48), paperMat, { name: "lantern_emissive", cast: false });
  paper.position.y = 0.12;
  g.add(paper);

  const bottom = cyl(0.1, 0.08, 0.04, mats.obsidian, 20);
  bottom.position.y = 0.1;
  g.add(bottom);

  return g;
}
