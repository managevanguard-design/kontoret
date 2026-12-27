import { app, BrowserWindow, dialog, ipcMain } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface AppConfig {
  grokWebhookUrl: string;
  grokWebhookSecretEnv: string;
  workspaceRoot: string;
  jukeboxFolder: string;
}

function workspaceRoot(): string {
  if (process.env.KONTORET_WORKSPACE) return process.env.KONTORET_WORKSPACE;
  if (!app.isPackaged) return path.resolve(__dirname, "..");
  return path.join(app.getPath("userData"), "Kontoret");
}

function ensureWorkspace(root: string): void {
  for (const dir of ["grok-bridge", "claude-bridge", "jukebox"]) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
}

function readConfig(): AppConfig {
  const root = workspaceRoot();
  const candidates = [
    path.join(root, "kontoret.config.json"),
    path.join(root, "kontoret.config.example.json"),
    path.resolve(__dirname, "..", "kontoret.config.example.json"),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<AppConfig>;
      return {
        grokWebhookUrl: raw.grokWebhookUrl ?? "",
        grokWebhookSecretEnv: raw.grokWebhookSecretEnv ?? "ROUTINE_WEBHOOK_SECRET",
        workspaceRoot: raw.workspaceRoot || root,
        jukeboxFolder: raw.jukeboxFolder || path.join(root, "jukebox"),
      };
    }
  }
  return {
    grokWebhookUrl: "",
    grokWebhookSecretEnv: "ROUTINE_WEBHOOK_SECRET",
    workspaceRoot: root,
    jukeboxFolder: path.join(root, "jukebox"),
  };
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: "#0B0D10",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL ?? (process.env.KONTORET_DEV ? "http://127.0.0.1:5173" : "");
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
  return win;
}

function watchTree(root: string, win: BrowserWindow): void {
  const watchDir = (dir: string, kind: "status" | "asset" | "claude") => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.watch(dir, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      const full = path.join(dir, filename.toString());
      const parts = filename.toString().split(path.sep);
      const deskId = parts[0] ?? "";
      if (filename.toString().endsWith("status.json") && fs.existsSync(full)) {
        try {
          const payload = JSON.parse(fs.readFileSync(full, "utf8"));
          win.webContents.send("kontoret:bridge-event", {
            kind: kind === "claude" ? "claude" : "status",
            deskId,
            path: full,
            payload,
          });
        } catch {
          /* ignore partial writes */
        }
      } else if (/\.(png|jpg|jpeg|webp|glb)$/i.test(filename.toString())) {
        win.webContents.send("kontoret:bridge-event", {
          kind: "asset",
          deskId,
          path: full,
        });
      }
    });
  };

  watchDir(path.join(root, "grok-bridge"), "status");
  watchDir(path.join(root, "claude-bridge"), "claude");
}

app.whenReady().then(() => {
  const root = workspaceRoot();
  ensureWorkspace(root);
  const win = createWindow();

  ipcMain.handle("kontoret:get-config", () => {
    const cfg = readConfig();
    return {
      ...cfg,
      hasWebhookSecret: Boolean(process.env[cfg.grokWebhookSecretEnv]),
    };
  });

  ipcMain.handle("kontoret:pick-audio", async () => {
    const result = await dialog.showOpenDialog(win, {
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Audio", extensions: ["mp3", "wav", "ogg"] }],
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle("kontoret:read-file", async (_e, filePath: string) => {
    const resolved = path.resolve(filePath);
    const allowed = [root, app.getPath("userData"), app.getPath("music")];
    if (!allowed.some((base) => resolved.startsWith(path.resolve(base)))) {
      throw new Error("path blocked");
    }
    return fs.readFileSync(resolved);
  });

  ipcMain.handle("kontoret:list-jukebox", () => {
    const folder = readConfig().jukeboxFolder;
    if (!fs.existsSync(folder)) return [];
    return fs
      .readdirSync(folder)
      .filter((f) => /\.(mp3|wav|ogg)$/i.test(f))
      .map((f) => path.join(folder, f));
  });

  ipcMain.handle("kontoret:watch-workspace", () => {
    watchTree(root, win);
  });

  ipcMain.handle("kontoret:claude-note", (_e, deskId: string, note: string) => {
    const dir = path.join(root, "claude-bridge", deskId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "note.md"), note, "utf8");
  });

  ipcMain.handle("kontoret:grok-prompt", async (_e, payload: Record<string, unknown>) => {
    const cfg = readConfig();
    if (!cfg.grokWebhookUrl) return { ok: false, error: "Webhook mangler" };
    const secret = process.env[cfg.grokWebhookSecretEnv] ?? "";
    try {
      const res = await fetch(cfg.grokWebhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      return { ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Netværk" };
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
