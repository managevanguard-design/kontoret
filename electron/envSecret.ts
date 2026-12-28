import { execFileSync } from "node:child_process";

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Reads the value of one User environment variable from `reg query` output. Empty when the line is missing. */
export function parseWinRegQueryValue(output: string, name: string): string {
  if (!output || !name) return "";
  const want = name.toLowerCase();
  for (const line of output.split(/\r?\n/)) {
    const m = /^\s*(\S+)\s+REG_(?:EXPAND_)?SZ\s+(.*)$/i.exec(line);
    if (!m || m[1].toLowerCase() !== want) continue;
    return m[2].replace(/\s+$/, "");
  }
  return "";
}

/** process.env first; on Windows, the User environment in the registry when Explorer has not been restarted. Never logs the value. */
export function readEnvSecret(name: string, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform | string = process.platform): string {
  const direct = env[name]?.trim() ?? "";
  if (direct) return direct;
  if (platform !== "win32" || !ENV_NAME.test(name)) return "";
  try {
    const output = execFileSync("reg", ["query", "HKCU\\Environment", "/v", name], { encoding: "utf8", timeout: 2000, windowsHide: true });
    return parseWinRegQueryValue(String(output), name).trim();
  } catch {
    return "";
  }
}
