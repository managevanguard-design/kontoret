import fs from "node:fs";
import path from "node:path";
import type { DeskDef } from "../src/shared/registry";
import { STEPS, clamp, type Progress } from "../src/shared/types";
import { listDir, readJson } from "./files";

/** The workshop's ticks and the step in MASTER_PIPELINE.md each of them belongs to */
const TICK: Record<string, number> = { ide: 1, prototype: 2, stil: 3, kerne: 4, grafik: 5, lyd: 6, matematik: 7, telefon: 8, sendt: 9 };
interface Studio { spil?: { id: string; navn?: string; flueben?: string[]; note?: string; pause?: boolean }[] }
interface Report { flueben?: string[] | null; punkter?: Record<string, { g?: string; ok?: boolean | null }> }
const text = (f: string, n = 1500): string => { try { return fs.readFileSync(f, "utf8").slice(0, n); } catch { return ""; } };

/** How far a game is, read from its own files. A step counts only when its gate is passed, so the step being worked on is not counted. */
export function progressFor(d: DeskDef, dir: string | null, roots: string[]): Progress | null {
  if (!d.match) return null;
  let entry: NonNullable<Studio["spil"]>[number] | undefined, report: Report | null = null;
  for (const r of roots) {
    entry = readJson<Studio>(path.join(r, "VAERKSTED", "studie.json"))?.spil?.find((g) => d.match!.test(g.id) || d.match!.test(g.navn ?? ""));
    if (entry) { report = readJson<Report>(path.join(r, "VAERKSTED", "rapporter", path.basename(entry.id), "status.json")); break; }
  }
  if (!dir && !entry) return null;
  const done = new Set<number>(), names = dir ? listDir(dir).map((e) => e.name) : [], has = (re: RegExp) => names.some((n) => re.test(n));
  for (const t of report?.flueben ?? entry?.flueben ?? []) if (TICK[t]) done.add(TICK[t]);
  const points = Object.values(report?.punkter ?? {}), maths = points.filter((p) => p.g === "Matematik");
  if (maths.length && maths.every((p) => p.ok === true)) { done.add(2); done.add(7); }
  if (report?.punkter?.["Spillet kan bygges"]?.ok === true) done.add(4);
  // TRIN_4.md or TRIN_1_3.md: that step has been built, and its gate waits for the owner
  const files = names.flatMap((n) => { const m = /^TRIN_(\d)(?:_(\d))?\.md$/i.exec(n); return m ? [{ n, step: Number(m[2] ?? m[1]) }] : []; }).sort((a, b) => b.step - a.step), top = files[0];
  let waits = false;
  if (top) {
    for (let i = 1; i <= 9; i++) if (i < top.step) done.add(i); else done.delete(i);
    waits = /venter på/i.test(text(path.join(dir!, top.n))) || new RegExp(`trin ${top.step}[^*]{0,160}venter på`, "i").test(text(path.join(dir!, "START_HER.md")));
  } else if (!done.size) { // only folders to go by
    if (has(/^(START_HER\.md|design)$/i)) done.add(1);
    if (has(/^(matematik|math|1_math)$/i)) done.add(2);
    if (has(/^(grafik|design|assets)$/i)) done.add(3);
    if (has(/^(frontend|2_frontend)$/i)) done.add(4);
  }
  let step = 1; while (step < 9 && done.has(step)) step++;
  return { step, name: STEPS[step - 1], done: [...done].sort((a, b) => a - b), pct: Math.round((done.size / 9) * 100), waits, note: clamp(entry?.note ?? "", 90), paused: entry?.pause === true };
}
