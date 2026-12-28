import type { JukeboxPlayer } from "../audio/jukebox";
import { FLOORS, deskById, type Runner } from "../shared/registry";
import { heavyForGrok, jobFor, route } from "../shared/router";
import { STEPS, type Ask, type Capacity, type DeskDetail, type DeskView, type Finding, type KontoretState, type Lamp, type LiveProgress, type Progress, type Task } from "../shared/types";
import type { KontoretNative } from "../vite-env";
import { assetUrl } from "../engine/assets";
import { currentStep, replyPrompt } from "../shared/pipelineOrchestrator";
import { engineFor, isGame, localFallbackFor, markGameStarted, neverStarted, nextStep, stepPrompt, stormwatchStatus } from "../shared/gamestart";

type Pill = Runner | "both";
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

/** Is the helper connected, and if not, what is missing? */
function link(s: KontoretState, r: Runner): [text: string, colour: "g-green" | "g-yellow" | "g-red"] {
  if (r === "local_pc") return [s.localPc.openTasks ? "I gang" : "Klar", "g-green"];
  if (r === "grok") return s.grok.connected ? [s.grok.activeTasks ? "Arbejder" : s.grok.webhookConfigured ? "Webhook sat op" : "Via Drive", "g-green"] : [s.grok.missing === "secret" ? "Mangler nøgle" : "Mangler webhook", "g-red"];
  const c = s.claude;
  if (!c.installed) return ["Ikke installeret", "g-red"];
  if (c.loggedIn === false) return ["Logget ud", "g-red"];
  if (c.loggedIn === null) return ["Tjekker", "g-yellow"];
  if (c.cooldown) return [c.resetsAt ? `Pause til ${new Date(c.resetsAt).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" })}` : "Pause", "g-yellow"];
  return [c.runningTaskIds.length ? "Arbejder" : "Klar", "g-green"];
}
function progressBar(p: Progress, compact = false): HTMLElement {
  const bar = el("div", "steps", ...STEPS.map((name, i) => { const s = el("i", p.done.includes(i + 1) ? "done" : i + 1 === p.step ? "now" : ""); s.title = `${i + 1}. ${name}`; return s; }));
  bar.setAttribute("role", "progressbar"); bar.setAttribute("aria-valuenow", String(p.pct)); bar.setAttribute("aria-label", "Spillets fremdrift");
  return el("div", "progress", compact ? bar : el("div", "between", el("span", "", `Trin ${p.step} af 9 · ${p.name}`), el("b", "", `${p.pct} %`)), compact ? null : bar, (p.waits || p.note) && el("p", "sub", p.waits ? "Venter på dit ja" : p.note));
}
function elapsedLabel(startedAt: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}
function liveBar(live: LiveProgress): HTMLElement {
  const pct = Math.max(0, Math.min(100, live.pct ?? 8)), fill = el("i", live.indeterminate ? "pulse" : "");
  fill.style.width = pct + "%";
  const track = el("div", "livebar", fill); track.setAttribute("role", "progressbar"); track.setAttribute("aria-valuenow", String(live.pct ?? 0)); track.setAttribute("aria-label", live.label);
  const quietMs = Date.now() - Date.parse(live.lastActivityAt), quiet = quietMs > 120_000 ? el("span", "quiet", `Stille i ${Math.max(1, Math.floor(quietMs / 60_000))}m`) : null;
  return el("div", "live", el("div", "between", el("span", "", live.label), el("b", "", elapsedLabel(live.startedAt))), track, quiet);
}

export interface HudHandlers { onDesk: (deskId: string) => void; onFloor: (floor: 0 | 1) => void; onAudit: () => Promise<Finding[]>; onClose: () => void }

export class Hud {
  private hint: HTMLElement; private where: HTMLElement; private lock: HTMLElement; private panel: HTMLElement;
  private kind: "desk" | "overview" | "juke" | "lift" | "board" | null = null;
  private shotAt = 0; private statusOpen = false; private coreNote = "";
  private deskId = ""; private pill: Pill = "claude"; private chosen = false; private urgent = false; private asking: string | null = null; private tab: "desks" | "queue" = "desks"; private draft = new Map<string, string>(); private opened = new Set<string>();
  private state: KontoretState | null = null; private findings: Finding[] | null = null; private drawn = 0; private down = false; private floor = 0; private liveTick = 0;

  constructor(readonly root: HTMLElement, private h: HudHandlers, private jukebox: JukeboxPlayer) {
    const api = window.kontoret;
    this.where = el("div", "where"); this.hint = el("div", "hint hidden"); this.panel = el("section", "panel hidden"); this.panel.setAttribute("role", "dialog");
    this.lock = el("div", "start", el("h1", "", "Kontoret"), row(btn("Gå ind", () => { this.lock.classList.add("hidden"); void this.jukebox.play().catch(() => undefined); this.h.onClose(); }, "main"), btn("Vælg musik", () => this.pickMusic())), el("p", "keys", `WASD gå · E brug · N næste · M overblik · v${__VERSION__}`));
    root.append(this.where, el("div", "crosshair"), this.hint, this.panel, this.lock);
    // A redraw between press and release would swallow the click
    this.panel.addEventListener("pointerdown", () => { this.down = true; });
    for (const e of ["pointerup", "pointercancel"]) window.addEventListener(e, () => { if (!this.down) return; this.down = false; setTimeout(() => { if (this.state) this.update(this.state, this.floor); }, 0); });
    if (!api) this.where.title = "Kør appen for at give opgaver";
  }

  get open(): boolean { return this.kind !== null; }
  get started(): boolean { return this.lock.classList.contains("hidden"); }
  shotMode(): void { this.root.classList.add("shot-mode"); }

  setFloor(floor: number): void { this.where.replaceChildren(el("b", "", FLOORS[floor].label), this.state ? el("span", "", this.waiting() ? `${this.waiting()} venter på dig` : "Ingen venter") : ""); }
  setHint(t: string): void { if (this.hint.textContent !== t) { this.hint.textContent = t; this.hint.classList.toggle("hidden", !t); } }
  private waiting(): number { return Object.values(this.state?.desks ?? {}).filter((d) => d.state === "waiting").length; }

  update(s: KontoretState, floor: number): void {
    this.state = s; this.floor = floor; this.setFloor(floor);
    if (this.down) return;
    if (this.kind === "desk") void this.drawDesk(); else if (this.kind === "overview") this.drawOverview(); else if (this.kind === "board") this.drawBoard();
  }

  close(): void { if (!this.kind) return; this.kind = null; this.panel.classList.add("hidden"); this.panel.replaceChildren(); if (this.liveTick) { clearInterval(this.liveTick); this.liveTick = 0; } this.h.onClose(); }
  private show(kind: typeof this.kind): void { this.kind = kind; this.panel.classList.remove("hidden"); this.setHint(""); }
  private head(title: string, ...more: (Node | string | null)[]): HTMLElement { return el("header", "", el("h2", "", title), ...more.filter((m): m is Node | string => Boolean(m)), btn("Luk", () => this.close(), "quiet")); }
  private deskHead(d: DeskView): HTMLElement {
    const n = isGame(d) ? nextStep(d) : null;
    return this.head(d.title, n ? el("span", "steppill", `Trin ${n.step} af 9 · ${n.name}`) : null, dot(d.lamp));
  }
  /** Redraws without taking the cursor out of the text field */
  private fill(...kids: Node[]): void {
    const a = document.activeElement as HTMLTextAreaElement | null, typing = a?.tagName === "TEXTAREA" && this.panel.contains(a), nth = typing ? [...this.panel.querySelectorAll("textarea")].indexOf(a!) : 0, at = typing ? [a!.selectionStart, a!.selectionEnd] : null, top = this.panel.scrollTop;
    this.panel.replaceChildren(...kids); this.panel.scrollTop = top;
    if (at) { const t = this.panel.querySelectorAll("textarea")[nth]; t?.focus(); t?.setSelectionRange(at[0], at[1]); }
  }

  /* ---------- desk card ---------- */
  showDesk(deskId: string): void {
    const d = deskById(deskId); if (!d) return;
    if (d.kind !== "project") return this.showOverview();
    this.deskId = deskId; this.statusOpen = false; this.coreNote = ""; this.chosen = this.urgent = false; this.asking = null; this.pill = route(this.draft.get(deskId) ?? "", d.defaultRunner ?? "claude", this.state?.usage?.grokCapacity ?? "green").runner; this.opened.clear(); this.show("desk"); this.armLive(); void this.drawDesk(true);
  }
  private armLive(): void {
    if (this.liveTick) return;
    this.liveTick = window.setInterval(() => { if (this.kind === "desk" && !this.down && this.state?.desks[this.deskId]?.live) void this.drawDesk(); }, 1000);
  }

  private async drawDesk(focus = false): Promise<void> {
    const api = window.kontoret, d = this.state?.desks[this.deskId], id = this.deskId, n = ++this.drawn;
    if (!api || !d) { const def = deskById(id)!; return this.fill(this.head(def.title), el("p", "sub", "Åbn Kontoret som app for at give opgaver.")); }
    const more = await api.deskDetail(id); if (this.kind !== "desk" || this.deskId !== id || n !== this.drawn) return;
    if (isGame(d)) return this.drawCore(d, more, api, id);
    const input = el("textarea"); input.placeholder = "Hvad skal der ske?"; input.rows = 2; input.maxLength = 4000; input.value = this.draft.get(id) ?? "";
    const grok = this.state!.usage.grokCapacity, cool = this.state!.claude.cooldown, home = d.defaultRunner ?? "claude";
    const why = el("p", "sub why");
    const pick = (p: Pill) => () => { this.pill = p; this.chosen = true; void this.drawDesk(); };
    const pills = el("div", "engines", ...(["local_pc", "claude", "grok"] as const).map((p) => { const [t, c] = link(this.state!, p), b = btn("", pick(p)); b.append(el("b", "", el("i", `dot ${c}`), WHO[p]), el("small", "", t)); b.dataset.p = p; return b; }));
    const both = btn("Claude+Grok sammen", pick("both"), "both"); both.dataset.p = "both"; pills.append(both);
    // The free or cheapest helper is chosen while you write, until you choose yourself
    const suggest = () => {
      const r = route(input.value, home, grok); if (!this.chosen) this.pill = r.runner;
      for (const b of pills.children as HTMLCollectionOf<HTMLElement>) { b.classList.toggle("on", b.dataset.p === this.pill); b.setAttribute("aria-pressed", String(b.dataset.p === this.pill)); }
      why.textContent = !this.chosen && r.why ? r.why : (this.pill === "claude" || this.pill === "both") && cool ? "I kø, til Claude er tilbage" : "";
      sendB.textContent = this.pill === "local_pc" ? more.jobs.find((j) => j.id === jobFor(input.value, more.jobs))?.label ?? "Lav selv" : this.pill === "claude" && cool ? "Sæt i kø" : "Send";
    };
    input.setAttribute("aria-label", "Opgave"); input.oninput = () => { this.draft.set(id, input.value); const was = this.pill; suggest(); if (was !== this.pill && (was === "local_pc" || this.pill === "local_pc")) void this.drawDesk(); };
    const error = el("p", "error");
    const send = async (how: { hold?: boolean; job?: string; sure?: boolean; as?: Pill } = {}) => {
      const to = how.as ?? this.pill, job = how.job ?? (to === "local_pc" ? jobFor(input.value, more.jobs) : undefined), usesGrok = to === "grok" || to === "both";
      if (usesGrok && grok === "red" && !how.sure && !how.hold && input.value.trim() && heavyForGrok(input.value)) { this.asking = id; return void this.drawDesk(); }
      const r = await api.createTask({ deskId: id, prompt: input.value, runners: job ? ["local_pc"] : to === "both" ? ["claude", "grok"] : [to], urgent: this.urgent, hold: how.hold, job });
      if (r.ok) { this.draft.delete(id); input.value = ""; this.chosen = this.urgent = false; this.asking = null; void this.drawDesk(); } else error.textContent = r.error ?? "Det gik ikke";
    };
    const sendB = btn("Send", () => send(), "main");
    input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } };
    suggest();
    const red = this.asking === id ? el("div", "note", "Grok er på rød.", row(btn("Sæt i kø", () => send({ hold: true }), "main"), btn("Send til Claude", () => send({ as: "claude" })), btn("Kør alligevel", () => send({ sure: true }), "quiet"))) : null;
    // Ready-made starts. Those for Claude and Grok fill in the text, so nothing is sent before you press Send.
    const write = (p: Pill, t: string) => () => { this.draft.set(id, t); this.pill = p; this.chosen = true; void this.drawDesk(true); }, p = d.progress;
    const quick = el("div", "quick", more.game && btn("Spil", () => api.play(id)),
      p && btn("Næste trin", write("claude", "Fortsæt " + d.project + " med trin " + p.step + ": " + p.name + ". Læs START_HER.md og MASTER_PIPELINE.md først. Stop ved porten, og sig, hvad jeg skal se.")),
      ...more.jobs.map((j) => btn(j.label, () => send({ job: j.id }))));
    const rush = el("input"); rush.type = "checkbox"; rush.checked = this.urgent; rush.onchange = () => { this.urgent = rush.checked; };
    const hurry = this.pill === "claude" && cool ? el("label", "check", rush, "Haster") : null;
    const live = more.tasks.filter((t) => !["done", "cancelled", "failed"].includes(t.status) || t.unseen), last = live.length ? null : more.tasks.find((t) => t.reply);
    const setup = [this.pill === "claude" || this.pill === "both" ? this.setup() : null, this.pill === "grok" || this.pill === "both" ? this.grokSetup() : null].filter((x): x is HTMLElement => x !== null);
    this.fill(this.head(d.title, el("span", `badge ${d.lamp}`, dot(d.lamp), d.badge)),
      ...(p ? [progressBar(p)] : d.active ? [el("p", "sub", "Spilmappen er ikke på pc'en endnu.")] : []),
      ...(d.live ? [liveBar(d.live)] : []),
      ...live.map((t) => this.task(t, more, api)), ...(last ? [this.task(last, more, api)] : []),
      pills, ...setup, quick, input, why, error, ...(red ? [red] : []), ...(hurry ? [hurry] : []),
      row(sendB, more.grokFiles.length > 0 && btn("Til Claude", () => api.handoff(id))));
    if (focus) { const t = this.panel.querySelector("textarea"); t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); }
  }

  private setup(): HTMLElement | null {
    const c = this.state?.claude, api = window.kontoret; if (!c || !api || (c.installed && c.loggedIn !== false)) return null;
    return el("div", "note", c.installed ? "Claude er logget ud på denne pc. Tryk Log ind, og godkend i browseren. Beder vinduet om en kode, så sæt den ind der. Opgaven fortsætter selv bagefter." : "Claude Code er ikke installeret.", row(btn(c.installed ? "Log ind" : "Hent Claude", () => api.claudeSetup(), "main"), btn("Tjek igen", () => api.claudeRecheck())));
  }

  private grokSetup(): HTMLElement | null {
    const api = window.kontoret; if (!api || !this.state || this.state.grok.connected) return null;
    return el("div", "note", this.state.grok.missing === "secret" ? "Grok mangler sin nøgle. Adressen er udfyldt, men miljøvariablen ROUTINE_WEBHOOK_SECRET er ikke sat på pc'en. Sæt den, og tryk Tjek igen. Til da bliver opgaver lagt i en mappe." : "Grok er ikke koblet til. Opgaver bliver lagt i en mappe, til du har udfyldt grokWebhookUrl i kontoret.config.json.", row(btn("Åbn indstillinger", () => api.openConfig(), "main"), btn("Tjek igen", () => api.reloadConfig())));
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
    else if (t.runner === "local_pc" && !t.job && t.status === "waiting_owner") acts.push(btn("Færdig", () => api.seen(t.id), "main"));
    else if (t.status === "failed") acts.push(t.job ? btn("Ret med Claude", () => api.createTask({ deskId: t.deskId, prompt: `Ret det, der fejler:\n${(t.reply ?? "").slice(-1500)}`, runners: ["claude"] }).then(() => api.seen(t.id)), "main") : btn("Prøv igen", () => api.reroute({ taskId: t.id, runner: t.runner }), "main"), btn("Fjern", () => api.seen(t.id)));
    else if (t.unseen) acts.push(btn("Set", () => api.seen(t.id), "main"));
    else if (["running", "queued", "cooldown_hold"].includes(t.status)) {
      if (t.status === "cooldown_hold" && t.urgent && this.state?.usage.grokCapacity === "green") acts.push(btn("Send til Grok", () => api.reroute({ taskId: t.id, runner: "grok" }), "main"));
      acts.push(btn("Stop", () => api.cancel(t.id), "quiet"));
    }
    if (t.reply && !a && t.reply !== t.summary) {
      const on = this.opened.has(t.id); if (on) body.push(el("div", "reply", t.reply));
      acts.push(btn(on ? "Skjul svar" : "Læs svar", () => { if (on) this.opened.delete(t.id); else this.opened.add(t.id); void this.drawDesk(); }, "quiet"));
    }
    return el("article", "task", el("div", "who", WHO[t.runner]), el("p", "", title), ...body, row(...acts));
  }


  /* ---------- game desk: one-button core loop (Floor 1) ----------
     Never in production  -> one button "Start produktion": creates the game folder and queues step 1 by itself.
     In production        -> one button "Aktuel status": shows the single next step and one action to run it.
     Everything else (custom messages, helper choice) stays collapsed under "Avanceret". */
  private helper(d: DeskView): Runner { return d.defaultRunner === "grok" ? "grok" : "claude"; }

  private drawCore(d: DeskView, more: DeskDetail, api: KontoretNative, id: string): void {
    const fresh = neverStarted(d), error = el("p", "error");
    const card = el("div", "note coreloop");
    if (d.progress) card.append(progressBar(d.progress, true));
    if (fresh) {
      card.append(el("p", "sub", "Klar til produktion. Ét tryk sætter mappen op og starter første trin."));
      const start = btn("Start produktion", async () => {
        if (this.coreNote === "busy") return;
        this.coreNote = "busy"; start.disabled = true;
        // createTask runs the existing create()/workspace flow: the game folder is made if it is missing
        const r = await api.createTask({ deskId: id, prompt: stepPrompt(d.project, nextStep(d), true), runners: [engineFor(nextStep(d).run, d)], pipeline: true });
        if (r.ok) markGameStarted(id);
        this.coreNote = r.ok ? `Produktionen er startet. ${this.sent(engineFor(nextStep(d).run, d))}` : "";
        this.statusOpen = false;
        if (!r.ok) { this.coreNote = ""; start.disabled = false; error.textContent = r.error ?? "Det gik ikke. Prøv igen."; return; }
        void this.drawDesk();
      }, "main core");
      card.append(start);
    } else {
      const n = nextStep(d);
      if (d.live) card.append(liveBar(d.live));
      else card.append(el("p", "sub", n.finished ? "Klar til upload" : n.phase));
      if (this.coreNote && this.coreNote !== "busy") card.append(el("p", "sub coreok", this.coreNote));
      if (!this.statusOpen) card.append(btn("Aktuel status", () => { this.statusOpen = true; this.coreNote = ""; void this.drawDesk(); }, "main core"));
      else card.append(this.nextStepBox(d, more, api, id, error));
    }
    card.append(error);
    // The helper for this step may be missing: say so here, not after the click
    const need = engineFor(nextStep(d).run, d), missing = need === "grok" ? this.grokSetup() : this.setup();
    if (missing) card.append(missing);
    this.fill(this.deskHead(d), card, this.advanced(d, more, api, id));
  }

  /** What really happened to a task that was just sent */
  private sent(r: Runner): string {
    const s = this.state;
    if (r === "claude" && s && (!s.claude.installed || s.claude.loggedIn === false)) return "Trinnet venter, til Claude er klar.";
    if (r === "local_pc") return "Kører lokalt (uden AI).";
    if (r === "claude" && s?.claude.cooldown) return "Trinnet ligger i kø, til Claude er tilbage.";
    if (r === "grok" && s?.usage.grokCapacity === "red") return "Trinnet ligger i kø, for Grok er på rød.";
    if (r === "grok" && s && !s.grok.connected) return "Trinnet er lagt i mappen til Grok.";
    return "Trinnet er sat i gang.";
  }

  /** After "Aktuel status": only the single next step, with one action to run it */
  private nextStepBox(d: DeskView, more: DeskDetail, api: KontoretNative, id: string, error: HTMLElement): HTMLElement {
    const box = el("div", "nextstep"), n = nextStep(d);
    // Something that needs the owner comes first: it is the single next step
    const ask = more.tasks.find((t) => more.asks[t.id]);
    const approval = more.tasks.find((t) => t.status === "ready_approval");
    const offer = more.tasks.find((t) => t.createdBy !== "owner" && t.status === "waiting_owner");
    const failed = more.tasks[0]?.status === "failed" ? more.tasks[0] : undefined, answer = more.tasks.find((t) => t.unseen && t.status === "done"); // an old failure is history
    if (ask) {
      const a = more.asks[ask.id];
      box.append(el("p", "sub", "Næste skridt"), el("p", "", a.title));
      if (a.detail) box.append(el("code", "", a.detail));
      const say = (x: { yes: boolean; always?: boolean; choice?: string }) => api.answer({ taskId: ask.id, askId: a.id, ...x }).then(() => void this.drawDesk());
      if (a.kind === "question") box.append(row(...(a.options ?? []).map((o, i) => btn(o, () => say({ yes: true, choice: o }), i === 0 ? "main core" : ""))));
      else box.append(row(btn("Ja, fortsæt", () => say({ yes: true }), "main core"), ...(a.kind === "permission" && a.canAlways ? [btn("Tillad altid", () => say({ yes: true, always: true }), "quiet")] : []), btn("Nej", () => say({ yes: false }), "quiet")));
      return box;
    }
    if (approval) {
      box.append(el("p", "sub", "Næste skridt"), el("p", "", approval.approval.title || approval.summary));
      box.append(row(btn("Godkend og fortsæt", () => api.decide({ taskId: approval.id, decision: "approved" }).then(() => void this.drawDesk()), "main core"), btn("Afvis", () => api.decide({ taskId: approval.id, decision: "rejected" }).then(() => void this.drawDesk()), "quiet")));
      return box;
    }
    if (offer) {
      box.append(el("p", "sub", "Næste skridt"), el("p", "", offer.summary || offer.prompt));
      box.append(btn("Start", () => api.accept(offer.id).then(() => void this.drawDesk()), "main core"));
      return box;
    }
    // Waiting for an answer that is no longer there (left over from an earlier version or a lost question): the desk would say "working" forever
    const stuck = more.tasks.find((t) => t.status === "waiting_owner" && t.createdBy === "owner" && !(t.runner === "local_pc" && !t.job) && !more.asks[t.id]);
    if (stuck) {
      box.append(el("p", "sub", "Næste skridt"), el("p", "", "Trinnet venter på et svar, som ikke længere kan gives. Stop det, så kan næste skridt startes igen."));
      box.append(btn("Stop og prøv igen", async () => {
        const r = await api.cancel(stuck.id);
        if (!r.ok) { error.textContent = "Det gik ikke. Prøv igen."; return; }
        this.coreNote = ""; void this.drawDesk();
      }, "main core"));
      return box;
    }
    if (answer) box.append(this.task(answer, more, api)); // what the helper wants you to see
    box.append(el("p", "sub", "Næste skridt"), el("p", "", n.kind === "wait" && engineFor(n.run, d) === "claude" && this.setup() ? `Trin ${n.step} (${n.name}) venter på, at Claude er klar. Så fortsætter det selv.` : n.next));
    const told = (r: { ok: boolean; error?: string }, ok: string) => { if (r.ok) { this.coreNote = ok; this.statusOpen = false; void this.drawDesk(); } else error.textContent = r.error ?? "Det gik ikke. Prøv igen."; };
    // The step on the table: with approve that is the built one, whose question the owner answers here
    const at = currentStep(d.progress), last = more.tasks.find((t) => t.runner !== "local_pc" && t.status === "done" && t.reply);
    if (n.kind === "approve" && last?.needs) box.append(el("p", "", last.needs));
    if (n.kind === "approve" && last && last !== answer) box.append(this.task(last, more, api));
    if (more.workshop && (at === 1 || at === 8 || at === 9) && n.kind !== "wait") {
      const w = btn(at === 1 ? "Åbn Idélab" : "Åbn værkstedet", async () => { w.disabled = true; w.textContent = "Åbner …"; const r = await api.openWorkshop(id); w.disabled = false; w.textContent = at === 1 ? "Åbn Idélab" : "Åbn værkstedet"; if (!r.ok) error.textContent = r.error ?? "Værkstedet kunne ikke åbnes."; });
      box.append(w);
    }
    // Grok cannot always say that it is done, or be reached at all
    const grok = more.tasks.find((t) => t.runner === "grok" && ["queued", "running"].includes(t.status));
    if (n.kind === "wait" && grok) {
      box.append(row(btn("Kopiér beskeden til Grok", () => api.grokCopy(grok.id).then((r) => { if (r.ok) error.textContent = "Kopieret. Sæt den ind hos Grok."; })), btn("Grok har leveret", () => api.grokDone(grok.id).then(() => void this.drawDesk()), "quiet")));
    }
    if (n.kind === "approve" && more.game) box.append(btn("Spil det først", () => api.play(id)));
    if (n.stormwatch.length && n.blocked) {
      box.append(el("p", "error", "Stormwatch-kontrollen blokerer trin 9 (Indsendelse):"));
      box.append(el("ul", "stormwatch", ...stormwatchStatus(n).map((t) => el("li", "sub", t))));
    }
    if (failed && !n.finished && n.kind !== "wait" && n.kind !== "approve" && n.kind !== "missing") {
      box.append(el("p", "sub", "Sidste forsøg gik ikke igennem."));
      box.append(btn("Prøv igen", async () => {
        // The step is written anew, so a retry gets the right folder and all the gates. The failed one is put away.
        const r = failed.runner === "local_pc" ? await api.reroute({ taskId: failed.id, runner: "local_pc" }) : await api.createTask({ deskId: id, prompt: stepPrompt(d.project, n), runners: [engineFor(n.run, d)], pipeline: true });
        if (!r.ok) { error.textContent = ("error" in r && typeof r.error === "string" && r.error) || "Det gik ikke. Prøv igen."; return; }
        if (failed.runner !== "local_pc") await api.seen(failed.id);
        this.coreNote = this.sent(engineFor(n.run, d)); this.statusOpen = false; void this.drawDesk();
      }, "main core"));
      return box;
    }
    if (n.kind === "approve") {
      const key = id + ":svar", input = el("textarea"); input.placeholder = "Svar, eller skriv, hvad der skal ændres"; input.rows = 2; input.maxLength = 4000; input.value = this.draft.get(key) ?? "";
      input.setAttribute("aria-label", "Svar på trinnet"); input.oninput = () => this.draft.set(key, input.value);
      box.append(input, btn("Send svar", async () => {
        if (!input.value.trim()) { error.textContent = "Skriv et svar først."; return; }
        const who: Runner = engineFor(at, d) === "grok" ? "grok" : "claude", r = await api.createTask({ deskId: id, prompt: replyPrompt(d.project, at, input.value), runners: [who] });
        if (r.ok) this.draft.delete(key);
        told(r, "Svaret er sendt. " + this.sent(who));
      }));
    }
    if (n.kind === "approve" && at === 9) box.append(btn("Jeg har sendt spillet ind", () => api.submitted(id).then((r) => told(r, "Noteret.")), "main core"));
    else if (n.action) {
      const go = btn(n.action, async () => {
        go.disabled = true;
        const r = await api.createTask({ deskId: id, prompt: stepPrompt(d.project, n), runners: [engineFor(n.run, d)], pipeline: true });
        if (r.ok) { this.coreNote = this.sent(engineFor(n.run, d)); this.statusOpen = false; } else error.textContent = r.error ?? "Det gik ikke. Prøv igen.";
        void this.drawDesk();
      }, "main core");
      box.append(go);
    }
    const fb = localFallbackFor(d, more, this.state);
    if (fb.note) box.append(el("p", "sub", fb.note));
    if (fb.job) {
      box.append(btn("Fortsæt lokalt · " + fb.job.label, async () => {
        const r = await api.createTask({ deskId: id, prompt: fb.job!.label, runners: ["local_pc"], job: fb.job!.id });
        told(r, "Kører lokalt (uden AI).");
      }, n.action ? "" : "main core"));
    }
    return box;
  }

  /** Custom messages and helper choice, collapsed so the default card stays the one-button loop */
  private advanced(d: DeskView, more: DeskDetail, api: KontoretNative, id: string): HTMLElement {
    const det = el("details", "advanced"), sum = el("summary", "", "Detaljer");
    det.append(sum); det.open = this.opened.has("advanced:" + id);
    det.ontoggle = () => { if (det.open === this.opened.has("advanced:" + id)) return; if (det.open) this.opened.add("advanced:" + id); else this.opened.delete("advanced:" + id); void this.drawDesk(); };
    if (!det.open) return det;
    const n = nextStep(d);
    if (n.stormwatch.length && !n.blocked) det.append(el("p", "sub", `Stormwatch har fundet ${n.stormwatch.length} fejl før trin 9:`), el("ul", "stormwatch", ...stormwatchStatus(n).map((t) => el("li", "sub", t))));
    else if (d.progress?.stormwatch?.clean && d.progress.stormwatch.scannedFiles) det.append(el("p", "sub", "Stormwatch-kontrollen af spillets filer er grøn."));
    const input = el("textarea"); input.placeholder = "Skriv en besked til " + d.title; input.rows = 2; input.maxLength = 4000; input.value = this.draft.get(id) ?? "";
    input.setAttribute("aria-label", "Besked"); input.oninput = () => this.draft.set(id, input.value);
    const who = el("select"); who.setAttribute("aria-label", "Hvem skal gøre det");
    for (const r of ["claude", "grok", "local_pc"] as const) { const o = el("option", "", WHO[r]); o.value = r; o.selected = r === this.helper(d); who.append(o); }
    const err = el("p", "error");
    const send = async () => {
      if (!input.value.trim()) { err.textContent = "Skriv en besked først."; return; }
      const r = await api.createTask({ deskId: id, prompt: input.value, runners: [who.value as Runner] });
      if (r.ok) { this.draft.delete(id); void this.drawDesk(); } else err.textContent = r.error ?? "Det gik ikke";
    };
    const live = more.tasks.filter((t) => !["done", "cancelled", "failed"].includes(t.status) || t.unseen);
    det.append(...live.map((t) => this.task(t, more, api)), input, who, err, row(btn("Send", send)));
    return det;
  }

  /* ---------- rolling board ---------- */
  showBoard(deskId: string): void {
    this.deskId = deskId; this.shotAt = 0; this.show("board"); this.drawBoard();
  }
  private shots(deskId: string): { src: string; caption: string }[] {
    const short = deskId.replace(/^nf_/, "");
    const out = [
      { src: assetUrl("boards/moodboard_" + deskId + ".webp"), caption: "Moodboard" },
      { src: assetUrl("boards/board_" + deskId + ".webp"), caption: "Konceptboard" },
      { src: assetUrl("posters/poster_" + deskId + ".webp"), caption: "Plakat" },
    ];
    const screen = __SCREENS__.find((f) => f.toLowerCase().startsWith("screen_" + short));
    if (screen) out.push({ src: assetUrl("screens/" + screen), caption: "Skærmbillede" });
    return out;
  }
  private drawBoard(): void {
    const id = this.deskId, def = deskById(id), d = this.state?.desks[id];
    const shots = this.shots(id), i = ((this.shotAt % shots.length) + shots.length) % shots.length, cur = shots[i];
    const img = el("img", "boardshot"); img.src = cur.src; img.alt = cur.caption;
    const prev = btn("Forrige", () => { this.shotAt = i - 1; this.drawBoard(); });
    const next = btn("Næste", () => { this.shotAt = i + 1; this.drawBoard(); });
    const p = d?.progress;
    const status = !d ? el("p", "sub", "") : neverStarted(d) ? el("p", "sub", "Klar til produktion. Start fra bordet med \"Start produktion\".")
      : isGame(d) ? el("div", "progress", el("p", "", nextStep(d).phase), el("p", "sub", nextStep(d).next))
      : p ? progressBar(p) : el("p", "sub", "Ingen fremdrift endnu.");
    this.fill(this.head((def?.title ?? "Board") + " · board"), status, img, el("p", "sub", cur.caption + " · " + (i + 1) + " af " + shots.length), el("div", "row", prev, next));
  }

  /* ---------- overview, lift, music ---------- */
  showOverview(): void { this.show("overview"); this.drawOverview(); }
  private drawOverview(): void {
    const s = this.state, api = window.kontoret; if (!s || !api) return this.fill(this.head("Overblik"), el("p", "sub", "Åbn Kontoret som app for at se status."));
    const rank: Record<Lamp, number> = { green: 0, soft_white: 0, amber_pulse: 1, warm: 2, off: 3 }, setup = this.setup();
    const desks = Object.values(s.desks).filter((d) => d.kind === "project").sort((a, b) => rank[a.lamp] - rank[b.lamp]);
    const item = (d: DeskView) => { const b = el("button", "desk", dot(d.lamp), el("b", "", d.title), el("span", "", d.lamp !== "off" ? d.summary || d.badge : d.progress ? `Trin ${d.progress.step} · ${d.progress.pct} %` : "Ledig")); b.onclick = () => { this.close(); this.h.onDesk(d.id); }; return b; };
    const g = s.usage.grokCapacity, NEXT: Record<Capacity, Capacity> = { green: "yellow", yellow: "red", red: "green" }, NAME = { green: "Grøn", yellow: "Gul", red: "Rød" };
    const light = btn(`Grok: ${NAME[g]}`, () => api.setGrok(NEXT[g]), "chip"); light.prepend(el("i", `dot g-${g}`)); light.title = "Klik for at skifte";
    const chip = (t: string, l: Lamp) => el("span", "chip", dot(l), t);
    const chips = el("div", "chips", chip(s.localPc.openTasks ? "Lokal: I gang" : "Lokal: Klar", "warm"), chip(claudeLine(s).replace("Claude ", "Claude: ").split(" · ")[0].replace(/: (.)/, (_m, c: string) => `: ${c.toUpperCase()}`), s.claude.cooldown || !s.claude.installed || s.claude.loggedIn === false ? "amber_pulse" : "warm"), light);
    const q = s.usage.queue, tabs = el("div", "pills two", ...([["desks", "Borde"], ["queue", q.length ? `Kø (${q.length})` : "Kø"]] as const).map(([k, t]) => btn(t, () => { this.tab = k; this.drawOverview(); }, this.tab === k ? "on" : "")));
    if (this.tab === "queue") return this.fill(this.head("Overblik"), chips, tabs, ...(q.length ? q.map((t) => el("article", "task", el("div", "who", `${deskById(t.deskId)?.title ?? ""} · ${WHO[t.runner]}`), el("p", "", t.prompt), el("p", "sub", t.reason),
      row(btn("Kør nu", () => api.runNow(t.taskId), "main"), btn(t.runner === "claude" ? "Skift til Grok" : "Skift til Claude", () => api.reroute({ taskId: t.taskId, runner: t.runner === "claude" ? "grok" : "claude" })), btn("Slet", () => api.cancel(t.taskId), "quiet")))) : [el("p", "sub", "Køen er tom.")]));
    this.fill(this.head("Overblik"), chips, tabs, ...(setup ? [setup] : []),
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
