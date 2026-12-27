import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const outDir = process.env.SHOT_DIR || "/opt/cursor/artifacts";
mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-gpu-sandbox",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--window-size=1600,900",
  ],
});

const report = { shots: [], errors: [] };

async function capture(name, url) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 900 });
  const logs = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") logs.push(msg.text());
  });
  page.on("pageerror", (err) => logs.push(String(err)));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__KONTORET_READY__ === true, { timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2000));
  const extra = await page.evaluate(() => window.__KONTORET_ERRORS__ || []);
  const dest = `${outDir}/${name}.png`;
  await page.screenshot({ path: dest, type: "png" });
  report.shots.push({ name, dest, logs, extra });
  report.errors.push(...logs, ...extra);
  await page.close();
}

try {
  await capture("floor0_garage_lobby_v2", "http://127.0.0.1:4173/?shot=floor0");
  await capture("floor1_night_ferry_games_v2", "http://127.0.0.1:4173/?shot=floor1");
  await capture("floor1_desk_closeup_v2", "http://127.0.0.1:4173/?shot=desk");
} finally {
  await browser.close();
}

writeFileSync(`${outDir}/kontoret_verify.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (report.errors.length) process.exit(2);
