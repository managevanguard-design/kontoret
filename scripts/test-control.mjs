// Tests the control layer without Electron, without network and without using Claude: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kontoret-")), out = path.join(dir, "t.mjs");
await build({ stdin: { contents: 'export * from "./electron/control";export * from "./electron/claudeRunner";export * from "./electron/guardianAudit";', resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", outfile: out });
const { Control, parseReset, splitReply, audit, brief } = await import(pathToFileURL(out));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const now = new Date("2026-12-27T20:00:00");
assert.equal(new Date(parseReset("limit reached, resets 9pm", now)).getHours(), 21);
assert.equal(new Date(parseReset("resets at 3:30am", now)).getDate(), 28);
assert.equal(parseReset("ingen tid"), null);
const r = splitReply('Færdig.\n@@{"summary":"Ok","needs":"","approval":{"kind":"pricing","title":"Rabat"}}');
assert.deepEqual([r.text, r.summary, r.approval.kind], ["Færdig.", "Ok", "pricing"]);
assert.equal(splitReply('Tekst @@{"summary":').text, 'Tekst @@{"summary":');

const root = path.join(dir, "ws"), opened = [], cfg = { grokWebhookUrl: "", grokWebhookSecret: "", claudeBin: "", claudeMaxTurns: 5, driveSyncRoot: "", autoHandoffToClaude: false, projectWorkspaces: {}, gamesRoot: "" };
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

const old = [{ ...a, status: "waiting_owner", updatedAt: new Date(Date.now() - 80 * 3600e3).toISOString() }];
assert.equal(brief(audit({ state: c.state(), tasks: old, broken: ["nf_redline"] })).map((f) => f.code).join(), "DRIFT,BLOCKED");
c.stop(); assert.ok(JSON.parse(fs.readFileSync(path.join(root, "kontoret-state.json"))).revision > 0);
fs.rmSync(dir, { recursive: true, force: true });
console.log("Kontrollaget: alle prøver bestået");
process.exit(0);
