import type { DeskState, InboxCard } from "../vite-env";
import { statusLabel } from "../state/desks";
import type { JukeboxPlayer } from "../audio/jukebox";

export interface HudHandlers {
  onFloor: (floor: 0 | 1) => void;
  onSend: (deskId: string, prompt: string) => void;
  onApprove: (deskId: string) => void;
  onPause: (deskId: string) => void;
  onJukeboxFiles: (files: File[]) => void;
}

export class Hud {
  readonly root: HTMLElement;
  private hint: HTMLElement;
  private floorBadge: HTMLElement;
  private panel: HTMLElement;
  private inbox: HTMLElement;
  private juke: HTMLElement;
  private lockHint: HTMLElement;
  inboxOpen = false;
  panelOpen = false;
  jukeOpen = false;

  constructor(root: HTMLElement, private handlers: HudHandlers) {
    this.root = root;
    root.innerHTML = `
      <div class="topbar">
        <div class="brand">Kontoret</div>
        <div class="floor-badge" id="floor-badge">Etage 0</div>
      </div>
      <div class="crosshair" id="crosshair"></div>
      <div class="hint" id="hint"></div>
      <div class="lock-hint" id="lock-hint">Klik for at gå</div>
      <div class="panel hidden" id="desk-panel"></div>
      <div class="inbox hidden" id="inbox"></div>
      <div class="juke hidden" id="juke"></div>
      <div class="help">WASD · E · Tab · N · 0/1</div>
    `;
    this.hint = root.querySelector("#hint")!;
    this.floorBadge = root.querySelector("#floor-badge")!;
    this.panel = root.querySelector("#desk-panel")!;
    this.inbox = root.querySelector("#inbox")!;
    this.juke = root.querySelector("#juke")!;
    this.lockHint = root.querySelector("#lock-hint")!;
  }

  setShotMode(on: boolean): void {
    this.root.classList.toggle("shot-mode", on);
  }

  setLocked(locked: boolean): void {
    this.lockHint.classList.toggle("hidden", locked);
  }

  setFloor(floor: 0 | 1): void {
    this.floorBadge.textContent = floor === 0 ? "Etage 0" : "Etage 1";
  }

  setHint(text: string): void {
    this.hint.textContent = text;
    this.hint.classList.toggle("hidden", !text);
  }

  hidePanels(): void {
    this.panelOpen = false;
    this.jukeOpen = false;
    this.panel.classList.add("hidden");
    this.juke.classList.add("hidden");
  }

  showDesk(desk: DeskState): void {
    this.panelOpen = true;
    this.jukeOpen = false;
    this.juke.classList.add("hidden");
    this.panel.classList.remove("hidden");
    this.panel.innerHTML = `
      <div class="panel-kicker">${desk.project}</div>
      <div class="badge">${statusLabel(desk.status)}</div>
      <div class="summary">${desk.summary}</div>
      <textarea id="desk-prompt" maxlength="280" placeholder="Kort note"></textarea>
      <div class="row">
        <button data-act="send">Send</button>
        <button data-act="approve">Godkend</button>
        <button data-act="pause">Pause</button>
      </div>
    `;
    this.panel.querySelector('[data-act="send"]')?.addEventListener("click", () => {
      const prompt = (this.panel.querySelector("#desk-prompt") as HTMLTextAreaElement).value.trim();
      if (prompt) this.handlers.onSend(desk.deskId, prompt);
    });
    this.panel.querySelector('[data-act="approve"]')?.addEventListener("click", () => {
      this.handlers.onApprove(desk.deskId);
    });
    this.panel.querySelector('[data-act="pause"]')?.addEventListener("click", () => {
      this.handlers.onPause(desk.deskId);
    });
  }

  showJukebox(player: JukeboxPlayer): void {
    this.jukeOpen = true;
    this.panelOpen = false;
    this.panel.classList.add("hidden");
    this.juke.classList.remove("hidden");
    this.juke.innerHTML = `
      <div class="panel-kicker">Jukebox</div>
      <div class="summary">${player.currentName}</div>
      <div class="row">
        <button data-j="prev">Forrige</button>
        <button data-j="toggle">${player.playing ? "Pause" : "Afspil"}</button>
        <button data-j="next">Næste</button>
      </div>
      <label class="vol">Lyd <input id="j-vol" type="range" min="0" max="1" step="0.01" value="${player.volume}" /></label>
      <label class="file">Vælg spor <input id="j-file" type="file" accept=".mp3,.wav,.ogg,audio/*" multiple /></label>
    `;
    this.juke.querySelector('[data-j="prev"]')?.addEventListener("click", () => {
      player.prev();
      this.showJukebox(player);
    });
    this.juke.querySelector('[data-j="toggle"]')?.addEventListener("click", () => {
      player.toggle();
      this.showJukebox(player);
    });
    this.juke.querySelector('[data-j="next"]')?.addEventListener("click", () => {
      player.next();
      this.showJukebox(player);
    });
    this.juke.querySelector("#j-vol")?.addEventListener("input", (e) => {
      player.setVolume(Number((e.target as HTMLInputElement).value));
    });
    this.juke.querySelector("#j-file")?.addEventListener("change", (e) => {
      const files = [...((e.target as HTMLInputElement).files ?? [])];
      this.handlers.onJukeboxFiles(files);
    });
  }

  toggleInbox(cards: InboxCard[]): void {
    this.inboxOpen = !this.inboxOpen;
    this.inbox.classList.toggle("hidden", !this.inboxOpen);
    if (!this.inboxOpen) return;
    this.inbox.innerHTML = `<div class="panel-kicker">Indbakke</div>` + cards
      .map(
        (c) => `
        <article class="card">
          <header>${c.title}${c.tag ? ` · ${c.tag}` : ""}</header>
          ${c.lines.slice(0, 2).map((l) => `<p>${l}</p>`).join("")}
        </article>`,
      )
      .join("");
  }

  refreshInbox(cards: InboxCard[]): void {
    if (!this.inboxOpen) return;
    this.inboxOpen = false;
    this.toggleInbox(cards);
  }
}
