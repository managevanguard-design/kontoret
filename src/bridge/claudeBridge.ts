/**
 * Claude bridge — local workspace adapter.
 * Claude can wire a local Claude Code runner here without touching the 3D engine or UI.
 *
 * Contract:
 * - Watch `claude-bridge/<deskId>/status.json`
 * - Read optional `note.md` / tool output
 * - Emit desk status updates to the scene
 */

import type { DeskStatus } from "../vite-env";

export interface ClaudeDeskStatus {
  state: DeskStatus | "idle";
  summary: string;
  updatedAt: string;
}

export interface ClaudeBridgeAdapter {
  start(): Promise<void>;
  stop(): void;
  readStatus(deskId: string): Promise<ClaudeDeskStatus | null>;
  sendNote(deskId: string, note: string): Promise<void>;
}

export class LocalClaudeBridge implements ClaudeBridgeAdapter {
  private timer: number | null = null;
  private listeners = new Set<(deskId: string, status: ClaudeDeskStatus) => void>();

  onStatus(cb: (deskId: string, status: ClaudeDeskStatus) => void): void {
    this.listeners.add(cb);
  }

  async start(): Promise<void> {
    if (window.kontoret) {
      await window.kontoret.watchWorkspace();
      window.kontoret.onBridgeEvent((event) => {
        if (event.kind !== "claude" || !event.payload) return;
        const status = event.payload as ClaudeDeskStatus;
        for (const cb of this.listeners) cb(event.deskId, status);
      });
      return;
    }
    this.timer = window.setInterval(() => {
      void this.poll();
    }, 2500);
  }

  stop(): void {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
  }

  async readStatus(deskId: string): Promise<ClaudeDeskStatus | null> {
    try {
      const res = await fetch(`./claude-bridge/${deskId}/status.json`, { cache: "no-store" });
      if (!res.ok) return null;
      return (await res.json()) as ClaudeDeskStatus;
    } catch {
      return null;
    }
  }

  async sendNote(deskId: string, note: string): Promise<void> {
    if (window.kontoret) {
      await window.kontoret.writeClaudeNote(deskId, note);
    }
  }

  private async poll(): Promise<void> {
    const ids = ["nf_hyperdome", "nf_redline", "nf_malecon", "nf_stormwatch"];
    for (const id of ids) {
      const status = await this.readStatus(id);
      if (!status) continue;
      for (const cb of this.listeners) cb(id, status);
    }
  }
}
