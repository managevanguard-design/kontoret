import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { LocalJob } from "../src/shared/types";
import { readJson } from "./files";

/** Work this computer does without any AI: the game's own npm scripts, and the Night Ferry workshop when the game is on its board. */
export interface JobHandlers { onText: (t: string) => void; onDone: (ok: boolean, text: string) => void; onLive?: (job: { nu?: number; trin?: { navn?: string; status?: string; tekst?: string }[] }) => void }
export interface RunningJob { stop: () => void }
interface Workshop { dir: string; game: string }

const WIN = process.platform === "win32";
const HOST = "127.0.0.1", PORT = Number(process.env.NF_PANEL) || 8770;
const children = new Set<ChildProcess>();

/** Ends a program and everything it started. On quit it must be done before this process ends, or the children live on unseen. */
export function killTree(p: ChildProcess, now = false): void {
  if (p.exitCode !== null || !p.pid) return;
  if (!WIN) { p.kill(); return; }
  const a = ["/pid", String(p.pid), "/T", "/F"];
  if (now) spawnSync("taskkill", a, { windowsHide: true, stdio: "ignore", timeout: 5000 });
  else spawn("taskkill", a, { windowsHide: true, stdio: "ignore" }).on("error", () => undefined);
}
let stops = 0;
export const stopJobs = (): void => { stops++; children.forEach((p) => killTree(p, true)); };

/** Folders that may hold VAERKSTED: the folders above the game, and produktion beside an older game such as stormwatch_upload */
function workshopSearch(cwd: string): string[] {
  const up: string[] = [];
  for (let dir = path.dirname(cwd), i = 0; i < 3; i++, dir = path.dirname(dir)) up.push(dir);
  return up.flatMap((dir) => [dir, path.join(dir, "produktion")]);
}
/** The folder of the workshop above a game, also when the game is not on its board yet */
export function workshopIn(cwd: string): string | null {
  for (const dir of workshopSearch(cwd)) { const v = path.join(dir, "VAERKSTED"); if (fs.existsSync(path.join(v, "vaerksted.py"))) return v; }
  return null;
}
function workshopFor(cwd: string): Workshop | null {
  for (const dir of workshopSearch(cwd)) {
    const home = path.join(dir, "VAERKSTED"), s = readJson<{ spil: { id: string; mappe?: string }[] }>(path.join(home, "studie.json"));
    const hit = s?.spil?.find((g) => g.mappe && path.resolve(home, g.mappe).toLowerCase() === path.resolve(cwd).toLowerCase());
    if (hit) return { dir: home, game: hit.id };
  }
  return null;
}

export function jobsFor(cwd: string): LocalJob[] {
  const out: LocalJob[] = [];
  if (workshopFor(cwd)) out.push({ id: "vaerksted", label: "Kør det hele" });
  for (const [dir, tag] of [[cwd, ""], [path.join(cwd, "frontend"), "frontend/"]]) {
    const scripts = readJson<{ scripts?: Record<string, string> }>(path.join(dir, "package.json"))?.scripts ?? {};
    if (scripts.build && !out.some((j) => j.label === "Byg")) out.push({ id: `${tag}npm:build`, label: "Byg" });
    if (scripts.test && !out.some((j) => j.label === "Test")) out.push({ id: `${tag}npm:test`, label: "Test" });
  }
  return out;
}

export function runJob(cwd: string, id: string, h: JobHandlers): RunningJob {
  if (id === "vaerksted") return runWorkshop(workshopFor(cwd)!, h);
  const [tag, script] = id.split("npm:"), dir = path.join(cwd, tag);
  let tail = "", ended = false;
  const p = spawn(WIN ? "npm.cmd" : "npm", ["run", script === "test" ? "test" : "build"], { cwd: dir, shell: WIN, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  children.add(p);
  const read = (d: string) => { tail = (tail + d).slice(-6000); const line = tail.trimEnd().split("\n").at(-1)?.trim(); if (line) h.onText(line); };
  p.stdout!.setEncoding("utf8").on("data", read); p.stderr!.setEncoding("utf8").on("data", read);
  const done = (ok: boolean, t: string) => { if (ended) return; ended = true; children.delete(p); h.onDone(ok, t); };
  p.on("error", (e) => done(false, `npm kunne ikke startes: ${e.message}`)); p.on("close", (c) => done(c === 0, tail.trim()));
  return { stop: () => killTree(p) };
}

/* ---------- the workshop: a small server on this computer ---------- */
/** The workshop writes its key in one of these places, depending on where Python came from */
function workshopKey(): string {
  const home = os.homedir(), files = [process.env.NF_HJEM, path.join(process.env.LOCALAPPDATA || path.join(home, ".local", "share"), "NightFerry"), path.join(home, ".nightferry")]
    .flatMap((d) => (d ? [path.join(d, "noegle.txt")] : [])).filter((f) => fs.existsSync(f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return files[0] ? fs.readFileSync(files[0], "utf8").trim() : "";
}
function ask(method: "GET" | "POST", url: string, body?: unknown, port = activePort, timeout = 60_000): Promise<any> {
  return new Promise((ok, no) => {
    const key = method === "POST" ? workshopKey() : "";
    const req = http.request({ host: HOST, port, path: url, method, timeout, headers: method === "POST" ? { "X-Noegle": key, "Content-Type": "application/json" } : {} }, (res) => {
      let d = ""; res.setEncoding("utf8").on("data", (x) => { d += x; }).on("end", () => { try { ok(JSON.parse(d)); } catch { no(new Error("Værkstedet svarede ikke rigtigt")); } });
    });
    req.on("error", no); req.on("timeout", () => req.destroy(new Error("Værkstedet svarer ikke"))); req.end(body ? JSON.stringify(body) : undefined);
  });
}
/** The workshop's panel starts at 8770 and moves up to 8779 when a port is taken, so every port in that range is asked, each with a short limit */
const POLL_MS = 4000;
let activePort = PORT;
let openWithoutGame = false;
async function findWorkshop(game: string | null): Promise<any> {
  // All at once: Windows spends two seconds on each closed port. Another program, or a workshop without this game, is passed over.
  const all = await Promise.all(Array.from({ length: 10 }, (_x, n) => ask("GET", "/tilstand", undefined, PORT + n, POLL_MS).catch(() => null)));
  const n = all.findIndex((s) => Array.isArray(s?.spil) && (game === null || s.spil.some((g: { id: string }) => g.id === game)));
  openWithoutGame = game !== null && n < 0 && all.some((s) => Array.isArray(s?.spil));
  if (n < 0) return null;
  activePort = PORT + n; return all[n];
}

/** "python" on PATH is only the Microsoft Store's empty alias, which opens the Store. An alias with a real Python behind it is fine, and "py" is never touched: Python's own install manager also lies in WindowsApps. */
export function storeAlias(cmd: string): boolean {
  if (!WIN || !/^python3?$/i.test(cmd)) return false;
  for (const d of (process.env.PATH ?? "").split(path.delimiter)) {
    const dir = d.trim().replace(/^"|"$/g, ""); if (!dir) continue;
    try { fs.lstatSync(path.join(dir, `${cmd}.exe`)); } catch { continue; } // lstat, because Windows will not follow an alias
    if (!/\\microsoft\\windowsapps\\?$/i.test(dir)) return false;
    try { return !fs.readdirSync(dir).some((n) => /^PythonSoftwareFoundation\.Python/i.test(n)); } catch { return true; }
  }
  return false;
}

/** Where the launcher's output and exit code are written, so a failed start can be read afterwards */
function launchLog(): string {
  const base = process.env.KONTORET_WORKSPACE || (WIN ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Kontoret") : path.join(os.homedir(), ".kontoret"));
  return path.join(base, "logs", "vaerksted-launch.log");
}
interface Launch { log: string; exited: () => boolean; lastLine: () => string; code: () => number | null }
/** Starts vaerksted.py directly with Python. START_VAERKSTED.bat ends in "pause" and asks before installing Python, which a hidden window can never answer. */
function launchWorkshop(w: { dir: string }): Launch {
  const log = launchLog();
  let text = "", exited = false, code: number | null = null;
  try { fs.mkdirSync(path.dirname(log), { recursive: true }); if (fs.existsSync(log) && fs.statSync(log).size > 1_000_000) fs.rmSync(log); } catch { /* the log is a help, not a requirement */ }
  const note = (t: string) => { text = (text + t).slice(-20000); try { fs.appendFileSync(log, t); } catch { /* ignore */ } };
  note(`\n=== ${new Date().toISOString()} starter vaerksted.py i ${w.dir}\n`);
  // Installed copies first: "python"/"python3" on PATH is often the Microsoft Store alias in WindowsApps, which must never be started
  const vers = ["Python312", "Python313", "Python314", "Python311", "Python310"];
  const own = [
    ...(process.env.LOCALAPPDATA ? vers.map((v) => path.join(process.env.LOCALAPPDATA!, "Programs", "Python", v, "python.exe")) : []),
    ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].flatMap((d) => (d ? vers.map((v) => path.join(d, v, "python.exe")) : [])),
    ...vers.map((v) => "C:\\" + v + "\\python.exe"),
  ].filter((f) => fs.existsSync(f)).map((f) => [f, []] as [string, string[]]);
  const candidates: [string, string[]][] = WIN
    ? ([["py", ["-3.12"]], ["py", ["-3.13"]], ["py", ["-3"]], ["py", ["-3.14"]], ...own, ["python", []], ["python3", []]] as [string, string[]][]).filter(([cmd]) => !storeAlias(cmd))
    : [["python3", []], ["python", []]];
  const script = path.join(w.dir, "vaerksted.py");
  // The launcher must never begin to install Python by itself, just as in START_VAERKSTED.bat
  const env = { ...process.env, PYTHONUTF8: "1", PYTHONUNBUFFERED: "1", PYTHON_MANAGER_AUTOMATIC_INSTALL: "false" };
  /** The same test as in START_VAERKSTED.bat: Python 3.10 to 3.14, 64 bit */
  const fits = (cmd: string, pre: string[]) => new Promise<boolean>((ok) => {
    const p = spawn(cmd, [...pre, "-c", "import sys;sys.exit(not((3,10)<=sys.version_info[:2]<=(3,14) and sys.maxsize>2**32))"], { env, windowsHide: true, stdio: "ignore", timeout: 15_000 });
    p.on("error", () => ok(false)); p.on("exit", (c) => ok(c === 0));
  });
  let restarts = 0; const born = stops;
  const run = (cmd: string, pre: string[]): void => {
    note(`> ${cmd} ${[...pre, "vaerksted.py", "--uden-vindue"].join(" ")}\n`);
    const p = spawn(cmd, [...pre, script, "--uden-vindue"], { cwd: w.dir, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env });
    children.add(p);
    p.stdout!.setEncoding("utf8").on("data", note); p.stderr!.setEncoding("utf8").on("data", note);
    p.on("error", (e) => { children.delete(p); exited = true; note(`${cmd} kunne ikke startes: ${e.message}\n`); });
    p.on("close", (c) => {
      children.delete(p); if (exited) return;
      note(`[afsluttet med kode ${c}]\n`);
      if (c === 75 && restarts < 5) { restarts++; note("[genstart " + restarts + " af 5]\n"); setTimeout(() => { if (stops === born) run(cmd, pre); else exited = true; }, 1000); return; } // 75 means: a new version is in place, start me again
      if (c === 75) note("Værkstedet bad om genstart mere end 5 gange. Det startes ikke igen.\n");
      code = c; exited = true;
    });
  };
  const start = async (): Promise<void> => {
    for (const [cmd, pre] of candidates) if (await fits(cmd, pre)) return run(cmd, pre);
    exited = true; note("Python 3.10 til 3.14 (64 bit) blev ikke fundet.\n");
  };
  if (!fs.existsSync(script)) { exited = true; note(`${script} findes ikke.\n`); }
  else void start();
  return { log, exited: () => exited, code: () => code, lastLine: () => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("===") && !l.startsWith("> ") && !l.startsWith("[afsluttet")).at(-1) ?? "" };
}
/** Opens the workshop's own panel: Idélab, the phone test and the video review are there */
export async function openWorkshop(dir: string): Promise<{ url?: string; error?: string }> {
  let up = await findWorkshop(null);
  if (!up) {
    const l = launchWorkshop({ dir });
    for (let i = 0; i < 40 && !up; i++) { await wait(1000); up = await findWorkshop(null); if (!up && l.exited()) return { error: `Værkstedet kunne ikke åbnes: ${l.lastLine()}. Log: ${l.log}` }; }
  }
  return up ? { url: `http://${HOST}:${activePort}/` } : { error: "Værkstedet svarede ikke. Prøv igen om lidt." };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The game is in studie.json, or there would be no job. The open workshop has read an older list. */
const unknownGame = (g: string): string => `Værkstedet er åbent, men kender ikke spillet endnu. Luk værkstedet, eller genstart Kontoret, så læser det listen igen. Spillet "${g}" skal stå med sin mappe i VAERKSTED\\studie.json.`;
const redList = (p: { n: string; d: string }[]): string => `${p.length} punkter fejler\n${p.map((b) => `${b.n}: ${b.d}`).join("\n")}`;
function runWorkshop(w: Workshop, h: JobHandlers): RunningJob {
  let stopped = false;
  void (async () => {
    try {
      let up = await findWorkshop(w.game), launch: Launch | null = null;
      if (!up && openWithoutGame) return h.onDone(false, unknownGame(w.game));
      if (!up) {
        h.onText("Åbner værkstedet");
        launch = launchWorkshop(w);
        for (let i = 0; i < 60 && !up && !stopped; i++) {
          await wait(1500); if (stopped) break; up = await findWorkshop(w.game);
          if (!up && launch.exited()) break; // the launcher has ended without opening the panel
        }
      }
      if (stopped) return h.onDone(false, "Stoppet");
      if (!up && openWithoutGame) return h.onDone(false, unknownGame(w.game));
      if (!up) {
        const last = launch?.lastLine(), code = launch?.code();
        return h.onDone(false, `Værkstedet kunne ikke åbnes (port ${PORT}–${PORT + 9}).${launch ? ` Starten${code !== null ? ` sluttede med kode ${code}` : ""}${last ? `: ${last}` : ""}. Log: ${launch.log}` : ""} Prøv START_VAERKSTED.bat én gang selv.`);
      }
      const r = await ask("POST", "/start", { spil: w.game, job: "alt" });
      // The workshop may already be busy with this very game. Then its work is followed, not refused.
      const own = r.ok === false && !r.fejl ? await ask("GET", "/tilstand").catch(() => null) : null;
      if (r.ok === false && !(own?.job?.koerer && own.job.spil === w.game)) {
        if (!/intet er ændret/.test(r.fejl ?? "")) return h.onDone(false, r.fejl || "Værkstedet er optaget af et andet spil.");
        // Nothing to run again, but red points from the last run are still red
        const s = await ask("GET", "/tilstand"), red = (s.spil?.find((x: { id: string }) => x.id === w.game)?.daarlige ?? []) as { n: string; d: string }[];
        return h.onDone(!red.length, red.length ? redList(red) : r.fejl);
      }
      for (let silent = 0; ;) {
        await wait(2500);
        // Heavy maths can keep the workshop from answering for a while. Only a long silence means it is gone.
        const s = await ask("GET", "/tilstand", undefined, activePort, POLL_MS).catch((e: Error) => { if (++silent >= 20) throw e; return null; });
        if (!s) continue;
        silent = 0;
        const j = s.job, g = s.spil?.find((x: { id: string }) => x.id === w.game);
        if (j?.koerer && j.spil === w.game) {
          if (stopped) { await ask("POST", "/stop", { spil: w.game }); return h.onDone(false, "Stoppet"); }
          const now = j.trin?.find((t: { status: string }) => t.status === "nu") ?? j.trin?.[j.nu ?? 0]; if (now) h.onText(`${now.navn}${now.tekst ? `: ${now.tekst}` : ""}`);
          h.onLive?.(j);
          continue;
        }
        const bad = (g?.daarlige ?? []) as { n: string; d: string }[];
        return h.onDone(!j?.fejl && !bad.length, j?.fejl || (bad.length ? redList(bad) : g?.naeste?.titel ? `Alt er grønt. Næste: ${g.naeste.titel}` : "Alt er grønt."));
      }
    } catch (e) { h.onDone(false, e instanceof Error ? e.message : "Værkstedet stoppede"); }
  })();
  return { stop: () => { stopped = true; } };
}
