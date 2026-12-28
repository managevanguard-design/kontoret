import { deskById } from "./registry";
import { STEPS, type DeskDetail, type DeskView, type KontoretState, type LocalJob, type Progress, type StormwatchFinding } from "./types";
import { PIPELINE, atSubmission, currentStep, engineFor, orchestratePrompt, pipelineStep, stormwatchFixPrompt, stormwatchGate, stormwatchLines } from "./pipelineOrchestrator";

export { PIPELINE, orchestratePrompt, engineFor } from "./pipelineOrchestrator";

const KEY = "kontoret.gamestart.";
/** Desks where the owner has pressed "Start produktion" on this computer */
export function gameStarted(id: string): boolean {
  try { return localStorage.getItem(KEY + id) === "1"; } catch { return false; }
}
export function markGameStarted(id: string): void {
  try { localStorage.setItem(KEY + id, "1"); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent("kontoret-gamestart", { detail: id }));
}
/** Grok Visuals is a desk without a game of its own, so it has no pipeline */
export const isGame = (d: DeskView | undefined): boolean => Boolean(d && d.kind === "project" && d.floor === 1 && deskById(d.id)?.match);

/** A game desk whose pipeline has not begun: no production folder yet, or a folder with no passed gates */
export function readyToStart(d: DeskView | undefined): boolean {
  if (!d || !isGame(d)) return false;
  if (d.progress?.paused) return false;
  return !d.progress || d.progress.done.length === 0;
}
/**
 * Core loop, state 1: the game has NEVER been in production.
 * No production folder, or no passed gates, and nobody has pressed "Start produktion" and nothing is running there.
 */
export function neverStarted(d: DeskView | undefined): boolean {
  if (!readyToStart(d) || !d) return false;
  if (gameStarted(d.id) || d.progress?.waits || (d.progress?.step ?? 1) > 1) return false;
  return !(d.activeTaskIds?.length);
}
/** Core loop, state 2: the game is in production (started here, running, paused, or has passed gates) */
export function inProduction(d: DeskView | undefined): boolean {
  return isGame(d) && !neverStarted(d);
}

/** Plain Danish description of what each pipeline step does, free of file names and jargon */
export const STEP_PLAIN: readonly string[] = PIPELINE.map((s) => s.goal);

export interface NextStep {
  /** The step the action starts. After a yes that is the step after the one that waited. */
  run: number;
  /** The step being worked towards, 1-9 */
  step: number;
  name: string;
  /** True when all nine steps are passed */
  finished: boolean;
  /** One plain sentence: where the game is */
  phase: string;
  /** One plain sentence: the single next thing that moves the game forward */
  next: string;
  /** Label of the one action, or null when nothing should be started right now */
  action: string | null;
  /** What kind of action it is */
  kind: "run" | "approve" | "wait" | "missing" | "done";
  /** Short line for the 3D desk monitor, e.g. "Næste: Trin 4 · Spilbar kerne" */
  monitor: string;
  /** Stormwatch pre-flight findings in the game's files */
  stormwatch: StormwatchFinding[];
  /** Trin 9 is blocked until the Stormwatch findings are fixed */
  blocked: boolean;
}

/** Where the game is, and the single next step toward ready-for-upload */
function baseNextStep(d: DeskView): Omit<NextStep, "monitor" | "stormwatch" | "blocked" | "run"> {
  const p: Progress | null = d.progress;
  const done = new Set(p?.done ?? []);
  const step = currentStep(p);
  const name = pipelineStep(step).name;
  if (p && done.size >= 9) return { step: 9, name: STEPS[8], finished: true, phase: "Alle 9 trin er færdige.", next: "Spillet er klar til upload.", action: null, kind: "done" };
  const phase = p ? `Trin ${step} af 9 · ${name} · ${done.size} af 9 trin færdige` : "Produktionen er startet · trin 1 af 9 · Idé";
  // Work in progress comes first, or a second click would start the same step again
  const busy = (d.activeTaskIds?.length ?? 0) > 0 || d.state === "working";
  if (busy) return { step, name, finished: false, phase, next: `Der arbejdes på trin ${step}: ${name}. ${STEP_PLAIN[step - 1]} Du skal ikke gøre noget lige nu.`, action: null, kind: "wait" };
  // Known by the workshop, but its files are somewhere else: starting here would build it again from nothing
  if (p && done.size && p.stormwatch === null) return { step, name, finished: false, phase, next: "Spillets mappe ligger ikke i produktion. Flyt den dertil, så kan næste trin starte.", action: null, kind: "missing" };
  if (p?.paused) return { step, name, finished: false, phase: phase + " · sat på pause", next: `Produktionen er sat på pause. Næste skridt er at fortsætte med trin ${step}: ${name}.`, action: "Fortsæt produktionen", kind: "run" };
  if (p?.waits) return { step, name, finished: false, phase, next: `Trin ${step} (${name}) er lavet og venter på dit ja${step < 9 ? `. Derefter starter trin ${step + 1}: ${pipelineStep(step + 1).name}` : ". Kun du sender spillet ind"}.`, action: step < 9 ? "Godkend og fortsæt" : "Jeg har sendt spillet ind", kind: "approve" };
  return { step, name, finished: false, phase, next: `Næste skridt er trin ${step}: ${name}. ${STEP_PLAIN[step - 1]}`, action: step === 1 && !done.size && !p ? "Start trin 1" : "Kør næste skridt", kind: "run" };
}

/**
 * Where the game is, and the single next step toward ready-for-upload, including the Stormwatch pre-flight.
 * Findings are always reported; at trin 9 (Indsendelse) they block the step and send the work back to fixing the flagged files.
 */
export function nextStep(d: DeskView): NextStep {
  const b = baseNextStep(d), g = stormwatchGate(d.progress);
  const blocked = g.blocked && (b.finished || atSubmission(d.progress));
  if (blocked) {
    const files = [...new Set(g.findings.map((f) => f.file))];
    const busy = (d.activeTaskIds?.length ?? 0) > 0 || d.state === "working";
    return {
      run: 9, step: 9, name: STEPS[8], finished: false, blocked: true, stormwatch: g.findings,
      phase: `Trin 9 af 9 · ${STEPS[8]} · blokeret af Stormwatch-kontrollen`,
      next: `Stormwatch-kontrollen har fundet ${g.findings.length} fejl i ${files.length} fil${files.length === 1 ? "" : "er"}. Trin 9 (Indsendelse) er blokeret, til de er rettet. Næste skridt er at rette: ${files.slice(0, 4).join(", ")}${files.length > 4 ? " m.fl." : ""}.`,
      action: busy ? null : "Ret Stormwatch-fejl",
      kind: busy ? "wait" : "run",
      monitor: "Næste: Ret Stormwatch-fejl før trin 9",
    };
  }
  const monitor = b.finished ? "Klar til upload" : b.kind === "approve" ? `Venter på dit ja: Trin ${b.step} · ${b.name}` : b.kind === "missing" ? "Mangler spilmappen" : b.kind === "wait" ? `I gang: Trin ${b.step} · ${b.name}` : `Næste: Trin ${b.step} · ${b.name}`;
  return { ...b, run: b.kind === "approve" ? Math.min(9, b.step + 1) : b.step, monitor, stormwatch: g.findings, blocked: false };
}

/** Lines for "Aktuel status": the Stormwatch findings, in plain Danish */
export function stormwatchStatus(n: NextStep): string[] {
  return n.stormwatch.length ? stormwatchLines(n.stormwatch, 8) : [];
}

/** The instruction sent to the helper for one step, built by the pipeline orchestrator with every standard attached. Never shown to the owner. */
export function stepPrompt(project: string, n: NextStep, start = false): string {
  if (n.blocked) return stormwatchFixPrompt(project, n.stormwatch);
  return orchestratePrompt(project, n.run, n.kind === "approve" ? "approve" : start || n.step === 1 ? "start" : "continue");
}

/** True when the helper for this step cannot work right now */
export function aiUnavailable(state: KontoretState | null | undefined, runner: "claude" | "grok" | "local_pc"): boolean {
  if (!state || runner === "local_pc") return false;
  if (runner === "claude") return Boolean(state.claude.cooldown || state.claude.loggedIn === false || !state.claude.installed);
  return state.usage?.grokCapacity === "red";
}

/** Local continuation when Claude/Grok cannot take the next step. Empty while AI is available, except the local-only note on steps 7-8. */
export function localFallbackFor(desk: DeskView, detail: Pick<DeskDetail, "jobs" | "workshop">, state: KontoretState | null): { note: string | null; job: LocalJob | null } {
  const n = nextStep(desk), engine = engineFor(n.run, desk);
  if ((n.run === 7 || n.run === 8) && detail.workshop) return { note: "Kører lokalt (uden AI)", job: null };
  if (n.kind !== "run" || !aiUnavailable(state, engine)) return { note: null, job: null };
  const job = detail.jobs.find((j) => j.id === "vaerksted") ?? detail.jobs.find((j) => /test/.test(j.id)) ?? detail.jobs[0] ?? (detail.workshop ? { id: "vaerksted", label: "Kør det hele" } : null);
  return job ? { note: "AI er ikke tilgængelig. Du kan fortsætte lokalt.", job } : { note: null, job: null };
}

/** What is already in place before step 1, judged from the real desk state */
export function prepItems(d: DeskView, hasArt: boolean): { text: string; ok: boolean }[] {
  return [
    { text: "Konceptboard og plakat", ok: hasArt },
    { text: d.progress ? "Spilmappen er fundet på pc'en" : "Spilmappen er ikke på pc'en endnu", ok: Boolean(d.progress) },
    { text: "Ingen porte er godkendt endnu", ok: false },
  ];
}
