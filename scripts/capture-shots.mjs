import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const outDir = process.env.SHOT_DIR || "/opt/cursor/artifacts";
mkdirSync(outDir, { recursive: true });

const preview = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", "4173"], {
  stdio: "inherit",
  shell: true,
});

await sleep(1500);

async function shot(name, url) {
  const dest = `${outDir}/${name}.png`;
  const chrome = spawn(
    "google-chrome",
    [
      "--headless=new",
      "--disable-gpu-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--window-size=1600,900",
      `--screenshot=${dest}`,
      "--virtual-time-budget=8000",
      url,
    ],
    { stdio: "inherit" },
  );
  const code = await new Promise((resolve) => chrome.on("exit", resolve));
  if (code !== 0) throw new Error(`chrome failed for ${name}`);
}

try {
  await shot("floor0_garage_lobby", "http://127.0.0.1:4173/?shot=floor0");
  await shot("floor1_night_ferry_games", "http://127.0.0.1:4173/?shot=floor1");
} finally {
  preview.kill("SIGTERM");
}
