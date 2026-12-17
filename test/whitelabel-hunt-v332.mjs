// v332 (BLOCKER 58b3) Studio's prospect hunt module (029-team-hunt: clinic hunts, cold-email rules, bounce brake,
// enrol check) is not inside a client's build at all, while what shared code reads from it (the outreach industry
// list, the email tidy-up, the hunt list reader and the do-not-contact check) is still real there, and Studio's own
// build keeps the whole hunt.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };

const huntC = section(C, "029-team-hunt");
ok(huntC !== null, "The client build still has the hunt module marked (so a stub can sit there)");
ok(huntC && huntC.startsWith("// 029-team-hunt: Studio Flow's own module, not part of a client's Command."), "The hunt module (029) is left out of the client build");
for (const s of ["submit_candidates", "Bounce brake", "isn't a campaign industry", "Find ${n + 3} ESTABLISHED"]) ok(!C.includes(s), "The client build no longer contains \"" + s + "\"");
// The stubs keep every name so shared code still links.
for (const n of ["startHunt", "huntStep", "continueHunts", "enrolCheck", "outreachSnapshot", "reconcileProspects", "bounceGate"]) ok(new RegExp("async function " + n + "\\(").test(huntC || ""), "The client build still defines " + n + " (as a stub)");

// What shared code reads is real in the client build, outside the hunt module, and defined once.
const sh = section(C, "028b-outreach-shared");
ok(sh && /var OUTREACH = \{/.test(sh) && /function outreachOn\(settings\)/.test(sh) && /async function suppressed\(env, email\)/.test(sh) && /function emailTidy\(e\)/.test(sh) && /async function jobs\(env\)/.test(sh), "The outreach industry list, email tidy-up, hunt list and do-not-contact check are real in the client build");
for (const n of ["OUTREACH", "ALL_V", "OUTREACH_DEFAULT_ON", "EMAIL_OK"]) ok((C.match(new RegExp("^var " + n + " = ", "gm")) || []).length === 1, n + " is defined exactly once in the client build");
for (const n of ["outreachOn", "emailTidy"]) ok((C.match(new RegExp("^function " + n + "\\(", "gm")) || []).length === 1, n + " is defined exactly once in the client build");
for (const n of ["suppressed", "jobs"]) ok((C.match(new RegExp("^async function " + n + "\\(", "gm")) || []).length === 1, n + " is defined exactly once in the client build");
if (sh) {
  const getSettings = async () => ({ hunts: [{ id: "h1" }] });
  const campaignConfig = () => ({ suppression_tags: ["do-not-contact"], previous_campaign_tags: ["old-campaign"], entry_tag: "sf-campaign" });
  const book = { "stop@x.com.au": { tags: ["Do-Not-Contact"] }, "dnd@x.com.au": { tags: [], dndSettings: { Email: { status: "active" } } }, "fine@x.com.au": { tags: ["vip"] } };
  const findByEmail = async (env, e) => book[e] || null;
  const m = new Function("getSettings", "campaignConfig", "findByEmail", sh + "\nreturn { OUTREACH, ALL_V, outreachOn, emailTidy, EMAIL_OK, jobs, suppressed };")(getSettings, campaignConfig, findByEmail);
  ok(m.ALL_V.length > 0 && m.ALL_V.every((v) => m.OUTREACH[v].name), "The industry list is whole in the client build");
  ok(JSON.stringify(m.outreachOn({ outreach: { on: ["dental", "nope"] } })) === '["dental"]', "outreachOn keeps only real industries in the client build");
  ok(m.outreachOn({}).length > 0 && m.outreachOn({}).every((v) => !m.OUTREACH[v].off), "outreachOn falls back to the default industries in the client build");
  ok(m.emailTidy(" Mailto:Jo@Clinic.com.au\\ ") === "jo@clinic.com.au" && m.EMAIL_OK.test("jo@clinic.com.au"), "The email tidy-up works in the client build");
  ok((await m.jobs({})).length === 1, "The hunt list reader works in the client build");
  ok(await m.suppressed({}, "stop@x.com.au") === "do-not-contact", "A do-not-contact tag is spotted in the client build");
  ok(await m.suppressed({}, "dnd@x.com.au") === "Email DND", "Email DND is spotted in the client build");
  ok(await m.suppressed({}, "fine@x.com.au") === null && await m.suppressed({}, "new@x.com.au") === null, "Someone who can be emailed is not blocked in the client build");
}
// Shared callers still reach them in the client build.
ok(/outreachOn\(await getSettings\(env\)/.test(C), "Shared code still asks which industries are on");
ok(/await suppressed\(env, /.test(C) || /suppressed\(env,/.test(C), "Shared code still checks do-not-contact");

// Studio's own build keeps the whole hunt and reads the shared pieces.
const huntS = section(S, "029-team-hunt");
ok(huntS && /async function startHunt\(env, /.test(huntS) && /async function huntStep\(env, id\)/.test(huntS) && huntS.includes("submit_candidates") && huntS.includes("Bounce brake"), "Studio's own build keeps the prospect hunt");
ok(!/^var OUTREACH = /m.test(huntS || "") && !/^async function suppressed\(/m.test(huntS || ""), "The hunt module no longer defines the shared pieces itself");
ok(section(S, "028b-outreach-shared") !== null, "Studio's own build has the shared outreach module");

// The two hunt tools answer an error, not a crash, if the hunt gives nothing usable back (as from a stub).
const tools = fs.readFileSync(path.join(ROOT, "src", "034-team-tools.mjs"), "utf8");
for (const t of ["add_businesses_to_outreach", "start_clinic_hunt"]) {
  const i = tools.indexOf("case \"" + t + "\": {"), body = tools.slice(i, tools.indexOf("\n    }", i));
  ok(i > 0 && /if \(!job\?\.id\) return \{ error:/.test(body), t + " returns an error when the hunt gives nothing back");
}

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel hunt module: all passed");
