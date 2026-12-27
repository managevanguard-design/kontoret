import type { JukeboxPlayer } from "../audio/jukebox";
import { FLOORS, deskById, type Runner } from "../shared/registry";
import type { Ask, DeskDetail, DeskView, Finding, KontoretState, Lamp, Task } from "../shared/types";
import type { KontoretNative } from "../vite-env";

type Pill = Runner | "both";
const PILLS: [Pill, string][] = [["claude", "Claude"], ["grok", "Grok"], ["local_pc", "Lokal PC"], ["both", "Claude+Grok"]];
const WHO: Record<Runner, string> = { claude: "Claude", grok: "Grok", local_pc: "Lokal PC" };

// Text from Claude, Grok and files is only ever set as text, never as markup
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", ...kids: (Node | string | null | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls;
  e.append(...kids.filter((k): k is Node | string => Boolean(k))); return e;
}
function btn(label: string, run: () => unknown, cls = ""): HTMLButtonElement { const b = el("button", cls, label); b.onclick = () => void run(); return b; }
const dot = (l: Lamp) => el("i", `dot ${l}`);
const row = (...k: (Node | string | null | false)[]) => el("div", "row", ...k);
export const claudeLine = (s: KontoretState): string => {
  const c = s.claude, q = c.queued ? ` · ${c.queued} i kø` : "";
  if (!c.installed) return "Claude mangler";
  if (c.loggedIn === false) return "Claude er logget ud";
  if (c.cooldown) return `Claude pause${c.resetsAt ? ` til ${new Date(c.resetsAt).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" })}` : ""}${q}`;
  return `${c.runningTaskIds.length ? "Claude arbejder" : "Claude klar"}${q}`;
};

export interface HudHandlers { onDesk: (deskId: string) => void; onFloor: (floor: 0 | 1) => void; onAudit: () => Promise<Finding[]>; onClose: () => void }

export class Hud {
  private hint: HTMLElement; private where: HTMLElement; private lock: HTMLElement; private panel: HTMLElement;
  private kind: "desk" | "overview" | "juke" | "lift" | null = null;
  private deskId = ""; private pill: Pill = "claude"; private draft = new Map<string, string>(); private opened = new Set<string>();
  private state: KontoretState | null = null; private findings: Finding[] | null = null; private drawn = 0;

  constructor(readonly root: HTMLElement, private h: HudHandlers, private jukebox: JukeboxPlayer) {
    const api = window.kontoret;
    this.where = el("div", "where"); this.hint = el("div", "hint hidden"); this.panel = el("section", "panel hidden"); this.panel.setAttribute("role", "dialog");
    this.lock = el("div", "start", el("h1", "", "Kontoret"), row(btn("Gå ind", () => { this.lock.classList.add("hidden"); void this.jukebox.play().catch(() => undefined); this.h.onClose(); }, "main"), btn("Vælg musik", () => this.pickMusic())), el("p", "keys", "WASD gå · E brug · N næste · M overblik"));
    root.append(this.where, el("div", "crosshair"), this.hint, this.panel, this.lock);
    if (!api) this.where.title = "Kør appen for at give opgaver";
  }

  get open(): boolean { return this.kind !== null; }
  get started(): boolean { return this.lock.classList.contains("hidden"); }
  shotMode(): void { this.root.classList.add("shot-mode"); }

  setFloor(floor: number): void { this.where.replaceChildren(el("b", "", FLOORS[floor].label), this.state ? el("span", "", this.waiting() ? `${this.waiting()} venter på dig` : "Ingen venter") : ""); }
  setHint(t: string): void { if (this.hint.textContent !== t) { this.hint.textContent = t; this.hint.classList.toggle("hidden", !t); } }
  private waiting(): number { return Object.values(this.state?.desks ?? {}).filter((d) => d.state === "waiting").length; }

  update(s: KontoretState, floor: number): void {
    this.state = s; this.setFloor(floor);
    if (this.kind === "desk") void this.drawDesk(); else if (this.kind === "overview") this.drawOverview();
  }

  close(): void { if (!this.kind) return; this.kind = null; this.panel.classList.add("hidden"); this.panel.replaceChildren(); this.h.onClose(); }
  private show(kind: typeof this.kind): void { this.kind = kind; this.panel.classList.remove("hidden"); this.setHint(""); }
  private head(title: string, ...more: (Node | string | null)[]): HTMLElement { return el("header", "", el("h2", "", title), ...more.filter((m): m is Node | string => Boolean(m)), btn("Luk", () => this.close(), "quiet")); }
  /** Redraws without taking the cursor out of the text field */
  private fill(...kids: Node[]): void {
    const a = document.activeElement as HTMLTextAreaElement | null, typing = a?.tagName === "TEXTAREA" && this.panel.contains(a), at = typing ? [a!.selectionStart, a!.selectionEnd] : null, top = this.panel.scrollTop;
    this.panel.replaceChildren(...kids); this.panel.scrollTop = top;
    if (at) { const t = this.panel.querySelector("textarea"); t?.focus(); t?.setSelectionRange(at[0], at[1]); }
  }

  /* ---------- desk card ---------- */
  showDesk(deskId: string): void {
    const d = deskById(deskId); if (!d) return;
    if (d.kind !== "project") return this.showOverview();
    this.deskId = deskId; this.pill = d.defaultRunner ?? "claude"; this.opened.clear(); this.show("desk"); void this.drawDesk(true);
  }

  private async drawDesk(focus = false): Promise<void> {
    const api = window.kontoret, d = this.state?.desks[this.deskId], id = this.deskId, n = ++this.drawn;
    if (!api || !d) { const def = deskById(id)!; return this.fill(this.head(def.title), el("p", "sub", "Åbn Kontoret som app for at give opgaver.")); }
    const more = await api.deskDetail(id); if (this.kind !== "desk" || this.deskId !== id || n !== this.drawn) return;
    const input = el("textarea"); input.placeholder = "Hvad skal der ske?"; input.rows = 2; input.maxLength = 4000; input.value = this.draft.get(id) ?? "";
    input.setAttribute("aria-label", "Opgave"); input.oninput = () => this.draft.set(id, input.value);
    const error = el("p", "error");
    const send = async () => {
      const r = await api.createTask({ deskId: id, prompt: input.value, runners: this.pill === "both" ? ["claude", "grok"] : [this.pill] });
      if (r.ok) { this.draft.delete(id); input.value = ""; } else error.textContent = r.error ?? "Det gik ikke";
    };
    input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } };
    const pills = el("div", "pills", ...PILLS.map(([p, t]) => {
      const b = btn(t, () => { this.pill = p; void this.drawDesk(); }, p === this.pill ? "on" : ""); b.setAttribute("aria-pressed", String(p === this.pill));
      if (p !== "both") b.prepend(dot(d.runners[p].lamp)); return b;
    }));
    const live = more.tasks.filter((t) => !["done", "cancelled", "failed"].includes(t.status) || t.unseen), last = live.length ? null : more.tasks.find((t) => t.reply);
    const setup = (this.pill === "claude" || this.pill === "both") && this.setup();
    this.fill(this.head(d.title, el("span", `badge ${d.lamp}`, dot(d.lamp), d.badge)),
      ...live.map((t) => this.task(t, more, api)), ...(last ? [this.task(last, more, api)] : []),
      pills, ...(setup ? [setup] : []), input, error,
      row(btn(this.pill === "local_pc" ? "Åbn mappe" : "Send", send, "main"), btn("Åbn filer", () => api.openFolder(id)), more.grokFiles.length > 0 && btn("Til Claude", () => api.handoff(id))));
    if (focus) this.panel.querySelector("textarea")?.focus();
  }

  private setup(): HTMLElement | null {
    const c = this.state?.claude, api = window.kontoret; if (!c || !api || (c.installed && c.loggedIn !== false)) return null;
    return el("div", "note", c.installed ? "Claude er logget ud." : "Claude Code er ikke installeret.", row(btn(c.installed ? "Log ind" : "Hent Claude", () => api.claudeSetup(), "main"), btn("Tjek igen", () => api.claudeRecheck())));
  }

  private task(t: Task, more: DeskDetail, api: KontoretNative): HTMLElement {
    const a: Ask | undefined = more.asks[t.id], acts: (Node | false)[] = [], body: Node[] = [];
    let title = t.summary;
    if (a) {
      title = a.title; if (a.detail) body.push(el("code", "", a.detail));
      const say = (x: { yes: boolean; always?: boolean; choice?: string }) => api.answer({ taskId: t.id, askId: a.id, ...x });
      if (a.kind === "question") { acts.push(...(a.options ?? []).map((o) => btn(o, () => say({ yes: true, choice: o })))); acts.push(btn("Spring over", () => say({ yes: false }), "quiet")); }
      else acts.push(btn("Ja", () => say({ yes: true }), "main"), Boolean(a.canAlways) && btn("Ja, altid", () => say({ yes: true, always: true })), btn("Nej", () => say({ yes: false })));
    } else if (t.status === "ready_approval") { title = t.approval.title || t.summary; acts.push(btn("Godkend", () => api.decide({ taskId: t.id, decision: "approved" }), "main"), btn("Afvis", () => api.decide({ taskId: t.id, decision: "rejected" }))); }
    else if (t.createdBy !== "owner" && t.status === "waiting_owner") { body.push(el("p", "sub", t.prompt)); acts.push(btn("Start", () => api.accept(t.id), "main"), btn("Nej tak", () => api.seen(t.id))); }
    else if (t.runner === "local_pc" && t.status === "waiting_owner") acts.push(btn("Færdig", () => api.seen(t.id), "main"));
    else if (t.status === "failed") acts.push(btn("Prøv igen", () => api.reroute({ taskId: t.id, runner: t.runner }), "main"), btn("Fjern", () => api.seen(t.id)));
    else if (t.unseen) acts.push(btn("Set", () => api.seen(t.id), "main"));
    else if (["running", "queued", "cooldown_hold"].includes(t.status)) {
      if (t.status === "cooldown_hold" && t.grokEligible) acts.push(btn("Send til Grok", () => api.reroute({ taskId: t.id, runner: "grok" }), "main"));
      acts.push(btn("Stop", () => api.cancel(t.id), "quiet"));
    }
    if (t.reply && !a && t.reply !== t.summary) {
      const on = this.opened.has(t.id); if (on) body.push(el("div", "reply", t.reply));
      acts.push(btn(on ? "Skjul svar" : "Læs svar", () => { if (on) this.opened.delete(t.id); else this.opened.add(t.id); void this.drawDesk(); }, "quiet"));
    }
    return el("article", "task", el("div", "who", WHO[t.runner]), el("p", "", title), ...body, row(...acts));
  }

  /* ---------- overview, lift, music ---------- */
  showOverview(): void { this.show("overview"); this.drawOverview(); }
  private drawOverview(): void {
    const s = this.state, api = window.kontoret; if (!s || !api) return this.fill(this.head("Overblik"), el("p", "sub", "Åbn Kontoret som app for at se status."));
    const rank: Record<Lamp, number> = { soft_white: 0, amber_pulse: 1, warm: 2, off: 3 }, setup = this.setup();
    const desks = Object.values(s.desks).filter((d) => d.kind === "project").sort((a, b) => rank[a.lamp] - rank[b.lamp]);
    const item = (d: DeskView) => { const b = el("button", "desk", dot(d.lamp), el("b", "", d.title), el("span", "", d.lamp === "off" ? "Ledig" : d.summary || d.badge)); b.onclick = () => { this.close(); this.h.onDesk(d.id); }; return b; };
    this.fill(this.head("Overblik"), el("p", "sub", claudeLine(s)), ...(setup ? [setup] : []),
      ...s.approvals.map((a) => el("article", "task", el("div", "who", deskById(a.deskId)?.title ?? ""), el("p", "", a.title), row(btn("Godkend", () => api.decide({ taskId: a.taskId, decision: "approved" }), "main"), btn("Afvis", () => api.decide({ taskId: a.taskId, decision: "rejected" }))))),
      el("div", "list", ...desks.map(item)),
      ...(this.findings ? [el("div", "note", ...(this.findings.length ? this.findings.map((f) => el("p", "", f.text)) : [el("p", "", "Alt i orden.")]))] : []),
      row(btn("Kør audit", async () => { this.findings = await this.h.onAudit(); if (this.kind === "overview") this.drawOverview(); })));
  }
  setFindings(f: Finding[]): void { this.findings = f; if (this.kind === "overview") this.drawOverview(); }

  showLift(floor: number): void {
    this.show("lift");
    this.fill(this.head("Elevator"), el("div", "list", ...([1, 0] as const).map((f) => {
      const n = Object.values(this.state?.desks ?? {}).filter((d) => d.floor === f && d.state === "waiting").length, b = el("button", "desk", el("b", "num", String(f)), el("b", "", FLOORS[f].label), el("span", "", f === floor ? "Du er her" : n ? `${n} venter` : ""));
      b.disabled = f === floor; b.onclick = () => { this.close(); this.h.onFloor(f); }; return b;
    })));
  }

  showJukebox(): void {
    const j = this.jukebox; this.show("juke");
    const draw = () => { if (this.kind === "juke") this.showJukebox(); }, vol = el("input"); vol.type = "range"; vol.min = "0"; vol.max = "1"; vol.step = "0.01"; vol.value = String(j.volume); vol.setAttribute("aria-label", "Lydstyrke"); vol.oninput = () => j.setVolume(Number(vol.value));
    this.fill(this.head("Jukebox"), row(btn(j.playing ? "Pause" : "Afspil", () => { j.toggle(); setTimeout(draw, 60); }, "main"), btn("Næste", () => { j.next(); setTimeout(draw, 60); }), btn("Tilføj musik", () => this.pickMusic())), vol,
      el("div", "list", ...j.playlist.map((t, i) => { const b = el("button", `desk${i === j.index && j.playing ? " on" : ""}`, el("b", "", t.name)); b.onclick = () => { j.playAt(i); setTimeout(draw, 60); }; return b; })), ...(j.playlist.length ? [] : [el("p", "sub", "Tilføj dine egne sange. De bliver på din pc.")]));
  }

  private async pickMusic(): Promise<void> {
    const add = async (items: { name: string; url: string }[]) => { if (!items.length) return; const first = this.jukebox.playlist.length; await this.jukebox.addUrls(items); this.jukebox.playAt(first); if (this.kind === "juke") setTimeout(() => this.showJukebox(), 80); };
    if (window.kontoret) return add(await readTracks(await window.kontoret.pickAudio(), this.jukebox));
    const f = el("input"); f.type = "file"; f.accept = "audio/*"; f.multiple = true; f.onchange = () => void add([...(f.files ?? [])].map((x) => ({ name: x.name.replace(/\.[^.]+$/, ""), url: URL.createObjectURL(x) }))); f.click();
  }
}

/** Reads songs from this computer into the player */
export async function readTracks(paths: string[], j: JukeboxPlayer): Promise<{ name: string; url: string }[]> {
  const out: { name: string; url: string }[] = [];
  for (const p of paths) {
    const name = (p.split(/[\\/]/).pop() ?? "Sang").replace(/\.[^.]+$/, ""); if (j.playlist.some((t) => t.name === name)) continue;
    try { out.push({ name, url: URL.createObjectURL(new Blob([await window.kontoret!.readAudio(p)])) }); } catch { /* gone or unreadable */ }
  }
  return out;
}
