// Opens the real app with a stand-in for Claude and presses the real buttons on a game desk. Run after npm run build: node scripts/test-app.mjs [path to Kontoret.exe]
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const win = process.platform === "win32", dir = fs.mkdtempSync(path.join(os.tmpdir(), "kontoret app ø-")), fake = path.resolve("scripts/fake-claude.cjs"), bin = path.join(dir, win ? "claude.exe" : "claude");
if (win) {
  const cs = path.join(dir, "l.cs");
  fs.writeFileSync(cs, `using System;using System.Diagnostics;using System.Linq;class P{static int Main(string[] a){var i=new ProcessStartInfo(@"${process.execPath}","\\"${fake.replace(/\\/g, "\\\\")}\\" "+string.Join(" ",a.Select(x=>"\\""+x+"\\"")));i.UseShellExecute=false;var p=Process.Start(i);p.WaitForExit();return p.ExitCode;}}`);
  execFileSync(path.join(process.env.WINDIR, "Microsoft.NET/Framework64/v4.0.30319/csc.exe"), ["/nologo", "/r:System.Core.dll", `/out:${bin}`, cs], { stdio: "inherit" });
} else { fs.writeFileSync(bin, `#!${process.execPath}\nrequire(${JSON.stringify(fake)})\n`); fs.chmodSync(bin, 0o755); }
const ws = path.join(dir, "ws"), prod = path.join(dir, "pf-studio", "produktion"), log = path.join(dir, "log.txt");
fs.mkdirSync(ws); fs.mkdirSync(path.join(prod, "VAERKSTED"), { recursive: true }); fs.writeFileSync(path.join(prod, "VAERKSTED/studie.json"), '{"spil":[]}');
fs.writeFileSync(path.join(ws, "kontoret.config.json"), JSON.stringify({ gamesRoot: prod, claudeBin: bin }));
const exe = process.argv[2] ? path.resolve(process.argv[2]) : createRequire(import.meta.url)("electron"), port = 9345;
const args = [...(process.argv[2] ? [] : ["."]), `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(dir, "bruger")}`, "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const app = spawn(exe, args, { env: { ...process.env, KONTORET_TEST: "1", KONTORET_WORKSPACE: ws, FAKE_LOG: log, FAKE_MODE: path.join(dir, "mode"), LOCALAPPDATA: dir }, stdio: "inherit" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 1;
try {
  let page; for (let i = 0; i < 90 && !page; i++) { await wait(1000); page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((p) => p.url.startsWith("kontoret:"))).catch(() => undefined); }
  assert.ok(page, "vinduet åbnede ikke");
  const ws2 = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, no) => { ws2.onopen = ok; ws2.onerror = no; });
  let n = 0; const open = new Map(); ws2.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { open.get(m.id)(m); open.delete(m.id); } };
  const js = async (expression) => { const id = ++n, m = await new Promise((ok) => { open.set(id, ok); ws2.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); }); if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 600)); return m.result.result.value; };
  const until = async (what, e, s = 60) => { for (let i = 0; i < s * 4; i++) { if (await js(e)) return; await wait(250); } assert.fail(`${what}: ${await js('document.querySelector(".panel")?.innerText ?? document.body.innerText')}`); };
  const press = async (t) => { const f = `[...document.querySelectorAll("button")].find((b)=>b.offsetParent&&b.textContent.trim()===${JSON.stringify(t)}&&!b.disabled)`; await until(`knappen ${t}`, `Boolean(${f})`, 30); await js(`${f}.click()`); console.log("trykket:", t); };
  const has = (t) => until(t, `(document.querySelector(".panel")?.innerText??"").includes(${JSON.stringify(t)})`);
  await until("klar", "Boolean(window.__KONTORET_READY__)", 180); await press("Gå ind"); await wait(500);
  await js('document.dispatchEvent(new KeyboardEvent("keydown",{key:"m",code:"KeyM",bubbles:true}))');
  await until("oversigten", '[...document.querySelectorAll(".list .desk")].some((d)=>d.textContent.includes("Hyperdome"))', 20); await js('[...document.querySelectorAll(".list .desk")].find((d)=>d.textContent.includes("Hyperdome")).click()');
  const runs = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
  await press("Start produktion"); await press("Aktuel status"); await has("undertitlen blive stående"); // the whole question
  if (process.env.SHOT) { const id = ++n, m = await new Promise((ok) => { open.set(id, ok); ws2.send(JSON.stringify({ id, method: "Page.captureScreenshot", params: { format: "jpeg" } })); }); fs.writeFileSync(process.env.SHOT, Buffer.from(m.result.data, "base64")); }
  await js('(()=>{const t=document.querySelector(".nextstep textarea");t.value="Kun Hyperdome";t.oninput();})()'); await press("Send svar");
  for (let i = 0; i < 80 && runs().length < 2; i++) await wait(250); assert.equal(runs()[1].reply, true);
  await press("Aktuel status"); await press("Godkend og fortsæt"); for (let i = 0; i < 80 && runs().length < 3; i++) await wait(250);
  assert.deepEqual(runs().map((r) => [r.step, r.approved]), [[1, false], [1, false], [2, true]]); assert.ok(fs.existsSync(path.join(prod, "hyperdome", "TRIN_2.md")));
  await press("Aktuel status"); await press("Godkend og fortsæt"); await press("Aktuel status"); await press("Kopiér beskeden til Grok"); await has("Kopieret"); await press("Grok har leveret"); await press("Godkend og fortsæt");
  for (let i = 0; i < 80 && runs().length < 4; i++) await wait(250); assert.equal(runs()[3].step, 4);
  assert.deepEqual(await js("(window.__KONTORET_ERRORS__ ?? []).filter((e) => !/Pointer Lock/.test(String(e)))"), []);
  console.log("Appen: trin 1 til 4 med de rigtige knapper: bestået"); failed = 0;
} catch (e) { console.error(e); }
if (win) try { execFileSync("taskkill", ["/pid", String(app.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* already gone */ } else app.kill();
await wait(1000); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may hold a file a little longer */ }
process.exit(failed);
