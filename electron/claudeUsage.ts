import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type LimitStatus = "allowed" | "allowed_warning" | "rejected";

/** Live snapshot from a Claude Code stream-json event. Never includes secrets. */
export interface ClaudeStreamUsage {
  kind: "rate_limit" | "result";
  status?: LimitStatus | null;
  rateLimitType?: string | null;
  utilizationPct?: number | null;
  resetsAt?: string | null;
  fiveHourPct?: number | null;
  fiveHourResetsAt?: string | null;
  sevenDayPct?: number | null;
  sevenDayResetsAt?: string | null;
  costUsd?: number;
  tokens?: number;
  model?: string | null;
}

export interface LocalClaudeUsage {
  tokens5h: number;
  tokensToday: number;
  costTodayUsd: number;
  activeModel: string | null;
}

export interface QuotaMemory {
  fiveHourPct?: number | null;
  fiveHourResetsAt?: string | null;
  sevenDayPct?: number | null;
  sevenDayResetsAt?: string | null;
  limitStatus?: LimitStatus | null;
  usageUpdatedAt?: string | null;
}

const DAY = 24 * 3_600_000, FIVE_H = 5 * 3_600_000, CACHE_MS = 30_000;
const SYNTH = /synthetic|^<|>$/i;
let cache: { key: string; at: number; value: LocalClaudeUsage } | null = null;

/** Unix seconds, unix milliseconds, or an ISO timestamp. */
export function resetsAtIso(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "string" && Number.isNaN(Number(v))) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n < 1e12 ? n * 1000 : n).toISOString();
}

/** 0..1 fraction or 0..100 percentage, rounded to 0..100. */
export function utilizationPct(v: unknown): number | null {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.max(0, Math.min(100, Math.round(n <= 1 ? n * 100 : n)));
}

const tokenSum = (u: Record<string, unknown> | null | undefined): number => {
  if (!u || typeof u !== "object") return 0;
  return ["input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "inputTokens", "outputTokens", "cacheReadInputTokens", "cacheCreationInputTokens"]
    .reduce((s, k) => s + (Number(u[k]) || 0), 0);
};

const modelName = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && !SYNTH.test(s) ? s : null;
};

export function parseRateLimitEvent(e: Record<string, unknown> | null | undefined): ClaudeStreamUsage | null {
  if (!e || e.type !== "rate_limit_event") return null;
  const r = (e.rate_limit_info ?? e.rateLimitInfo ?? {}) as Record<string, unknown>;
  const status = r.status === "allowed" || r.status === "allowed_warning" || r.status === "rejected" ? r.status : null;
  const kind = String(r.rateLimitType ?? r.rate_limit_type ?? "");
  const pct = utilizationPct(r.utilization ?? r.utilizationPct);
  const resetsAt = resetsAtIso(r.resetsAt ?? r.resets_at);
  const out: ClaudeStreamUsage = { kind: "rate_limit", status, rateLimitType: kind || null, utilizationPct: pct, resetsAt };
  if (/five.?hour|5.?h/i.test(kind) || !kind) { out.fiveHourPct = pct; out.fiveHourResetsAt = resetsAt; }
  if (/seven.?day|7.?d|week/i.test(kind)) { out.sevenDayPct = pct; out.sevenDayResetsAt = resetsAt; }
  return out;
}

export function parseResultUsage(e: Record<string, unknown> | null | undefined): ClaudeStreamUsage | null {
  if (!e || e.type !== "result") return null;
  const usage = (e.usage ?? {}) as Record<string, unknown>;
  const models = e.modelUsage && typeof e.modelUsage === "object" ? Object.keys(e.modelUsage as object) : [];
  const model = modelName(e.model) ?? models.map(modelName).find(Boolean) ?? null;
  return { kind: "result", costUsd: Number(e.total_cost_usd ?? e.totalCostUsd ?? 0) || 0, tokens: tokenSum(usage), model };
}

/** Drop a quota window once its reset time has passed. */
export function expireQuota(m: QuotaMemory, now = Date.now()): boolean {
  let changed = false;
  if (m.fiveHourResetsAt && Date.parse(m.fiveHourResetsAt) <= now) { m.fiveHourPct = null; m.fiveHourResetsAt = null; changed = true; }
  if (m.sevenDayResetsAt && Date.parse(m.sevenDayResetsAt) <= now) { m.sevenDayPct = null; m.sevenDayResetsAt = null; changed = true; }
  if (changed && m.fiveHourPct == null && m.sevenDayPct == null && m.limitStatus !== "rejected") m.limitStatus = m.limitStatus === "allowed_warning" ? null : m.limitStatus;
  return changed;
}

export function applyRateLimit(m: QuotaMemory, u: ClaudeStreamUsage, at = new Date().toISOString()): void {
  if (u.kind !== "rate_limit") return;
  if (u.status) m.limitStatus = u.status;
  if (u.fiveHourPct != null) { m.fiveHourPct = u.fiveHourPct; if (u.fiveHourResetsAt) m.fiveHourResetsAt = u.fiveHourResetsAt; }
  if (u.sevenDayPct != null) { m.sevenDayPct = u.sevenDayPct; if (u.sevenDayResetsAt) m.sevenDayResetsAt = u.sevenDayResetsAt; }
  m.usageUpdatedAt = at;
}

export function quotaTight(m: QuotaMemory): boolean {
  return m.limitStatus === "allowed_warning" || (m.fiveHourPct ?? 0) >= 85 || (m.sevenDayPct ?? 0) >= 85;
}

function walkJsonl(dir: string, cutoff: number, out: string[]): void {
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name === ".credentials.json" || e.name === "credentials.json") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkJsonl(p, cutoff, out);
    else if (e.isFile() && e.name.endsWith(".jsonl")) {
      try { if (fs.statSync(p).mtimeMs >= cutoff) out.push(p); } catch { /* gone */ }
    }
  }
}

const localMidnight = (now: number) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); };
const lineTime = (j: Record<string, unknown>, fallback: number) => {
  const t = Date.parse(String(j.timestamp ?? j.ts ?? ""));
  return Number.isNaN(t) ? fallback : t;
};

/** Reads recent Claude Code session logs. Never opens credential or auth files. */
export function readLocalClaudeUsage(claudeDir = path.join(os.homedir(), ".claude"), now = Date.now()): LocalClaudeUsage {
  const root = path.join(claudeDir, "projects"), cutoff = now - DAY, midnight = localMidnight(now), five = now - FIVE_H;
  const files: string[] = [];
  walkJsonl(root, cutoff, files);
  const costs = new Map<string, { cost: number; at: number }>();
  let tokens5h = 0, tokensToday = 0, activeModel: string | null = null, modelAt = 0;
  for (const file of files) {
    let text = "", mtime = now;
    try { mtime = fs.statSync(file).mtimeMs; text = fs.readFileSync(file, "utf8"); } catch { continue; }
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let j: Record<string, unknown>;
      try { j = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
      const at = lineTime(j, mtime);
      if (j.type === "cost-state") {
        const id = String(j.sessionId ?? j.session_id ?? file), cost = Number(j.totalCostUSD ?? j.total_cost_usd ?? 0) || 0;
        const prev = costs.get(id);
        if (!prev || at >= prev.at) costs.set(id, { cost, at });
        continue;
      }
      const msg = (j.message && typeof j.message === "object" ? j.message : j) as Record<string, unknown>;
      const usage = (msg.usage ?? j.usage) as Record<string, unknown> | undefined;
      const n = tokenSum(usage);
      if (n) {
        if (at >= five) tokens5h += n;
        if (at >= midnight) tokensToday += n;
      }
      const model = modelName(msg.model ?? j.model);
      if (model && at >= modelAt) { activeModel = model; modelAt = at; }
    }
  }
  let costTodayUsd = 0;
  for (const c of costs.values()) if (c.at >= midnight) costTodayUsd += c.cost;
  return { tokens5h, tokensToday, costTodayUsd, activeModel };
}

export function cachedLocalClaudeUsage(claudeDir?: string, now = Date.now()): LocalClaudeUsage {
  const dir = claudeDir || path.join(os.homedir(), ".claude");
  if (cache && cache.key === dir && now - cache.at < CACHE_MS) return cache.value;
  const value = readLocalClaudeUsage(dir, now);
  cache = { key: dir, at: now, value };
  return value;
}

export function clearClaudeUsageCache(): void { cache = null; }
