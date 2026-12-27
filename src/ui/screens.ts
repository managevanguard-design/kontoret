import * as THREE from "three";
import type { DeskView } from "../shared/types";

const FONT = '"Segoe UI", system-ui, sans-serif';
export const LAMP_COLOR = { off: "#6f675c", warm: "#ffb86b", amber_pulse: "#f59e0b", soft_white: "#ffe0b2" } as const;

function wrap(x: CanvasRenderingContext2D, text: string, left: number, top: number, w: number, line: number, max: number): void {
  let row = "", n = 0;
  for (const word of text.split(" ")) {
    if (row && x.measureText(`${row} ${word}`).width > w) { x.fillText(row, left, top + n * line); row = word; if (++n >= max) return; } else row = row ? `${row} ${word}` : word;
  }
  if (row) x.fillText(row, left, top + n * line);
}
function show(m: THREE.Mesh, map: THREE.Texture, k: number): void {
  const mat = m.material as THREE.MeshStandardMaterial;
  if (mat.emissiveMap !== map) { mat.emissiveMap = map; mat.needsUpdate = true; }
  mat.emissiveIntensity = k;
}
function canvas(): [HTMLCanvasElement, THREE.CanvasTexture] {
  const c = document.createElement("canvas"); c.width = 896; c.height = 504;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [c, t];
}

/** Left screen: what the desk is doing. Right screen: the game's own picture, once Grok has delivered one. */
export class DeskScreens {
  private c: HTMLCanvasElement; private tex: THREE.CanvasTexture; private last = "";
  /** How bright the game picture shines while the desk is in use */
  artPower = 1.35;
  constructor(private main: THREE.Mesh, private side: THREE.Mesh, private art: THREE.Texture | null) { [this.c, this.tex] = canvas(); }
  setArt(t: THREE.Texture): void { this.art = t; this.last = ""; }
  draw(d: DeskView): void {
    const key = [d.title, d.badge, d.summary, d.lamp, d.active, d.progress?.pct, d.progress?.step].join("|"); if (key === this.last) return; this.last = key;
    const x = this.c.getContext("2d")!; x.fillStyle = "#0c0f13"; x.fillRect(0, 0, 896, 504); x.textBaseline = "top";
    x.fillStyle = "#e8e0d4"; x.font = `600 76px ${FONT}`; x.fillText(d.title, 56, 56, 784);
    x.fillStyle = LAMP_COLOR[d.lamp]; x.beginPath(); x.arc(76, 204, 18, 0, 7); x.fill(); x.font = `600 48px ${FONT}`; x.fillText(d.badge, 112, 172);
    x.fillStyle = "#b9ae9f"; x.font = `400 44px ${FONT}`; const p = d.progress; wrap(x, d.summary, 56, 262, 784, 54, p ? 2 : 3);
    if (p) {
      x.fillStyle = "#b9ae9f"; x.font = `400 40px ${FONT}`; x.fillText(`Trin ${p.step} af 9 · ${p.name}`, 56, 384, 640); x.fillStyle = "#e8e0d4"; x.font = `600 40px ${FONT}`; x.textAlign = "right"; x.fillText(`${p.pct} %`, 840, 384); x.textAlign = "left";
      for (let i = 0; i < 9; i++) { x.fillStyle = p.done.includes(i + 1) ? "#ffb86b" : i + 1 === p.step ? "#7d5b36" : "#2c2925"; x.fillRect(56 + i * 88, 444, 80, 14); }
    }
    const lit = d.lamp !== "off" || d.active;
    this.tex.needsUpdate = true;
    show(this.main, this.tex, lit ? 0.95 : 0.14);
    if (this.art) show(this.side, this.art, lit ? this.artPower : 0.12); else (this.side.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
  }
}
