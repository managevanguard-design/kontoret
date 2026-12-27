import type { DeskState, DeskStatus, InboxCard } from "../vite-env";

export const NIGHT_FERRY_DESKS: DeskState[] = [
  {
    deskId: "nf_hyperdome",
    title: "Hyperdome",
    project: "Hyperdome: Zero-G Derby",
    status: "working",
    summary: "Zero-G Derby arena pass",
    owner: "claude",
  },
  {
    deskId: "nf_redline",
    title: "Redline",
    project: "Redline Duelist",
    status: "working",
    summary: "Duelist combat loop",
    owner: "claude",
  },
  {
    deskId: "nf_malecon",
    title: "Malecón",
    project: "Malecón 1954",
    status: "waiting",
    summary: "Havana night mood lock",
    owner: "claude",
  },
  {
    deskId: "nf_stormwatch",
    title: "Stormwatch",
    project: "Stormwatch",
    status: "working",
    summary: "Harbor weather systems",
    owner: "claude",
  },
  {
    deskId: "nf_grok_visuals",
    title: "Grok Visuals",
    project: "Grok Visuals",
    status: "waiting",
    summary: "Poster pass klar",
    owner: "grok",
  },
  {
    deskId: "nf_paused",
    title: "Pause",
    project: "Idle slot",
    status: "paused",
    summary: "Bord i pause",
    owner: "idle",
  },
];

export function statusLabel(status: DeskStatus): string {
  if (status === "working") return "Arbejder";
  if (status === "waiting") return "Venter dig";
  return "På pause";
}

export function clampSummary(text: string): string {
  return text.length <= 42 ? text : `${text.slice(0, 41)}…`;
}

export class DeskStore {
  desks: DeskState[] = NIGHT_FERRY_DESKS.map((d) => ({ ...d }));
  inbox: InboxCard[] = [
    {
      id: "welcome",
      title: "Etage 1",
      lines: ["Malecón venter", "Grok Visuals klar"],
      createdAt: new Date().toISOString(),
    },
  ];

  get(deskId: string): DeskState | undefined {
    return this.desks.find((d) => d.deskId === deskId);
  }

  update(deskId: string, patch: Partial<DeskState>): DeskState | undefined {
    const desk = this.get(deskId);
    if (!desk) return undefined;
    Object.assign(desk, patch);
    if (desk.summary) desk.summary = clampSummary(desk.summary);
    return desk;
  }

  waiting(): DeskState[] {
    return this.desks.filter((d) => d.status === "waiting");
  }

  pushInbox(card: InboxCard): void {
    this.inbox.unshift(card);
    this.inbox = this.inbox.slice(0, 12);
  }
}
