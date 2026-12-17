// v352 AI costs by job: the quick structured ask (wsdAsk) is a shared helper since v333, used by the DM desk, the
// Google search check in hunts, the owner finder, the social screen and more. The meter used to label every one of
// those "template_demo" (website demos) because wsdAsk matched the demo rule, so a week's "template_demo" on Haiku
// was mostly other jobs. Now only real website demo steps count as template_demo.
import fs from "node:fs";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const src = fs.readFileSync(W, "utf8");
const i = src.indexOf("var METER_STAGES = ["), j = src.indexOf("\n];", i);
assert(i > 0 && j > i, "The meter's job rules are in the built worker");
const STAGES = new Function("return " + src.slice(i + "var METER_STAGES = ".length, j + 3))();
const stage = (path) => { let best = -1; for (const fn of path) STAGES.forEach(([re], k) => { if (re.test(fn) && (best < 0 || k < best)) best = k; }); return best < 0 ? "other" : STAGES[best][1]; };
// Shared helpers alone never mean a website demo
for (const h of ["wsdAsk", "wsdLog", "wsdUsage", "wsdAud", "wsdNow", "wsdId"]) assert(stage([h]) !== "template_demo", h + " on its own isn't a website demo");
// The real callers get their own job
assert(stage(["wsdAsk", "dmWrite", "dmFill"]) === "outreach_writing", "DM desk writing counts as outreach_writing");
assert(stage(["wsdAsk", "outSearch", "huntStep"]) === "lead_finding", "The Google search check in a hunt counts as lead_finding");
assert(stage(["wsdAsk", "ownerFind"]) === "other" || stage(["wsdAsk", "ownerFind"]) !== "template_demo", "The owner finder isn't a website demo");
assert(stage(["wsdAsk", "dmHunt"]) === "outreach_writing", "Social prospect finding isn't a website demo");
// Website demos keep their label, and earlier rules still win
assert(stage(["wsdAsk", "wsdCritique", "wsdBuild"]) === "template_demo", "A website demo critique still counts as template_demo");
assert(stage(["wsdAsk", "wsdReviews"]) === "template_demo", "Finding reviews for a demo still counts as template_demo");
assert(stage(["wsdAsk", "demoDirectorTalk"]) === "template_demo", "The demo director still counts as template_demo");
assert(stage(["wsdAsk", "wsdRender"]) === "template_demo", "A plain website demo step still counts as template_demo");
assert(stage(["wsdAsk", "spokenBrief"]) === "voice", "Spoken briefings stay voice");
assert(stage(["wsdAsk", "mailPitchCheck"]) === "replies", "Inbox screening stays replies");
assert(stage(["wsdAsk", "sbBuild"]) === "studio_build", "A Studio build still wins");
console.log("meter-stages-v352 OK");
