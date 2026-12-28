// Tests the control layer without Electron, without network and without using Claude: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kontoret-")), out = path.join(dir, "t.mjs");
await build({ stdin: { contents: 'export * from "./electron/control";export * from "./electron/claudeRunner";export * from "./electron/guardianAudit";export * from "./src/shared/router";export * from "./src/shared/registry";export * from "./electron/progress";export * from "./src/shared/gamestart";export * from "./src/shared/pipelineOrchestrator";', resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", outfile: out });
process.env.NF_PANEL = "18770"; process.env.LOCALAPPDATA = dir;
const { Control, parseReset, splitReply, audit, brief, route, heavyForGrok, DESKS, progressFor, scanStormwatch, nextStep, stormwatchFixPrompt, orchestratePrompt, CLAUDE_ONE_PASS, stepPrompt, engineFor, isGame } = await import(pathToFileURL(out));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const now = new Date("2026-12-27T20:00:00");
assert.equal(new Date(parseReset("limit reached, resets 9pm", now)).getHours(), 21);
assert.equal(new Date(parseReset("resets at 3:30am", now)).getDate(), 28);
assert.equal(parseReset("ingen tid"), null);
const r = splitReply('Færdig.\n@@{"summary":"Ok","needs":"","approval":{"kind":"pricing","title":"Rabat"}}');
assert.deepEqual([r.text, r.summary, r.approval.kind], ["Færdig.", "Ok", "pricing"]);
assert.equal(splitReply('Tekst @@{"summary":').text, 'Tekst @@{"summary":');

const via = (t, home = "claude", g = "green") => route(t, home, g).runner;
assert.equal(via("Kør matematik igen"), "local_pc"); assert.equal(via("npm run build"), "local_pc");
assert.equal(via("Ret fejlen i build"), "claude"); assert.equal(via("Gør animationen blødere", "grok"), "claude");
assert.equal(via("Undersøg markedet"), "grok"); assert.equal(via("Undersøg markedet", "claude", "yellow"), "claude");
assert.equal(via("Lav symboler til Malecón", "claude", "yellow"), "grok"); assert.equal(via(""), "claude");
for (const [t, r] of [["Øg antallet af gratis runder fra 10 til 12", "claude"], ["Tilføj bonus runder til spillet", "claude"], ["Sæt RTP til 96,5 %", "claude"], ["Lav matematikken om til høj volatilitet", "claude"], ["Skriv et script der omdøber filer", "claude"],
  ["Pak en asset-pakke til Malecón", "grok"], ["Lav en asset-pakke med symboler", "grok"], ["Kør alle tests", "local_pc"], ["Undersøg hvilke spil der har været mest populære", "grok"], ["Research om trends i året 2026", "grok"], ["Render loopet hakker", "claude"], ["Skift renderer til WebGPU", "claude"],
  ["Indlæs asset-filerne i spillet", "claude"], ["Gør symbolerne større på mobil", "claude"], ["Flyt billederne til assets-mappen", "claude"], ["Lav nye symboler", "grok"], ["Byg spillet", "local_pc"]]) assert.equal(via(t), r, t);
assert.ok(parseReset("resets Dec 30, 3pm", now).startsWith("2026-12-30"));
assert.equal(heavyForGrok("Ja, den er fin"), false); assert.equal(heavyForGrok("Lav en asset-pakke"), true);

const root = path.join(dir, "ws"), opened = [], cfg = { grokWebhookUrl: "", grokWebhookSecret: "", claudeBin: "", claudeMaxTurns: 5, driveSyncRoot: "", autoHandoffToClaude: false, projectWorkspaces: {}, gamesRoot: path.join(dir, "produktion"), usageDir: "" };
fs.mkdirSync(path.join(dir, "produktion/02_stormwatch"), { recursive: true }); fs.mkdirSync(path.join(dir, "produktion/VAERKSTED")); fs.mkdirSync(path.join(dir, "NightFerry"));
fs.writeFileSync(path.join(dir, "produktion/VAERKSTED/studie.json"), JSON.stringify({ spil: [{ id: "pf_001", mappe: "../02_stormwatch" }] })); fs.writeFileSync(path.join(dir, "NightFerry/noegle.txt"), "abc");
process.env.PATH = ""; process.env.HOME = process.env.USERPROFILE = dir; process.env.APPDATA = ""; // no Claude here: tasks stay in the queue
const c = new Control(root, cfg, { emit() {}, openPath: async (p) => opened.push(p), notify() {} });
await c.start();
assert.equal(c.state().claude.installed, false);
assert.equal(c.create("nf_malecon", "", ["claude"]).ok, false);
assert.equal(c.create("../x", "a", ["claude"]).ok, false);

const both = c.create("nf_malecon", "Symbolark i Havana-stil", ["claude", "grok"]); await wait(120);
const [a, b] = both.taskIds.map((id) => c.detail("nf_malecon").tasks.find((t) => t.id === id));
assert.ok(a.parallelGroup && a.parallelGroup === b.parallelGroup);
assert.equal(a.status, "queued");
assert.ok(fs.existsSync(path.join(root, "grok-bridge", "outbox", `${b.id}.json`)));

const g = path.join(root, "grok-bridge", "nf_malecon"); fs.mkdirSync(g, { recursive: true });
fs.writeFileSync(path.join(g, "ark.png"), "x"); fs.writeFileSync(path.join(root, "privat.png"), "x");
fs.writeFileSync(path.join(g, "status.json"), JSON.stringify({ state: "waiting", summary: "Klar", updatedAt: new Date(Date.now() + 1000).toISOString(), taskId: b.id, assets: ["ark.png", "../../privat.png"], approval: { required: true, kind: "publish", title: "Vis ark" } }));
c.onFile("grok", path.join(g, "status.json")); await wait(120);
assert.deepEqual(c.detail("nf_malecon").grokFiles, [`_incoming/grok/${b.id}/ark.png`]);
assert.equal(c.state().desks.nf_malecon.lamp, "soft_white");
assert.equal(c.state().approvals.length, 1);
c.decide(b.id, "approved"); await wait(120);
assert.equal(JSON.parse(fs.readFileSync(path.join(g, "decisions", `${b.id}.json`))).decision, "approved");

const l = c.create("nf_redline", "", ["local_pc"]); assert.equal(opened.length, 1);
await wait(120); assert.equal(c.state().desks.nf_redline.badge, "Venter dig");
c.seen(l.taskIds[0]); await wait(120); assert.equal(c.state().desks.nf_redline.lamp, "off");

// A task suggested by a runner waits for the owner
fs.writeFileSync(path.join(root, "departments/f1-night-ferry/inbox/grok/x.json"), JSON.stringify({ deskId: "nf_hyperdome", prompt: "Ny bane", runner: "claude" }));
c.onFile("inbox", ""); await wait(120);
assert.equal(c.detail("nf_hyperdome").tasks[0].status, "waiting_owner");

// A suggestion for Grok is not sent before the owner says yes, and a held task is not closed by an answer to another one
fs.writeFileSync(path.join(root, "departments/f1-night-ferry/inbox/claude/y.json"), JSON.stringify({ deskId: "nf_paused", prompt: "Lav plakater", runner: "grok" })); c.onFile("inbox", ""); await wait(120);
const sug = c.detail("nf_paused").tasks[0]; assert.equal(fs.existsSync(path.join(root, "grok-bridge/outbox", `${sug.id}.json`)), false);
c.accept(sug.id); await wait(120); assert.equal(fs.existsSync(path.join(root, "grok-bridge/outbox", `${sug.id}.json`)), true);
c.setGrok("red"); const h2 = c.create("nf_paused", "Research", ["grok"], { hold: true }).taskIds[0], gp = path.join(root, "grok-bridge/nf_paused"); fs.mkdirSync(gp, { recursive: true });
fs.writeFileSync(path.join(gp, "status.json"), "\ufeff" + JSON.stringify({ state: "waiting", summary: "Klar", updatedAt: new Date(Date.now() + 1000).toISOString() })); c.onFile("grok", path.join(gp, "status.json")); await wait(120);
assert.equal(c.detail("nf_paused").tasks.find((t) => t.id === h2).status, "queued"); assert.equal(c.detail("nf_paused").tasks.find((t) => t.id === sug.id).status, "done"); c.cancel(h2);
// How far a game is comes from its own files: TRIN_4.md is built, so three gates are passed
const G = path.join(dir, "produktion/12_redline"); fs.mkdirSync(G); fs.writeFileSync(path.join(G, "TRIN_1_3.md"), ""); fs.writeFileSync(path.join(G, "TRIN_4.md"), "# Trin 4"); fs.writeFileSync(path.join(G, "START_HER.md"), "**Status: trin 4, den spilbare kerne, er lavet og venter på Peters ja.**");
const defs = Object.fromEntries(DESKS.map((d) => [d.id, d])), R = [path.join(dir, "produktion")];
let pr = progressFor(defs.nf_redline, G, R); assert.deepEqual([pr.step, pr.pct, pr.waits], [4, 33, true]);
assert.equal(progressFor(defs.nf_hyperdome, null, R), null); assert.equal(progressFor(defs.nf_grok_visuals, null, R), null);
fs.writeFileSync(path.join(dir, "produktion/VAERKSTED/studie.json"), JSON.stringify({ spil: [{ id: "pf_001", navn: "Stormwatch", mappe: "../02_stormwatch", note: "Afvist i første runde.", flueben: ["ide", "navn", "prototype", "stil", "kerne", "matematik"] }, { id: "pf_005_neon_katana", flueben: ["ide"] }] }));
pr = progressFor(defs.nf_stormwatch, null, R); assert.deepEqual([pr.step, pr.pct, pr.note], [5, 56, "Afvist i første runde."]);
const rep = path.join(dir, "produktion/VAERKSTED/rapporter/pf_005_neon_katana"); fs.mkdirSync(rep, { recursive: true });
fs.writeFileSync(path.join(rep, "status.json"), JSON.stringify({ flueben: ["grafik", "ide", "lyd", "stil", "telefon"], punkter: { "Spillet kan bygges": { g: "Spil", ok: true }, RTP: { g: "Matematik", ok: true } } }));
pr = progressFor(defs.nf_paused, null, R); assert.deepEqual([pr.step, pr.pct], [9, 89]);
assert.equal(c.state().desks.nf_malecon.active, true); assert.equal(c.state().desks.nf_grok_visuals.active, false);
assert.equal(c.state().grok.connected, false); c.reconfigure("https://eksempel.dk/hook", ""); await wait(120); assert.equal(c.state().grok.connected, true); c.reconfigure("", "");
// Traffic light and queue
const usage = () => JSON.parse(fs.readFileSync(path.join(root, "usage-state.json")));
c.setGrok("red"); const held = c.create("nf_redline", "Research om dueller", ["grok"], { hold: true }).taskIds[0]; await wait(120);
assert.equal(usage().grokCapacity, "red"); assert.equal(usage().queue.find((q) => q.taskId === held).reason, "Grok er på rød");
assert.equal(fs.existsSync(path.join(root, "grok-bridge/outbox", `${held}.json`)), false);
c.setGrok("green"); await wait(120); assert.equal(fs.existsSync(path.join(root, "grok-bridge/outbox", `${held}.json`)), true);
c.reroute(a.id, "local_pc"); assert.equal(opened.length, 2);

// The workshop does the work on this computer
let polls = 0, started = null;
const shop = http.createServer((q, r) => {
  let d = ""; q.on("data", (x) => (d += x)).on("end", () => {
    if (q.method === "POST") { started = { key: q.headers["x-noegle"], ...JSON.parse(d) }; return r.end('{"ok":true}'); }
    const run = started && ++polls < 2; r.end(JSON.stringify({ spil: [{ id: "pf_001", daarlige: [], naeste: { titel: "Lyt til lyden" } }], job: started ? { koerer: run, spil: "pf_001", nu: 0, trin: [{ navn: "Bygger", status: "nu", tekst: "" }] } : null }));
  });
}).listen(18770, "127.0.0.1");
assert.deepEqual(c.detail("nf_stormwatch").jobs.map((j) => j.label), ["Kør det hele"]);
assert.equal(c.create("nf_stormwatch", "", ["local_pc"], { job: "rm -rf" }).ok, false);
c.create("nf_stormwatch", "", ["local_pc"], { job: "vaerksted" }); await wait(6500);
assert.deepEqual(started, { key: "abc", spil: "pf_001", job: "alt" });
assert.equal(c.detail("nf_stormwatch").tasks[0].summary, "Alt er grønt. Næste: Lyt til lyden"); shop.close();


// Stormwatch pre-flight scanner: clean fixture vs. failing fixture, and step 9 blocking
{
  const clean = path.join(dir, "scan-clean"), bad = path.join(dir, "scan-bad");
  fs.mkdirSync(path.join(clean, "frontend", "src"), { recursive: true }); fs.mkdirSync(path.join(clean, "frontend", "node_modules", "x"), { recursive: true }); fs.mkdirSync(path.join(clean, "assets", "fonts"), { recursive: true });
  fs.writeFileSync(path.join(clean, "assets", "fonts", "LilitaOne-Regular.woff2"), "x");
  fs.writeFileSync(path.join(clean, "frontend", "src", "style.css"), '@font-face{font-family:"Lilita One";src:url(../../assets/fonts/LilitaOne-Regular.woff2)}\n.btn{font-family:"Lilita One", sans-serif;background:url(btn_spin.png);transition:transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms}\n.spinner{animation:spin 1s linear infinite}\n@keyframes spin{to{transform:rotate(360deg)}}\n@keyframes land{0%{transform:scale(1.06)}100%{transform:scale(1)}}\n');
  fs.writeFileSync(path.join(clean, "frontend", "src", "ui.ts"), '// example: linear-gradient( and 🎰 in a comment\nexport const icon = "icons/coin.png";\n');
  fs.writeFileSync(path.join(clean, "frontend", "node_modules", "x", "bad.css"), ".a{background:linear-gradient(red,blue);font-family:Arial}");
  const c1 = scanStormwatch(clean);
  assert.equal(c1.clean, true, JSON.stringify(c1.findings)); assert.equal(c1.scannedFiles, 2);

  fs.mkdirSync(path.join(bad, "frontend"), { recursive: true });
  fs.writeFileSync(path.join(bad, "frontend", "style.css"), ".btn{background:linear-gradient(#fff,#000);font-family:Arial, sans-serif;transition:top 300ms linear}\n.panel{background:radial-gradient(circle,#fff,#000)}\n@keyframes drop{from{top:-40px}to{top:0}}\n");
  fs.writeFileSync(path.join(bad, "frontend", "index.html"), "<button>\u{1F3B0} Spin \u2B50</button>");
  const c2 = scanStormwatch(bad);
  const rules = new Set(c2.findings.map((f) => f.rule));
  assert.equal(c2.clean, false);
  for (const r of ["gradient", "emoji", "font", "animation"]) assert.ok(rules.has(r), "missing rule " + r + " " + JSON.stringify(c2.findings));
  assert.ok(c2.findings.every((f) => f.file.startsWith("frontend/") && f.count > 0 && f.line > 0));
  assert.equal(scanStormwatch(null), null);

  const desk = (stormwatch, done) => ({ id: "nf_redline", floor: 1, kind: "project", project: "Redline", title: "Redline", state: "idle", activeTaskIds: [], progress: { step: 9, name: "Indsendelse", done, pct: 90, waits: false, note: "", paused: false, stormwatch } });
  const blocked = nextStep(desk(c2, [1, 2, 3, 4, 5, 6, 7, 8]));
  assert.equal(blocked.blocked, true); assert.equal(blocked.step, 9); assert.equal(blocked.action, "Ret Stormwatch-fejl"); assert.match(blocked.monitor, /Stormwatch/);
  const early = nextStep(desk(c2, [1, 2, 3]));
  assert.equal(early.blocked, false); assert.equal(early.stormwatch.length, c2.findings.length); assert.equal(early.monitor, "Næste: Trin 4 · Spilbar kerne");
  const ok = nextStep(desk(c1, [1, 2, 3, 4, 5, 6, 7, 8]));
  assert.equal(ok.blocked, false); assert.equal(ok.monitor, "Næste: Trin 9 · Indsendelse");
  // A yes to step 4 starts step 5, work in progress leaves no button, and a game whose files are elsewhere is not built again
  const waits = desk(c1, [1, 2, 3]); waits.progress.waits = true; const yes = nextStep(waits);
  assert.deepEqual([yes.step, yes.run, yes.action], [4, 5, "Godkend og fortsæt"]); assert.match(stepPrompt("Redline", yes), /godkendt trin 4 i Redline\. Fortsæt med trin 5/);
  waits.activeTaskIds = ["t1"]; assert.equal(nextStep(waits).action, null);
  assert.equal(nextStep(desk(null, [1, 2, 3, 4, 7])).kind, "missing"); assert.equal(isGame({ ...waits, id: "nf_grok_visuals" }), false);
  // An empty assets folder is no passed step, and the scan notices a changed file
  const fresh = path.join(dir, "ny"); fs.mkdirSync(path.join(fresh, "assets"), { recursive: true }); assert.equal(progressFor(defs.nf_hyperdome, fresh, []).pct, 0);
  assert.equal(scanStormwatch(clean), c1); fs.writeFileSync(path.join(clean, "frontend", "src", "ui.ts"), 'export const icon = "\u{1F3B0}";'); assert.equal(scanStormwatch(clean).clean, false);
  // Through the control layer: the mark is never shown, and red keeps a Grok step in the queue
  c.setGrok("red"); const s3 = c.create("nf_hyperdome", orchestratePrompt("Hyperdome", 3), ["claude"], { pipeline: true }).taskIds[0]; await wait(120);
  const t3 = c.detail("nf_hyperdome").tasks.find((t) => t.id === s3); assert.deepEqual([t3.runner, t3.status, t3.holdReason], ["grok", "queued", "grok"]); assert.match(t3.summary, /^Fortsæt Hyperdome/);
  assert.ok(fs.existsSync(path.join(dir, "produktion/hyperdome/assets"))); assert.ok(!c.state().usage.queue.some((q) => q.prompt.includes("[["))); c.cancel(s3); c.setGrok("green");
  const fix = stormwatchFixPrompt("Redline", blocked.stormwatch);
  assert.match(fix, /frontend\/style\.css/); assert.match(fix, /Trin 9 er blokeret/); assert.match(fix, /animationsspecifikation/i); assert.ok(fix.includes(CLAUDE_ONE_PASS));
  for (let n = 1; n <= 9; n++) { const t = orchestratePrompt("Redline", n, "continue"); assert.ok(t.includes("cubic-bezier(0.22, 1, 0.36, 1)"), "spec missing in step " + n); assert.equal(t.includes(CLAUDE_ONE_PASS), n !== 3, "one-pass rule step " + n); assert.ok(t.length < 16000, "prompt too long " + t.length); }
  assert.ok(fix.length < 16000);
  console.log("Stormwatch-scanner og animationsspec: bestået");
}

// The login has run out while the program still says "logged in": the task waits and carries on after a new login
if (process.platform !== "win32") {
  const bin = path.join(dir, "claude"), ok = path.join(dir, "logget-ind"), W = path.join(dir, "auth");
  fs.writeFileSync(bin, `#!${process.execPath}
const fs = require("fs"); if (process.argv[2] === "auth") process.exit(0);
const good = fs.existsSync(${JSON.stringify(ok)});
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: !good, session_id: "s", result: good ? "Klar" : "Failed to authenticate: this login reached its time limit and cannot be renewed. Run \`claude auth login\` to sign in again" }));
process.stdin.resume(); process.stdin.on("end", () => process.exit(0));`, { mode: 0o755 });
  const cfg = { grokWebhookUrl: "", grokWebhookSecret: "", driveSyncRoot: "", gamesRoot: "", projectWorkspaces: {}, claudeBin: bin, claudeMaxTurns: 5 }, host = { emit() {}, notify() {}, async openPath() {} };
  let k = new Control(W, cfg, host); await k.start(); await wait(300);
  const id = k.create("nf_hyperdome", "Lav idéen", ["claude"]).taskIds[0]; await wait(900);
  const at = () => k.detail("nf_hyperdome").tasks.find((t) => t.id === id);
  assert.equal(at().status, "queued"); assert.equal(k.state().claude.loggedIn, false); assert.equal(at().reply, undefined);
  k.stop(); k = new Control(W, cfg, host); await k.start(); await wait(500); assert.equal(k.state().claude.loggedIn, false, "husker det efter genstart"); assert.equal(at().status, "queued");
  fs.writeFileSync(ok, ""); await k.recheck(); await wait(900); assert.equal(at().status, "done"); assert.equal(k.state().claude.loggedIn, true); k.stop();
}

const old = [{ ...a, status: "waiting_owner", updatedAt: new Date(Date.now() - 80 * 3600e3).toISOString() }];
assert.equal(brief(audit({ state: c.state(), tasks: old, broken: ["nf_redline"] })).map((f) => f.code).join(), "DRIFT,BLOCKED");
c.stop(); assert.ok(JSON.parse(fs.readFileSync(path.join(root, "kontoret-state.json"))).revision > 0);
fs.rmSync(dir, { recursive: true, force: true });
console.log("Kontrollaget: alle prøver bestået");
process.exit(0);
