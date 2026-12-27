import type { Runner } from "./registry";
import type { Capacity } from "./types";

/** Free first: this computer, then Claude, then Grok (spec v1.2, section 2). Plain word rules, so choosing costs nothing. */
const LOCAL = /\b(npm|build|byg (spillet|appen|exe)|exe|zip|pak(ke)?|simul\w*|rtp|matematik\w*|regn|runder|script|kør (alt|tests?|kontrol\w*))\b/i;
/** Only Grok has these connections and makes pictures */
const GROK_ONLY = /\b(etsy|gelato|drive|billede\w*|symbol\w*|plakat\w*|asset\w*|render\w*|mockup\w*|grafikpakke)\b/i;
const GROK = /\b(research\w*|undersøg\w*|marked\w*|trend\w*|konkurrent\w*|visuel\w*|qa|github)\b/i;
const CODE = /\b(kode\w*|ret|fejl\w*|bug\w*|typescript|three|electron|refaktor\w*|animation\w*|motor\w*|knap\w*|menu\w*|lyd\w*|css|funktion\w*|implement\w*)\b/i;

export interface Route { runner: Runner; why: string }
export function route(prompt: string, fallback: Runner, grok: Capacity): Route {
  const code = CODE.test(prompt);
  if (LOCAL.test(prompt) && !code) return { runner: "local_pc", why: "Gratis på din pc" };
  if (code) return { runner: "claude", why: "" };
  if (GROK_ONLY.test(prompt)) return { runner: "grok", why: "" };
  if (GROK.test(prompt) || fallback === "grok") return grok === "green" ? { runner: "grok", why: "" } : { runner: "claude", why: "Sparer Grok-kvote" };
  return { runner: fallback, why: "" };
}
/** Work that costs Grok a lot. Short messages are always let through. */
export const heavyForGrok = (prompt: string): boolean => prompt.length > 160 || /\b(pakke\w*|asset\w*|research\w*|undersøg\w*|alle|bredt?|render\w*|billeder|symbol\w*)\b/i.test(prompt);
