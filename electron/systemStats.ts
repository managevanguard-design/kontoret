import { execFile } from "node:child_process";
import os from "node:os";

/** Live load of this computer, for the studio status screen on Floor 1 */
export interface SystemStats {
  cpuPct: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPct: number;
  /** Null when there is no NVIDIA card, or nvidia-smi is missing or slow */
  gpu: { pct: number; memUsedMb: number; memTotalMb: number } | null;
  sampledAt: string;
}

const CPU_EVERY = 2500, GPU_EVERY = 5000, GPU_TIMEOUT = 1500;
const round1 = (n: number) => Math.round(n * 10) / 10;

function ticks(): { idle: number; total: number } {
  let idle = 0, total = 0;
  for (const c of os.cpus()) {
    for (const v of Object.values(c.times)) total += v;
    idle += c.times.idle;
  }
  return { idle, total };
}

let last = ticks(), cpuPct = 0, cpuAt = 0;
/** Share of time the cores were not idle since the previous reading. Windows always reports loadavg as [0, 0, 0], so ticks are used. */
function sampleCpu(): void {
  const now = Date.now();
  if (cpuAt && now - cpuAt < CPU_EVERY / 2) return;
  const t = ticks(), dTotal = t.total - last.total, dIdle = t.idle - last.idle;
  if (dTotal > 0) cpuPct = Math.max(0, Math.min(100, Math.round((1 - dIdle / dTotal) * 100)));
  last = t; cpuAt = now;
}

let gpu: SystemStats["gpu"] = null, gpuAt = 0, gpuBusy: Promise<void> | null = null, gpuMissing = false;
function readGpu(): Promise<SystemStats["gpu"]> {
  return new Promise((ok) => {
    try {
      execFile("nvidia-smi", ["--query-gpu=utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"], { windowsHide: true, timeout: GPU_TIMEOUT, maxBuffer: 64 * 1024 }, (err, out) => {
        if (err) { if ((err as NodeJS.ErrnoException).code === "ENOENT") gpuMissing = true; return ok(null); }
        const line = String(out).split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
        const [pct, used, total] = line.split(",").map((v) => Number(v.trim()));
        ok([pct, used, total].every((v) => Number.isFinite(v)) ? { pct: Math.round(pct), memUsedMb: Math.round(used), memTotalMb: Math.round(total) } : null);
      }).on("error", () => ok(null));
    } catch { ok(null); }
  });
}
function refreshGpu(): void {
  if (gpuMissing || gpuBusy || Date.now() - gpuAt < GPU_EVERY) return;
  gpuBusy = readGpu().then((g) => { gpu = g; gpuAt = Date.now(); }).finally(() => { gpuBusy = null; });
}

let timer: NodeJS.Timeout | null = null, askedAt = 0;
/** Keeps a background reading going while the screen asks, and lets it stop when nobody looks */
function keepSampling(): void {
  askedAt = Date.now();
  if (timer) return;
  timer = setInterval(() => {
    if (Date.now() - askedAt > 15_000) { clearInterval(timer!); timer = null; return; }
    sampleCpu(); refreshGpu();
  }, CPU_EVERY);
  timer.unref();
}

let primed = false;
export async function systemStats(): Promise<SystemStats> {
  keepSampling();
  if (!primed) { // the first answer needs two readings to have a difference
    primed = true; last = ticks();
    await new Promise((r) => setTimeout(r, 300));
    cpuAt = 0;
  }
  sampleCpu();
  refreshGpu();
  if (gpuBusy && !gpuAt) await Promise.race([gpuBusy, new Promise((r) => setTimeout(r, GPU_TIMEOUT + 200))]);
  const total = os.totalmem(), used = total - os.freemem();
  const gb = 1024 ** 3;
  return {
    cpuPct,
    ramUsedGb: round1(used / gb), ramTotalGb: round1(total / gb), ramPct: total ? Math.round((used / total) * 100) : 0,
    gpu: gpu ? { ...gpu } : null,
    sampledAt: new Date().toISOString(),
  };
}
