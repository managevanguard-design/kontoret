import type { LiveProgress } from "../src/shared/types";

const nowIso = () => new Date().toISOString();

/** Danish action for a Claude Code tool, or while it waits for the owner */
export function claudeAction(tool: string, waiting = false): string {
  if (waiting) return "Venter på godkendelse";
  if (tool === "Read" || tool === "Glob" || tool === "Grep" || tool === "LS") return "Læser filer";
  if (tool === "Edit" || tool === "Write" || tool === "MultiEdit" || tool === "NotebookEdit") return "Skriver kode";
  if (tool === "Bash" || tool === "PowerShell") return "Kører kommando";
  if (tool === "WebSearch" || tool === "WebFetch") return "Søger info";
  return "Arbejder";
}

export function claudeLive(turn: number, maxTurns: number, action: string, startedAt: string, lastActivityAt = nowIso()): LiveProgress {
  const cap = Math.max(1, maxTurns);
  const n = Math.max(0, turn);
  return {
    kind: "claude",
    pct: Math.min(95, Math.max(6, Math.round((n / cap) * 100))),
    indeterminate: true,
    label: n < 1 ? action : `Tur ${n}/${maxTurns} · ${action}`,
    startedAt,
    lastActivityAt,
    turn: n,
    maxTurns,
  };
}

export function workshopLive(job: { nu?: number; trin?: { navn?: string; status?: string }[] } | null | undefined, startedAt: string, lastActivityAt = nowIso()): LiveProgress | null {
  const trin = job?.trin;
  if (!trin?.length) return null;
  const nu = job?.nu ?? 0;
  const name = trin.find((t) => t.status === "nu")?.navn ?? trin[nu]?.navn ?? "";
  return {
    kind: "workshop",
    pct: Math.min(99, Math.max(5, Math.round((((nu) + 0.5) / Math.max(1, trin.length)) * 100))),
    indeterminate: false,
    label: `Deltrin ${nu + 1}/${trin.length}` + (name ? ` · ${name}` : ""),
    startedAt,
    lastActivityAt,
    substep: nu + 1,
    substeps: trin.length,
  };
}

export type GrokStage = "sent" | "working" | "files";
const GROK: Record<GrokStage, { pct: number; label: string }> = {
  sent: { pct: 20, label: "Sendt til Grok" },
  working: { pct: 55, label: "Grok arbejder" },
  files: { pct: 85, label: "Filer modtaget" },
};

export function grokLive(stage: GrokStage, startedAt: string, lastActivityAt = nowIso()): LiveProgress {
  const s = GROK[stage];
  return { kind: "grok", pct: s.pct, indeterminate: true, label: s.label, startedAt, lastActivityAt };
}

export function grokStage(task: { status: string; resultFiles: string[] }, extState?: string): GrokStage {
  if (task.resultFiles.length) return "files";
  if (extState === "working") return "working";
  return "sent";
}

/** Elapsed time as "Xm Ys" */
export function elapsedLabel(startedAt: string, now = Date.now()): string {
  const ms = Math.max(0, now - Date.parse(startedAt));
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** Minutes of silence after two minutes without activity */
export function quietLabel(lastActivityAt: string, now = Date.now()): string {
  const ms = now - Date.parse(lastActivityAt);
  return ms > 120_000 ? `Stille i ${Math.max(1, Math.floor(ms / 60_000))}m` : "";
}
