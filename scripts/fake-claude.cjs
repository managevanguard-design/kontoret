// Stands in for Claude Code in the pipeline test: does the step it is asked for, and writes its files. FAKE_MODE changes how it behaves.
const fs = require("node:fs"), path = require("node:path"), rl = require("node:readline").createInterface({ input: process.stdin });
if (process.argv[2] === "auth") process.exit(0);
const say = (o) => process.stdout.write(JSON.stringify(o) + "\n"), mode = () => { try { return fs.readFileSync(process.env.FAKE_MODE, "utf8").trim(); } catch { return ""; } };
const log = (o) => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(o) + "\n");
const end = (text, extra = {}) => { say({ type: "assistant", message: { content: [{ type: "text", text }] } }); say({ type: "result", subtype: "success", is_error: false, result: text, ...extra }); rl.close(); process.exitCode = 0; };
let step = 0, prompt = "";
rl.on("line", (l) => {
  const m = JSON.parse(l);
  if (m.type === "user") {
    prompt = m.message.content; step = Number(/KONTORET-PIPELINE v0\.4\.2 trin (\d)/.exec(prompt)?.[1] ?? 0);
    log({ step, cwd: process.cwd(), approved: /Peter har godkendt/.test(prompt), reply: /Peter svarer/.test(prompt), repair: /Ret Stormwatch/.test(prompt), turns: process.argv[process.argv.indexOf("--max-turns") + 1] });
    say({ type: "system", subtype: "init", session_id: "s1" });
    if (mode() === "fail") return end("Noget gik galt", { is_error: true, subtype: "error" });
    if (mode() === "turns") return say({ type: "result", subtype: "error_max_turns", is_error: true, result: "" }), rl.close();
    if (mode() === "questions") return say({ type: "control_request", request_id: "q1", request: { subtype: "can_use_tool", tool_name: "AskUserQuestion", input: { questions: [{ question: "Farve?", options: [{ label: "Rød" }, { label: "Blå" }] }, { question: "Navn?", options: [{ label: "Hyperdome" }, { label: "Dome" }] }] } } });
    if (mode() === "auto") {
      const nth = fs.readFileSync(process.env.FAKE_LOG, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((r) => r.auto === step).length;
      log({ auto: step, finish: /Gør trin \d færdigt/.test(prompt), fix: /Ret de røde punkter/.test(prompt) });
      if (/Ret de røde punkter/.test(prompt)) { fs.writeFileSync(process.env.FAKE_RED, ""); return end("Rettet."); }
      if (step === 4) return say({ type: "control_request", request_id: "w1", request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "wget https://example.com/x" } } });
      if (step === 5 && nth === 0) return end("Venter på 4x-skarpheden."); // ends its answer too early
      if (step === 6 && nth === 0) return end("Forbindelsen røg", { is_error: true, subtype: "error" });
    }
    return build();
  }
  if (m.type === "control_response") { log({ answers: m.response.response.updatedInput?.answers, behavior: m.response.response.behavior }); build(); }
});
function build() {
  if (/Ret Stormwatch/.test(prompt)) fs.writeFileSync("spil.css", ".knap { background: url(btn.png); }\n");
  else if (step && mode() !== "nofile") fs.writeFileSync(`TRIN_${step}.md`, `# Trin ${step}\nStatus: gul\n`);
  end(`Trin ${step} er lavet.\n@@${JSON.stringify({ summary: `Trin ${step} lavet`, needs: step === 1 ? "Skal spillet hedde Hyperdome alene, eller skal undertitlen blive stående?" : "", approval: null })}`);
}
