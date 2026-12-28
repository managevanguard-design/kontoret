import fs from "node:fs";
import path from "node:path";
import type { DeskDef } from "../src/shared/registry";
import { STEPS, clamp, type Progress } from "../src/shared/types";
import { listDir, readJson } from "./files";

/** The workshop's ticks and the step in MASTER_PIPELINE.md each of them belongs to */
const TICK: Record<string, number> = { ide: 1, prototype: 2, stil: 3, kerne: 4, grafik: 5, lyd: 6, matematik: 7, telefon: 8, sendt: 9 };
interface Studio { spil?: { id: string; navn?: string; flueben?: string[]; note?: string; pause?: boolean }[] }
interface Report { flueben?: string[] | null; punkter?: Record<string, { g?: string; ok?: boolean | null }> }

/** The maths points in the workshop's newest report are all green */
export function mathsGreen(d: DeskDef, roots: string[], since: number): boolean {
  for (const r of roots) {
    const g = readJson<Studio>(path.join(r, "VAERKSTED", "studie.json"))?.spil?.find((x) => d.match?.test(x.id) || d.match?.test(x.navn ?? ""));
    if (!g) continue;
    const f = path.join(r, "VAERKSTED", "rapporter", path.basename(g.id), "status.json"), p = Object.values(readJson<Report>(f)?.punkter ?? {}).filter((x) => x.g === "Matematik");
    return p.length > 0 && p.every((x) => x.ok === true) && (fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0) >= since;
  }
  return false;
}

/** How far a game is, read from its own files. A step counts only when its gate is passed, so the step being worked on is not counted. */
export function progressFor(d: DeskDef, dir: string | null, roots: string[], own: { passed?: number; built?: number } = {}): Progress | null {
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
  // A step is built only when its TRIN file is on disk. What Kontoret remembered (own.built) is not proof: Claude can end its answer without writing TRIN_<n>.md
  const passed = own.passed ?? 0, built = top?.step ?? 0;
  if (top) {
    for (let i = 1; i <= 9; i++) if (i < top.step) done.add(i); else done.delete(i);
  } else if (!done.size) { // only folders to go by
    if (has(/^(START_HER\.md|design)$/i)) done.add(1);
    if (has(/^(matematik|math|1_math)$/i)) done.add(2);
    if (has(/^(grafik|design)$/i) || listDir(path.join(dir!, "assets")).length) done.add(3); // an empty assets folder is only a start
    if (has(/^(frontend|2_frontend)$/i)) done.add(4);
  }
  for (let i = 1; i <= 9; i++) if (i < built || i <= passed) done.add(i); // what the owner has said yes to in Kontoret
  let step = 1; while (step < 9 && done.has(step)) step++;
  const waits = built === step && !done.has(step); // built, so only the owner can move it on
  return { step, name: STEPS[step - 1], done: [...done].sort((a, b) => a - b), pct: Math.round((done.size / 9) * 100), waits, note: clamp(entry?.note ?? "", 90), paused: entry?.pause === true, stormwatch: scanStormwatch(dir) };
}

/* ------------------------------------------------------------------ Stormwatch pre-flight scanner (v0.4.2) */

const SCAN_EXT = new Set([".css", ".html", ".htm", ".ts", ".tsx", ".js", ".jsx", ".svelte", ".vue"]);
const SKIP_DIR = new Set(["node_modules", "dist", "build", ".git", "release", "coverage", "out", ".vite", ".cache", "__pycache__", "dist-electron"]);
const MAX_FILES = 600, MAX_BYTES = 1_500_000, MAX_DEPTH = 9;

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

const RULE_LABEL: Record<StormwatchRule, string> = {
  gradient: "CSS-gradientfyld",
  emoji: "Emoji i spil eller UI",
  font: "Standard- eller systemskrift",
  animation: "Billig animation (lineær eller layout-egenskab)",
  bonus_symbol: "Flere bonustilstande deler ét bonus-/scattersymbol",
};

const lineOf = (src: string, i: number): number => { let n = 1; for (let k = 0; k < i; k++) if (src.charCodeAt(k) === 10) n++; return n; };
const clip = (s: string, n = 70): string => { const t = s.replace(/\s+/g, " ").trim(); return t.length <= n ? t : t.slice(0, n - 1) + "…"; };

/** Comments are blanked (newlines kept) so examples in comments are not reported */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, p: string) => p + " ".repeat(m.length - p.length));
}

type Hit = { index: number; sample: string };

function gradients(src: string): Hit[] {
  const out: Hit[] = [];
  for (const m of src.matchAll(/(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(/gi)) out.push({ index: m.index!, sample: m[0] });
  return out;
}

function emojis(src: string): Hit[] {
  const out: Hit[] = [];
  // Pictographs, emoticons, symbols and dingbats, flags; (c)/(r)/tm and plain arrows are not counted
  for (const m of src.matchAll(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/gu)) { // a plain ✕ or ✓ is a character, not an emoji
    if (/[\u00A9\u00AE\u2122\u2194-\u21AA]/.test(m[0])) continue;
    out.push({ index: m.index!, sample: m[0] });
  }
  return out;
}

const GENERIC = new Set(["arial", "helvetica", "helvetica neue", "roboto", "inter", "segoe ui", "system-ui", "-apple-system", "blinkmacsystemfont", "sans-serif", "serif", "ui-sans-serif", "ui-serif", "ui-rounded", "noto sans", "liberation sans", "tahoma", "verdana", "calibri", "open sans"]);

function fonts(src: string, customFaces: Set<string>): Hit[] {
  const out: Hit[] = [];
  const check = (index: number, list: string, whole: string) => {
    const fams = list.split(",").map((f) => f.trim().replace(/^["'`]|["'`]$/g, "").replace(/!important/i, "").trim().toLowerCase()).filter(Boolean);
    if (!fams.length) return;
    const first = fams[0];
    if (/^(inherit|initial|unset|revert|var\()/.test(first)) { if (fams.some((f) => GENERIC.has(f)) && !fams.some((f) => !GENERIC.has(f) && !/^(inherit|var\()/.test(f))) out.push({ index, sample: clip(whole) }); return; }
    if (GENERIC.has(first) || !customFaces.has(first)) {
      // A family that is not a known generic one is fine when the game embeds it with @font-face or ships it as a font file
      if (GENERIC.has(first)) out.push({ index, sample: clip(whole) });
    }
  };
  for (const m of src.matchAll(/font-family\s*:\s*([^;{}\n]+)/gi)) check(m.index!, m[1], m[0]);
  for (const m of src.matchAll(/fontFamily\s*[:=]\s*["'`]([^"'`]+)["'`]/g)) check(m.index!, m[1], m[0]);
  // canvas: ctx.font = "bold 48px Arial"
  for (const m of src.matchAll(/\.font\s*=\s*["'`]([^"'`]+)["'`]/g)) {
    const fam = /\d(?:px|pt|em|rem|%)\s*(?:\/\s*\S+\s+)?(.+)$/i.exec(m[1]);
    if (fam) check(m.index!, fam[1], m[0]);
  }
  return out;
}

const LAYOUT_PROP = /^(?:top|left|right|bottom|width|height|min-width|min-height|max-width|max-height|margin(?:-[a-z]+)?|padding(?:-[a-z]+)?|inset(?:-[a-z]+)?)$/i;
const LOOP = /spin|loader|loading|rotate|progress|marquee|shimmer|scroll/i;

/** The selector or keyframes name that owns the declaration at index */
function owner(src: string, index: number): string {
  const open = src.lastIndexOf("{", index);
  if (open < 0) return "";
  const start = Math.max(src.lastIndexOf("}", open), src.lastIndexOf("{", open - 1), src.lastIndexOf(";", open)) + 1;
  return src.slice(start, open);
}

function animations(src: string): Hit[] {
  const out: Hit[] = [];
  // linear easing on UI transitions/animations, except continuous loops, spinners and progress bars
  for (const m of src.matchAll(/(transition|animation)(-timing-function)?\s*:\s*([^;{}\n]+)/gi)) {
    const val = m[3];
    if (!/(^|[\s,(])linear(\s*(\(|$|[,;!]))/i.test(val) && !/timing-function/i.test(m[2] ?? "")) continue;
    if (/timing-function/i.test(m[2] ?? "") && !/^\s*linear\b/i.test(val)) continue;
    const who = owner(src, m.index!) + " " + val;
    const infinite = /infinite/i.test(val);
    if (LOOP.test(who) || (infinite && /^animation/i.test(m[1]))) continue;
    out.push({ index: m.index!, sample: clip(m[0]) + " (lineær easing)" });
  }
  // layout-thrashing properties in transitions
  for (const m of src.matchAll(/transition(-property)?\s*:\s*([^;{}\n]+)/gi)) {
    const props = m[2].split(",").map((part) => part.trim().split(/\s+/)[0]).filter(Boolean);
    const bad = props.filter((p) => LAYOUT_PROP.test(p) || (!m[1] && p.toLowerCase() === "all"));
    if (bad.length) out.push({ index: m.index!, sample: clip(m[0]) + " (animerer " + bad.join(", ") + ")" });
  }
  // layout properties animated inside @keyframes
  for (const k of src.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{/gi)) {
    let depth = 0, end = k.index! + k[0].length - 1;
    for (let i = end; i < src.length; i++) { if (src[i] === "{") depth++; else if (src[i] === "}") { depth--; if (!depth) { end = i; break; } } }
    const body = src.slice(k.index! + k[0].length, end);
    for (const p of body.matchAll(/(?:^|[;{\s])(top|left|right|bottom|width|height|margin(?:-[a-z]+)?|padding(?:-[a-z]+)?)\s*:/gi)) {
      out.push({ index: k.index! + k[0].length + p.index!, sample: "@keyframes " + k[1] + " animerer " + p[1] });
    }
  }
  return out;
}

function walk(dir: string, depth: number, files: string[]): void {
  if (depth > MAX_DEPTH || files.length >= MAX_FILES) return;
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (files.length >= MAX_FILES) return;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name.toLowerCase()) && !e.name.startsWith(".")) walk(full, depth + 1, files); }
    else if (e.isFile() && SCAN_EXT.has(path.extname(e.name).toLowerCase()) && !/\.min\.(js|css)$/i.test(e.name)) files.push(full);
  }
}

/** Font families the game embeds itself: @font-face names and font files in the folder */
function customFonts(dir: string, sources: string[]): Set<string> {
  const set = new Set<string>();
  for (const s of sources) for (const m of s.matchAll(/@font-face\s*\{[^}]*font-family\s*:\s*["'`]?([^;"'`}]+)/gi)) set.add(m[1].trim().toLowerCase());
  const stack = [dir];
  for (let n = 0; stack.length && n < 400; n++) {
    const d = stack.pop()!;
    let entries: fs.Dirent[] = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (e.isDirectory()) { if (!SKIP_DIR.has(e.name.toLowerCase()) && !e.name.startsWith(".")) stack.push(path.join(d, e.name)); }
      else if (/\.(woff2?|ttf|otf)$/i.test(e.name)) set.add(e.name.replace(/\.(woff2?|ttf|otf)$/i, "").replace(/[-_](regular|bold|black|medium|semibold|variable.*)$/i, "").replace(/[-_]/g, " ").toLowerCase());
    }
  }
  return set;
}


/* ------------------------------------------------------------------ Unique bonus symbols (owner rule, 28 Dec 2026) */

const BONUS_WORD = /bonus|scatter|free[\s_-]?spins?|freespins?/i;
const MODE_LIST_KEY = /^(bonus_?modes|bonus_?features|bonus_?types|bonuses)$/i;
const MODE_MAP_KEY = /^(modes|game_?modes|bet_?modes|features)$/i;
const SYMBOL_FIELD = /^(symbol|symbol_?key|symbol_?id|scatter|scatter_?symbol|bonus_?symbol|trigger_?symbol|icon|asset|file|image|sprite)$/i;
const SPEC_NAMES = new Set(["math_spec.json", "asset_manifest.json", "manifest.json"]);
const IMAGE = /\.(png|webp|svg|jpe?g)$/i;

interface BonusInfo { modes: Set<string>; mapped: Map<string, string>; symbols: Set<string>; files: string[] }

const norm = (s: string) => s.trim().toLowerCase().replace(/\\/g, "/").replace(/^.*\//, "").replace(IMAGE, "");

function modeName(entry: unknown, fallback: string): string {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object") {
    const o = entry as Record<string, unknown>;
    for (const k of ["id", "name", "mode", "key", "type"]) if (typeof o[k] === "string") return o[k] as string;
  }
  return fallback;
}

function symbolOf(entry: unknown): string | null {
  if (!entry || typeof entry !== "object") return null;
  for (const [k, v] of Object.entries(entry as Record<string, unknown>)) {
    if (!SYMBOL_FIELD.test(k)) continue;
    if (typeof v === "string" && v.trim()) return norm(v);
    if (v && typeof v === "object") { const inner = symbolOf(v); if (inner) return inner; if (typeof (v as Record<string, unknown>).name === "string") return norm((v as Record<string, unknown>).name as string); }
  }
  return null;
}

function addModes(value: unknown, info: BonusInfo, onlyBonusNames: boolean): void {
  const entries: [string, unknown][] = Array.isArray(value) ? value.map((v, i) => [String(i), v]) : value && typeof value === "object" ? Object.entries(value as Record<string, unknown>) : [];
  for (const [k, v] of entries) {
    const name = modeName(v, k);
    const flagged = v && typeof v === "object" && Object.entries(v as Record<string, unknown>).some(([kk, vv]) => /^(bonus|is_?bonus)$/i.test(kk) && vv === true);
    if (onlyBonusNames && !BONUS_WORD.test(name) && !BONUS_WORD.test(k) && !flagged) continue;
    if (/^(base|base_?game|grundspil)$/i.test(name)) continue;
    const id = norm(name === String(Number(name)) ? k : name);
    info.modes.add(id);
    const sym = symbolOf(v);
    if (sym) info.mapped.set(id, sym);
  }
}

function collectSymbols(value: unknown, info: BonusInfo, inSymbols: boolean): void {
  if (Array.isArray(value)) {
    for (const v of value) {
      if (inSymbols) {
        if (typeof v === "string" && BONUS_WORD.test(v)) info.symbols.add(norm(v));
        else if (v && typeof v === "object") {
          const o = v as Record<string, unknown>;
          const text = [o.id, o.name, o.key, o.type, o.role, o.kind, o.file, o.src].filter((x) => typeof x === "string").join(" ");
          if (BONUS_WORD.test(text)) { const id = [o.id, o.name, o.key, o.file, o.src].find((x) => typeof x === "string") as string | undefined; if (id) info.symbols.add(norm(id)); }
        }
      }
      collectSymbols(v, info, inSymbols);
    }
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const symbolsHere = inSymbols || /^symbols?$/i.test(k);
    if (inSymbols && BONUS_WORD.test(k)) {
      const file = typeof v === "string" ? v : v && typeof v === "object" ? symbolOf(v) : null;
      info.symbols.add(file ? norm(file) : norm(k));
    }
    if (MODE_LIST_KEY.test(k)) addModes(v, info, false);
    else if (MODE_MAP_KEY.test(k)) addModes(v, info, true);
    collectSymbols(v, info, symbolsHere);
  }
}

function findSpecs(dir: string, depth: number, out: string[]): void {
  if (depth > 5 || out.length > 40) return;
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name.toLowerCase()) && !e.name.startsWith(".")) findSpecs(full, depth + 1, out); }
    else if (e.isFile() && SPEC_NAMES.has(e.name.toLowerCase())) out.push(full);
  }
}

function symbolFiles(dir: string, depth: number, out: string[]): void {
  if (depth > MAX_DEPTH || out.length > 2000) return;
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name.toLowerCase()) && !e.name.startsWith(".")) symbolFiles(full, depth + 1, out); }
    else if (e.isFile() && IMAGE.test(e.name)) out.push(full);
  }
}

/**
 * Two or more bonus modes must each have their own bonus/scatter symbol.
 * Reads math_spec.json, asset_manifest.json and manifest.json, plus symbol image files.
 */
export function bonusSymbolFinding(dir: string): { finding: StormwatchFinding | null; stamp: string } {
  const specs: string[] = [];
  findSpecs(dir, 0, specs);
  const images: string[] = [];
  symbolFiles(dir, 0, images);
  const stamp = [...specs, ...images].map((f) => { try { const s = fs.statSync(f); return `${f}:${s.size}:${s.mtimeMs}`; } catch { return f; } }).join("|");
  const info: BonusInfo = { modes: new Set(), mapped: new Map(), symbols: new Set(), files: [] };
  for (const f of specs) {
    info.files.push(path.relative(dir, f).split(path.sep).join("/"));
    try { collectSymbols(JSON.parse(fs.readFileSync(f, "utf8")), info, false); } catch { /* not valid JSON */ }
  }
  if (info.modes.size < 2) return { finding: null, stamp };
  for (const f of images) {
    const rel = path.relative(dir, f).split(path.sep).join("/");
    const base = path.basename(f);
    const inSymbols = /(^|\/)symbols?\//i.test(rel);
    if (BONUS_WORD.test(base) && (inSymbols || /symbol|scatter/i.test(base)) && !/background|bg|frame|banner|panel|button|logo/i.test(base)) info.symbols.add(norm(base));
  }
  for (const s of info.mapped.values()) info.symbols.add(s);
  const shared = new Map<string, string[]>();
  for (const [mode, sym] of info.mapped) shared.set(sym, [...(shared.get(sym) ?? []), mode]);
  const sharedPair = [...shared.entries()].find(([, modes]) => modes.length > 1);
  if (!sharedPair && info.symbols.size >= info.modes.size) return { finding: null, stamp };
  const modes = [...info.modes].sort().join(", ");
  const sample = sharedPair
    ? `${info.modes.size} bonustilstande (${modes}), men ${sharedPair[1].join(" og ")} bruger samme symbol "${sharedPair[0]}"`
    : `${info.modes.size} bonustilstande (${modes}), men kun ${info.symbols.size} bonus-/scattersymbol${info.symbols.size === 1 ? "" : "er"}`;
  return {
    stamp,
    finding: {
      rule: "bonus_symbol",
      label: "Bonustilstande deler bonus-/scattersymbol: hver bonus skal have sit eget unikke symbol (egen silhuet, form og farveaccent)",
      file: info.files[0] ?? ".",
      count: info.modes.size,
      line: 1,
      sample: clip(sample, 160),
    },
  };
}

/** TRIN_4.md or TRIN_1_3.md (which stands for step 3), the same names progressFor reads, in the game's own folder */
export function hasTrinFile(dir: string | null, step: number): boolean {
  return Boolean(dir) && listDir(dir!).some((e) => { const m = e.isFile() ? /^TRIN_(\d)(?:_(\d))?\.md$/i.exec(e.name) : null; return m !== null && Number(m[2] ?? m[1]) === step; });
}

const kept = new Map<string, { key: string; at: number; scan: StormwatchScan }>();

/**
 * Stormwatch pre-flight: reads the game's frontend source and reports gradients, emojis, standard fonts
 * and low-budget animation patterns, with file, count and a sample for each. Read-only and capped, so it stays fast.
 */
export function scanStormwatch(dir: string | null): StormwatchScan | null {
  if (!dir || !fs.existsSync(dir)) return null;
  const files: string[] = [];
  walk(dir, 0, files);
  // The office looks every 20 seconds. Files are read again only when one of them has changed.
  const sourceKey = files.map((f) => { try { const s = fs.statSync(f); return `${f}:${s.size}:${s.mtimeMs}`; } catch { return f; } }).join("|"), bonus = bonusSymbolFinding(dir);
  const key = sourceKey + "#" + bonus.stamp;
  const old = kept.get(dir);
  if (old && old.key === key && Date.now() - old.at < 10 * 60_000) return old.scan;
  const read: { file: string; src: string }[] = [];
  for (const f of files) {
    try { if (fs.statSync(f).size > MAX_BYTES) continue; read.push({ file: f, src: stripComments(fs.readFileSync(f, "utf8")) }); } catch { /* unreadable */ }
  }
  const faces = customFonts(dir, read.map((r) => r.src));
  const findings: StormwatchFinding[] = [];
  for (const { file, src } of read) {
    const rel = path.relative(dir, file).split(path.sep).join("/");
    const rules: [StormwatchRule, Hit[]][] = [["gradient", gradients(src)], ["emoji", emojis(src)], ["font", fonts(src, faces)], ["animation", animations(src)]];
    for (const [rule, hits] of rules) if (hits.length) findings.push({ rule, label: RULE_LABEL[rule], file: rel, count: hits.length, line: lineOf(src, hits[0].index), sample: clip(hits[0].sample, 80) });
  }
  if (bonus.finding) findings.push(bonus.finding);
  const scan: StormwatchScan = { scannedFiles: read.length, clean: findings.length === 0, total: findings.length, findings };
  kept.set(dir, { key, at: Date.now(), scan });
  return scan;
}
