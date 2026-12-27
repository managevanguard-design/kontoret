import { spawn } from "node:child_process";
import waitOn from "wait-on";
import { build } from "esbuild";
import { mkdirSync } from "node:fs";

mkdirSync("dist-electron", { recursive: true });

await build({
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  sourcemap: true,
  external: ["electron"],
  entryPoints: ["electron/main.ts"],
  outfile: "dist-electron/main.js",
});

await build({
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  sourcemap: true,
  external: ["electron"],
  entryPoints: ["electron/preload.ts"],
  outfile: "dist-electron/preload.js",
});

const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5173"], {
  stdio: "inherit",
  shell: true,
});

await waitOn({ resources: ["http://127.0.0.1:5173"], timeout: 60000 });

const electron = spawn("npx", ["electron", "."], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, KONTORET_DEV: "1" },
});

const shutdown = () => {
  vite.kill("SIGTERM");
  electron.kill("SIGTERM");
  process.exit(0);
};

electron.on("exit", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
