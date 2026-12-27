import fs from "node:fs";
import path from "node:path";

/** Written beside the target and renamed, so nobody reads half a file */
export function writeAtomic(file: string, data: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data, "utf8");
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; }
    catch (e) { // Windows: a sync program or virus scanner may hold the file for a moment
      if (i >= 5) { fs.rmSync(tmp, { force: true }); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (i + 1));
    }
  }
}
export const writeJson = (file: string, data: unknown): void => writeAtomic(file, JSON.stringify(data, null, 2));
export function readJson<T>(file: string): T | null {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as T; } catch { return null; }
}
export const inside = (base: string, target: string): boolean => {
  const r = path.relative(path.resolve(base), path.resolve(target));
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};
export const listDir = (dir: string): fs.Dirent[] => {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
};
