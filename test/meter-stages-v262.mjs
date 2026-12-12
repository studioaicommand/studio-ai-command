// v262 Usage by job: a client's spoken briefings and welcome-back scripts count as "voice", and Studio's inbox
// screening counts as "replies", even though they go through the quick structured ask (wsdAsk) that website demos
// use. Website demos still count as "template_demo". Totals and the AI limit were already right; this fixes the label.
import fs from "node:fs";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const src = fs.readFileSync(W, "utf8");
const i = src.indexOf("var METER_STAGES = ["), j = src.indexOf("\n];", i);
assert(i > 0 && j > i, "The meter's job rules are in the built worker");
const STAGES = new Function("return " + src.slice(i + "var METER_STAGES = ".length, j + 3))();
// Same choice as meterStage(): the earliest matching rule for any function on the call path wins.
const stage = (path) => { let best = -1; for (const fn of path) STAGES.forEach(([re], k) => { if (re.test(fn) && (best < 0 || k < best)) best = k; }); return best < 0 ? "other" : STAGES[best][1]; };
assert(stage(["wsdAsk", "spokenBrief", "voiceBriefing", "teamScheduled"]) === "voice", "A spoken morning briefing counts as voice, not template_demo");
assert(stage(["wsdAsk", "spokenBrief", "awayTick"]) === "voice", "The welcome-back script counts as voice");
assert(stage(["wsdAsk", "mailPitchCheck", "inboxSweep"]) === "replies", "Inbox screening counts as replies");
assert(stage(["wsdAsk", "wsdBuild", "buildDemo"]) === "demo_research" || stage(["wsdAsk", "wsdRender"]) === "template_demo", "Website demos keep their own labels");
assert(stage(["wsdAsk", "wsdRender"]) === "template_demo", "A plain website demo step still counts as template_demo");
assert(stage(["sbBuild", "spokenBrief"]) === "studio_build", "A Studio build still wins when it's on the path");
console.log("meter-stages-v262 OK");
