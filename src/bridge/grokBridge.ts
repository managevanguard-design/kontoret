/**
 * Grok Bot bridge.
 * Outbound: POST { deskId, project, prompt, replyFolder } to a user-configured webhook.
 * Inbound: watch grok-bridge/<deskId>/status.json and new PNG assets.
 * Secrets come from local config / env — never hardcoded.
 */

import type { DeskStatus, GrokPromptPayload } from "../vite-env";

export interface GrokDeskStatus {
  state: DeskStatus | "idle";
  summary: string;
  updatedAt: string;
  assets?: string[];
}

export interface GrokBridgeConfig {
  webhookUrl: string;
  secret: string;
}

export class GrokBridge {
  private timer: number | null = null;
  private listeners = new Set<(deskId: string, status: GrokDeskStatus) => void>();
  private assetListeners = new Set<(deskId: string, assetPath: string) => void>();

  constructor(private config: GrokBridgeConfig) {}

  onStatus(cb: (deskId: string, status: GrokDeskStatus) => void): void {
    this.listeners.add(cb);
  }

  onAsset(cb: (deskId: string, assetPath: string) => void): void {
    this.assetListeners.add(cb);
  }

  async start(): Promise<void> {
    if (window.kontoret) {
      window.kontoret.onBridgeEvent((event) => {
        if (event.kind === "status" && event.payload) {
          const status = event.payload as GrokDeskStatus;
          for (const cb of this.listeners) cb(event.deskId, status);
        }
        if (event.kind === "asset") {
          for (const cb of this.assetListeners) cb(event.deskId, event.path);
        }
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

  async sendPrompt(payload: GrokPromptPayload): Promise<{ ok: boolean; error?: string }> {
    if (window.kontoret) return window.kontoret.sendGrokPrompt(payload);
    if (!this.config.webhookUrl) return { ok: false, error: "Webhook mangler" };
    try {
      const res = await fetch(this.config.webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(this.config.secret ? { Authorization: `Bearer ${this.config.secret}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      return { ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Netværk" };
    }
  }

  private async poll(): Promise<void> {
    const ids = ["nf_grok_visuals", "nf_hyperdome", "nf_redline", "nf_malecon", "nf_stormwatch"];
    for (const id of ids) {
      try {
        const res = await fetch(`./grok-bridge/${id}/status.json`, { cache: "no-store" });
        if (!res.ok) continue;
        const status = (await res.json()) as GrokDeskStatus;
        for (const cb of this.listeners) cb(id, status);
        for (const asset of status.assets ?? []) {
          for (const cb of this.assetListeners) cb(id, `./grok-bridge/${id}/${asset}`);
        }
      } catch {
        /* local folder may be empty in browser preview */
      }
    }
  }
}
