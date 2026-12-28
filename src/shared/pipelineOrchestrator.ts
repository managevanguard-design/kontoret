import type { Runner } from "./registry";
import { STEPS, type DeskView, type Progress, type StormwatchFinding, type StormwatchScan } from "./types";

/**
 * v0.4.2 Pipeline Orchestrator.
 * One place for every documented Stake Engine standard, so "Start produktion" and "Aktuel status"
 * send the right step, to the right helper, with every quality gate attached.
 *
 * Sources cooked in:
 * - produktion\MASTER_PIPELINE.md (canonical, 27 Dec 2026): the nine steps, their gates, the Stormwatch approval gate, approved methods 1-4.
 * - pf-studio CLAUDE.md (27 Dec 2026): hard platform rules, Claude usage rule (one pass, one final build).
 * - Stormwatch reviewer tags, 22 and 27 Dec 2026: "Low quality assets" (3/3), "Poor animations" (2/3).
 * - GROK_DESIGN_BRIEF.md and the Stake Engine visuals skill: the 6 non-negotiable visual/technical rules.
 * - STAKE_STYLE_RESEARCH.md and owner direction 27 Dec 2026: bold stylized look, varied subjects.
 */

export const PIPELINE_MARK = "[[KONTORET-PIPELINE";
export const pipelineMark = (step: number): string => `${PIPELINE_MARK} v0.4.2 trin ${step}]]`;
/** The text a person should see: the mark on the first line is for the control layer only */
export const withoutMark = (prompt: string): string => prompt.replace(/^\[\[KONTORET-PIPELINE[^\]]*\]\]\s*/, "");
export const markedStep = (prompt: string): number | null => {
  const m = /\[\[KONTORET-PIPELINE v0\.4\.2 trin (\d)\]\]/.exec(prompt);
  return m ? Number(m[1]) : null;
};

/** The step the owner said yes to in this text, or 0 */
export const approvedIn = (prompt: string): number => Number(/^Peter har godkendt trin (\d) i /m.exec(withoutMark(prompt))?.[1] ?? 0);
/** Repairs before step 9. They are not step 9 itself. */
export const isRepair = (prompt: string): boolean => /^Ret (Stormwatch-fejlene|de røde punkter) i /.test(withoutMark(prompt));
/** The owner's answer or wish about a step, sent back to the one who made it */
export const replyPrompt = (project: string, step: number, text: string): string =>
  [pipelineMark(step), `Peter svarer om trin ${step}: ${pipelineStep(step).name} i ${project}:`, "", text.trim(), "", `Ret det, svaret kræver, og opdatér TRIN_${step}.md. Gå ikke videre til næste trin. Stop igen ved porten, og sig kort, hvad Peter skal se.`].join("\n");

/** The workshop found red points: Claude repairs them, and Kontoret runs the workshop again */
export const jobFixPrompt = (project: string, step: number, report: string): string =>
  [pipelineMark(step), `Ret de røde punkter i ${project}, som værkstedet fandt i trin ${step}: ${pipelineStep(step).name}.`, "", "Værkstedets rapport:", report.trim().slice(0, 5000), "", "Find årsagen, og ret kun det, der er rødt, i én samlet omgang. Slå aldrig en kontrol fra, og ændr aldrig en grænse for at få grønt. Ændr ikke priser. Kør ikke hele værkstedet selv: Kontoret kører kontrollen igen bagefter.", "", CLAUDE_ONE_PASS].join("\n");
/** The helper stopped before the step was done */
export const finishPrompt = (project: string, step: number): string =>
  [pipelineMark(step), `Gør trin ${step} færdigt i ${project}: ${pipelineStep(step).name}.`, "", "Sidste omgang sluttede, før trinnet var færdigt. Se først, hvad der allerede ligger i spillets mappe, og lav kun det, der mangler.", "Afslut ikke svaret, mens noget kører i baggrunden. Vent i forgrunden, til det er færdigt.", "", `Port for trin ${step}:`, ...pipelineStep(step).gates.map((g) => "- " + g), "", `Skriv TRIN_${step}.md til sidst, og kun når alt er bygget. Skriv ærligt, hvad der ikke er bevist. Upload, indsend, betal eller acceptér aldrig vilkår.`, "", CLAUDE_ONE_PASS].join("\n");

export interface PipelineStep {
  step: number;
  name: string;
  /** Plain Danish goal, shown nowhere with jargon */
  goal: string;
  /** Helper that does this step automatically */
  engine: Runner;
  /** Local workshop job used instead when the game is on the workshop board (heavy local checks) */
  localJob?: string;
  /** Gate: the step is passed only when all of these hold */
  gates: string[];
  /** What the helper must deliver */
  deliver: string[];
}

export const PIPELINE: readonly PipelineStep[] = [
  {
    step: 1, name: STEPS[0], engine: "claude",
    goal: "Én side: figur, mekanik, bonusser og navn.",
    gates: [
      "Mekanikken kan forklares på 10 sekunder.",
      "Navnet er ledigt i Engine Insights. Forbudt i titlen: Rush, Boosted, Enhanced, Megaways, Bonanza, Olympus, Kraken, Waylanders, \"Gates of\" og RTP.",
      "Ingen af de fem nærmeste spil ligner på to punkter.",
      "Ingen børn, kendte personer, mærker eller figurer, der kan forveksles med andres.",
      "Spillet har sin egen mekanik, sit eget kontrolpanel og sin egen max win-idé.",
      "Stilretningen følger den faste stilretning (se nedenfor).",
    ],
    deliver: ["Skriv idéen på én side i spillets mappe, og skriv TRIN_1.md med status for hver port.", "Begynd i værkstedets Idélab, hvis det findes."],
  },
  {
    step: 2, name: STEPS[1], engine: "claude",
    goal: "Hjul, gevinsttabel, modes og 30.000 simulerede runder.",
    gates: [
      "Alle modes har RTP 96,0-96,7 % (mål 96,69 %), og alle modes ligger inden for ±0,5 procentpoint af hinanden.",
      "Billigste mode er 1x. Max win 25.000-50.000x og oftere end 1 ud af 10 mio.",
      "Grundspillet giver indsatsen igen mindst 1 ud af 5 spins og er ikke tørt. Gevinst i det hele taget cirka 1 ud af 3.",
      "4-5 modes (højst 20). Ingen jackpots og ingen tilstand mellem runder. Max win skal være reelt opnåeligt.",
      "Mode-navne er ens i filer, spil og replay fra første dag, fx free_spins.",
    ],
    deliver: ["Byg matematikprototypen med math-sdk, kør 30.000 runder pr. mode, og skriv TRIN_2.md med tallene som bevis."],
  },
  {
    step: 3, name: STEPS[2], engine: "grok",
    goal: "Komplet designpakke efter GROK_DESIGN_BRIEF.md.",
    gates: [
      "De 6 ufravigelige grafikkrav er opfyldt (se nedenfor).",
      "Designpakken har DESIGN_SPEC.md, screen/, layers/, symbols/, animation/, manifest.json og ORIGINALITY_AND_RIGHTS.md.",
      "Hver bonustilstand i et spil med flere bonusser skal have sit eget visuelt unikke bonus-/scattersymbol (egen silhuet, form og farveaccent), så spilleren straks kan se, hvilken bonus man er på vej ind i.",
      "Retningen holder ved siden af fem godkendte spil, og Peter siger ja til stilen.",
    ],
    deliver: ["Lever den komplette designpakke med manifest og originalitetsnote i spillets mappe, og skriv TRIN_3.md med portens resultat."],
  },
  {
    step: 4, name: STEPS[3], engine: "claude",
    goal: "Hjul, gevinster, én bonus og menuer, der kan spilles.",
    gates: [
      "Et spin, en gevinst og en bonus kan spilles på computer og telefon.",
      "Bygget på den fælles motor i frontend/lib/. Kun g1/ er nyt for spillet.",
      "Kontrolpanel, infoside og bonusmenu er tegnet til spillet. Tekster fra copy.json i almindelig og social udgave. Penge kun med money().",
    ],
    deliver: ["Byg den spilbare kerne, og skriv TRIN_4.md. Stop ved porten, så Peter kan spille den."],
  },
  {
    step: 5, name: STEPS[4], engine: "claude",
    goal: "Alle symboler, scener, figur og gevinstniveauer i fuld grafik og bevægelse.",
    gates: [
      "Intet står stille, alt har samme skarphed, og hver bonus kan kendes på et sekund.",
      "Hver bonustilstand i et spil med flere bonusser skal have sit eget visuelt unikke bonus-/scattersymbol (egen silhuet, form og farveaccent), så spilleren straks kan se, hvilken bonus man er på vej ind i.",
      "Hele Stormwatch-porten for grafik og bevægelse er grøn (se nedenfor).",
      "Startskærm, stående 9:16-layout og popout-visning er med.",
      "Baggrunde forstørret fra 1280x720 (eller 720x1280) er kørt gennem 4x-skarpheden og målt med skarphed.py.",
    ],
    deliver: ["Integrer den godkendte designpakke, byg animationerne efter metode 1 og 2, og skriv TRIN_5.md med målinger."],
  },
  {
    step: 6, name: STEPS[5], engine: "claude",
    goal: "Musik, effekter og lydknapper.",
    gates: [
      "Kun egne lyde og CC0-optagelser (metode 4). Aldrig browserens kompressor. Ingen pladsholdere og ingen lånte effekter.",
      "Top under -3 dBTP i en hel runde, målt med mix.py. Musik i grundspil cirka -23,5 LUFS, bonus cirka -21,5 LUFS.",
      "Bonusmusik på mindst 60 sekunder uden en melodi, der gentager sig. Lyden kan slås fra, og effekter lander samtidig med billedet.",
      "Peter har lyttet til mindst 10 bonusser i træk.",
    ],
    deliver: ["Lav lyd og musik, mål mixet, og skriv TRIN_6.md med målingerne."],
  },
  {
    step: 7, name: STEPS[6], engine: "local_pc", localJob: "vaerksted",
    goal: "Endelig matematik med 100.000-1.000.000 runder pr. mode.",
    gates: [
      "gate.sh er grøn for alle modes.",
      "Hver runde er genspillet uafhængigt.",
      "Alle modes ligger strengt inden for 96,0-96,7 % RTP.",
      "Matematikken låses først, når et menneske har spillet grundspillet.",
    ],
    deliver: ["Kør run_final.py og gate.sh, genspil runderne uafhængigt, og skriv TRIN_7.md med resultatet."],
  },
  {
    step: 8, name: STEPS[7], engine: "local_pc", localJob: "vaerksted",
    goal: "Engines tjekliste kørt på den færdige build.",
    gates: [
      "engine_tjek.py og alt.py uden fejl.",
      "Spillet er prøvet på en rigtig telefon.",
      "Den automatiske kontrol for gradienter, emojis, musik-pladsholdere og standardskrift er grøn (frontend/test/godkendelse.py).",
      "Mindst én løfterunde er kørt.",
    ],
    deliver: ["Kør den fulde kontrol og godkendelseskontrollen én gang, ret kun det, der er rødt, og skriv TRIN_8.md."],
  },
  {
    step: 9, name: STEPS[8], engine: "claude",
    goal: "Uploadmappe, forside og noter med replay-numre.",
    gates: [
      "Alle kontroller er grønne, og godkendelsesporten er grøn, inkl. licens og videogennemgang.",
      "Begge forsider findes (1200x1600 og 1920x1080), lavet efter metode 3, lysstyrke 119-158, ingen ord eller tal i billedet.",
      "Den kommercielle licens for billedværktøjet er tjekket og skrevet i ORIGINALITY_AND_RIGHTS.md af Peter.",
      "Fuld gennemspilning på desktop og rigtig telefon, alle modes, set side om side med fem godkendte spil.",
      "Peter har godkendt stil, grafik, lyd, telefon og varemærke. Kun Peter uploader og trykker Submit.",
    ],
    deliver: ["Gør uploadmappen klar med forsider, beskrivelse og replay-numre, og skriv TRIN_9.md. Upload eller indsend aldrig selv."],
  },
];

/** Stormwatch approval gate: rejected 22 and 27 Dec 2026 on these two tags only */
export const STORMWATCH_GATE: readonly string[] = [
  "Low quality assets (3/3 reviewere) - forbudt: generisk eller flad AI-grafik, standard- eller systemskrift (Arial, Inter, Roboto, Helvetica, Segoe UI, system-ui), emoji-ikoner i spil eller UI, og almindelige CSS-gradientfyld (linear-, radial-, conic-gradient) på knapper, kort, HUD, modaler og rammer.",
  "Low quality assets - krævet: egen stiliseret display-skrift (OFL) som lokal .woff2 med kant, skygge eller metallisk stil; tegnede PNG/SVG-ikoner og tegnede knap-, panel- og rammeaktiver; separate gennemsigtige aktivlag; opløsning over 1280x720; skarp high-DPI-gengivelse, og 4x-skarphed i værkstedet hvor billeder er forstørret.",
  "Poor animations (2/3 reviewere) - krævet: rigtige animationsklare aktiver: rig-dele i løsdele der passer pixel for pixel, action- og duelstillinger som udklip, udtryksark (char_expressions_2x2.png), keyframes og partikelark (fx_particles_sheet.png).",
  "Poor animations - krævet bevægelse: hjulspin med bevægelsesslør og elastisk landing, scatter-/bonusvarsel der sænker farten og pulserer, eget slag til hvert gevinstsymbol (metode 1), figur med vejrtrækning og udtryksskift, gevinstniveauer Big/Mega/Max Win med optælling og partikler, blød overgang fra grundspil til bonus. Aldrig statiske eller stive pladsholder-overtoninger.",
  "Hver bonustilstand i et spil med flere bonusser skal have sit eget visuelt unikke bonus-/scattersymbol (egen silhuet, form og farveaccent), så spilleren straks kan se, hvilken bonus man er på vej ind i.",
  "Også i porten: egen tegnet startskærm; desktop 16:9, mobil 9:16 på rigtig telefon og popout; rigtig lyd og musik uden pladsholdere; social mode uden bet/buy/cash; licens skrevet ned; videogennemgang før Submit; RTP 96,0-96,7 %.",
];

/** The 6 non-negotiable Stake Engine visual/technical requirements */
export const VISUAL_REQUIREMENTS: readonly string[] = [
  "Præcis samme felttal som reglerne: tæl kolonner og rækker på hver skærm.",
  "Separate gennemsigtige lag: figur, baggrund, ramme, knapper, symboler, paneler.",
  "Ingen tekst eller tal malet ind i grafikken.",
  "Sammenhængende symbolsæt: samme symboltegning på symbolark og spilskærm.",
  "Opløsning over 1280x720.",
  "Ingen kendte logoer, mærker eller figurer, og ingen Stake/Kick-branding.",
];

/** Permanent style direction, 27 Dec 2026 */
export const STYLE_DIRECTION =
  "Fast stilretning: varier motiver bredt (stiliserede mennesker, markante genstande, slagkraftige stiliserede verdener) og match det markante, stiliserede udtryk hos de mest populære Stake-spil med højest konvertering. Ikke kun dyre-maskotter, og ingen hyperrealistisk, malerisk stil.";

/** Claude quota efficiency rule */
export const CLAUDE_ONE_PASS =
  "Spar tid og usage: Byg alle punkter i én samlet omgang først. Kør ikke build, tests eller skærmbilleder efter hvert lille deltrin. Kør ét samlet build og én samlet kontrol til sidst.";

/**
 * Pipeline tools, owner request 28 Dec 2026: bob and the dream-loop critic pattern in the game pipeline,
 * img2threejs and sculta only for Kontoret 3D scene upgrades (not sent in game steps).
 */
export const STEP_TOOLS: Readonly<Record<number, readonly string[]>> = {
  3: [
    "bob (valgfri, trin 3): er objektsymboler som mønter, krystaller, knapper, mekanik eller emblemer uens i lys, vinkel eller stil, så pre-render hele sættet med bob fra ét kort script, så alle får samme lys og vinkel. Lever gennemsigtige PNG-filer (render(transparent=true)) eller dreje-frames som spritesheet. Brug ikke photo(), slid, snavs eller fotorealisme: farver, kant og lys skal være markante og stiliserede. Findes bob ikke, så skriv scriptet og notér det i TRIN_3.md.",
    "Kritikrunde (trin 3, efter dream-loop-mønsteret): før designpakken afleveres, sammenlign hvert aktivark med den valgte stilretning, fem godkendte spil, de 6 ufravigelige grafikkrav og Stormwatch-porten. Skriv konkrete fejl (hvad, hvor, hvordan det rettes), ret alle i én omgang, og se ét nyt samlet sæt billeder. Højst 2-3 runder, gemt som KRITIK_TRIN_3.md. Stadig rødt efter 3 runder: stop og lad Peter se billederne. Ingen underagenter uden Peters ja.",
  ],
  5: [
    "Kritikrunde (trin 5, efter dream-loop-mønsteret): tag ét samlet sæt skærmbilleder af spillet i drift (desktop 16:9, mobil 9:16, startskærm, bonus og gevinstniveau) og sammenlign med Peters godkendte stil fra trin 3, designpakken og fem godkendte spil. Giv hvert punkt i Stormwatch-porten, de 6 ufravigelige grafikkrav og animationsspecifikationen grøn eller rød med billedsti. Ret alle røde punkter i én omgang, byg én gang, og tag ét nyt samlet sæt billeder. Højst 2-3 runder, gemt som KRITIK_TRIN_5.md. Stadig rødt efter 3 runder: stop og lad Peter se billederne. Opfind ikke et nyt målbillede, og brug ingen underagenter uden Peters ja.",
  ],
  8: [
    "Kritikrunde (trin 8, efter dream-loop-mønsteret): gentag sammenligningen på ét samlet sæt skærmbilleder af den færdige build mod Peters godkendte stil, Stormwatch-porten, de 6 ufravigelige grafikkrav og animationsspecifikationen. Ret kun det, der er rødt, i én omgang, og kontrollér én gang til. Højst 2-3 runder, gemt som KRITIK_TRIN_8.md. Stadig rødt efter 3 runder: stop og lad Peter se billederne. Kritikrunden erstatter ikke Peters videogennemgang.",
  ],
};

/** Kontoret 3D scene upgrades (Floor 0/1), beside game production. Reference for Kontoret tasks, never added to game step prompts. */
export const KONTORET_SCENE_TOOLS: readonly string[] = [
  "img2threejs er førstevalg, når en ting i Kontoret (møbler, skriveborde, jukebox, rekvisitter, figurer på Etage 0 og 1) skal bygges eller løftes ud fra et referencebillede: output er en redigerbar TypeScript-factory, der giver en THREE.Group med pivoter, klar til animation.",
  "sculta bruges, når der skal præcis geometri til (mål, huller, samlinger) eller en model skal konverteres, uden Blender. Leverer GLB til Three.js. Forhåndsvisningen er teknisk og er ikke færdig grafik.",
];

export const pipelineStep = (n: number): PipelineStep => PIPELINE[Math.min(9, Math.max(1, n)) - 1];

/** The step being worked towards: the first step whose gate is not passed */
export function currentStep(p: Progress | null | undefined): number {
  const done = new Set(p?.done ?? []);
  let s = 1; while (s < 9 && done.has(s)) s++;
  return s;
}

/** Self-contained task text for one step, with every standard attached. Never shown to the owner. */
export function orchestratePrompt(project: string, step: number, mode: "start" | "continue" | "approve" = "continue"): string {
  const s = pipelineStep(step);
  const head = mode === "approve"
    ? `Peter har godkendt trin ${s.step - 1} i ${project}. Fortsæt med trin ${s.step}: ${s.name}.`
    : mode === "start" || s.step === 1
      ? `Start ${project} med trin 1: ${s.name}. Opret spillets mapper, hvis de mangler.`
      : `Fortsæt ${project} med trin ${s.step}: ${s.name}.`;
  const lines = [
    pipelineMark(s.step),
    head,
    `Mål: ${s.goal}`,
    "Læs i denne rækkefølge: produktion\\MASTER_PIPELINE.md, derefter spillets START_HER.md, GROK_DESIGN_BRIEF.md eller asset_manifest.json og math_spec.json.",
    "",
    "Leverancer:", ...s.deliver.map((d) => "- " + d),
    "",
    `Port for trin ${s.step} (grøn kun med bevis: et tal, et billede eller en bestået test):`, ...s.gates.map((g) => "- " + g),
    "",
    "Godkendelsesport (Stormwatch-afslaget):", ...STORMWATCH_GATE.map((g) => "- " + g),
    "",
    "De 6 ufravigelige grafikkrav:", ...VISUAL_REQUIREMENTS.map((g, i) => `${i + 1}. ${g}`),
    "",
    STYLE_DIRECTION,
    "",
    ANIMATION_SPEC_TITLE, ...ANIMATION_SPEC.map((g) => "- " + g),
    "",
    "Stop ved porten, skriv ærligt hvad der ikke er bevist, og sig hvad Peter skal se. Upload, indsend, betal eller acceptér aldrig vilkår.",
  ];
  const tools = STEP_TOOLS[s.step];
  if (tools) lines.push("", "Værktøjer og kritik i dette trin:", ...tools.map((g) => "- " + g));
  if (s.engine === "claude" || s.engine === "local_pc") lines.push("", CLAUDE_ONE_PASS);
  return lines.join("\n");
}

/** Which helper the orchestrator picks for a step */
export function engineFor(step: number, d?: Pick<DeskView, "defaultRunner">): Runner {
  const s = pipelineStep(step);
  if (s.step === 3 && d?.defaultRunner === "claude") return "grok";
  return s.engine;
}

/**
 * Mandatory Animation & Transition Quality Spec (v0.4.2), owner request 27 Dec 2026:
 * "Claude's animations and transitions look low budget".
 * Research (read 2026-12-27): Disney's 12 principles applied to UI (IxDF), Material 2/3 easing and duration,
 * Apple HIG Motion / springs (WWDC23), web.dev high-performance CSS animations, WCAG C39 prefers-reduced-motion,
 * GSAP staggers, PixiJS performance tips, slot reel timing (staggered stops, anticipation).
 */
export const ANIMATION_SPEC: readonly string[] = [
  "Ingen lineær eller øjeblikkelig bevægelse i UI, paneler, modaler, knapper eller hjul: 'linear' kun til kontinuerlige loops, spindere og fremdriftslinjer. Brug udtryksfulde kurver: indgange cubic-bezier(0.22, 1, 0.36, 1) (ease-out), udgange cubic-bezier(0.4, 0, 1, 1) (ease-in), fremhævet indgang cubic-bezier(0.05, 0.7, 0.1, 1).",
  "Varighed: mikro-feedback 90-150 ms, knapper og små UI-skift 150-250 ms, paneler og modaler 220-350 ms, store sceneskift højst 400-600 ms. Udgange er kortere end indgange.",
  "Fjederfysik og juice: anticipation før store handlinger, overshoot og settle (skala 1.0 -> 1.06 -> 1.0, eller fjeder med let dæmpning), tryk-tilstand scale(0.95) ved pointerdown og fjedrende slip, squash/stretch på symboler der lander.",
  "Store gevinster og bonusudløsere: kort hit-stop (40-80 ms) og dæmpet skærmrystelse på 2-6 px, der falder ud. Gevinstniveauer trapper op normal -> Big -> Mega -> Max Win med eased optælling (count-up) og lyd og partikler synkront med billedet.",
  "Forskudte indgange: gitre, modaler, gevinsttabel og HUD-tællere kommer ind ét efter ét med 30-60 ms mellemrum, aldrig alt på én gang. Én primær bevægelse ad gangen, så blikket ved hvor det skal hen.",
  "Kun GPU-venlige egenskaber animeres: transform (translate3d/scale/rotate) og opacity, eller GPU-transforms i WebGL/PixiJS/Canvas. Forbudt at animere top, left, right, bottom, width, height, margin, padding og andre layout- eller tunge paint-egenskaber. Hold 60 fps (under 16,6 ms pr. frame), brug spritesheets og undgå at ændre Graphics-objekter hver frame.",
  "Respektér prefers-reduced-motion: store bevægelser, rystelser og parallakse dæmpes eller erstattes af korte overtoninger.",
  "Hjul: tydelig acceleration, topfart og ease-out-deceleration med overshoot-bounce ved stop; hjulene stopper forskudt med 80-120 ms mellemrum; ved 2+ scatters sænker næste hjul farten, lyser og pulserer (anticipation/near miss).",
  "Gevinstlinjer og gevinstsymboler fremhæves animeret (glød, puls, tegnet linje). Ingen statisk tomgang: figur, logo og baggrund har diskret vejrtrækning eller shimmer.",
];
export const ANIMATION_SPEC_TITLE = "Obligatorisk animations- og overgangsspecifikation (ufravigelig, gælder alle bygge- og animationstrin):";

export interface StormwatchGate {
  scan: StormwatchScan | null;
  blocked: boolean;
  findings: StormwatchFinding[];
}

/** Stormwatch pre-flight result from the game's progress snapshot */
export function stormwatchGate(p: Progress | null | undefined): StormwatchGate {
  const scan = p?.stormwatch ?? null;
  const findings = scan?.findings ?? [];
  return { scan, blocked: findings.length > 0, findings };
}

/** Step 9 (Indsendelse) is reached or passed */
export function atSubmission(p: Progress | null | undefined): boolean {
  return Boolean(p) && currentStep(p) >= 9;
}

/** Plain Danish list of the flagged files, one line per finding */
export function stormwatchLines(findings: readonly StormwatchFinding[], max = 12): string[] {
  const lines = findings.slice(0, max).map((f) => `${f.file} (linje ${f.line}): ${f.label}, ${f.count} sted${f.count === 1 ? "" : "er"} - ${f.sample}`);
  if (findings.length > max) lines.push(`... og ${findings.length - max} fund mere.`);
  return lines;
}

/** Task that sends the helper back to fix exactly the files the pre-flight scanner flagged, with every gate attached */
export function stormwatchFixPrompt(project: string, findings: readonly StormwatchFinding[]): string {
  const lines = [
    pipelineMark(9),
    `Ret Stormwatch-fejlene i ${project}, før trin 9: Indsendelse kan køre.`,
    "Kontorets automatiske forhåndskontrol af spillets filer har fundet fejl, som Stormwatch tidligere har afvist spil for. Trin 9 er blokeret, indtil kontrollen er grøn.",
    "",
    "Fundne fejl (ret præcis disse filer):", ...stormwatchLines(findings, 40).map((l) => "- " + l),
    "",
    "Sådan rettes de: erstat CSS-gradientfyld med spillets tegnede knap-, panel- og rammeaktiver; erstat emojis med tegnede PNG/SVG-ikoner; erstat standardskrift med spillets egen display-skrift som lokal .woff2 med @font-face; erstat lineær easing med kurverne i animationsspecifikationen, og animér kun transform og opacity.",
    "",
    "Godkendelsesport (Stormwatch-afslaget):", ...STORMWATCH_GATE.map((g) => "- " + g),
    "",
    ANIMATION_SPEC_TITLE, ...ANIMATION_SPEC.map((g) => "- " + g),
    "",
    "De 6 ufravigelige grafikkrav:", ...VISUAL_REQUIREMENTS.map((g, i) => `${i + 1}. ${g}`),
    "",
    STYLE_DIRECTION,
    "",
    "Når filerne er rettet: tag ét samlet sæt skærmbilleder af spillet i drift og sammenlign med Peters godkendte stil, Stormwatch-porten og animationsspecifikationen. Ret rester i én omgang, højst 2-3 runder, gemt som KRITIK_TRIN_9.md.",
    "Kør derefter den automatiske godkendelseskontrol igen, og skriv resultatet i spillets mappe. Upload eller indsend aldrig selv.",
    "",
    CLAUDE_ONE_PASS,
  ];
  return lines.join("\n");
}
