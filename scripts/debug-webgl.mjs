import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
page.on("console", (msg) => console.log("CONSOLE", msg.type(), msg.text()));
page.on("pageerror", (err) => console.log("PAGEERROR", err));
page.on("requestfailed", (req) => console.log("REQFAIL", req.url(), req.failure()?.errorText));
const shot = process.env.SHOT || "floor0";
await page.goto(`http://127.0.0.1:4173/?shot=${shot}`, { waitUntil: "domcontentloaded", timeout: 30000 });
for (let i = 0; i < 20; i++) {
  const state = await page.evaluate(() => ({
    ready: window.__KONTORET_READY__ === true,
    errors: window.__KONTORET_ERRORS__ || [],
    canvas: !!document.getElementById("scene"),
  }));
  console.log("tick", i, state);
  if (state.ready || state.errors.length) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.screenshot({ path: `/tmp/debug_${shot}.png` });
await browser.close();
