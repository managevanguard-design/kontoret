import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { LocalJob } from "../src/shared/types";
import { readJson } from "./files";

/** Work this computer does without any AI: the game's own npm scripts, and the Night Ferry workshop when the game is on its board. */
export interface JobHandlers { onText: (t: string) => void; onDone: (ok: boolean, text: string) => void }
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
export const stopJobs = (): void => children.forEach((p) => killTree(p, true));

function workshopFor(cwd: string): Workshop | null {
  for (let dir = path.dirname(cwd), i = 0; i < 3; i++, dir = path.dirname(dir)) {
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
function ask(method: "GET" | "POST", url: string, body?: unknown): Promise<any> {
  return new Promise((ok, no) => {
    const key = method === "POST" ? workshopKey() : "";
    const req = http.request({ host: HOST, port: PORT, path: url, method, timeout: 60_000, headers: method === "POST" ? { "X-Noegle": key, "Content-Type": "application/json" } : {} }, (res) => {
      let d = ""; res.setEncoding("utf8").on("data", (x) => { d += x; }).on("end", () => { try { ok(JSON.parse(d)); } catch { no(new Error("Værkstedet svarede ikke rigtigt")); } });
    });
    req.on("error", no); req.on("timeout", () => req.destroy(new Error("Værkstedet svarer ikke"))); req.end(body ? JSON.stringify(body) : undefined);
  });
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function runWorkshop(w: Workshop, h: JobHandlers): RunningJob {
  let stopped = false;
  void (async () => {
    try {
      let up = await ask("GET", "/tilstand").catch(() => null);
      if (!up) {
        h.onText("Åbner værkstedet");
        const p = WIN ? spawn("cmd.exe", ["/d", "/c", "START_VAERKSTED.bat", "--uden-vindue"], { cwd: path.dirname(w.dir), windowsHide: true, stdio: "ignore" }) : spawn("python3", ["vaerksted.py", "--uden-vindue"], { cwd: w.dir, stdio: "ignore" });
        children.add(p); p.on("error", () => undefined); p.on("close", () => children.delete(p));
        for (let i = 0; i < 60 && !up && !stopped; i++) { await wait(1500); up = await ask("GET", "/tilstand").catch(() => null); }
      }
      if (stopped) return h.onDone(false, "Stoppet");
      if (!up) return h.onDone(false, "Værkstedet kunne ikke åbnes. Prøv START_VAERKSTED.bat én gang selv.");
      const r = await ask("POST", "/start", { spil: w.game, job: "alt" });
      if (r.ok === false) return h.onDone(/intet er ændret/.test(r.fejl ?? ""), r.fejl || "Værkstedet er optaget af et andet spil.");
      for (;;) {
        await wait(2500);
        const s = await ask("GET", "/tilstand"), j = s.job, g = s.spil?.find((x: { id: string }) => x.id === w.game);
        if (j?.koerer && j.spil === w.game) {
          if (stopped) { await ask("POST", "/stop", { spil: w.game }); return h.onDone(false, "Stoppet"); }
          const now = j.trin?.find((t: { status: string }) => t.status === "nu") ?? j.trin?.[j.nu ?? 0]; if (now) h.onText(`${now.navn}${now.tekst ? `: ${now.tekst}` : ""}`);
          continue;
        }
        const bad = (g?.daarlige ?? []) as { n: string; d: string }[];
        return h.onDone(!j?.fejl && !bad.length, j?.fejl || (bad.length ? `${bad.length} punkter fejler\n${bad.map((b) => `${b.n}: ${b.d}`).join("\n")}` : g?.naeste?.titel ? `Alt er grønt. Næste: ${g.naeste.titel}` : "Alt er grønt."));
      }
    } catch (e) { h.onDone(false, e instanceof Error ? e.message : "Værkstedet stoppede"); }
  })();
  return { stop: () => { stopped = true; } };
}
