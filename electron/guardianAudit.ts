import path from "node:path";
import { ACTIVE_FLOORS, BRIDGES, FLOORS, deskById } from "../src/shared/registry";
import { clamp, type Finding, type KontoretState, type Task } from "../src/shared/types";
import { writeAtomic, writeJson } from "./files";

const H = 3600_000;
const SEVERITY = ["LOCKED", "DRIFT", "STALLED", "BLOCKED", "COST", "RESEARCH", "MISSING", "BLOAT"];

export interface AuditInput {
  state: KontoretState;
  tasks: Task[];
  /** Status files that could not be read as JSON, as desk ids */
  broken: string[];
  now?: number;
}

/** Plain rules over the local files. No model is asked, so an audit costs nothing. */
export function audit({ state, tasks, broken, now = Date.now() }: AuditInput): Finding[] {
  const out: Finding[] = [];
  const add = (deskId: string, code: string, text: string) => out.push({ floor: deskById(deskId)?.floor ?? 0, deskId, code, text: clamp(text, 90) });
  const name = (id: string) => deskById(id)?.title ?? id;
  const age = (t: Task) => now - Date.parse(t.updatedAt);
  const span = (ms: number) => (ms >= 48 * H ? `${Math.floor(ms / (24 * H))} dage` : `${Math.floor(ms / H)} timer`);

  for (const id of broken) add(id, "DRIFT", `${name(id)}: statusfilen kan ikke læses.`);
  for (const d of Object.values(state.desks)) if (d.kind === "project" && !BRIDGES.every((b) => d.bridges.includes(b))) add(d.id, "LOCKED", `${d.title} er ikke åben for alle tre.`);
  for (const t of tasks) {
    const n = name(t.deskId), a = age(t);
    if (t.status === "running" && a > 2 * H) add(t.deskId, "STALLED", `${n} har stået stille i ${span(a)}.`);
    if (t.status === "queued" && t.holdReason !== "grok" && a > 24 * H) add(t.deskId, "STALLED", `${n} har ligget i kø i ${span(a)}.`);
    if (t.status === "cooldown_hold" && state.claude.resetsAt && now > Date.parse(state.claude.resetsAt) + H / 2) add(t.deskId, "STALLED", `${n} burde være startet igen.`);
    if (t.status === "waiting_owner" && a > 48 * H) add(t.deskId, "BLOCKED", `${n} har ventet på dig i ${span(a)}.`);
    if (t.status === "ready_approval" && a > 72 * H) add(t.deskId, "BLOCKED", `${n} mangler din godkendelse på ${span(a)}.`);
  }
  const by = new Map<string, Task[]>();
  for (const t of tasks) if (now - Date.parse(t.createdAt) < 24 * H && t.prompt) { const k = `${t.deskId}|${t.runner}|${t.prompt.trim().toLowerCase()}`; by.set(k, [...(by.get(k) ?? []), t]); }
  for (const l of by.values()) if (l.length > 3) add(l[0].deskId, "COST", `${name(l[0].deskId)}: samme opgave sendt ${l.length} gange i dag.`);
  for (const id of new Set(tasks.map((t) => t.deskId))) {
    const l = tasks.filter((t) => t.deskId === id), failed = l.filter((t) => t.status === "failed" && age(t) < 24 * H).length, done = l.filter((t) => t.status === "done").length;
    if (failed > 3) add(id, "COST", `${name(id)} er fejlet ${failed} gange i dag.`);
    if (done > 30) add(id, "BLOAT", `${name(id)} har ${done} færdige opgaver liggende.`);
  }
  return out.sort((a, b) => a.floor - b.floor || SEVERITY.indexOf(a.code) - SEVERITY.indexOf(b.code));
}

/** At most three points for each floor */
export const brief = (f: Finding[]): Finding[] => ACTIVE_FLOORS.flatMap((n) => f.filter((x) => x.floor === n).slice(0, 3));

export function writeAudit(root: string, findings: Finding[], trigger: string): void {
  const shown = brief(findings), at = new Date().toISOString();
  writeJson(path.join(root, "guardian", "audit-latest.json"), { schemaVersion: "1.0.0", visitAt: at, trigger, findings: shown, total: findings.length });
  const md = shown.length
    ? ACTIVE_FLOORS.filter((n) => shown.some((x) => x.floor === n)).map((n) => `## ${n}. ${FLOORS[n].label}\n${shown.filter((x) => x.floor === n).map((x) => `- ${x.text}`).join("\n")}`).join("\n\n")
    : "Alt i orden.";
  writeAtomic(path.join(root, "guardian", "audit-latest.md"), `# Guardian Angels\n\n${md}\n`);
}
