/** Every desk in the building. Shared by the window and the Electron process.
 *  A project desk is always open to all three runners: defaultRunner only preselects a pill. */
export type Runner = "claude" | "grok" | "local_pc";
export type DeskKind = "project" | "overview" | "approval" | "display";

export interface DeskDef {
  id: string;
  floor: number;
  title: string;
  project: string;
  kind: DeskKind;
  defaultRunner: Runner | null;
  defaultAgent: string | null;
  /** Name of the folder below departments/<floor>/projects */
  folder: string;
  /** Finds an existing game folder (01_neon_katana_...) on this computer */
  match?: RegExp;
}

export const BRIDGES: readonly Runner[] = ["local_pc", "claude", "grok"];

export const FLOORS = [
  { floor: 0, id: "f0-lobby", label: "Garage & Lobby" },
  { floor: 1, id: "f1-night-ferry", label: "Night Ferry Games" },
  { floor: 2, id: "f2-frankly-franke", label: "Frankly Franke Studios" },
  { floor: 3, id: "f3-aii-lab", label: "A.I.I. Lab" },
  { floor: 4, id: "f4-valkyrie-ops", label: "Valkyrie Ops" },
  { floor: 5, id: "f5-gallery", label: "Gallery & Penthouse" },
] as const;

const desk = (
  id: string, floor: number, title: string, defaultRunner: Runner | null,
  more: Partial<DeskDef> = {},
): DeskDef => ({
  id, floor, title, project: title, kind: "project", defaultRunner, defaultAgent: null,
  folder: id.replace(/^nf_/, ""), ...more,
});
/** Floors 2-5 are on hold (Issue #2). Their desks come here when they are opened. */
export const ACTIVE_FLOORS: readonly number[] = [0, 1];

export const DESKS: DeskDef[] = [
  desk("f0_master", 0, "Overblik", null, { kind: "overview" }),
  desk("nf_hyperdome", 1, "Hyperdome", "claude", { project: "Hyperdome: Zero-G Derby", match: /hyperdome/i }),
  desk("nf_redline", 1, "Redline", "claude", { project: "Redline Duelist", match: /redline/i }),
  desk("nf_malecon", 1, "Malecón", "claude", { project: "Malecón 1954", match: /malecon/i }),
  desk("nf_stormwatch", 1, "Stormwatch", "claude", { match: /stormwatch/i }),
  desk("nf_grok_visuals", 1, "Grok Visuals", "grok", { folder: "_visuals" }),
  // The spare desk may hold a fifth game (spec section 4)
  desk("nf_paused", 1, "Neon Katana", "claude", { folder: "neon_katana", match: /neon.?katana/i }),
];

export const deskById = (id: string): DeskDef | undefined => DESKS.find((d) => d.id === id);
export const floorId = (floor: number): string => FLOORS[floor].id;
