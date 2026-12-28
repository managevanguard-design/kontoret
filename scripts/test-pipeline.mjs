// One game through all nine steps, exactly as the desk card does it, with a stand-in for Claude: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fakeBin } from "./fake-bin.mjs";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "kontoret pipeline ø-"))), out = path.join(dir, "t.mjs");
await build({ stdin: { contents: 'export * from "./electron/control";export * from "./src/shared/gamestart";export * from "./src/shared/pipelineOrchestrator";', resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", outfile: out });
const fake = path.resolve("scripts/fake-claude.cjs"), bin = fakeBin(dir, "claude", fake), log = path.join(dir, "log.txt"), modeFile = path.join(dir, "mode.txt");
Object.assign(process.env, { KONTORET_TEST: "1", FAKE_LOG: log, FAKE_MODE: modeFile, NF_PANEL: "18790", LOCALAPPDATA: dir });
const { Control, nextStep, stepPrompt, engineFor, neverStarted, replyPrompt } = await import(pathToFileURL(out));

const prod = path.join(dir, "pf-studio", "produktion"), root = path.join(dir, "ws"), game = path.join(prod, "hyperdome"), id = "nf_hyperdome";
fs.mkdirSync(path.join(prod, "VAERKSTED"), { recursive: true }); fs.mkdirSync(path.join(dir, "NightFerry")); fs.writeFileSync(path.join(dir, "NightFerry/noegle.txt"), "abc");
fs.writeFileSync(path.join(prod, "VAERKSTED/vaerksted.py"), ""); fs.writeFileSync(path.join(prod, "VAERKSTED/studie.json"), '{"spil":[]}');
const cfg = { grokWebhookUrl: "", grokWebhookSecret: "", claudeBin: bin, claudeMaxTurns: 60, driveSyncRoot: "", autoHandoffToClaude: false, autoAccept: false, projectWorkspaces: {}, gamesRoot: prod, usageDir: "" };
const urls = [], host = { emit() {}, openPath: async () => "", notify() {}, openUrl: async (u) => urls.push(u) };
let c = new Control(root, cfg, host); await c.start();

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), desk = () => c.state().desks[id], runs = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
const until = async (what, f, ms = 15000) => { await wait(200); /* the window hears of a change a moment later */ for (const t = Date.now(); Date.now() - t < ms; await wait(40)) if (f()) return; assert.fail(`${what}: ${JSON.stringify(desk())}`); };
/** What the one button does */
const press = async () => { await wait(200); return pressNow(); };
const pressNow = () => { const d = desk(), n = nextStep(d); return c.create(id, stepPrompt(d.project, n, neverStarted(d)), [engineFor(n.run, d)], { pipeline: true }); };
const settled = (step) => until(`trin ${step} venter`, () => { const n = nextStep(desk()); return n.kind === "approve" && n.step === step; });
const mode = (m) => fs.writeFileSync(modeFile, m);
await until("login", () => c.state().claude.loggedIn);

// Step 1: starts by itself, then waits, and cannot be run again by mistake
assert.equal(neverStarted(desk()), true); await wait(200); assert.equal(pressNow().ok, true); assert.equal(pressNow().ok, false); // a double click
await settled(1);
assert.equal(path.resolve(runs()[0].cwd).toLowerCase(), path.resolve(game).toLowerCase()); assert.equal(runs()[0].turns, "200");
assert.equal(nextStep(desk()).action, "Godkend og fortsæt"); assert.equal(neverStarted(desk()), false);
assert.match(c.detail(id).tasks[0].needs, /undertitlen/);
const again = c.create(id, stepPrompt("Hyperdome", { ...nextStep(desk()), kind: "run", run: 1, step: 1 }), ["claude"], { pipeline: true });
assert.deepEqual([again.ok, again.error], [false, "Trin 1 er lavet og venter på dit ja"]); assert.equal(runs().length, 1);
// The owner's answer goes back to the same step, and the step waits again
assert.equal(c.create(id, replyPrompt("Hyperdome", 1, "Kun Hyperdome"), ["claude"]).ok, true);
await until("svar", () => runs().length === 2 && !desk().activeTaskIds.length); await settled(1); assert.equal(runs()[1].reply, true);

// Step 2 stops along the way in the three ways it can: a fault, too many turns, and several questions
mode("fail"); assert.equal((await press()).ok, true); const idle = () => !desk().activeTaskIds.length; await until("fejl", () => idle() && c.detail(id).tasks[0].status === "failed");
assert.deepEqual([nextStep(desk()).kind, nextStep(desk()).run], ["run", 2]); // the yes to step 1 is not lost
mode("turns"); assert.equal((await press()).ok, true); await until("loft", () => idle() && /Nåede ikke/.test(c.detail(id).tasks[0].summary)); assert.equal(nextStep(desk()).run, 2);
mode("questions"); assert.equal((await press()).ok, true); const ask = () => Object.values(c.detail(id).asks)[0], tid = () => Object.keys(c.detail(id).asks)[0];
await until("spørgsmål", () => ask()?.title === "Farve?"); const first = ask().id; c.answer(tid(), first, { yes: true, choice: "Blå" });
await until("næste spørgsmål", () => ask()?.title === "Navn?"); assert.equal(c.answer(tid(), first, { yes: true, choice: "Blå" }).ok, false);
c.answer(tid(), ask().id, { yes: true, choice: "Dome" }); await settled(2); mode("");
assert.deepEqual(runs().at(-1).answers, { "Farve?": "Blå", "Navn?": "Dome" });

// Step 3 is Grok's: the message says where to deliver and how to say that it is done
assert.equal((await press()).ok, true); const gt = c.detail(id).tasks[0]; assert.equal(gt.runner, "grok"); await until("Grok i gang", () => nextStep(desk()).kind === "wait");
await until("udbakke", () => fs.existsSync(path.join(root, "grok-bridge/outbox", `${gt.id}.json`)));
assert.ok(c.grokText(gt.id).includes(gt.id) && c.grokText(gt.id).includes(game) && !c.grokText(gt.id).includes("KONTORET-PIPELINE"));
const gd = path.join(root, "grok-bridge", id); fs.mkdirSync(gd, { recursive: true }); fs.writeFileSync(path.join(gd, "ikon.svg"), "<svg/>");
fs.writeFileSync(path.join(gd, "status.json"), JSON.stringify({ taskId: gt.id, state: "done", summary: "Pakken er klar", updatedAt: new Date(Date.now() + 1000).toISOString(), assets: ["ikon.svg"] })); fs.writeFileSync(path.join(game, "TRIN_3.md"), "# Trin 3\n"); c.onFile("grok", path.join(gd, "status.json"));
await settled(3); assert.equal(c.detail(id).grokFiles.length, 1);

// 4, 5 and 6, with Kontoret closed and opened in between: nothing is forgotten
assert.equal((await press()).ok, true); await settled(4);
c.stop(); c = new Control(root, cfg, host); await c.start(); await until("login", () => c.state().claude.loggedIn); await settled(4);
// v0.4.11: a step counts as built only when TRIN_<n>.md is on disk. Claude ending its answer without the file does not build step 5
mode("nofile"); assert.equal((await press()).ok, true); await until("trin 5 uden fil", () => idle() && c.detail(id).tasks[0].status === "done"); await wait(300); mode("");
assert.equal(fs.existsSync(path.join(game, "TRIN_5.md")), false);
assert.equal(desk().progress.waits, false, "trin 5 må ikke vente på ja uden TRIN_5.md"); assert.notEqual(nextStep(desk()).kind, "approve");
assert.deepEqual([nextStep(desk()).kind, nextStep(desk()).step, nextStep(desk()).run], ["run", 5, 5]);
// Even after Kontoret is closed and opened again, the missing file keeps step 5 unbuilt
c.stop(); c = new Control(root, cfg, host); await c.start(); await until("login", () => c.state().claude.loggedIn); await wait(300);
assert.equal(desk().progress.waits, false); assert.deepEqual([nextStep(desk()).kind, nextStep(desk()).step], ["run", 5]);
// Once TRIN_5.md is written, step 5 counts as built and waits for the owner
fs.writeFileSync(path.join(game, "TRIN_5.md"), "# Trin 5\nStatus: gul\n");
await settled(5).catch(async () => { c.stop(); c = new Control(root, cfg, host); await c.start(); await until("login", () => c.state().claude.loggedIn); await settled(5); }); // the office reads the folder again every 20 seconds
console.log("v0.4.11: trin 5 uden TRIN_5.md tæller ikke som bygget, og først med filen venter det på ja: bestået");
assert.equal((await press()).ok, true); await settled(6);

// 7 and 8 run in the workshop. Red points that belong to step 8 do not stop the maths.
fs.writeFileSync(path.join(prod, "VAERKSTED/studie.json"), JSON.stringify({ spil: [{ id: "pf_020_hyperdome", navn: "Hyperdome", mappe: "../hyperdome", flueben: ["ide"] }] }));
const rep = path.join(prod, "VAERKSTED/rapporter/pf_020_hyperdome"); fs.mkdirSync(rep, { recursive: true });
// The workshop itself is a Python program that Kontoret starts. It asks for one restart (code 75), and answers on a later port.
const badFile = path.join(dir, "roed.txt"); fs.writeFileSync(badFile, "Forside");
fs.writeFileSync(path.join(prod, "VAERKSTED/vaerksted.py"), `import http.server, json, os, sys
mark, bad, rep = ${JSON.stringify(path.join(dir, "genstartet"))}, ${JSON.stringify(badFile)}, ${JSON.stringify(path.join(rep, "status.json"))}
print("Værkstedet starter")
if not os.path.exists(mark):
    open(mark, "w").close(); sys.exit(75)
S = {"on": False, "n": 0}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, o):
        b = json.dumps(o).encode(); self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def red(self): return [x for x in open(bad, encoding="utf-8").read().split() if x]
    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if self.headers.get("X-Noegle") != "abc": return self.out({"ok": False, "fejl": "forkert noegle"})
        S.update(on=True, n=0)
        json.dump({"punkter": {"RTP": {"g": "Matematik", "ok": True}, "Forside": {"g": "Upload", "ok": not self.red()}}}, open(rep, "w", encoding="utf-8"))
        self.out({"ok": True})
    def do_GET(self):
        S["n"] += 1
        self.out({"spil": [{"id": "pf_020_hyperdome", "daarlige": [{"n": x, "d": "mangler"} for x in self.red()], "naeste": None}], "job": {"koerer": S["n"] < 2, "spil": "pf_020_hyperdome", "nu": 0, "trin": [{"navn": "Alt", "status": "nu", "tekst": ""}]} if S["on"] else None})
http.server.ThreadingHTTPServer(("127.0.0.1", 18793), H).serve_forever()
`);
assert.deepEqual(await c.openWorkshop(id), { ok: true }); assert.deepEqual(urls, ["http://127.0.0.1:18793/"]);
assert.equal((await press()).ok, true); assert.equal(c.detail(id).tasks[0].runner, "local_pc"); await until("trin 7", () => !desk().activeTaskIds.length, 30000);
console.log("trin 7:", c.detail(id).tasks[0].status, "|", c.detail(id).tasks[0].summary); await settled(7);
assert.equal((await press()).ok, true); await until("trin 8 rød", () => idle() && c.detail(id).tasks[0].status === "failed", 30000); assert.equal(nextStep(desk()).step, 8);
fs.writeFileSync(badFile, ""); assert.equal((await press()).ok, true); await settled(8);

// 9: blocked while a gradient is left, repaired, built, and finished only when the owner says it is sent
fs.writeFileSync(path.join(game, "spil.css"), ".knap { background: linear-gradient(red, blue); }\n");
assert.equal((await press()).ok, true); await until("blokeret", () => nextStep(desk()).blocked && !desk().activeTaskIds.length, 30000);
assert.equal((await press()).ok, true); await until("trin 9 rettet", () => idle() && runs().at(-1).repair === true, 30000); assert.equal(runs().at(-1).repair, true); fs.writeFileSync(path.join(game, "TRIN_9.md"), "# Trin 9\n"); await settled(9); // step 9 is built once TRIN_9.md is there
assert.equal(nextStep(desk()).finished, false); assert.equal(c.submitted(id).ok, true); await wait(200); assert.equal(nextStep(desk()).finished, true); assert.equal(desk().progress.pct, 100);
c.stop(); await wait(800);
assert.equal(await fetch("http://127.0.0.1:18793/tilstand").then(() => true, () => false), false, "værkstedet lukker sammen med Kontoret");

// The same game again, now as the owner has it: he presses four times, and Kontoret does everything in between by itself
{
  fs.rmSync(game, { recursive: true, force: true }); fs.rmSync(log); fs.writeFileSync(badFile, "Forside"); mode("auto"); process.env.FAKE_RED = badFile;
  fs.writeFileSync(path.join(prod, "VAERKSTED/studie.json"), JSON.stringify({ spil: [{ id: "pf_020_hyperdome", navn: "Hyperdome", mappe: "../hyperdome", flueben: [] }] }));
  const told = [], asked = []; c = new Control(path.join(dir, "ws2"), { ...cfg, autoAccept: true }, { ...host, emit: () => { asked.push(...Object.values(c?.detail(id)?.asks ?? {})); }, notify: (_t, b) => told.push(b) }); await c.start(); await until("login", () => c.state().claude.loggedIn);
  const steps = () => runs().filter((r) => "auto" in r).map((r) => `${r.auto}${r.finish ? "f" : r.fix ? "r" : ""}`).join(" ");
  assert.equal((await press()).ok, true); await settled(2); await wait(400); assert.equal(steps(), "1 2"); assert.equal(idle(), true); // stops at the maths
  assert.equal((await press()).ok, true); await until("Grok", () => c.detail(id).tasks[0].runner === "grok" && nextStep(desk()).kind === "wait");
  assert.equal(c.grokDone(c.detail(id).tasks[0].id).ok, true); await settled(3); await wait(400); assert.equal(idle(), true); // stops at the style
  assert.match(fs.readFileSync(path.join(game, "TRIN_3.md"), "utf8"), /Grok meldte færdig/);
  fs.writeFileSync(path.join(game, "spil.css"), ".knap { background: linear-gradient(red, blue); }\n");
  assert.equal((await press()).ok, true); await until("helt til trin 9", () => { const n = nextStep(desk()); return n.step === 9 && n.kind === "approve"; }, 90000); await wait(400);
  // 5 was ended too early and finished, 6 lost its connection and was tried again, 8 was red and repaired, 9 was blocked and repaired
  assert.equal(steps(), "1 2 4 5 5f 6 6 8r 9 9"); assert.equal(idle(), true); assert.equal(nextStep(desk()).finished, false);
  assert.ok(runs().some((r) => r.behavior === "deny")); assert.deepEqual(asked, []); // the refused command went back to Claude, and never to the owner
  for (const n of [7, 8]) assert.match(fs.readFileSync(path.join(game, `TRIN_${n}.md`), "utf8"), /Værkstedet meldte færdig/);
  assert.equal(told.at(-1), "Klar til, at du sender spillet ind");
  c.stop(); await wait(800);
  console.log("Selvkørende: fra idé til klar til indsendelse med fire tryk: bestået");
}
try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows can hold a folder a little longer */ }
console.log("Pipelinen: alle ni trin fra start til indsendt: bestået"); process.exit(0);
