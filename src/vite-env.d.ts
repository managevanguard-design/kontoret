/// <reference types="vite/client" />

export type DeskStatus = "working" | "waiting" | "paused";

export interface DeskState {
  deskId: string;
  title: string;
  project: string;
  status: DeskStatus;
  summary: string;
  owner: "claude" | "grok" | "idle";
  screenTexture?: string;
}

export interface InboxCard {
  id: string;
  title: string;
  lines: string[];
  tag?: string;
  createdAt: string;
}

export interface GrokPromptPayload {
  deskId: string;
  floor: number;
  project: string;
  prompt: string;
  replyFolder: string;
}

export interface KontoretNative {
  isElectron: true;
  getConfig: () => Promise<Record<string, unknown>>;
  pickAudioFiles: () => Promise<string[]>;
  readLocalFile: (filePath: string) => Promise<ArrayBuffer>;
  listJukeboxFolder: () => Promise<string[]>;
  watchWorkspace: () => Promise<void>;
  onBridgeEvent: (cb: (event: BridgeEvent) => void) => () => void;
  sendGrokPrompt: (payload: GrokPromptPayload) => Promise<{ ok: boolean; error?: string }>;
  writeClaudeNote: (deskId: string, note: string) => Promise<void>;
}

export interface BridgeEvent {
  kind: "status" | "asset" | "claude";
  deskId: string;
  path: string;
  payload?: unknown;
}

declare global {
  interface Window {
    kontoret?: KontoretNative;
    __KONTORET_READY__?: boolean;
    __KONTORET_ERRORS__?: string[];
  }
}
