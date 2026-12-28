import type { Runner } from "./registry";

export const SCHEMA = "1.1.0";
export type Lamp = "off" | "warm" | "amber_pulse" | "soft_white" | "green";
export type TaskStatus =
  | "queued" | "running" | "waiting_owner" | "cooldown_hold"
  | "ready_approval" | "done" | "failed" | "cancelled";
export type ApprovalKind = "publish" | "pricing" | "external_message" | "spend";

export interface Approval {
  required: boolean;
  kind: ApprovalKind | null;
  title?: string;
  status: "pending" | "approved" | "rejected" | null;
}

/** Something a runner needs an answer to before it can go on */
export interface Ask {
  id: string;
  kind: "permission" | "question";
  title: string;
  detail: string;
  options?: string[];
  /** False when the action must be asked about every time */
  canAlways?: boolean;
}

export interface Task {
  id: string;
  deskId: string;
  runner: Runner;
  agent: string;
  workspacePath: string;
  prompt: string;
  status: TaskStatus;
  holdReason: "cooldown" | "grok" | null;
  grokEligible: boolean;
  routedFrom: Runner | null;
  parallelGroup: string | null;
  sessionId: string | null;
  approval: Approval;
  resultFiles: string[];
  summary: string;
  /** The runner's last full answer, shown only when it is opened */
  reply?: string;
  /** The question to the owner in full, when the runner ended with one */
  needs?: string;
  /** A finished delivery the owner has not looked at yet */
  unseen?: boolean;
  /** The owner marked it as urgent: only then may Claude's work be offered to Grok */
  urgent?: boolean;
  /** A command this computer runs itself, without any AI */
  job?: string;
  createdBy: "owner" | Runner;
  createdAt: string;
  updatedAt: string;
}

export interface RunnerView {
  state: "idle" | "working" | "waiting";
  lamp: Lamp;
  badge: string;
  taskId: string | null;
  summary: string;
}

/** How far the current step has come, while a helper is still working */
export interface LiveProgress {
  kind: "claude" | "workshop" | "grok";
  pct: number | null;
  indeterminate?: boolean;
  label: string;
  startedAt: string;
  lastActivityAt: string;
  turn?: number;
  maxTurns?: number;
  substep?: number;
  substeps?: number;
}

/** The nine steps of MASTER_PIPELINE.md */
export const STEPS = ["Idé", "Prototype", "Grafisk retning", "Spilbar kerne", "Grafik og bevægelse", "Lyd", "Endelig matematik", "Fuld kontrol", "Indsendelse"] as const;
export interface Progress {
  /** The step being worked on, 1-9 */
  step: number; name: string;
  /** Steps whose gate is passed */
  done: number[]; pct: number;
  /** The step is built and waits for the owner */
  waits: boolean; note: string; paused: boolean;
  /** Stormwatch pre-flight scan of the game's frontend files (v0.4.2). Null when the game folder is not on this computer. */
  stormwatch?: StormwatchScan | null;
}

export type StormwatchRule = "gradient" | "emoji" | "font" | "animation" | "bonus_symbol";
export interface StormwatchFinding {
  rule: StormwatchRule;
  /** Plain Danish name of the rule */
  label: string;
  /** File, relative to the game folder, with forward slashes */
  file: string;
  count: number;
  /** First line where it was found */
  line: number;
  /** Short sample of what was found */
  sample: string;
}
export interface StormwatchScan {
  /** Frontend source files that were read */
  scannedFiles: number;
  /** No blocking findings */
  clean: boolean;
  /** Number of findings (one per rule per file) */
  total: number;
  findings: StormwatchFinding[];
}

export interface DeskView {
  id: string;
  floor: number;
  title: string;
  project: string;
  kind: string;
  bridges: Runner[];
  workspacePath: string;
  defaultRunner: Runner | null;
  defaultAgent: string | null;
  state: "working" | "waiting" | "paused";
  lamp: Lamp;
  badge: string;
  /** The desk has a game that is being made. Its lamp is on also when nobody works. */
  active: boolean;
  progress: Progress | null;
  summary: string;
  runners: Record<Runner, RunnerView>;
  activeTaskIds: string[];
  updatedAt: string;
  /** Present while a step is running on this desk */
  live?: LiveProgress | null;
}

export interface Finding { floor: number; deskId: string; code: string; text: string }

export type Capacity = "green" | "yellow" | "red";
/** usage-state.json: what is left to use. Nothing in it is ever fetched from Claude or Grok. */
export interface UsageState {
  grokCapacity: Capacity;
  grokNote: string;
  grokUpdatedAt: string;
  claude: {
    status: "ready" | "cooldown"; cooldownUntil: string | null; runsToday: number; lastError: string | null;
    fiveHourPct?: number | null; fiveHourResetsAt?: string | null;
    sevenDayPct?: number | null; sevenDayResetsAt?: string | null;
    limitStatus?: "allowed" | "allowed_warning" | "rejected" | null;
    tokens5h?: number; tokensToday?: number; costTodayUsd?: number;
    activeModel?: string | null; usageUpdatedAt?: string | null;
  };
  queue: { taskId: string; deskId: string; runner: Runner; prompt: string; reason: string }[];
}
export interface LocalJob { id: string; label: string }

export interface KontoretState {
  schemaVersion: string;
  revision: number;
  updatedAt: string;
  writer: "electron";
  claude: {
    installed: boolean; loggedIn: boolean | null; cooldown: boolean; cooldownSince: string | null;
    resetsAt: string | null; runningTaskIds: string[]; queued: number; maxConcurrent: number;
  };
  grok: { transport: "webhook" | "drive"; webhookConfigured: boolean; /** What the webhook lacks. The secret itself is never here. */ missing: "url" | "secret" | null; connected: boolean; activeTasks: number };
  localPc: { openTasks: number };
  usage: UsageState;
  floors: { floor: number; id: string; label: string }[];
  desks: Record<string, DeskView>;
  approvals: { id: string; taskId: string; deskId: string; floor: number; kind: string; title: string; status: "pending"; createdAt: string }[];
  guardian: { lastVisitAt: string | null; briefPath: string; openFindings: number };
}

/** What a desk card shows on top of the state file */
export interface DeskDetail { tasks: Task[]; asks: Record<string, Ask>; grokFiles: string[]; jobs: LocalJob[]; /** There is a finished page to play */ game: boolean; /** The workshop is on this computer */ workshop: boolean }

const RANK: Record<Lamp, number> = { green: 4, soft_white: 3, amber_pulse: 2, warm: 1, off: 0 };
export const topLamp = (l: Lamp[]): Lamp => l.reduce<Lamp>((a, b) => (RANK[b] > RANK[a] ? b : a), "off");
export const clamp = (t: string, n = 42): string => {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`;
};
