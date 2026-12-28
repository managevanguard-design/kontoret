import * as THREE from "three";
import type { DeskView } from "../shared/types";
import { isGame, neverStarted, nextStep } from "../shared/gamestart";

const FONT = '"Segoe UI", system-ui, sans-serif';
export const LAMP_COLOR = { off: "#6f675c", warm: "#ffb86b", amber_pulse: "#f59e0b", soft_white: "#ffe0b2", green: "#32e875" } as const;
const WHO = { claude: "Claude", grok: "Grok", local_pc: "Lokal PC" } as const;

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
/** Who is working at the desk right now, from the live runner views */
export function engineLine(d: DeskView): string {
  const busy = (Object.keys(WHO) as (keyof typeof WHO)[]).filter((r) => d.runners?.[r] && d.runners[r].state !== "idle").map((r) => `${WHO[r]} ${d.runners[r].state === "working" ? "arbejder" : "venter"}`);
  return busy.length ? busy.join(" · ") : d.activeTaskIds?.length ? `${d.activeTaskIds.length} opgave${d.activeTaskIds.length > 1 ? "r" : ""} i gang` : "Ingen motor arbejder lige nu";
}

/** Left screen: what the desk is doing, from the real pipeline progress. Right screen: the game's own picture. */
export class DeskScreens {
  private c: HTMLCanvasElement; private tex: THREE.CanvasTexture; private last = "";
  /** How bright the game picture shines while the desk is in use */
  artPower = 1.35;
  constructor(private main: THREE.Mesh, private side: THREE.Mesh, private art: THREE.Texture | null) { [this.c, this.tex] = canvas(); }
  setArt(t: THREE.Texture): void { this.art = t; this.last = ""; }
  draw(d: DeskView): void {
    const ready = neverStarted(d), core = isGame(d);
    const key = [d.title, d.badge, d.summary, d.lamp, d.active, d.state, d.progress?.pct, d.progress?.step, d.progress?.done.join(","), d.progress?.waits, d.progress?.note, d.progress?.paused, engineLine(d), ready, core, d.activeTaskIds?.join(","), d.progress?.stormwatch ? d.progress.stormwatch.total + ":" + d.progress.stormwatch.findings.map((f) => f.file + f.rule).join(",") : ""].join("|");
    if (key === this.last) return; this.last = key;
    const x = this.c.getContext("2d")!; x.textBaseline = "top";
    const p = d.progress, lit = d.lamp !== "off" || d.active;
    if (ready) {
      // Not started yet: the game's own art on the left, its real status on the right. No invented numbers.
      x.fillStyle = "#0c0f13"; x.fillRect(0, 0, 896, 504);
      const img = this.art?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
      if (img && img.width) {
        const s = Math.max(470 / img.width, 504 / img.height), w = img.width * s, h = img.height * s;
        x.save(); x.beginPath(); x.rect(0, 0, 470, 504); x.clip(); x.drawImage(img, (470 - w) / 2, (504 - h) / 2, w, h); x.restore();
        const fade = x.createLinearGradient(330, 0, 470, 0); fade.addColorStop(0, "rgba(12,15,19,0)"); fade.addColorStop(1, "#0c0f13"); x.fillStyle = fade; x.fillRect(330, 0, 140, 504);
      }
      const lx = img && img.width ? 500 : 56;
      x.fillStyle = "#e8e0d4"; x.font = `600 60px ${FONT}`; x.fillText(d.title, lx, 48, 880 - lx);
      x.fillStyle = "#ffb86b"; x.font = `600 40px ${FONT}`; x.fillText("Klar til produktion", lx, 136, 880 - lx);
      x.fillStyle = "#b9ae9f"; x.font = `400 32px ${FONT}`;
      wrap(x, "Spillet har ikke været i produktion endnu.", lx, 200, 880 - lx, 40, 2);
      wrap(x, "Sæt dig ved bordet og tryk Start produktion.", lx, 286, 880 - lx, 40, 2);
      if (core) { x.fillStyle = "#ffb86b"; x.font = `700 44px ${FONT}`; x.fillText("Start produktion", lx, 372, 880 - lx); }
      x.fillStyle = "#8f8578"; x.font = `400 28px ${FONT}`; x.fillText(engineLine(d), lx, 440, 880 - lx);
    } else if (core) {
      // In production: current phase and the single next step, same as the desk card's "Aktuel status"
      const n = nextStep(d);
      x.fillStyle = "#0c0f13"; x.fillRect(0, 0, 896, 504);
      x.fillStyle = "#e8e0d4"; x.font = `600 64px ${FONT}`; x.fillText(d.title, 56, 40, 784);
      x.fillStyle = "#ffb86b"; x.font = `600 38px ${FONT}`; x.fillText(n.finished ? "Klar til upload" : "I produktion", 56, 128, 784);
      x.fillStyle = "#b9ae9f"; x.font = `400 32px ${FONT}`; wrap(x, n.phase, 56, 184, 784, 40, 1);
      if (p) for (let i = 0; i < 9; i++) { x.fillStyle = p.done.includes(i + 1) ? "#ffb86b" : i + 1 === n.step ? "#7d5b36" : "#2c2925"; x.fillRect(56 + i * 88, 236, 80, 12); }
      // The orchestrator's exact next step, large enough to read from across the room
      x.fillStyle = n.blocked ? "#ff6b5a" : "#ffd9a8"; x.font = `700 46px ${FONT}`; wrap(x, n.monitor, 56, 268, 784, 52, 2);
      x.fillStyle = "#b9ae9f"; x.font = `400 28px ${FONT}`; wrap(x, n.next, 56, 372, 784, 34, 1);
      if (n.stormwatch.length) {
        const label = n.blocked ? `Stormwatch blokerer trin 9 · ${n.stormwatch.length} fejl` : `Stormwatch: ${n.stormwatch.length} fejl før trin 9`;
        x.font = `700 26px ${FONT}`; const w = x.measureText(label).width + 32;
        x.fillStyle = "#7a1f17"; x.fillRect(840 - w, 436, w, 44);
        x.fillStyle = "#ffd2cb"; x.fillText(label, 856 - w, 445);
      }
      x.fillStyle = "#8f8578"; x.font = `400 26px ${FONT}`; x.fillText(engineLine(d), 56, 444, 784);
    } else {
      x.fillStyle = "#0c0f13"; x.fillRect(0, 0, 896, 504);
      x.fillStyle = "#e8e0d4"; x.font = `600 72px ${FONT}`; x.fillText(d.title, 56, 44, 784);
      x.fillStyle = LAMP_COLOR[d.lamp]; x.beginPath(); x.arc(76, 184, 17, 0, 7); x.fill(); x.font = `600 44px ${FONT}`; x.fillText(d.badge, 112, 156, 720);
      x.fillStyle = "#b9ae9f"; x.font = `400 38px ${FONT}`; wrap(x, d.summary, 56, 226, 784, 46, 2);
      if (p) {
        x.fillStyle = "#b9ae9f"; x.font = `400 38px ${FONT}`; x.fillText(`Trin ${p.step} af 9 · ${p.name}`, 56, 330, 600);
        x.fillStyle = "#e8e0d4"; x.font = `600 38px ${FONT}`; x.textAlign = "right"; x.fillText(`${p.done.length} af 9 porte · ${p.pct} %`, 840, 330); x.textAlign = "left";
        for (let i = 0; i < 9; i++) { x.fillStyle = p.done.includes(i + 1) ? "#ffb86b" : i + 1 === p.step ? "#7d5b36" : "#2c2925"; x.fillRect(56 + i * 88, 388, 80, 14); }
        x.fillStyle = "#8f8578"; x.font = `400 30px ${FONT}`; x.fillText(p.paused ? "Sat på pause" : p.waits ? "Venter på dit ja" : engineLine(d), 56, 428, 784);
      } else {
        x.fillStyle = "#8f8578"; x.font = `400 32px ${FONT}`; x.fillText(engineLine(d), 56, 428, 784);
      }
    }
    this.tex.needsUpdate = true;
    show(this.main, this.tex, lit || ready ? 0.95 : 0.14);
    if (this.art) show(this.side, this.art, lit || ready ? this.artPower : 0.12); else (this.side.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
  }
}
