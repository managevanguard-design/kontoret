import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, mesh } from "../engine/geometry";
import { deskById } from "../shared/registry";
import { localFallbackFor } from "../shared/gamestart";
import type { DeskDetail, DeskView, KontoretState, LiveProgress, Task } from "../shared/types";
import type { SystemStats } from "../vite-env";

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", system-ui, sans-serif';
const CW = 1536, CH = 864;
/** Display size in metres, 16:9 like the canvas */
export const SCREEN_W = 3.4, SCREEN_H = (SCREEN_W * 9) / 16;
const FLOOR1 = ["nf_hyperdome", "nf_redline", "nf_malecon", "nf_stormwatch", "nf_grok_visuals", "nf_paused"];

type Tone = "work" | "queue" | "wait" | "ok" | "off" | "bad";
const TONE: Record<Tone, string> = { work: "#64b5ff", queue: "#ff9f0a", wait: "#f5f5f7", ok: "#32d74b", bad: "#ff453a", off: "#8e8e93" };

export interface StudioData {
  state: KontoretState | null;
  details: Record<string, DeskDetail>;
  sys: SystemStats | null;
  /** Running inside the Electron app, where the computer can be measured */
  native: boolean;
}

const title = (id: string) => deskById(id)?.title ?? id;
const clock = (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" }) : "");
const da = (n: number, d = 1) => n.toLocaleString("da-DK", { minimumFractionDigits: d, maximumFractionDigits: d });
const tasksOf = (d: StudioData, runner: Task["runner"]) => Object.values(d.details).flatMap((x) => x.tasks).filter((t) => t.runner === runner);
const OPEN = new Set(["queued", "running", "waiting_owner", "cooldown_hold", "ready_approval"]);

interface Line { text: string; tone?: Tone }
interface LiveRow { title: string; label: string; pct: number; indeterminate?: boolean; elapsed: string; quiet: string }
interface Card { kicker: string; status: string; tone: Tone; lines: Line[]; meter?: { label: string; pct: number; quota?: boolean }[]; lives?: LiveRow[] }
interface GameChip { title: string; label: string; tone: Tone; step: string; live?: LiveRow | null }

const elapsedOf = (iso: string) => { const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000)); return `${Math.floor(s / 60)}m ${s % 60}s`; };
const quietOf = (iso: string) => { const ms = Date.now() - Date.parse(iso); return ms > 120_000 ? `Stille i ${Math.max(1, Math.floor(ms / 60_000))}m` : ""; };
const liveRow = (title: string, live: LiveProgress): LiveRow => ({ title, label: live.label, pct: live.pct ?? 8, indeterminate: live.indeterminate, elapsed: elapsedOf(live.startedAt), quiet: quietOf(live.lastActivityAt) });
export interface StudioModel { claude: Card; grok: Card; pc: Card; games: GameChip[]; stamp: string }

function claudeCard(d: StudioData): Card {
  const s = d.state;
  if (!s) return { kicker: "Claude Code", status: "Ingen forbindelse", tone: "off", lines: [{ text: "Venter på Kontorets status" }] };
  const c = s.claude, desks = Object.values(s.desks);
  const running = desks.filter((x) => x.runners?.claude?.state === "working" || (x.runners?.claude?.taskId && c.runningTaskIds.includes(x.runners.claude.taskId)));
  const queuedIds = [...new Set([
    ...(s.usage.queue ?? []).filter((q) => q.runner === "claude").map((q) => q.deskId),
    ...desks.filter((x) => x.runners?.claude?.badge === "I kø").map((x) => x.id),
  ])].filter((id) => !running.some((r) => r.id === id));
  let status = "Klar", tone: Tone = "ok";
  if (!c.installed) { status = "Ikke installeret"; tone = "bad"; }
  else if (c.loggedIn === false) { status = "Logget ud"; tone = "bad"; }
  else if (c.cooldown) { status = "Pause"; tone = "queue"; }
  else if (c.runningTaskIds.length || running.length) { status = "Arbejder"; tone = "work"; }
  else if (c.loggedIn === null) { status = "Tjekker login"; tone = "queue"; }

  const cap = Math.max(1, c.maxConcurrent ?? 2), busy = Math.max(c.runningTaskIds.length, running.length);
  if (busy && tone === "work") status = "Arbejder (" + busy + "/" + cap + ")";
  const u = s.usage.claude ?? { status: "ready" as const, cooldownUntil: null, runsToday: 0, lastError: null };
  const meter: { label: string; pct: number; quota?: boolean }[] = [];
  const resetAt = (iso?: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? " · nulstiller kl. " + clock(iso) : "");
  if (u.fiveHourPct != null) meter.push({ label: "5t kvote · " + Math.round(u.fiveHourPct) + " %" + resetAt(u.fiveHourResetsAt), pct: u.fiveHourPct, quota: true });
  if (u.sevenDayPct != null) meter.push({ label: "7d kvote · " + Math.round(u.sevenDayPct) + " %" + resetAt(u.sevenDayResetsAt), pct: u.sevenDayPct, quota: true });
  const lines: Line[] = [];
  const lives: LiveRow[] = [];
  const tok = (n: number) => (n >= 1_000_000 ? (n / 1_000_000).toLocaleString("da-DK", { maximumFractionDigits: 1 }) + "M" : n >= 1000 ? Math.round(n / 1000) + "k" : String(n));
  if ((u.costTodayUsd ?? 0) > 0 || (u.tokensToday ?? 0) > 0 || (u.tokens5h ?? 0) > 0) {
    lines.push({ text: "Forbrug i dag: $" + (u.costTodayUsd ?? 0).toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " · " + tok(u.tokensToday ?? 0) + " tok (5t: " + tok(u.tokens5h ?? 0) + ")" + (u.activeModel ? " · " + u.activeModel : "") });
  } else if (u.activeModel) lines.push({ text: "Model: " + u.activeModel });
  if (u.limitStatus === "allowed_warning" || (u.fiveHourPct ?? 0) >= 85 || (u.sevenDayPct ?? 0) >= 85) {
    lines.push({ text: "Næsten opbrugt · nedskaleret til 1 kørsel ad gangen", tone: (u.fiveHourPct ?? 0) >= 85 || (u.sevenDayPct ?? 0) >= 85 ? "bad" : "queue" });
  }
  if (running.length) for (const r of running.slice(0, cap)) {
    lines.push({ text: r.title + ": " + (r.live?.label || r.runners.claude.summary || r.summary || "arbejder"), tone: "work" });
    if (r.live) lives.push(liveRow(r.title, r.live));
  }
  else lines.push({ text: status === "Pause" ? "Holder pause, arbejdet venter i køen" : "Ingen opgave kører lige nu" });
  const qn = Math.max(c.queued, queuedIds.length);
  lines.push({ text: qn ? "I kø (" + qn + "): " + (queuedIds.map(title).join(", ") || "venter på tur") : "Køen er tom", tone: qn ? "queue" : undefined });
  const slot = busy + "/" + cap;
  const reset = c.cooldown ? clock(c.resetsAt ?? s.usage.claude.cooldownUntil) : "";
  lines.push({ text: "Plads " + slot + " i brug" + (c.cooldown ? " · pause" + (reset ? " til " + reset : "") : " · ingen pause") });
  const login = !c.installed ? "ikke installeret" : c.loggedIn === false ? "logget ud" : c.loggedIn === null ? "tjekkes" : "logget ind";
  const all = tasksOf(d, "claude"), done = all.filter((t) => t.status === "done").length, open = all.filter((t) => OPEN.has(t.status)).length;
  lines.push({ text: "Login: " + login + " · " + (s.usage.claude?.runsToday ?? 0) + " kørsler i dag" });
  lines.push({ text: all.length ? "Opgaver: " + done + " færdige · " + open + " åbne" : "Åbne Claude-opgaver: " + (c.queued + c.runningTaskIds.length) });
  return { kicker: "Claude Code", status, tone, lines, meter, lives };
}

function grokCard(d: StudioData): Card {
  const s = d.state;
  if (!s) return { kicker: "Grok Bridge", status: "Ingen forbindelse", tone: "off", lines: [{ text: "Venter på Kontorets status" }] };
  const g = s.grok ?? { transport: "drive" as const, webhookConfigured: false, missing: null, connected: false, activeTasks: 0 }, desks = Object.values(s.desks);
  const status = !g.connected ? "Ikke opsat" : g.activeTasks ? "Forbundet · arbejder" : "Klar";
  const tone: Tone = !g.connected ? "bad" : g.activeTasks ? "work" : "ok";
  const lines: Line[] = [];
  lines.push({ text: g.connected ? (g.webhookConfigured ? "Forbundet via webhook" : "Forbundet via Drive") : g.missing === "secret" ? "Mangler nøgle til webhook" : "Mangler webhook-adresse" });
  const active = desks.filter((x) => x.runners?.grok && x.runners.grok.state !== "idle");
  const lives: LiveRow[] = [];
  if (active.length) for (const a of active.slice(0, 3)) {
    lines.push({ text: a.title + " · " + (a.live?.kind === "grok" ? a.live.label : a.runners.grok.badge) + (a.runners.grok.summary && a.live?.kind !== "grok" ? ": " + a.runners.grok.summary : ""), tone: a.runners.grok.state === "working" ? "work" : "queue" });
    if (a.live?.kind === "grok") lives.push(liveRow(a.title, a.live));
  }
  else lines.push({ text: g.activeTasks ? g.activeTasks + " Grok-opgave" + (g.activeTasks > 1 ? "r" : "") + " i gang" : "Ingen aktive Grok-opgaver" });
  const held = (s.usage.queue ?? []).filter((q) => q.runner === "grok");
  if (held.length) lines.push({ text: "Venter: " + [...new Set(held.map((q) => title(q.deskId)))].join(", "), tone: "queue" });
  const cap = { green: "grøn", yellow: "gul", red: "rød" }[(s.usage.grokCapacity ?? "green")] ?? (s.usage.grokCapacity ?? "green");
  lines.push({ text: "Kapacitet: " + cap + ((s.usage.grokNote ?? "") ? " · " + (s.usage.grokNote ?? "") : ""), tone: (s.usage.grokCapacity ?? "green") === "red" ? "bad" : (s.usage.grokCapacity ?? "green") === "yellow" ? "queue" : "ok" });
  const all = tasksOf(d, "grok");
  if (all.length) lines.push({ text: "Opgaver: " + all.filter((t) => t.status === "done").length + " færdige · " + all.filter((t) => OPEN.has(t.status)).length + " åbne" });
  return { kicker: "Grok Bridge", status, tone, lines, lives };
}

function pcCard(d: StudioData): Card {
  const s = d.state, sys = d.sys;
  const lines: Line[] = [];
  const meter: { label: string; pct: number }[] = [];
  if (sys) {
    meter.push({ label: "CPU " + sys.cpuPct + " %", pct: sys.cpuPct });
    meter.push({ label: "RAM " + da(sys.ramUsedGb) + " / " + da(sys.ramTotalGb, 0) + " GB (" + sys.ramPct + " %)", pct: sys.ramPct });
    if (sys.gpu) meter.push({ label: "GPU " + sys.gpu.pct + " % · " + da(sys.gpu.memUsedMb / 1024) + " / " + da(sys.gpu.memTotalMb / 1024, 0) + " GB", pct: sys.gpu.pct });
  } else lines.push({ text: d.native ? "Måler pc'ens belastning …" : "CPU, RAM og GPU vises i Kontoret-appen" });
  if (sys && !sys.gpu) lines.push({ text: "GPU: ikke tilgængelig" });
  const desks = Object.values(s?.desks ?? {});
  const shop = desks.filter((x) => x.runners?.local_pc && x.runners.local_pc.state !== "idle");
  const lives: LiveRow[] = [];
  if (shop.length) {
    for (const w of shop.slice(0, 2)) {
      const p = w.progress, r = w.runners.local_pc;
      lines.push({ text: "Værksted: " + w.title + " · " + (w.live?.kind === "workshop" ? w.live.label : r.badge), tone: r.state === "working" ? "work" : "queue" });
      if (w.live?.kind === "workshop") lives.push(liveRow(w.title, w.live));
      else if (r.summary) lines.push({ text: r.summary });
      if (p) lines.push({ text: "Trin " + p.step + " af 9 · " + p.name + " · " + p.done.length + " af 9 porte (" + p.pct + " %)" + (p.waits ? " · venter på dit ja" : "") });
    }
  } else {
    lines.push({ text: "Værksted: ledigt" + (s?.localPc.openTasks ? " · " + s.localPc.openTasks + " åbne pc-opgaver" : "") });
    const busy = desks.filter((x) => x.floor === 1 && x.progress && x.state === "working");
    for (const b of busy.slice(0, 1)) lines.push({ text: b.title + " er i gang · trin " + b.progress!.step + " af 9 · " + b.progress!.name });
  }
  const u = s?.usage?.claude, aiDown = Boolean(s && (s.claude.cooldown || (u?.fiveHourPct ?? 0) >= 85 || (u?.sevenDayPct ?? 0) >= 85 || u?.limitStatus === "allowed_warning" || s.usage.grokCapacity === "red"));
  if (aiDown && s) {
    const ready = desks.filter((x) => x.floor === 1 && x.kind === "project").flatMap((desk) => {
      const det = d.details[desk.id] ?? { jobs: [], workshop: false, tasks: [], asks: {}, grokFiles: [], game: false };
      const fb = localFallbackFor(desk, det, s);
      const step = desk.progress?.step;
      if (fb.note || fb.job || step === 7 || step === 8 || det.jobs.length || det.workshop) return [desk.title + (step ? " (Trin " + step + ")" : "")];
      return [];
    });
    lines.push({ text: ready.length ? "Kan fortsætte lokalt nu: " + ready.join(", ") : "Klar til lokale jobs uden AI", tone: "work" });
  }
  const load = sys ? Math.max(sys.cpuPct, sys.ramPct, sys.gpu?.pct ?? 0) : 0;
  const working = shop.some((w) => w.runners.local_pc.state === "working");
  const status = sys && load >= 85 ? "Høj belastning" : working || (sys && load >= 40) ? "Arbejder" : shop.length ? "Venter" : sys ? "Rolig" : "Lokal PC";
  const tone: Tone = sys && load >= 85 ? "bad" : working || (sys && load >= 40) ? "work" : shop.length ? "queue" : sys ? "ok" : "off";
  return { kicker: "Lokal PC & Værksted", status, tone, lines, meter, lives };
}

function gameChip(d: DeskView, s: KontoretState): GameChip {
  const badges = Object.values(d.runners ?? {}).map((r) => r.badge);
  let label = "Klar", tone: Tone = "ok";
  if (d.state === "working" || badges.includes("Arbejder")) { label = "Kører"; tone = "work"; }
  else if (s.approvals.some((a) => a.deskId === d.id) || badges.includes("Klar") || d.progress?.waits) { label = "Afventer godkendelse"; tone = "wait"; }
  else if (badges.some((b) => b === "I kø" || b === "Claude pause")) { label = "I kø"; tone = "queue"; }
  else if (d.badge === "Venter dig") { label = "Venter dig"; tone = "queue"; }
  else if (badges.includes("Fejlede")) { label = "Fejlede"; tone = "bad"; }
  const p = d.progress;
  return { title: d.title, label, tone, step: p ? "Trin " + p.step + "/9 · " + p.pct + " %" : d.active ? "" : "Ikke startet", live: d.live ? liveRow(d.title, d.live) : null };
}

export function studioModel(d: StudioData): StudioModel {
  const s = d.state;
  const games = s ? FLOOR1.map((id) => s.desks[id]).filter((x): x is DeskView => Boolean(x)).map((x) => gameChip(x, s)) : [];
  return { claude: claudeCard(d), grok: grokCard(d), pc: pcCard(d), games, stamp: new Date().toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) };
}

/* ---------- canvas ---------- */

function wrapLines(x: CanvasRenderingContext2D, text: string, max: number, limit: number): string[] {
  const words = text.split(" "), rows: string[] = [];
  let row = "";
  for (const word of words) {
    const next = row ? row + " " + word : word;
    if (row && x.measureText(next).width > max) { rows.push(row); row = word; } else row = next;
  }
  if (row) rows.push(row);
  if (rows.length <= limit) return rows;
  const kept = rows.slice(0, limit);
  kept[limit - 1] = fit(x, kept[limit - 1] + " " + rows.slice(limit).join(" "), max);
  return kept;
}
function fit(x: CanvasRenderingContext2D, text: string, max: number): string {
  if (x.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && x.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}
function roundRect(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number): void {
  x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
}

function drawCard(x: CanvasRenderingContext2D, c: Card, l: number, t: number, w: number, h: number): void {
  roundRect(x, l, t, w, h, 18); x.fillStyle = "#14120f"; x.fill();
  x.strokeStyle = "#2e2922"; x.lineWidth = 2; x.stroke();
  x.fillStyle = TONE[c.tone]; x.fillRect(l, t + 22, 6, 44);
  x.fillStyle = "#a89c8c"; x.font = "600 26px " + FONT; x.fillText(c.kicker.toUpperCase(), l + 30, t + 26);
  x.fillStyle = TONE[c.tone]; x.font = "700 50px " + FONT; x.fillText(fit(x, c.status, w - 60), l + 30, t + 62);
  let y = t + 138;
  for (const m of c.meter ?? []) {
    x.fillStyle = "#e8e0d4"; x.font = "600 28px " + FONT; x.fillText(fit(x, m.label, w - 60), l + 30, y);
    y += 38;
    roundRect(x, l + 30, y, w - 60, 14, 7); x.fillStyle = "#2a2621"; x.fill();
    const p = Math.max(0, Math.min(100, m.pct));
    if (p > 0) { roundRect(x, l + 30, y, Math.max(14, ((w - 60) * p) / 100), 14, 7); x.fillStyle = m.quota ? (p >= 85 ? TONE.bad : p >= 70 ? TONE.queue : TONE.ok) : p >= 85 ? TONE.bad : p >= 60 ? TONE.queue : TONE.work; x.fill(); }
    y += 34;
  }
  for (const live of c.lives ?? []) {
    if (y > t + h - 52) break;
    x.fillStyle = "#e8e0d4"; x.font = "600 22px " + FONT; x.fillText(fit(x, live.title + " · " + live.label + " · " + live.elapsed, w - 60), l + 30, y);
    y += 28;
    roundRect(x, l + 30, y, w - 60, 12, 6); x.fillStyle = "#2a2621"; x.fill();
    const p = Math.max(0, Math.min(100, live.pct));
    if (p > 0) { roundRect(x, l + 30, y, Math.max(12, ((w - 60) * p) / 100), 12, 6); x.fillStyle = TONE.work; x.fill(); }
    y += 22;
    if (live.quiet) { x.fillStyle = TONE.queue; x.font = "500 20px " + FONT; x.fillText(live.quiet, l + 30, y); y += 24; }
  }
  for (const line of c.lines) {
    if (y > t + h - 36) break;
    x.fillStyle = line.tone ? TONE[line.tone] : "#cfc4b4"; x.font = "400 26px " + FONT;
    const rows = wrapLines(x, line.text, w - 60, 2);
    for (const row of rows) { if (y > t + h - 32) break; x.fillText(row, l + 30, y); y += 34; }
    y += 8;
  }
}

export function drawStudio(canvas: HTMLCanvasElement, m: StudioModel): void {
  const x = canvas.getContext("2d")!;
  x.textBaseline = "top";
  const bg = x.createLinearGradient(0, 0, 0, CH); bg.addColorStop(0, "#0e0c0a"); bg.addColorStop(1, "#090807");
  x.fillStyle = bg; x.fillRect(0, 0, CW, CH);
  x.fillStyle = "#c8a165"; x.fillRect(48, 44, 8, 58);
  x.fillStyle = "#f1e8da"; x.font = "700 54px " + FONT; x.fillText("STUDIO STATUS", 76, 40);
  x.fillStyle = "#a89c8c"; x.font = "500 28px " + FONT; x.fillText("Night Ferry Games · hvem arbejder, og hvordan er belastningen", 78, 100);
  x.fillStyle = "#8fc98a"; x.beginPath(); x.arc(CW - 250, 70, 9, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#cfc4b4"; x.font = "500 28px " + FONT; x.fillText("Live · " + m.stamp, CW - 230, 54);
  x.fillStyle = "#2a251f"; x.fillRect(48, 150, CW - 96, 2);

  const top = 176, h = 470, gap = 24, w = (CW - 96 - gap * 2) / 3;
  drawCard(x, m.claude, 48, top, w, h);
  drawCard(x, m.grok, 48 + w + gap, top, w, h);
  drawCard(x, m.pc, 48 + (w + gap) * 2, top, w, h);

  const sy = 668;
  x.fillStyle = "#a89c8c"; x.font = "600 24px " + FONT; x.fillText("SPIL · BELASTNING", 48, sy);
  const n = Math.max(1, m.games.length), cw = (CW - 96 - 14 * (n - 1)) / n;
  m.games.forEach((g, i) => {
    const l = 48 + i * (cw + 14), t = sy + 34, ch = 146;
    roundRect(x, l, t, cw, ch, 12); x.fillStyle = "#14120f"; x.fill();
    x.fillStyle = TONE[g.tone]; roundRect(x, l, t, 6, ch, 3); x.fill();
    x.fillStyle = "#f1e8da"; x.font = "600 28px " + FONT; x.fillText(fit(x, g.title, cw - 36), l + 22, t + 14);
    x.fillStyle = TONE[g.tone]; x.font = "600 24px " + FONT; x.fillText(fit(x, g.label, cw - 36), l + 22, t + 56);
    if (g.live) {
      x.fillStyle = "#cfc4b4"; x.font = "400 18px " + FONT; x.fillText(fit(x, g.live.label + " · " + g.live.elapsed, cw - 36), l + 22, t + 88);
      roundRect(x, l + 22, t + 116, cw - 40, 10, 5); x.fillStyle = "#2a2621"; x.fill();
      const p = Math.max(0, Math.min(100, g.live.pct));
      if (p > 0) { roundRect(x, l + 22, t + 116, Math.max(10, ((cw - 40) * p) / 100), 10, 5); x.fillStyle = TONE.work; x.fill(); }
    } else {
      x.fillStyle = "#8f8578"; x.font = "400 21px " + FONT; x.fillText(fit(x, g.step, cw - 36), l + 22, t + 94);
    }
  });
  if (!m.games.length) { x.fillStyle = "#8f8578"; x.font = "400 26px " + FONT; x.fillText("Venter på spillenes status", 48, sy + 60); }
}

/* ---------- 3D screen ---------- */

export interface StudioScreen { group: THREE.Group; panel: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }

/** Large obsidian-framed display. The picture faces +z, so the caller turns it toward the room. */
export function createStudioScreen(mats: MaterialLibrary): StudioScreen {
  const group = new THREE.Group(), canvas = document.createElement("canvas");
  canvas.width = CW; canvas.height = CH;
  drawStudio(canvas, studioModel({ state: null, details: {}, sys: null, native: false }));
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const frame = box(SCREEN_W + 0.14, SCREEN_H + 0.14, 0.07, mats.obsidian); frame.position.z = 0.035; group.add(frame);
  const lip = box(SCREEN_W + 0.04, SCREEN_H + 0.04, 0.012, mats.brass); lip.position.z = 0.072; group.add(lip);
  const panel = mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.95, roughness: 0.92, metalness: 0, envMapIntensity: 0.1 }), { cast: false });
  panel.position.z = 0.08; panel.userData = { interactive: "studio-screen" }; group.add(panel);
  // Soft bounce from the screen onto the wall and floor around it
  // Below the frame, so the light never mirrors as a spot in the middle of the picture
  const bounce = new THREE.PointLight(0xffd2a0, 0.7, 3.6, 2); bounce.position.set(0, -(SCREEN_H / 2 + 0.35), 0.55); group.add(bounce);
  return { group, panel, canvas, texture };
}

/* ---------- close-up overlay ---------- */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e;
}

export class StudioOverlay {
  private root: HTMLElement; private body: HTMLElement; private stamp: HTMLElement;
  onClose: () => void = () => undefined;
  constructor(host: HTMLElement) {
    this.root = el("section", "studio-overlay hidden"); this.root.setAttribute("role", "dialog"); this.root.setAttribute("aria-label", "Studio status");
    const card = el("div", "studio-card"), head = el("header", "");
    this.stamp = el("span", "studio-stamp");
    const close = el("button", "quiet", "Luk ✕"); close.onclick = () => this.close();
    head.append(el("h2", "", "Studio status"), el("span", "sub", "Night Ferry Games"), this.stamp, close);
    this.body = el("div", "studio-grid");
    card.append(head, this.body); this.root.append(card); host.append(this.root);
    this.root.addEventListener("click", (e) => { if (e.target === this.root) this.close(); });
  }
  get open(): boolean { return !this.root.classList.contains("hidden"); }
  show(): void { this.root.classList.remove("hidden"); }
  close(): void { if (!this.open) return; this.root.classList.add("hidden"); this.onClose(); }
  update(m: StudioModel): void {
    this.stamp.textContent = "Live · " + m.stamp;
    const card = (c: Card) => {
      const b = el("article", "studio-block");
      b.append(el("div", "studio-kicker", c.kicker), el("div", "studio-status tone-" + c.tone, c.status));
      for (const mt of c.meter ?? []) {
        const wrap = el("div", "studio-meter"), bar = el("div", "studio-bar"), fill = el("i", mt.quota ? (mt.pct >= 85 ? "bad" : mt.pct >= 70 ? "mid" : "ok") : mt.pct >= 85 ? "bad" : mt.pct >= 60 ? "mid" : "");
        fill.style.width = Math.max(0, Math.min(100, mt.pct)) + "%"; bar.append(fill); wrap.append(el("span", "", mt.label), bar); b.append(wrap);
      }
      for (const live of c.lives ?? []) {
        const wrap = el("div", "studio-meter studio-live"), bar = el("div", "studio-bar"), fill = el("i", live.indeterminate ? "pulse" : "");
        fill.style.width = Math.max(0, Math.min(100, live.pct)) + "%"; bar.append(fill);
        wrap.append(el("span", "", live.title + " · " + live.label + " · " + live.elapsed), bar);
        if (live.quiet) wrap.append(el("small", "studio-quiet", live.quiet));
        b.append(wrap);
      }
      for (const l of c.lines) b.append(el("p", l.tone ? "tone-" + l.tone : "", l.text));
      return b;
    };
    const strip = el("div", "studio-games");
    for (const g of m.games) {
      const chip = el("div", "studio-game");
      chip.append(el("b", "", g.title), el("small", "", g.step), el("span", "tone-" + g.tone, g.label));
      if (g.live) { const bar = el("div", "studio-bar"), fill = el("i", g.live.indeterminate ? "pulse" : ""); fill.style.width = Math.max(0, Math.min(100, g.live.pct)) + "%"; bar.append(fill); chip.append(bar); }
      strip.append(chip);
    }
    const games = el("article", "studio-block studio-wide"); games.append(el("div", "studio-kicker", "Spil"), strip);
    this.body.replaceChildren(card(m.claude), card(m.grok), card(m.pc), games);
  }
}
