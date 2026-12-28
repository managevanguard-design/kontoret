import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ACTIVE_FLOORS, BRIDGES, DESKS, FLOORS, deskById, floorId, type DeskDef, type Runner } from "../src/shared/registry";
import { SCHEMA, clamp, topLamp, type Approval, type Capacity, type UsageState, type ApprovalKind, type Ask, type DeskDetail, type DeskView, type Finding, type KontoretState, type LiveProgress, type Progress, type RunnerView, type Task } from "../src/shared/types";
import { ClaudeRun, LOGGED_OUT, findClaude, loggedIn, splitReply, type RunResult } from "./claudeRunner";
import { inside, listDir, readJson, writeAtomic, writeJson } from "./files";
import { nextStep, stepPrompt } from "../src/shared/gamestart";
import { hasTrinFile, mathsGreen, progressFor } from "./progress";
import { audit, writeAudit } from "./guardianAudit";
import { jobsFor, openWorkshop, runJob, stopJobs, workshopIn, type RunningJob } from "./localJobs";
import { CLAUDE_ONE_PASS, approvedIn, engineFor, isRepair, markedStep, finishPrompt, jobFixPrompt, pipelineStep, withoutMark } from "../src/shared/pipelineOrchestrator";
import { claudeLive, grokLive, grokStage, workshopLive } from "./liveProgress";
import { applyRateLimit, cachedLocalClaudeUsage, expireQuota, quotaTight, type ClaudeStreamUsage, type LimitStatus, type LocalClaudeUsage } from "./claudeUsage";

export interface ControlConfig {
  grokWebhookUrl: string;
  grokWebhookSecret: string;
  claudeBin: string;
  claudeMaxTurns: number;
  /** How many Claude Code runs may work at once, each on its own desk. Default 2, at most 4. */
  claudeMaxConcurrent?: number;
  driveSyncRoot: string;
  autoHandoffToClaude: boolean;
  /** Auto-approve safe step gates (Steps 1, 3-8); ALWAYS pauses at Step 2 -> Step 3 and never auto-uploads at Step 9 */
  autoAccept?: boolean;
  /** Steps that wait for the owner. Default 2 (the maths) and 3 (the style). Step 9 always waits. */
  pauseSteps?: number[];
  projectWorkspaces: Record<string, string>;
  gamesRoot: string;
  /** Folder for usage-state.json */
  usageDir: string;
  /** Claude Code's own folder. Tests point this at a temp dir. Never reads credentials. */
  claudeDir?: string;
}
export interface ControlHost {
  emit: (state: KontoretState) => void;
  openPath: (p: string) => Promise<unknown>;
  notify: (title: string, body: string) => void;
  openUrl?: (url: string) => Promise<unknown>;
}
interface ExternalStatus { state?: string; summary?: string; updatedAt?: string; assets?: unknown; taskId?: string; lamp?: string; approval?: { required?: boolean; kind?: string; title?: string } }
interface Memory { sessions: Record<string, string>; always: Record<string, string[]>; lastVisitAt: string | null; findings: number; cooldownSince: string | null; resetsAt: string | null; retryAt: number; runDay: string; runs: number; lastError: string | null; tries: number; dropped: Record<string, string[]>; loggedOut: boolean; /** Per desk: the last step the owner said yes to, and the last step that was built */ passed: Record<string, number>; built: Record<string, number>; /** Per desk: how often Kontoret has tried by itself at this step */ auto: Record<string, { step: number; finish: number; fix: number; fail: number }>; fiveHourPct?: number | null; fiveHourResetsAt?: string | null; sevenDayPct?: number | null; sevenDayResetsAt?: string | null; limitStatus?: LimitStatus | null; usageUpdatedAt?: string | null; costDay?: string; costTodayUsd?: number }

const OPEN: Task["status"][] = ["queued", "running", "waiting_owner", "cooldown_hold", "ready_approval"];
const KINDS: ApprovalKind[] = ["publish", "pricing", "external_message", "spend"];
const GROK_WORK = /research|undersøg|find|tekst|seo|analyse|brief|billede|visual|grafik|asset|symbol|plakat|mockup|render|qa/i;
const NOT_GROK = /build|byg|git|commit|test|kode|refaktor|exe|matematik/i;
const FILES = /\.(png|jpe?g|webp|glb|pdf|md|json|svg|gif|zip|webm|mp4|wav|ogg|m4a|woff2|txt)$/i;
const RETRY = 15 * 60_000;
const now = () => new Date().toISOString();
/** What a task is called on the cards: a pipeline step by its name, everything else by its first words */
const titleOf = (prompt: string): string => { const n = markedStep(prompt); return n ? clamp(isRepair(prompt) ? (n === 9 ? "Retter Stormwatch-fejl" : `Trin ${n} · retter røde punkter`) : `Trin ${n} · ${pipelineStep(n).name}`) : clamp(prompt); };
const sleepUntil = (iso: string | null) => (iso ? Date.parse(iso) + 30_000 : Date.now() + RETRY);

/** The only writer of kontoret-state.json and tasks.json. Knows nothing about Electron, so it can be tested alone. */
export class Control {
  private tasks: Task[] = [];
  private asks = new Map<string, Ask>();
  private runs = new Map<string, ClaudeRun>();
  private ext = new Map<string, ExternalStatus>();
  private broken = new Set<string>();
  private memory: Memory = { sessions: {}, always: {}, lastVisitAt: null, findings: 0, cooldownSince: null, resetsAt: null, retryAt: 0, runDay: "", runs: 0, lastError: null, tries: 0, dropped: {}, loggedOut: false, passed: {}, built: {}, auto: {} };
  private grok: { capacity: Capacity; note: string; at: string } = { capacity: "green", note: "", at: "" };
  private lastUsage = "";
  private jobs = new Map<string, RunningJob>();
  private revision = 0;
  private bin: string | null = null;
  private login: boolean | null = null;
  private timer: NodeJS.Timeout | null = null;
  private stateTimer: NodeJS.Timeout | null = null;
  private lastState: KontoretState | null = null;
  private lastTasks = new Map<number, string>();
  private spaces = new Map<string, string>();
  private closing = false;
  private progress = new Map<string, Progress | null>();
  private grokSeen = new Map<string, number>();
  private lives = new Map<string, LiveProgress>();
  private liveAt = new Map<string, number>();
  private livePhase = new Map<string, string>();
  private localUsage: LocalClaudeUsage = { tokens5h: 0, tokensToday: 0, costTodayUsd: 0, activeModel: null };

  constructor(readonly root: string, private cfg: ControlConfig, private host: ControlHost) {
    // The Drive letter may not be there yet. Then the local folder is used this time.
    if (cfg.driveSyncRoot && !fs.existsSync(cfg.driveSyncRoot)) this.cfg = { ...cfg, driveSyncRoot: "" };
  }

  get grokDir(): string { return path.join(this.cfg.driveSyncRoot || this.root, "grok-bridge"); }
  private get usageFile(): string { return path.join(this.cfg.usageDir || this.root, "usage-state.json"); }
  private deptFile(floor: number): string { return path.join(this.root, "departments", floorId(floor), "tasks.json"); }

  async start(): Promise<void> {
    for (const f of ACTIVE_FLOORS) for (const w of ["claude", "grok"]) fs.mkdirSync(path.join(path.dirname(this.deptFile(f)), "inbox", w), { recursive: true });
    for (const d of ["claude-bridge", "local", "guardian"]) fs.mkdirSync(path.join(this.root, d), { recursive: true });
    fs.mkdirSync(path.join(this.grokDir, "outbox"), { recursive: true });
    this.memory = { ...this.memory, ...readJson<Partial<Memory>>(path.join(this.root, "kontoret-memory.json")) };
    this.refreshClaudeUsage();
    const u = readJson<Partial<UsageState>>(this.usageFile);
    if (u && ["green", "yellow", "red"].includes(u.grokCapacity ?? "")) this.grok = { capacity: u.grokCapacity!, note: String(u.grokNote ?? ""), at: String(u.grokUpdatedAt ?? "") };
    this.revision = readJson<KontoretState>(path.join(this.root, "kontoret-state.json"))?.revision ?? 0;
    for (const f of ACTIVE_FLOORS) {
      for (const t of readJson<{ tasks: Task[] }>(this.deptFile(f))?.tasks ?? []) {
        if (!deskById(t.deskId)) continue;
        t.runner ??= deskById(t.deskId)!.defaultRunner ?? "claude";
        // Nothing was running while the app was closed: pick the work up again
        if (t.runner === "claude" && (t.status === "running" || (t.status === "waiting_owner" && !t.unseen))) t.status = "queued";
        if (t.job && t.status === "running") Object.assign(t, { status: "failed", summary: "Afbrudt, da Kontoret blev lukket", unseen: true });
        // Stopped by an old version because the login had run out: it waits for the login instead
        if (t.runner === "claude" && t.status === "failed" && t.unseen && LOGGED_OUT.test(t.reply ?? "")) this.memory.loggedOut = true;
        // A yes given before Kontoret began to remember them
        const yes = approvedIn(t.prompt); if (yes > (this.memory.passed[t.deskId] ?? 0)) this.memory.passed[t.deskId] = yes;
        this.tasks.push(t);
      }
    }
    for (const d of DESKS) for (const w of ["claude", "grok"] as const) this.readStatus(w, d.id, false);
    this.readInbox();
    this.bin = findClaude(this.cfg.claudeBin);
    this.look();
    this.save();
    if (this.bin && this.memory.loggedOut) { this.login = false; this.save(); } // known from last time; "Log ind" or "Tjek igen" clears it
    else if (this.bin) void loggedIn(this.bin).then((v) => { this.login = v; this.save(); this.tick(); }); // the window does not wait for this
    this.timer = setInterval(() => this.tick(), 20_000);
    this.tick();
  }

  stop(): void {
    this.closing = true;
    if (this.timer) clearInterval(this.timer);
    for (const r of this.runs.values()) r.kill();
    stopJobs();
    if (this.stateTimer) { clearTimeout(this.stateTimer); try { this.write(); } catch { /* a locked file must not stop the app from closing */ } }
  }

  /* ---------- what the window asks for ---------- */

  create(deskId: string, prompt: string, runners: Runner[], more: { urgent?: boolean; hold?: boolean; job?: string; pipeline?: boolean; auto?: boolean } = {}): { ok: boolean; taskIds: string[]; error?: string } {
    const desk = deskById(deskId);
    let list = [...new Set(runners)].filter((r) => BRIDGES.includes(r)).slice(0, 2), text = prompt.trim().slice(0, 16000);
    if (!desk || desk.kind !== "project" || !list.length) return { ok: false, taskIds: [], error: "Ukendt bord" };
    if (!more.auto && markedStep(text)) delete this.memory.auto[deskId]; // the owner pressed: the tries start over
    // Pipeline steps from "Start produktion" / "Aktuel status": the orchestrator picks the helper and enforces the standards
    const step = more.pipeline ? markedStep(text) : null;
    if (step && desk.floor === 1) {
      if (this.tasks.some((t) => t.deskId === deskId && OPEN.includes(t.status) && markedStep(t.prompt) !== null)) return { ok: false, taskIds: [], error: "Der arbejdes allerede på et trin her" };
      this.look();
      const p = this.progress.get(deskId), yes = approvedIn(text);
      if (yes) { this.memory.passed[deskId] = Math.max(yes, this.memory.passed[deskId] ?? 0); this.remember(); this.look(); }
      else if (p?.waits && p.step === step && !isRepair(text) && !more.auto) { this.save(); return { ok: false, taskIds: [], error: `Trin ${step} er lavet og venter på dit ja` }; }
      this.placeInProduktion(desk);
      const want = isRepair(text) ? "claude" : engineFor(step, desk);
      if (want === "local_pc") {
        const job = jobsFor(this.workspace(desk)).find((j) => j.id === pipelineStep(step).localJob);
        // Heavy checks run in the local workshop when the game is on its board; otherwise Claude does the step
        if (job) more = { ...more, job: job.id }; else list = ["claude"];
      } else list = [want];
      if (list[0] === "grok" && this.grok.capacity === "red") more = { ...more, hold: true }; // red: it waits in the queue
      if (list[0] === "claude" && !more.job && !text.includes(CLAUDE_ONE_PASS)) text += "\n\n" + CLAUDE_ONE_PASS;
    }
    if (more.job) {
      const job = jobsFor(this.workspace(desk)).find((j) => j.id === more.job);
      if (!job) return { ok: false, taskIds: [], error: "Opgaven findes ikke her" };
      if (this.tasks.some((t) => t.deskId === deskId && this.jobs.has(t.id))) return { ok: false, taskIds: [], error: "Pc'en er allerede i gang" };
      const t = this.add(desk, "local_pc", text || job.label, null, { job: job.id });
      this.save();
      return { ok: true, taskIds: [t.id] };
    }
    if (!text && !list.every((r) => r === "local_pc")) return { ok: false, taskIds: [], error: "Skriv en opgave" };
    const group = list.length > 1 ? `pg_${this.stamp()}_${deskId}` : null;
    // Writing to somebody again means their last answer has been read
    for (const t of this.tasks) if (t.deskId === deskId && t.unseen && t.status === "done" && list.includes(t.runner)) t.unseen = false;
    const made = list.map((r) => this.add(desk, r, text, group, { urgent: more.urgent, hold: r === "grok" && more.hold }));
    if (list.includes("claude")) writeAtomic(path.join(this.root, "claude-bridge", deskId, "note.md"), text);
    this.save(); this.tick();
    return { ok: true, taskIds: made.map((t) => t.id) };
  }

  /** A task Claude had begun is still in its conversation. Next time it is told to leave it alone. */
  private drop(t: Task): void {
    if (t.runner !== "claude" || t.status !== "cooldown_hold" || !t.sessionId) return;
    (this.memory.dropped[t.deskId] ??= []).push(clamp(t.prompt, 200)); this.remember();
  }

  reroute(taskId: string, runner: Runner): { ok: boolean } {
    const t = this.find(taskId);
    if (!t || !BRIDGES.includes(runner) || !["queued", "cooldown_hold", "failed"].includes(t.status)) return { ok: false };
    // The other half of a "Claude+Grok" pair already does this
    if (t.parallelGroup && this.tasks.some((x) => x !== t && x.parallelGroup === t.parallelGroup && x.runner === runner && !["cancelled", "failed"].includes(x.status))) return this.cancel(t.id);
    if (runner !== t.runner) this.drop(t);
    if (runner !== t.runner) t.routedFrom = t.runner;
    t.sessionId = null;
    this.assign(t, runner, runner === "grok" && this.grok.capacity === "red"); // on red it waits in the queue; "Kør nu" sends it
    this.save(); this.tick();
    return { ok: true };
  }

  answer(taskId: string, askId: string, a: { yes: boolean; always?: boolean; choice?: string }): { ok: boolean } {
    return { ok: this.runs.get(taskId)?.answer(askId, a) ?? false };
  }

  cancel(taskId: string): { ok: boolean } {
    const t = this.find(taskId);
    if (!t || !OPEN.includes(t.status)) return { ok: false };
    this.drop(t);
    this.runs.get(taskId)?.stop(); this.jobs.get(taskId)?.stop();
    this.clearLive(t.id);
    this.patch(t, { status: "cancelled", summary: "Stoppet", unseen: false });
    if (t.runner === "grok") fs.rmSync(path.join(this.grokDir, "outbox", `${t.id}.json`), { force: true });
    return { ok: true };
  }

  /** The owner has sent the game in. Only the owner can know that. */
  submitted(deskId: string): { ok: boolean } {
    const p = this.progress.get(deskId);
    if (!p || p.step !== 9) return { ok: false };
    this.memory.passed[deskId] = 9; this.remember(); this.look(); this.save();
    return { ok: true };
  }

  /** Grok has no way to tell, or did not: the owner says that the delivery is there */
  grokDone(taskId: string): { ok: boolean } {
    const t = this.find(taskId);
    if (!t || t.runner !== "grok" || !OPEN.includes(t.status)) return { ok: false };
    fs.rmSync(path.join(this.grokDir, "outbox", `${t.id}.json`), { force: true });
    this.clearLive(t.id);
    this.noteStep(t, "Peter har bekræftet, at Groks pakke er leveret."); this.stepBuilt(t); this.patch(t, { status: "done", unseen: false, holdReason: null, summary: "Leveret" });
    this.autopilot(t, "ok");
    return { ok: true };
  }
  /** The whole message for Grok, for pasting when the webhook is not there */
  grokText(taskId: string): string { const t = this.find(taskId); return t?.runner === "grok" ? this.forGrok(t, deskById(t.deskId)!) : ""; }
  private forGrok(t: Task, desk: DeskDef): string {
    const reply = path.join(this.grokDir, desk.id);
    return `${withoutMark(t.prompt)}\n\nAflevering:\n- Spillets mappe på Peters pc: ${this.workspace(desk)}\n- Kan du skrive på pc'en, så læg pakken direkte i spillets mappe. Ellers læg filerne i ${reply}\n- Skriv til sidst ${path.join(reply, "status.json")} med {"taskId":"${t.id}","state":"done","summary":"kort dansk linje","updatedAt":"<tid i ISO-format>","assets":["filnavn.png"]}`;
  }

  /** The game's own folder, or null when the desk only has the office's placeholder folder (the same folder progressFor reads) */
  private gameDir(deskId: string): string | null {
    const d = deskById(deskId);
    if (!d) return null;
    const dir = this.workspace(d);
    return inside(path.join(this.root, "departments"), dir) ? null : dir;
  }

  /** Grok and the workshop do not write the step file themselves, so Kontoret notes what they reported. A file written by somebody else is left alone. */
  private noteStep(t: Task, text: string): void {
    const s = markedStep(t.prompt), dir = this.gameDir(t.deskId), mark = "<!-- skrevet af Kontoret -->";
    if (!s || !dir || isRepair(t.prompt)) return;
    const file = path.join(dir, `TRIN_${s}.md`);
    if (hasTrinFile(dir, s) && !(fs.existsSync(file) && fs.readFileSync(file, "utf8").startsWith(mark))) return;
    try { writeAtomic(file, `${mark}\n# Trin ${s}: ${pipelineStep(s).name}\n\n${t.runner === "grok" ? "Grok" : "Værkstedet"} meldte færdig ${now()}.\n\n${text.trim().slice(0, 6000)}\n\nIkke bevist her: det, kun et menneske kan prøve, som telefon, lyd og licens.\n`); } catch { /* not writable: the step stays open */ }
  }

  private pauses(step: number): boolean { return step >= 9 || (this.cfg.pauseSteps ?? [2, 3]).includes(step); }
  private tries(deskId: string, step: number): { step: number; finish: number; fix: number; fail: number } {
    const a = this.memory.auto[deskId];
    return a?.step === step ? a : (this.memory.auto[deskId] = { step, finish: 0, fix: 0, fail: 0 });
  }

  /** After a pipeline step has ended: finish what is missing, repair what is red, or press the one button again.
   *  It stops at the owner's own gates (pauseSteps), before anything is sent in, after an answer from the owner, and after a few tries. */
  private autopilot(t: Task, how: "ok" | "turns" | "failed", text = ""): void {
    const s = markedStep(t.prompt), desk = deskById(t.deskId);
    if (this.cfg.autoAccept === false || !s || desk?.floor !== 1) return;
    const go = () => {
      if (this.closing || t.status === "cancelled" || t.status === "ready_approval") return;
      if (this.tasks.some((x) => x.deskId === desk.id && OPEN.includes(x.status) && markedStep(x.prompt) !== null)) return;
      this.look();
      const a = this.tries(desk.id, s), start = (prompt: string) => { this.remember(); const step = markedStep(prompt); this.create(desk.id, prompt, [step ? engineFor(step, desk) : "claude"], { pipeline: true, auto: true }); };
      const stop = (m: string) => { this.remember(); this.host.notify(desk.title, m); };
      if (how === "failed") {
        if (t.runner === "local_pc") return /punkter fejler/.test(text) && a.fix++ < 2 ? start(jobFixPrompt(desk.project, s, text)) : stop(`Trin ${s} stoppede. Se kortet på bordet`);
        return start(t.prompt);
      }
      if (!isRepair(t.prompt)) {
        if (how === "turns" || !hasTrinFile(this.gameDir(desk.id), s)) {
          if (how === "ok" && t.needs) return stop("Claude kan ikke komme videre uden dit svar");
          return t.runner === "claude" && a.finish++ < 2 ? start(finishPrompt(desk.project, s)) : stop(`Trin ${s} blev ikke færdigt. Se kortet på bordet`);
        }
        if (this.pauses(s) || /^Peter svarer om trin \d/.test(withoutMark(t.prompt))) return stop(s < 9 ? `Trin ${s} er klar til dit ja` : "Klar til, at du sender spillet ind");
        this.memory.passed[desk.id] = Math.max(s, this.memory.passed[desk.id] ?? 0);
      } else if (how === "turns" && a.finish++ < 2) return start(t.prompt);
      for (let i = 0; i < 9; i++) {
        this.look();
        const n = nextStep({ ...desk, progress: this.progress.get(desk.id) ?? null, activeTaskIds: [], state: "idle" } as unknown as DeskView);
        if (n.kind === "approve") { if (this.pauses(n.step)) return stop(`Trin ${n.step} er klar til dit ja`); this.memory.passed[desk.id] = n.step; continue; }
        if (n.kind !== "run") return this.remember();
        if (n.blocked && this.tries(desk.id, 9).fix++ >= 2) return stop("Stormwatch-fejlene kunne ikke rettes helt. Se kortet på bordet");
        return start(stepPrompt(desk.project, n));
      }
    };
    if (how === "failed" && t.runner !== "local_pc") { if (this.tries(desk.id, s).fail++ < 1) setTimeout(go, process.env.KONTORET_TEST ? 200 : 30_000).unref(); } // a lost connection is often back in half a minute
    else setImmediate(go);
  }

  private stepBuilt(t: Task): void {
    const s = markedStep(t.prompt);
    // A finished answer is not a built step: only TRIN_<n>.md in the game's folder makes step n built
    const built = Boolean(s) && hasTrinFile(this.gameDir(t.deskId), s!);
    if (s && built && !isRepair(t.prompt)) { this.memory.built[t.deskId] = Math.max(s, this.memory.built[t.deskId] ?? 0); this.remember(); }
    this.look();
  }

  async openWorkshop(deskId: string): Promise<{ ok: boolean; error?: string }> {
    const d = deskById(deskId), dir = d ? workshopIn(this.workspace(d)) : null;
    if (!dir) return { ok: false, error: "Værkstedet findes ikke på pc'en" };
    const r = await openWorkshop(dir);
    if (r.url) await this.host.openUrl?.(r.url);
    return r.url ? { ok: true } : { ok: false, error: r.error };
  }

  /** The owner has seen a delivery, or finished a job on this computer */
  seen(taskId: string): { ok: boolean } {
    const t = this.find(taskId);
    if (!t || this.runs.has(taskId) || this.jobs.has(taskId)) return { ok: false };
    if (t.runner === "local_pc" || t.status === "waiting_owner") this.patch(t, { status: "done", summary: "Færdig", unseen: false });
    else this.patch(t, { unseen: false });
    return { ok: true };
  }

  decide(taskId: string, decision: "approved" | "rejected"): { ok: boolean } {
    const t = this.find(taskId);
    if (!t || t.status !== "ready_approval") return { ok: false };
    t.approval.status = decision;
    this.patch(t, { status: "done", unseen: false, summary: decision === "approved" ? "Godkendt" : "Afvist" });
    if (t.runner === "grok") writeJson(path.join(this.grokDir, t.deskId, "decisions", `${t.id}.json`), { taskId: t.id, decision, at: now() });
    if (t.runner === "claude") {
      const what = t.approval.title || t.approval.kind;
      this.create(t.deskId, decision === "approved" ? `Peter har godkendt: ${what}. Udfør netop det nu.` : `Peter har afvist: ${what}. Gør det ikke. Foreslå noget andet.`, ["claude"]);
    }
    return { ok: true };
  }

  handoff(deskId: string): { ok: boolean } {
    const files = this.grokFiles(deskId);
    if (!files.length) return { ok: false };
    return this.create(deskId, `Nye filer fra Grok ligger i ./_incoming/grok: ${files.slice(-6).map((f) => path.basename(f)).join(", ")}. Kig på dem, og læg dem ind i projektet, hvor de passer.`, ["claude"]);
  }

  async openFolder(deskId: string): Promise<{ ok: boolean }> {
    const d = deskById(deskId);
    if (!d || d.kind !== "project") return { ok: false };
    await this.host.openPath(this.workspace(d));
    return { ok: true };
  }

  /** Newest page named SPIL_….html in the game's folder */
  private gameFile(d: DeskDef): string | null {
    const dir = this.workspace(d), l = listDir(dir).filter((e) => e.isFile() && /^SPIL_.*\.html$/i.test(e.name)).map((e) => path.join(dir, e.name));
    return l.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] ?? null;
  }
  async play(deskId: string): Promise<{ ok: boolean }> {
    const d = deskById(deskId), f = d?.kind === "project" ? this.gameFile(d) : null;
    if (f) await this.host.openPath(f);
    return { ok: Boolean(f) };
  }

  /** The owner has filled in the webhook. A new Drive folder takes effect at the next start. */
  reconfigure(url: string, secret: string): void { this.cfg = { ...this.cfg, grokWebhookUrl: url, grokWebhookSecret: secret }; this.save(); }
  /** The webhook only works when both the address and the secret from the environment variable are there. The secret itself is never shown. */
  private get webhook(): boolean { return /^https?:\/\//.test(this.cfg.grokWebhookUrl) && this.cfg.grokWebhookSecret.trim().length > 0; }

  /** Reads again how far the games are. True when something moved. */
  private look(): boolean {
    let moved = false;
    for (const d of DESKS) {
      if (!d.match) continue;
      const dir = this.workspace(d), p = progressFor(d, inside(path.join(this.root, "departments"), dir) ? null : dir, this.gameRoots(), { passed: this.memory.passed[d.id], built: this.memory.built[d.id] });
      if (JSON.stringify(p) !== JSON.stringify(this.progress.get(d.id))) { this.progress.set(d.id, p); moved = true; }
    }
    return moved;
  }

  detail(deskId: string): DeskDetail {
    const tasks = this.tasks.filter((t) => t.deskId === deskId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12);
    return { tasks, asks: Object.fromEntries(tasks.flatMap((t) => (this.asks.has(t.id) ? [[t.id, this.asks.get(t.id)!]] : []))), grokFiles: this.grokFiles(deskId), jobs: deskById(deskId)?.kind === "project" ? jobsFor(this.workspace(deskById(deskId)!)) : [], game: deskById(deskId)?.kind === "project" && this.gameFile(deskById(deskId)!) !== null, workshop: workshopIn(this.workspace(deskById(deskId)!)) !== null };
  }

  guardian(trigger: string): { findings: Finding[] } {
    const state = this.build(), all = audit({ state, tasks: this.tasks, broken: [...this.broken] });
    writeAudit(this.root, all, trigger);
    this.memory.lastVisitAt = now(); this.memory.findings = all.length;
    this.remember(); this.save();
    return { findings: all };
  }

  state(): KontoretState { return this.lastState ?? this.build(); }

  async recheck(): Promise<void> {
    this.bin = findClaude(this.cfg.claudeBin);
    this.login = this.bin ? await loggedIn(this.bin) : null;
    this.memory.loggedOut = false; this.remember();
    this.save(); this.tick();
  }

  /* ---------- what arrives as files ---------- */

  onFile(source: "claude" | "grok" | "inbox", file: string): void {
    if (source === "inbox") return this.readInbox();
    const base = source === "grok" ? this.grokDir : path.join(this.root, "claude-bridge");
    if (!inside(base, file)) return;
    const [deskId, ...rest] = path.relative(base, file).split(path.sep);
    if (!deskById(deskId) || rest.length !== 1) return;
    if (rest[0] === "status.json") this.readStatus(source, deskId, true);
    else if (source === "grok" && FILES.test(rest[0])) this.takeGrokFile(deskId, file, this.newestGrok(deskId));
  }

  private readStatus(who: "claude" | "grok", deskId: string, live: boolean): void {
    const dir = path.join(who === "grok" ? this.grokDir : path.join(this.root, "claude-bridge"), deskId), file = path.join(dir, "status.json");
    if (!fs.existsSync(file)) return;
    const s = readJson<ExternalStatus>(file), key = `${who}:${deskId}`;
    if (!s || typeof s !== "object") { this.broken.add(deskId); return; }
    this.broken.delete(deskId);
    this.ext.set(key, s);
    if (who === "grok") {
      const t = (s.taskId ? this.find(s.taskId) : undefined) ?? this.newestGrok(deskId);
      if (t && t.runner === "grok" && t.deskId === deskId && OPEN.includes(t.status) && Date.parse(s.updatedAt ?? "") >= Date.parse(t.createdAt)) {
        const assets = (Array.isArray(s.assets) ? s.assets : []).filter((a): a is string => typeof a === "string");
        for (const a of assets) this.takeGrokFile(deskId, path.join(dir, path.basename(a)), t);
        const ap = this.approval(s.approval), finished = s.state === "waiting" || s.state === "idle" || s.state === "done";
        this.patch(t, { summary: clamp(s.summary || t.summary), ...(finished ? { status: ap.required ? "ready_approval" : "done", approval: ap, unseen: true } : { status: "running" }) });
        if (finished) this.clearLive(t.id);
        else this.pushLive(t.id, grokLive(grokStage(t, s.state), t.createdAt, now()), true);
        if (finished) {
          if (!ap.required) { this.noteStep(t, `${t.summary}\n\nFiler:\n${assets.map((x) => "- " + path.basename(x)).join("\n")}`); this.stepBuilt(t); this.autopilot(t, "ok"); }
          this.host.notify(deskById(deskId)!.title, t.summary);
          if (this.cfg.autoHandoffToClaude && t.resultFiles.length && live) this.handoff(deskId);
        }
      }
    }
    this.save();
  }

  /** Copies a delivery into the project's own incoming folder. Only the file name is taken from the other side. */
  private takeGrokFile(deskId: string, file: string, t?: Task): void {
    const desk = deskById(deskId)!, name = path.basename(file);
    if (!t || !FILES.test(name) || name === "status.json" || !fs.existsSync(file)) return;
    const rel = path.join("_incoming", "grok", t.id, name), to = path.join(this.workspace(desk), rel);
    try { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(file, to); } catch { return; } // still being synced: the next event brings it
    const shown = rel.split(path.sep).join("/");
    if (!t.resultFiles.includes(shown)) t.resultFiles.push(shown);
    if (OPEN.includes(t.status)) this.pushLive(t.id, grokLive("files", t.createdAt, now()), true);
    this.save();
  }

  /** Claude and Grok suggest tasks as files. They start only when the owner sends them. */
  private readInbox(): void {
    for (const f of ACTIVE_FLOORS) for (const w of ["claude", "grok"] as const) {
      const dir = path.join(path.dirname(this.deptFile(f)), "inbox", w);
      for (const e of listDir(dir)) {
        if (!e.isFile() || !e.name.endsWith(".json")) continue;
        const file = path.join(dir, e.name), j = readJson<Partial<Task>>(file), desk = j?.deskId ? deskById(j.deskId) : undefined;
        if (!j) continue; // half written
        if (desk && desk.floor === f && desk.kind === "project" && typeof j.prompt === "string" && j.prompt.trim()) {
          const t = this.add(desk, BRIDGES.includes(j.runner as Runner) ? (j.runner as Runner) : w, j.prompt.trim().slice(0, 4000), null, { suggest: true });
          Object.assign(t, { createdBy: w, status: "waiting_owner", unseen: true, summary: clamp(`Forslag: ${t.prompt}`) });
        }
        fs.rmSync(file, { force: true });
        this.save();
      }
    }
  }

  /** The owner says yes to a task that a runner suggested */
  accept(taskId: string): { ok: boolean } {
    const t = this.find(taskId);
    if (!t || t.createdBy === "owner" || t.status !== "waiting_owner") return { ok: false };
    t.createdBy = "owner";
    this.assign(t, t.runner, t.runner === "grok" && this.grok.capacity === "red"); this.save(); this.tick();
    return { ok: true };
  }

  /* ---------- the queue ---------- */

  private add(desk: DeskDef, runner: Runner, prompt: string, group: string | null, more: { urgent?: boolean; hold?: boolean; job?: string; suggest?: boolean } = {}): Task {
    const base = `t_${this.stamp()}_${desk.id}`;
    let id = base; for (let i = 2; this.find(id); i++) id = `${base}_${i}`;
    const t: Task = {
      id, deskId: desk.id, runner, agent: "", workspacePath: this.workspace(desk), prompt, status: "queued", holdReason: null,
      grokEligible: GROK_WORK.test(prompt) && !NOT_GROK.test(prompt), routedFrom: null, parallelGroup: group, sessionId: null,
      approval: this.approval(), resultFiles: [], summary: prompt ? titleOf(prompt) : "Egen opgave", createdBy: "owner", createdAt: now(), updatedAt: now(), ...(more.urgent ? { urgent: true } : {}), ...(more.job ? { job: more.job } : {}),
    };
    this.tasks.push(t);
    if (!more.suggest) this.assign(t, runner, more.hold); // a suggestion is sent nowhere before the owner says so
    return t;
  }

  private assign(t: Task, runner: Runner, hold = false): void {
    const desk = deskById(t.deskId)!;
    t.runner = runner; t.holdReason = null; t.unseen = false; t.updatedAt = now(); t.status = "queued";
    t.agent = runner === "claude" ? "Claude Code" : runner === "grok" ? desk.defaultAgent ?? "Grok Bot" : "Peter";
    if (runner === "claude" && this.memory.cooldownSince) Object.assign(t, { status: "cooldown_hold", holdReason: "cooldown" });
    if (runner !== "local_pc") delete t.job;
    // Local workshop and npm jobs never wait for Claude's pause or Grok's red light
    if (runner === "local_pc" && t.job) this.runLocal(t, desk);
    else if (runner === "local_pc") { t.status = "waiting_owner"; void this.host.openPath(this.workspace(desk)); }
    if (runner === "grok" && hold) t.holdReason = "grok";
    else if (runner === "grok") void this.sendGrok(t, desk);
  }

  private runLocal(t: Task, desk: DeskDef): void {
    t.status = "running";
    const startedAt = now();
    this.jobs.set(t.id, runJob(this.workspace(desk), t.job!, {
      onText: (x) => { if (t.status === "running") this.patch(t, { summary: clamp(x) }); },
      onLive: (job) => {
        if (t.status !== "running") return;
        const live = workshopLive(job, startedAt, now());
        if (live) this.pushLive(t.id, live);
      },
      onDone: (ok, text) => {
        this.jobs.delete(t.id);
        this.clearLive(t.id);
        if (this.closing || t.status === "cancelled") return;
        t.reply = text.slice(-6000);
        // Step 7 is the maths. Other red points in the same report belong to step 8.
        const step = markedStep(t.prompt), maths = !ok && step === 7 && mathsGreen(desk, this.gameRoots(), Date.parse(t.updatedAt) - 6 * 3_600_000) && /punkter fejler/.test(text);
        if (maths) { ok = true; text = `Matematikken er grøn. ${text}`; t.reply = text.slice(-6000); }
        if (ok) { this.noteStep(t, text); this.stepBuilt(t); } else this.look();
        this.autopilot(t, ok ? "ok" : "failed", text);
        this.patch(t, { status: ok ? "done" : "failed", unseen: true, summary: ok ? clamp(text.split("\n")[0].length < 60 && t.job === "vaerksted" ? text.split("\n")[0] : "Færdig uden fejl") : clamp(t.job === "vaerksted" ? text.split("\n")[0] : "Der var fejl") });
        this.host.notify(desk.title, t.summary);
      },
    }));
  }

  /* ---------- what is left to use (spec v1.2) ---------- */

  /** One click, set by the owner. Grok is never asked: every check would cost what it measures. */
  setGrok(c: Capacity): { ok: boolean } {
    if (!["green", "yellow", "red"].includes(c)) return { ok: false };
    this.grok = { ...this.grok, capacity: c, at: now() };
    if (c === "green") for (const t of this.tasks) if (t.holdReason === "grok" && t.status === "queued") { t.holdReason = null; void this.sendGrok(t, deskById(t.deskId)!); }
    this.save();
    return { ok: true };
  }

  /** The owner wants a waiting task now, whatever the traffic light says */
  runNow(taskId: string): { ok: boolean } {
    const t = this.find(taskId);
    if (!t || !["queued", "cooldown_hold"].includes(t.status)) return { ok: false };
    if (t.runner === "grok") { if (t.holdReason !== "grok") return { ok: false }; t.holdReason = null; void this.sendGrok(t, deskById(t.deskId)!); this.save(); return { ok: true }; }
    this.tasks = [t, ...this.tasks.filter((x) => x !== t)]; // first in line
    this.memory.retryAt = 0; this.memory.tries = 0; t.status = "queued"; t.holdReason = null;
    this.save(); this.tick();
    return { ok: true };
  }

  private usage(): UsageState {
    expireQuota(this.memory);
    const m = this.memory, held = this.tasks.filter((t) => t.status === "cooldown_hold" || (t.status === "queued" && (t.runner === "claude" || t.holdReason === "grok")));
    return {
      grokCapacity: this.grok.capacity, grokNote: this.grok.note, grokUpdatedAt: this.grok.at,
      claude: {
        status: m.cooldownSince ? "cooldown" : "ready", cooldownUntil: m.cooldownSince ? m.resetsAt ?? new Date(m.retryAt).toISOString() : null, runsToday: m.runDay === now().slice(0, 10) ? m.runs : 0, lastError: m.lastError,
        fiveHourPct: m.fiveHourPct ?? null, fiveHourResetsAt: m.fiveHourResetsAt ?? null, sevenDayPct: m.sevenDayPct ?? null, sevenDayResetsAt: m.sevenDayResetsAt ?? null,
        limitStatus: m.limitStatus ?? null, tokens5h: this.localUsage.tokens5h, tokensToday: this.localUsage.tokensToday,
        costTodayUsd: Math.max(this.localUsage.costTodayUsd, m.costDay === now().slice(0, 10) ? m.costTodayUsd ?? 0 : 0),
        activeModel: this.localUsage.activeModel, usageUpdatedAt: m.usageUpdatedAt ?? null,
      },
      queue: held.map((t) => ({ taskId: t.id, deskId: t.deskId, runner: t.runner, prompt: markedStep(t.prompt) ? titleOf(t.prompt) : clamp(t.prompt, 90), reason: t.holdReason === "grok" ? "Grok er på rød" : t.status === "cooldown_hold" ? "Claude holder pause" : "Venter på tur" })),
    };
  }

  private async sendGrok(t: Task, desk: DeskDef): Promise<void> {
    const payload = {
      deskId: desk.id, floor: desk.floor, project: desk.project, prompt: this.forGrok(t, desk), replyFolder: `Kontoret/grok-bridge/${desk.id}/`,
      workspacePath: `departments/${floorId(desk.floor)}/projects/${desk.folder}/`, runner: "grok", taskId: t.id, agent: t.agent, sentAt: now(),
    };
    let ok = false;
    if (this.webhook) {
      try {
        const res = await fetch(this.cfg.grokWebhookUrl, {
          method: "POST", signal: AbortSignal.timeout(20_000), body: JSON.stringify(payload),
          headers: { "Content-Type": "application/json", ...(this.cfg.grokWebhookSecret ? { Authorization: `Bearer ${this.cfg.grokWebhookSecret}` } : {}) },
        });
        ok = res.ok;
      } catch { ok = false; }
    }
    if (!OPEN.includes(t.status) || t.runner !== "grok") return;
    if (!ok) writeJson(path.join(this.grokDir, "outbox", `${t.id}.json`), payload);
    if (t.status === "queued") this.patch(t, ok ? { status: "running" } : { summary: this.cfg.driveSyncRoot ? "Sendt via Drive" : "Ligger klar til Grok" });
    if (OPEN.includes(t.status) && t.runner === "grok" && t.holdReason !== "grok") this.pushLive(t.id, grokLive(grokStage(t, this.ext.get(`grok:${t.deskId}`)?.state), t.createdAt, now()), true);
  }

  private tick(): void {
    if (this.closing) return;
    this.readInbox();
    // Windows can drop a file event. Only this computer's own disk is looked at, never Grok itself.
    for (const d of DESKS) {
      const m = fs.statSync(path.join(this.grokDir, d.id, "status.json"), { throwIfNoEntry: false })?.mtimeMs ?? 0;
      if (m > (this.grokSeen.get(d.id) ?? 0)) { this.grokSeen.set(d.id, m); this.readStatus("grok", d.id, true); }
    }
    if (this.look()) this.save();
    if (this.refreshClaudeUsage()) this.save();
    if (this.memory.cooldownSince) {
      // Local jobs keep running. Only Claude's own queue waits for the pause to end.
      if (Date.now() < this.memory.retryAt) return;
      Object.assign(this.memory, { cooldownSince: null, resetsAt: null, retryAt: 0 });
      for (const t of this.tasks) if (t.status === "cooldown_hold") { t.status = "queued"; t.holdReason = null; }
      this.remember(); this.save();
    }
    if (!this.bin || !this.login) return;
    // A few games at a time, never two tasks in the same folder. A run that waits for the owner does not hold up the next one.
    const limit = this.claudeLimit();
    while ([...this.runs.values()].filter((r) => !r.asking).length < limit) {
      const busy = new Set([...this.runs.keys()].map((id) => this.find(id)?.deskId));
      const next = this.tasks.find((t) => t.runner === "claude" && t.status === "queued" && !busy.has(t.deskId));
      if (!next) break;
      this.run(next);
    }
  }

  private run(t: Task): void {
    const desk = deskById(t.deskId)!, cwd = this.workspace(desk), always = this.memory.always[t.deskId] ?? [];
    fs.mkdirSync(path.join(cwd, "out"), { recursive: true });
    this.patch(t, { status: "running", workspacePath: cwd });
    const gone = this.memory.sessions[t.deskId] ? this.memory.dropped[t.deskId] ?? [] : [];
    delete this.memory.dropped[t.deskId];
    const startedAt = now(), maxTurns = markedStep(t.prompt) ? Math.max(200, this.cfg.claudeMaxTurns) : this.cfg.claudeMaxTurns;
    this.pushLive(t.id, claudeLive(0, maxTurns, "Arbejder", startedAt), true);
    let run: ClaudeRun;
    try { run = new ClaudeRun({
      bin: this.bin!, cwd, prompt: gone.length ? `${t.prompt}\n\n(Lav ikke disse. De er flyttet eller slettet: ${gone.map((x) => `"${x}"`).join(", ")})` : t.prompt, sessionId: this.memory.sessions[t.deskId] ?? null, maxTurns, // a whole step is far more than one message
      allow: always, addDirs: this.gameRoots().filter((r) => path.basename(path.dirname(r)).toLowerCase() === "pf-studio" && fs.existsSync(path.dirname(r))).map((r) => path.dirname(r)), roots: this.gameRoots().flatMap((r) => path.basename(path.dirname(r)).toLowerCase() === "pf-studio" ? [r, path.dirname(r)] : [r]), dataDir: path.join(this.root, "claude-bridge", t.deskId), guide: this.cfg.autoAccept !== false && markedStep(t.prompt) !== null,
    }, {
      onSession: (id) => { t.sessionId = id; },
      onText: (x) => { t.reply = x.slice(0, 6000); this.patch(t, { summary: clamp(x) }); },
      onProgress: (p) => { if (t.status === "running" || t.status === "waiting_owner") this.pushLive(t.id, claudeLive(p.turn, p.maxTurns, p.action, startedAt)); },
      onUsage: (u) => this.takeUsage(u),
      onAsk: (a) => { this.asks.set(t.id, a); this.pushLive(t.id, claudeLive(this.lives.get(t.id)?.turn ?? 0, maxTurns, "Venter på godkendelse", startedAt), true); this.patch(t, { status: "waiting_owner" }); this.host.notify(desk.title, a.title); setImmediate(() => this.tick()); },
      onAskGone: () => { this.asks.delete(t.id); if (t.status === "waiting_owner") this.patch(t, { status: "running" }); },
      onDone: (r) => {
        this.runs.delete(t.id); this.asks.delete(t.id); this.clearLive(t.id);
        if (run.allowed.length) this.memory.always[t.deskId] = [...new Set([...(this.memory.always[t.deskId] ?? []), ...run.allowed])];
        if (!this.closing) this.finished(t, desk, r);
      },
    });
    } catch (e) { // Windows can refuse to start the program at all
      this.clearLive(t.id);
      this.patch(t, { status: "failed", unseen: true, summary: "Claude kunne ikke startes", reply: `${this.bin}: ${e instanceof Error ? e.message : String(e)}` });
      setImmediate(() => this.tick()); return;
    }
    this.runs.set(t.id, run);
    const day = now().slice(0, 10); if (this.memory.runDay !== day) Object.assign(this.memory, { runDay: day, runs: 0 });
    this.memory.runs++; this.remember();
  }

  private finished(t: Task, desk: DeskDef, r: RunResult): void {
    if (r.sessionId && !r.lostSession && !r.loggedOut) this.memory.sessions[t.deskId] = r.sessionId;
    if (!r.ok && !r.stopped) this.memory.lastError = clamp(r.text, 200); else if (r.ok) Object.assign(this.memory, { lastError: null, tries: 0 });
    if (t.status === "cancelled") { /* the owner stopped it */ }
    else if (r.lostSession) { delete this.memory.sessions[t.deskId]; t.status = "queued"; }
    else if (r.loggedOut) {
      this.login = false; this.memory.loggedOut = true;
      Object.assign(t, { status: "queued", sessionId: null, reply: undefined, unseen: false, summary: "Venter på, at du logger ind", updatedAt: now() });
      this.host.notify("Claude er logget ud", "Log ind på bordet. Opgaven fortsætter selv bagefter.");
    }
    else if (r.cooldown) {
      this.memory.cooldownSince ??= now(); this.memory.resetsAt = r.resetsAt; this.memory.retryAt = r.resetsAt ? sleepUntil(r.resetsAt) : Date.now() + Math.min(20, 2 ** this.memory.tries++) * RETRY; // unknown: 15 min, 30, 60 … 5 hours
      for (const q of this.tasks) if (q.runner === "claude" && (q === t || q.status === "queued")) Object.assign(q, { status: "cooldown_hold", holdReason: "cooldown", summary: titleOf(q.prompt), reply: undefined, updatedAt: now() });
      this.host.notify("Claude holder pause", "Køen bliver liggende og fortsætter selv.");
    } else if (r.outOfTurns) this.patch(t, { status: "done", unseen: true, summary: markedStep(t.prompt) ? "Nåede ikke det hele. Kør trinnet videre" : "Nåede ikke det hele. Skriv: fortsæt" }), this.autopilot(t, "turns");
    else if (!r.ok) { t.reply = r.text.slice(0, 2000); this.patch(t, { status: "failed", summary: clamp(r.text || "Fejlede"), unseen: true }); if (!r.stopped) this.autopilot(t, "failed"); }
    else {
      const s = splitReply(r.text), ap = s.approval ? this.approval({ required: true, ...s.approval }) : this.approval();
      t.reply = s.text.slice(0, 6000); t.needs = s.needs.slice(0, 800) || undefined;
      if (!ap.required) { this.stepBuilt(t); this.autopilot(t, "ok"); }
      this.patch(t, { status: ap.required ? "ready_approval" : "done", approval: ap, unseen: true, summary: clamp(s.needs || s.summary || s.text) });
      this.host.notify(desk.title, t.summary);
    }
    this.look(); // the gate must show at once, or the same step could be started again
    this.remember(); this.save();
    setImmediate(() => this.tick());
  }

  /* ---------- state ---------- */

  private build(): KontoretState {
    const cool = Boolean(this.memory.cooldownSince), desks: Record<string, DeskView> = {};
    const views = DESKS.filter((d) => ACTIVE_FLOORS.includes(d.floor)).map((d) => this.view(d, cool));
    for (const v of views) desks[v.id] = v;
    const open = (r: Runner) => this.tasks.filter((t) => t.runner === r && OPEN.includes(t.status));
    return {
      schemaVersion: SCHEMA, revision: this.revision, updatedAt: now(), writer: "electron",
      claude: { installed: Boolean(this.bin), loggedIn: this.login, cooldown: cool, cooldownSince: this.memory.cooldownSince, resetsAt: this.memory.resetsAt, runningTaskIds: [...this.runs.keys()], queued: open("claude").filter((t) => t.status === "queued" || t.status === "cooldown_hold").length, maxConcurrent: this.claudeLimit() },
      grok: { transport: this.webhook ? "webhook" : "drive", webhookConfigured: this.webhook, missing: this.webhook ? null : /^https?:\/\//.test(this.cfg.grokWebhookUrl) ? "secret" : "url", connected: this.webhook || Boolean(this.cfg.driveSyncRoot), activeTasks: open("grok").length },
      localPc: { openTasks: open("local_pc").length },
      usage: this.usage(),
      floors: FLOORS.map((f) => ({ ...f })), desks,
      approvals: this.tasks.filter((t) => t.status === "ready_approval").map((t) => ({ id: `apr_${t.id}`, taskId: t.id, deskId: t.deskId, floor: deskById(t.deskId)!.floor, kind: t.approval.kind ?? "publish", title: t.approval.title || t.summary, status: "pending" as const, createdAt: t.updatedAt })),
      guardian: { lastVisitAt: this.memory.lastVisitAt, briefPath: "guardian/audit-latest.md", openFindings: this.memory.findings },
    };
  }

  private view(d: DeskDef, cool: boolean): DeskView {
    const mine = this.tasks.filter((t) => t.deskId === d.id), live = mine.filter((t) => OPEN.includes(t.status));
    const runners = Object.fromEntries(BRIDGES.map((r) => [r, this.runnerView(d.id, r, mine, cool)])) as Record<Runner, RunnerView>;
    const lamp = topLamp(BRIDGES.map((r) => runners[r].lamp)), top = BRIDGES.map((r) => runners[r]).find((r) => r.lamp === lamp && lamp !== "off");
    const shared = live.some((t) => t.runner === "claude") && live.some((t) => t.runner === "local_pc");
    const last = [...mine].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    return {
      id: d.id, floor: d.floor, title: d.title, project: d.project, kind: d.kind, bridges: [...BRIDGES], workspacePath: d.kind === "project" ? this.workspace(d) : "",
      defaultRunner: d.defaultRunner, defaultAgent: d.defaultAgent, state: lamp === "warm" ? "working" : lamp === "off" ? "paused" : "waiting", lamp,
      active: Boolean(d.match) && !this.progress.get(d.id)?.paused, progress: this.progress.get(d.id) ?? null,
      badge: shared ? "Delt mappe" : top?.badge ?? "Ledig", summary: top?.summary || last?.summary || "", runners, activeTaskIds: live.map((t) => t.id), updatedAt: last?.updatedAt ?? "",
      live: this.deskLive(d.id, live),
    };
  }

  private deskLive(deskId: string, open: Task[]): LiveProgress | null {
    const ranked = [...open].sort((a, b) => Number(b.status === "running" || b.status === "waiting_owner") - Number(a.status === "running" || a.status === "waiting_owner") || b.updatedAt.localeCompare(a.updatedAt));
    for (const t of ranked) {
      const stored = this.lives.get(t.id);
      if (stored) return stored;
      if (t.runner === "grok" && t.holdReason !== "grok" && (t.status === "queued" || t.status === "running")) {
        return grokLive(grokStage(t, this.ext.get(`grok:${deskId}`)?.state), t.createdAt, t.updatedAt);
      }
    }
    return null;
  }

  private pushLive(taskId: string, live: LiveProgress, force = false): void {
    this.lives.set(taskId, live);
    const phase = `${live.kind}|${live.label}|${live.pct}|${live.turn ?? ""}|${live.substep ?? ""}`;
    const last = this.liveAt.get(taskId) ?? 0, changed = this.livePhase.get(taskId) !== phase;
    if (!force && !changed && Date.now() - last < 1500) return;
    this.liveAt.set(taskId, Date.now()); this.livePhase.set(taskId, phase);
    this.save();
  }
  private clearLive(taskId: string): void {
    this.lives.delete(taskId); this.liveAt.delete(taskId); this.livePhase.delete(taskId);
  }

  private runnerView(deskId: string, r: Runner, mine: Task[], cool: boolean): RunnerView {
    const l = mine.filter((t) => t.runner === r), rank = (t: Task) => (t.status === "ready_approval" ? 5 : t.status === "waiting_owner" ? 4 : t.status === "running" ? 3 : OPEN.includes(t.status) ? 2 : t.unseen ? 1 : 0);
    const t = l.filter((x) => rank(x) > 0).sort((a, b) => rank(b) - rank(a) || b.updatedAt.localeCompare(a.updatedAt))[0];
    const v = (state: RunnerView["state"], lamp: RunnerView["lamp"], badge: string): RunnerView => ({ state, lamp, badge, taskId: t?.id ?? null, summary: this.asks.get(t?.id ?? "")?.title ?? t?.summary ?? "" });
    if (t) {
      if (t.status === "ready_approval") return v("waiting", "green", "Klar");
      if (t.status === "waiting_owner") return v("waiting", "amber_pulse", "Venter dig");
      if (t.status === "running") return v("working", "warm", "Arbejder");
      if (t.status === "cooldown_hold" || (r === "claude" && cool)) return v("waiting", "amber_pulse", "Claude pause");
      if (t.status === "queued") return v("waiting", "amber_pulse", "I kø");
      if (t.status === "failed") return v("waiting", "amber_pulse", "Fejlede");
      // A finished step the owner has not looked at yet: ready for the next step
      return v("waiting", t.status === "done" && t.unseen ? "green" : "soft_white", "Klar");
    }
    // No task from the office: somebody worked directly in a terminal, or Grok wrote on its own
    const e = r === "local_pc" ? undefined : this.ext.get(`${r}:${deskId}`), last = [...l].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (e && (!last || Date.parse(e.updatedAt ?? "") > Date.parse(last.updatedAt)) && (e.state === "working" || e.state === "waiting")) {
      const s = clamp(String(e.summary ?? "")), base = { taskId: null, summary: s };
      if (e.state === "working") return { state: "working", lamp: "warm", badge: "Arbejder", ...base };
      return e.approval?.required || e.lamp === "soft_white" || e.lamp === "green" ? { state: "waiting", lamp: "green", badge: "Klar", ...base } : { state: "waiting", lamp: "amber_pulse", badge: "Venter dig", ...base };
    }
    return { state: "idle", lamp: "off", badge: "Ledig", taskId: null, summary: "" };
  }

  private gameRoots(): string[] {
    const home = os.homedir();
    return [this.cfg.gamesRoot, path.join(home, "Downloads", "pf-studio", "pf-studio", "produktion"), path.join(home, "Documents", "pf-studio", "produktion")].filter(Boolean);
  }

  /** A pipeline start puts a new game folder in produktion\ (gamesRoot or the known produktion folder) instead of the office's own files */
  private placeInProduktion(d: DeskDef): void {
    if (!d.match) return;
    const known = this.spaces.get(d.id);
    const internal = path.join(this.root, "departments", floorId(d.floor), "projects", d.folder);
    if (known && fs.existsSync(known) && path.resolve(known) !== path.resolve(internal)) return;
    const own = this.cfg.projectWorkspaces[d.id];
    if (own && fs.existsSync(own)) return;
    const roots = this.gameRoots();
    for (const r of this.gameSearchRoots()) if (listDir(r).some((e) => e.isDirectory() && d.match!.test(e.name))) return; // already has a folder
    const target = roots.find((r) => fs.existsSync(r) && fs.statSync(r).isDirectory());
    if (!target) return;
    try {
      const dir = path.join(target, d.folder);
      fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
      this.spaces.set(d.id, dir);
    } catch { /* not writable: the office's own folder is used as before */ }
  }

  /** The produktion folders, and the pf-studio folder above each of them: older games such as Stormwatch lie beside produktion (stormwatch_upload, ...) */
  private gameSearchRoots(): string[] {
    const roots = this.gameRoots();
    return [...roots, ...roots.filter((r) => path.basename(r).toLowerCase() === "produktion").map((r) => path.dirname(r))];
  }

  /** When several folders beside produktion carry the game's name, the one with the game itself (frontend, START_HER.md, TRIN files) */
  private bestGameFolder(dirs: string[]): string {
    const score = (dir: string) => { const n = listDir(dir).map((e) => e.name); return (n.some((x) => /^(frontend|2_frontend)$/i.test(x)) ? 4 : 0) + (n.some((x) => /^START_HER\.md$/i.test(x)) ? 2 : 0) + (n.some((x) => /^TRIN_\d/i.test(x)) ? 1 : 0); };
    return dirs.map((dir, i) => ({ dir, i, s: score(dir) + (/upload/i.test(path.basename(dir)) ? 0.5 : 0) })).sort((a, b) => b.s - a.s || a.i - b.i)[0].dir;
  }

  /** Config first, then an existing game folder on this computer, then a new folder in the office's own files */
  workspace(d: DeskDef): string {
    const known = this.spaces.get(d.id);
    if (known && fs.existsSync(known)) return known;
    const own = this.cfg.projectWorkspaces[d.id];
    let dir = own && fs.existsSync(own) ? own : "";
    if (!dir && d.match) {
      for (const r of this.gameSearchRoots()) {
        const hits = listDir(r).filter((e) => e.isDirectory() && d.match!.test(e.name)).map((e) => path.join(r, e.name));
        if (!hits.length) continue;
        dir = hits.length === 1 ? hits[0] : this.bestGameFolder(hits);
        const inner = listDir(dir); // unpacked twice: the game lies one folder further in
        if (inner.length === 1 && inner[0].isDirectory() && !/^(2_)?frontend$/i.test(inner[0].name)) dir = path.join(dir, inner[0].name); // a lone frontend folder is part of the game, not a second unpacking
        break;
      }
    }
    dir ||= path.join(this.root, "departments", floorId(d.floor), "projects", d.folder);
    fs.mkdirSync(dir, { recursive: true });
    this.spaces.set(d.id, dir);
    return dir;
  }

  private approval(a?: { required?: boolean; kind?: string; title?: string }): Approval {
    const kind = KINDS.find((k) => k === a?.kind) ?? null;
    return a?.required ? { required: true, kind, title: clamp(a.title ?? "", 60), status: "pending" } : { required: false, kind: null, status: null };
  }
  private grokFiles(deskId: string): string[] { return [...new Set(this.tasks.filter((t) => t.deskId === deskId && t.runner === "grok").flatMap((t) => t.resultFiles))]; }
  private newestGrok(deskId: string): Task | undefined { return this.tasks.filter((t) => t.deskId === deskId && t.runner === "grok" && t.status !== "cancelled" && t.holdReason !== "grok").at(-1); }
  private find(id: string): Task | undefined { return this.tasks.find((t) => t.id === id); }
  private patch(t: Task, p: Partial<Task>): void { Object.assign(t, p, { updatedAt: now() }); this.save(); }
  private stamp(): string { const d = new Date(), p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }
  private remember(): void { try { writeJson(path.join(this.root, "kontoret-memory.json"), this.memory); } catch { /* saved again with the next change */ } }
  private claudeLimit(): number {
    const n = Math.max(1, this.cfg.claudeMaxConcurrent ?? 2);
    return quotaTight(this.memory) ? 1 : n;
  }
  private refreshClaudeUsage(): boolean {
    const before = JSON.stringify({ q: [this.memory.fiveHourPct, this.memory.sevenDayPct, this.memory.limitStatus, this.memory.fiveHourResetsAt, this.memory.sevenDayResetsAt], l: this.localUsage });
    if (expireQuota(this.memory)) this.remember();
    this.localUsage = cachedLocalClaudeUsage(this.cfg.claudeDir);
    return before !== JSON.stringify({ q: [this.memory.fiveHourPct, this.memory.sevenDayPct, this.memory.limitStatus, this.memory.fiveHourResetsAt, this.memory.sevenDayResetsAt], l: this.localUsage });
  }
  private takeUsage(u: ClaudeStreamUsage): void {
    if (u.kind === "rate_limit") { applyRateLimit(this.memory, u); expireQuota(this.memory); this.remember(); this.save(); return; }
    const day = now().slice(0, 10);
    if (this.memory.costDay !== day) Object.assign(this.memory, { costDay: day, costTodayUsd: 0 });
    this.memory.costTodayUsd = (this.memory.costTodayUsd ?? 0) + (u.costUsd ?? 0);
    if (u.model) this.localUsage = { ...this.localUsage, activeModel: u.model };
    this.memory.usageUpdatedAt = now(); this.remember(); this.save();
  }
  private save(wait = 60): void {
    this.stateTimer ??= setTimeout(() => { try { this.write(); } catch { this.stateTimer = null; if (!this.closing) this.save(1000); } }, wait); // locked by a sync program: try again
  }

  private write(): void {
    this.stateTimer = null;
    // Finished tasks beyond the newest 30 of a desk are put away
    for (const d of DESKS) {
      const old = this.tasks.filter((t) => t.deskId === d.id && !OPEN.includes(t.status) && !t.unseen).slice(0, -30);
      if (!old.length) continue;
      fs.appendFileSync(path.join(path.dirname(this.deptFile(d.floor)), "archive.jsonl"), old.map((t) => `${JSON.stringify(t)}\n`).join(""));
      this.tasks = this.tasks.filter((t) => !old.includes(t));
    }
    for (const f of ACTIVE_FLOORS) {
      const tasks = this.tasks.filter((t) => deskById(t.deskId)!.floor === f), text = JSON.stringify(tasks);
      if (this.lastTasks.get(f) === text) continue;
      writeJson(this.deptFile(f), { schemaVersion: SCHEMA, floor: f, department: floorId(f), revision: this.revision + 1, updatedAt: now(), tasks });
      this.lastTasks.set(f, text);
    }
    this.revision++;
    this.lastState = this.build();
    writeJson(path.join(this.root, "kontoret-state.json"), this.lastState);
    const u = JSON.stringify(this.lastState.usage); if (u !== this.lastUsage) { writeJson(this.usageFile, this.lastState.usage); this.lastUsage = u; }
    this.host.emit(this.lastState);
  }
}
