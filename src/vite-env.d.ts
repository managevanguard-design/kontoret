/// <reference types="vite/client" />
import type { Runner } from "./shared/registry";
import type { Capacity, DeskDetail, Finding, KontoretState } from "./shared/types";

export interface SystemStats {
  cpuPct: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPct: number;
  gpu: { pct: number; memUsedMb: number; memTotalMb: number } | null;
  sampledAt: string;
}

export interface InboxCard { id: string; title: string; lines: string[]; createdAt: string }
type Ok = Promise<{ ok: boolean; error?: string }>;

export interface KontoretNative {
  getState(): Promise<KontoretState>;
  onState(cb: (s: KontoretState) => void): () => void;
  deskDetail(deskId: string): Promise<DeskDetail>;
  createTask(p: { deskId: string; prompt: string; runners: Runner[]; urgent?: boolean; hold?: boolean; job?: string; pipeline?: boolean }): Ok;
  setGrok(c: Capacity): Ok;
  runNow(taskId: string): Ok;
  reroute(p: { taskId: string; runner: Runner }): Ok;
  cancel(taskId: string): Ok;
  accept(taskId: string): Ok;
  seen(taskId: string): Ok;
  answer(p: { taskId: string; askId: string; yes: boolean; always?: boolean; choice?: string }): Ok;
  decide(p: { taskId: string; decision: "approved" | "rejected" }): Ok;
  handoff(deskId: string): Ok;
  openFolder(deskId: string): Ok;
  play(deskId: string): Ok;
  submitted(deskId: string): Ok;
  grokDone(taskId: string): Ok;
  grokCopy(taskId: string): Ok;
  openWorkshop(deskId: string): Promise<{ ok: boolean; error?: string }>;
  openConfig(): Promise<void>;
  reloadConfig(): Promise<void>;
  audit(trigger: string): Promise<{ findings: Finding[] }>;
  claudeSetup(): Promise<void>;
  claudeRecheck(): Promise<void>;
  pickAudio(): Promise<string[]>;
  listJukebox(): Promise<string[]>;
  readAudio(path: string): Promise<ArrayBuffer>;
  systemStats(): Promise<SystemStats>;
}

declare global {
  /** Model files present at build time, with their sizes */
  const __MODELS__: Record<string, number>;
  const __SCREENS__: string[];
  const __VERSION__: string;
  interface Window {
    kontoret?: KontoretNative;
    __KONTORET_READY__?: boolean;
    __KONTORET_ERRORS__?: string[];
  }
}
