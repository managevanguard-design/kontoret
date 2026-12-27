/**
 * Guardian Angels — diegetic cross-department audit trio.
 * Appears randomly 2–3 times per month, or via F9 in development.
 */

import type { InboxCard } from "../vite-env";

const STORAGE_KEY = "kontoret.guardian.lastVisit";

export interface GuardianVisit {
  triggered: boolean;
  card: InboxCard;
}

export function maybeScheduleVisit(now = new Date()): boolean {
  const last = Number(localStorage.getItem(STORAGE_KEY) || "0");
  const days = (now.getTime() - last) / 86400000;
  if (last && days < 10) return false;
  const chance = 2.5 / 30;
  return Math.random() < chance;
}

export function markVisit(now = new Date()): void {
  localStorage.setItem(STORAGE_KEY, String(now.getTime()));
}

export function buildAuditCard(): InboxCard {
  return {
    id: `audit-${Date.now()}`,
    title: "Guardian Angels",
    tag: "QUALITY",
    lines: [
      "BLOAT: Hold UI på 2 ord.",
      "BLOCKED: Malecón venter svar.",
      "COST: Undgå lange tomgangschats.",
    ],
    createdAt: new Date().toISOString(),
  };
}

export function triggerGuardianVisit(): GuardianVisit {
  markVisit();
  return { triggered: true, card: buildAuditCard() };
}
