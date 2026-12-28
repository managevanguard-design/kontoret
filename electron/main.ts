import { app, BrowserWindow, clipboard, dialog, ipcMain, net, Notification, protocol, shell } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Runner } from "../src/shared/registry";
import type { Capacity } from "../src/shared/types";
import { claudeEnv, findClaude } from "./claudeRunner";
import { Control, type ControlConfig } from "./control";
import { inside, readJson } from "./files";
import { readEnvSecret } from "./envSecret";
import { systemStats } from "./systemStats";

const here = path.dirname(fileURLToPath(import.meta.url));
const AUDIO = /\.(mp3|wav|ogg|m4a|flac)$/i;

interface AppConfig extends ControlConfig { jukeboxFolder: string; claudeMaxConcurrent?: number }

function workspaceRoot(): string {
  if (process.env.KONTORET_WORKSPACE) return process.env.KONTORET_WORKSPACE;
  return app.isPackaged ? path.join(app.getPath("userData"), "Kontoret") : path.resolve(here, "..");
}

function readConfig(root: string): AppConfig {
  const file = [path.join(root, "kontoret.config.json"), path.join(root, "kontoret.config.example.json"), path.resolve(here, "..", "kontoret.config.example.json")].find((f) => fs.existsSync(f));
  const raw = (file && readJson<Partial<AppConfig> & { grokWebhookSecretEnv?: string }>(file)) || {};
  return {
    grokWebhookUrl: raw.grokWebhookUrl ?? "",
    grokWebhookSecret: readEnvSecret(raw.grokWebhookSecretEnv || "ROUTINE_WEBHOOK_SECRET"),
    claudeBin: raw.claudeBin ?? "",
    claudeMaxTurns: raw.claudeMaxTurns || 40,
    claudeMaxConcurrent: Math.max(1, Math.min(4, Math.floor(raw.claudeMaxConcurrent ?? 2))),
    driveSyncRoot: raw.driveSyncRoot ?? "",
    autoHandoffToClaude: raw.autoHandoffToClaude ?? false,
    autoAccept: raw.autoAccept ?? true,
    pauseSteps: Array.isArray(raw.pauseSteps) ? raw.pauseSteps.map(Number) : [2, 3],
    projectWorkspaces: raw.projectWorkspaces ?? {},
    gamesRoot: raw.gamesRoot ?? "",
    usageDir: app.isPackaged && !process.env.KONTORET_WORKSPACE ? app.getPath("userData") : root,
    jukeboxFolder: raw.jukeboxFolder || path.join(root, "jukebox"),
  };
}

// The packaged window is served from its own address: models cannot be fetched from file://
protocol.registerSchemesAsPrivileged([{ scheme: "kontoret", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.exit(0);

let control: Control | null = null;

void app.whenReady().then(async () => {
  const root = workspaceRoot(), cfg = readConfig(root), dist = path.join(here, "..", "dist");
  for (const d of ["claude-bridge", "jukebox"]) fs.mkdirSync(path.join(root, d), { recursive: true });
  protocol.handle("kontoret", (req) => {
    const file = path.join(dist, decodeURIComponent(new URL(req.url).pathname));
    return inside(dist, file) ? net.fetch(pathToFileURL(file).toString()) : new Response("", { status: 404 });
  });

  const win = new BrowserWindow({
    width: 1440, height: 900, backgroundColor: "#0B0D10", autoHideMenuBar: true,
    webPreferences: { preload: path.join(here, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("before-input-event", (_e, i) => { if (i.type === "keyDown" && i.key === "F11") win.setFullScreen(!win.isFullScreen()); });
  app.on("second-instance", () => { if (win.isMinimized()) win.restore(); win.focus(); });

  const emit = (channel: string, data: unknown) => { if (!win.isDestroyed()) win.webContents.send(channel, data); };
  control = new Control(root, cfg, {
    emit: (s) => emit("kontoret:state", s),
    openPath: (p) => shell.openPath(p),
    openUrl: (u) => (/^http:\/\/127\.0\.0\.1:\d+\/$/.test(u) ? shell.openExternal(u) : Promise.resolve()), // only the workshop on this computer
    notify: (title, body) => { if (!win.isFocused() && Notification.isSupported()) new Notification({ title, body, silent: true }).show(); },
  });
  const c = control, str = (v: unknown, n = 200) => (typeof v === "string" ? v.slice(0, n) : "");

  ipcMain.handle("kontoret:get-state", () => c.state());
  ipcMain.handle("kontoret:system-stats", () => systemStats());
  ipcMain.handle("kontoret:desk-detail", (_e, d) => c.detail(str(d)));
  ipcMain.handle("kontoret:task-create", (_e, p) => c.create(str(p?.deskId), str(p?.prompt, 16000), (Array.isArray(p?.runners) ? p.runners : []) as Runner[], { urgent: p?.urgent === true, hold: p?.hold === true, job: str(p?.job, 60) || undefined, pipeline: p?.pipeline === true }));
  ipcMain.handle("kontoret:grok-capacity", (_e, v) => c.setGrok(str(v) as Capacity));
  ipcMain.handle("kontoret:task-now", (_e, id) => c.runNow(str(id)));
  ipcMain.handle("kontoret:task-reroute", (_e, p) => c.reroute(str(p?.taskId), str(p?.runner) as Runner));
  ipcMain.handle("kontoret:task-cancel", (_e, id) => c.cancel(str(id)));
  ipcMain.handle("kontoret:task-accept", (_e, id) => c.accept(str(id)));
  ipcMain.handle("kontoret:task-seen", (_e, id) => c.seen(str(id)));
  ipcMain.handle("kontoret:local-done", (_e, id) => c.seen(str(id)));
  ipcMain.handle("kontoret:task-answer", (_e, p) => c.answer(str(p?.taskId), str(p?.askId), { yes: p?.yes === true, always: p?.always === true, choice: str(p?.choice, 500) || undefined }));
  ipcMain.handle("kontoret:approval-decide", (_e, p) => c.decide(str(p?.taskId), p?.decision === "approved" ? "approved" : "rejected"));
  ipcMain.handle("kontoret:handoff", (_e, d) => c.handoff(str(d)));
  ipcMain.handle("kontoret:open-desk-folder", (_e, d) => c.openFolder(str(d)));
  ipcMain.handle("kontoret:guardian-audit", (_e, t) => c.guardian(str(t, 20)));
  ipcMain.handle("kontoret:claude-setup", async () => {
    const bin = findClaude(cfg.claudeBin);
    if (!bin) await shell.openExternal("https://code.claude.com/docs/en/setup");
    else await new Promise<void>((ok) => { // In a window of its own: the login may ask for a code to be pasted
      const p = process.platform === "win32"
        ? spawn("cmd.exe", [`/d /s /c "start "Log ind" /wait "${bin}" auth login"`], { env: claudeEnv(), stdio: "ignore", windowsVerbatimArguments: true })
        : spawn(bin, ["auth", "login"], { env: claudeEnv(), stdio: "ignore" }); p.on("exit", () => ok()); p.on("error", () => ok()); });
    await c.recheck();
  });
  ipcMain.handle("kontoret:claude-recheck", () => c.recheck());

  ipcMain.handle("kontoret:play", (_e, d) => c.play(str(d)));
  ipcMain.handle("kontoret:submitted", (_e, d) => c.submitted(str(d)));
  ipcMain.handle("kontoret:grok-done", (_e, t) => c.grokDone(str(t)));
  ipcMain.handle("kontoret:grok-copy", (_e, t) => { const x = c.grokText(str(t)); if (x) clipboard.writeText(x); return { ok: Boolean(x) }; });
  ipcMain.handle("kontoret:workshop", (_e, d) => c.openWorkshop(str(d)));
  ipcMain.handle("kontoret:config-open", async () => {
    const file = path.join(root, "kontoret.config.json");
    if (!fs.existsSync(file)) fs.copyFileSync(path.resolve(here, "..", "kontoret.config.example.json"), file);
    if (await shell.openPath(file)) shell.showItemInFolder(file); // no program for .json
  });
  ipcMain.handle("kontoret:config-reload", () => { const n = readConfig(root); c.reconfigure(n.grokWebhookUrl, n.grokWebhookSecret); });

  // Music: only files the owner picked, or files in the jukebox folder, can be read
  const picked = new Set<string>();
  ipcMain.handle("kontoret:pick-audio", async () => {
    const r = await dialog.showOpenDialog(win, { properties: ["openFile", "multiSelections"], defaultPath: app.getPath("music"), filters: [{ name: "Musik", extensions: ["mp3", "wav", "ogg", "m4a", "flac"] }] });
    if (r.canceled) return [];
    fs.mkdirSync(cfg.jukeboxFolder, { recursive: true });
    return r.filePaths.map((f) => { // kept in the jukebox, so the music is there tomorrow too
      const to = path.join(cfg.jukeboxFolder, path.basename(f));
      try { if (!fs.existsSync(to)) fs.copyFileSync(f, to); return to; } catch { picked.add(f); return f; }
    });
  });
  ipcMain.handle("kontoret:list-jukebox", () => (fs.existsSync(cfg.jukeboxFolder) ? fs.readdirSync(cfg.jukeboxFolder).filter((f) => AUDIO.test(f)).map((f) => path.join(cfg.jukeboxFolder, f)) : []));
  ipcMain.handle("kontoret:read-audio", (_e, f) => {
    const file = path.resolve(str(f, 2000));
    if (!AUDIO.test(file) || !(picked.has(file) || inside(cfg.jukeboxFolder, file))) throw new Error("Filen må ikke læses");
    return fs.promises.readFile(file);
  });

  await c.start();
  const watch = (dir: string, source: "claude" | "grok" | "inbox") => {
    fs.mkdirSync(dir, { recursive: true });
    const later = new Map<string, NodeJS.Timeout>();
    try {
      fs.watch(dir, { recursive: true }, (_ev, name) => {
        if (!name || /\.tmp$/.test(name)) return;
        if (source === "inbox" && !/[\\/]inbox[\\/]/.test(name)) return; // the projects lie here too
        const file = path.join(dir, name);
        clearTimeout(later.get(file));
        later.set(file, setTimeout(() => { later.delete(file); if (fs.existsSync(file)) c.onFile(source, file); }, 250)); // let the writer finish
      }).on("error", () => undefined);
    } catch { /* the 20 second tick still reads the inbox */ }
  };
  watch(path.join(root, "claude-bridge"), "claude");
  watch(c.grokDir, "grok");
  watch(path.join(root, "departments"), "inbox");

  const dev = process.env.VITE_DEV_SERVER_URL ?? (process.env.KONTORET_DEV ? "http://127.0.0.1:5173" : "");
  await win.loadURL(dev || "kontoret://app/index.html");
});

app.on("before-quit", () => control?.stop());
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });