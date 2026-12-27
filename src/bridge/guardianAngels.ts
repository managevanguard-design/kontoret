/** The trio's timing: at least ten days between visits, two or three a month. The audit itself runs in electron/guardianAudit.ts. */
export function visitDue(lastVisitAt: string | null, now = Date.now(), roll = Math.random()): boolean {
  if (lastVisitAt && now - Date.parse(lastVisitAt) < 10 * 86_400_000) return false;
  return roll < 2.5 / 30;
}
