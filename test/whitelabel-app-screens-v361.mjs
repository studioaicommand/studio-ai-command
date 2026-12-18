// v361 (58b8b16) White-label: Studio's own sales screens never ship inside a client's Command app.
// Before v361 the app code every client's Command serves at /app/app.js (from 038-app-assets) carried Studio's own
// sales screens: the Website Demo Studio ("written line by line ... to the Playball standard", the Growth Pack's
// "Design my new homepage" button), the business workspace record ("Contact & Growth Pack", "Send their Growth Pack"),
// the call demo card ("Send their Growth Pack while you talk") and the Growth screen (Growth Packs built, the call
// list, follow-ups, the clinic scan). A client never saw them (those screens are off the v278 allow-list), but anyone
// on the client's team could read them in the app code. They now live in the Studio-only module
// 038a-studio-app-screens, which 038 slots back in place on Studio's own Command.
// - The client's app code holds none of that code or wording and no name from it, and still parses.
// - The client's own screens (Home, Approvals, Calls, Clients, Value, Trust...) are still in it, with the v278 allow-list.
// - Studio's own app code carries every word, each block in the same place as before.
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8");
globalThis.fetch = async () => Response.json({}); globalThis.caches = undefined;
const ctx = { waitUntil() {} };
const appJs = async (file, tag, origin) => {
  const W = (await import(file + "?appscreens-" + tag)).default;
  const env = { COMMAND_2FA: "off", SUPABASE_URL: "https://sb-" + tag + ".test", SUPABASE_SECRET_KEY: "s", SEAL_KEY: "a".repeat(64), PUBLIC_ORIGIN: origin };
  const r = await W.fetch(new Request(origin + "/app/app.js"), env, ctx);
  assert(r.status === 200, tag + ": /app/app.js answers 200");
  return r.text();
};
const cj = await appJs(CLIENT, "client", "https://academy.test"), sj = await appJs(STUDIO, "studio", "https://studioflowandsystems.app");

const MARKS = [
  "Website Demo Studio (v40)",
  "to the Playball standard",
  "Their Growth Pack has a “Design my new homepage” button",
  "Contact &amp; Growth Pack",
  "Send their Growth Pack",
  "Send their Growth Pack while you talk",
  "Preview Growth Pack",
  "Open Growth Pack",
  "Growth Pack ready",
  "Growth Packs: ",
  "Businesses show up here 1",
  "YOUR BUSINESS WORKSPACE"
];
// 1. The client's app code carries none of it; Studio's carries all of it
for (const m of MARKS) assert(!cj.includes(m), "The client's app code doesn't contain \"" + m + "\"");
assert(!/Growth Pack|Playball/.test(cj), "The client's app code names neither the Growth Pack nor Playball");
assert(MARKS.every((m) => sj.includes(m)), "Studio's own app code still has all of it (" + MARKS.filter((m) => !sj.includes(m)).join(" | ") + ")");
assert(C.includes("// 038a-studio-app-screens: Studio Flow's own module, not part of a client's Command."), "038a-studio-app-screens is a stub in the client build");

// 2. Nothing in the client's app code points at a name that only lived in those screens, and it still parses
const GONE = ["VNAME", "callDemoCard", "bindCallDemoMail", "workflowRecordHtml", "workflowEdit", "GROWTH", "leakChip", "scanV2Html", "scanHtml", "WD_TAB", "WD_OPEN", "WD_FILTER", "WD_STATUS", "wdMoney", "wdWhen", "wdStatusLabel", "wdMetrics", "wdLeadCard", "wdFindTab", "wdDemosTab", "wdTeamHtml", "wdBrainTab", "wdCostsTab", "wdEditor", "wdIdeasHtml"];
const dangling = GONE.filter((n) => new RegExp("\\b" + n + "\\b").test(cj));
assert(!dangling.length, "The client's app code refers to none of those screens' names (" + dangling.join(", ") + ")");
for (const v of ["demos", "growth", "business"]) assert(!new RegExp("VIEWS\\." + v + "\\s*=").test(cj), "The client's app code has no " + v + " screen");
let ok = true; try { new vm.Script(cj); } catch (e) { ok = e.message; }
assert(ok === true, "The client's app code still parses (" + ok + ")");
try { new vm.Script(sj); ok = true; } catch (e) { ok = e.message; }
assert(ok === true, "Studio's app code still parses (" + ok + ")");

// 3. The client's own screens are still there, and so is the v278 allow-list
for (const v of ["home", "approvals", "calls", "clients", "value", "trust", "jobs", "records", "offers", "team", "reports", "goals", "brand", "security", "systems", "memory"])
  assert(new RegExp("VIEWS\\." + v + "\\s*=").test(cj), "The client's app still has the " + v + " screen");
assert(cj.includes("// v278 white-label boundary: a client's Command shows only the screens on this allow-list"), "The client's app keeps the v278 screen allow-list");
for (const f of ["async function runShift(", "async function runHunt(", "function bindWorkflowToday(", "VIEWS.today=async el=>{"]) assert(cj.includes(f), "Shared app code stays in the client's app: " + f);

// 4. Studio's own app: every block in the same place as before
const at = (s) => sj.indexOf(s);
const order = [
  ["VIEWS.offers=async el=>{", "// Website Demo Studio (v40)", "VIEWS.demos = async (el) => {", "VIEWS.today=async el=>{", "function workflowRecordHtml(d) {", "VIEWS.business=async el=>{", "VIEWS.home = async (el) => {"],
  ["VIEWS.approvals = async (el) => {", "const VNAME = {", "function callDemoCard(c) {", "function bindCallDemoMail(body) {", "VIEWS.jobs=async(el)=>{", "VIEWS.records=async(el)=>{", "VIEWS.growth = async (el) => {", "const GROWTH = {", "function scanHtml(rep) {", "async function runHunt(opts, btn) {"]
];
for (const o of order) assert(o.every((s, i) => at(s) > 0 && (!i || at(s) > at(o[i - 1]))), "Studio's app has, in order: " + o.join(" › "));
console.log("whitelabel app screens: all passed");
