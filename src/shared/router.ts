import type { Runner } from "./registry";
import type { Capacity } from "./types";

/** Free first: this computer, then Claude, then Grok (spec v1.2, section 2). Plain word rules, so choosing costs nothing. */
// \b does not know æ, ø and å, so "ret" would be found inside "været". B is a real word start.
const B = "(?<![\\wæøå])", word = (list: string): RegExp => new RegExp(`${B}(${list})(?![\\wæøå])`, "i");
const LOCAL = word("npm|build|byg (spillet|appen|exe)|exe|zip|pak (spillet|appen)|simul[\\wæøå]*|regn|kør (alt|det hele|(alle )?tests?|kontrol[\\wæøå]*)|kør .*(matematik[\\wæøå]*|script|rtp|runder)");
/** Only Grok has these connections and makes pictures */
const GROK_ONLY = word("etsy|gelato|drive|billede[\\wæøå]*|symbol[\\wæøå]*|plakat[\\wæøå]*|asset[\\wæøå]*|render(s|e|ing)?|mockup[\\wæøå]*|grafikpakke");
const GROK = word("research[\\wæøå]*|undersøg[\\wæøå]*|marked[\\wæøå]*|trend[\\wæøå]*|konkurrent[\\wæøå]*|visuel[\\wæøå]*|qa|github");
const CODE = word("kode[\\wæøå]*|ret|fejl[\\wæøå]*|bug[\\wæøå]*|typescript|three(\\.js)?|electron|refaktor[\\wæøå]*|animation[\\wæøå]*|motor[\\wæøå]*|knap[\\wæøå]*|menu[\\wæøå]*|lyd[\\wæøå]*|css|funktion[\\wæøå]*|implement[\\wæøå]*|render.?loop[\\wæøå]*|renderer[\\wæøå]*|webgpu|shader[\\wæøå]*|indlæs[\\wæøå]*|flyt|større|mindre|hakker|skriv et script|tilføj|sæt");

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
export const heavyForGrok = (prompt: string): boolean => prompt.length > 160 || word("[\\wæøå-]*pakke[\\wæøå]*|asset[\\wæøå-]*|research[\\wæøå]*|undersøg[\\wæøå]*|alle|bredt?|renders?|billeder|symbol[\\wæøå]*").test(prompt);
/** Which of the computer's own jobs the text asks for */
export const jobFor = (prompt: string, jobs: { id: string; label: string }[]): string | undefined =>
  jobs.find((j) => (j.label === "Test" ? word("tests?") : j.label === "Byg" ? word("build|byg") : word("kør|regn|simul[\\wæøå]*|kontrol[\\wæøå]*")).test(prompt))?.id;
