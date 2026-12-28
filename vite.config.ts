import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";

const list = (dir: string, end: RegExp): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => end.test(f)) : []);
const models = "public/assets/models";

export default defineConfig({
  base: "./",
  publicDir: "public",
  define: {
    __VERSION__: JSON.stringify((JSON.parse(fs.readFileSync("package.json", "utf8")) as { version: string }).version),
    __MODELS__: JSON.stringify(Object.fromEntries(list(models, /\.glb$/i).map((f) => [f, fs.statSync(path.join(models, f)).size]))),
    __SCREENS__: JSON.stringify(list("public/assets/screens", /\.(png|jpe?g|webp)$/i)),
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false, target: "es2022", chunkSizeWarningLimit: 1200 },
});
