// v510 (SHOULD 140) The owner's "Run briefing", "Run one now" and "Run weekly reports" buttons work on a client's own Command. On
// v509 each answered "This feature isn't part of this Command.", though the 7am briefing ran. This presses the real buttons: the
// app's own runBriefing and runWeekly, taken from the app.js a client's Command serves, talking to the real client build (Test
// Academy), database, GoHighLevel and AI mocked. It also checks what those reports are asked for (this business's own week, none
// of Studio's), their date (the client's day, not Brisbane's), a briefing that stops early (never "ready"), that the team and
// anyone signed out still can't run them, that nothing else opened, and that Studio's own Command is as before. Fails on v509.
import "./noon.mjs";
import crypto from "node:crypto";
import http from "node:http";
import { startClient, hooks } from "./lib/client-ui-server.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname, WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let at = null; // the time on the clock, when a check sets one
globalThis.Date = class extends RD { constructor(...a) { super(...(a.length ? a : [at ?? RD.now()])); } static now() { return at ?? RD.now(); } };
const ai = []; let aiDown = false;
hooks.before = (u, m, init) => { if (!u.includes("api.anthropic.com")) return; ai.push(JSON.parse(init.body)); if (aiDown) return Response.json({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, { status: 529 }); };
const asked = () => ai.map((b) => b.messages.map((x) => typeof x.content === "string" ? x.content : (x.content || []).map((c) => c.text || "").join(" ")).join("\n"));
const S = await startClient(WC, 20000 + Math.floor(Math.random() * 20000));
const team = (p, b) => S.call("/api/v1/team" + p, b), rows = (kind) => S.DB.team_reports.filter((r) => r.kind === kind), clear = () => { ai.length = 0; S.DB.team_reports = []; };
S.DB.team_reports = S.DB.team_reports || [];

// the buttons themselves, out of the app a client is served
const net = (path, { method = "GET", headers = {}, body } = {}) => new Promise((ok, no) => { const q = http.request(S.origin + path, { method, headers }, (x) => { const c = []; x.on("data", (d) => c.push(d)); x.on("end", () => ok({ s: x.statusCode, t: Buffer.concat(c).toString() })); }); q.on("error", no); q.end(body); });
const js = (await net("/app/app.js")).t;
const a0 = js.indexOf("async function runBriefing()"), a1 = js.indexOf("async function runWeekly()"), a2 = js.indexOf("\n  }\n", a1);
assert(a0 > 0 && a1 > a0 && a2 > a1, "The client's app has both buttons' code");
assert(js.includes(">Run one now</button>") && js.includes("setTimeout(() => runBriefing(), 200)"), "...and the home screen's Run one now is the same button");
const depts = (await team("/departments")).departments;
const press = async (name) => { const said = [], went = [];
  const call = async (p, o) => { const j = await team(p, o.body); if (!j || j.ok === false) throw new Error((j && j.error) || "no answer"); return j; };
  const f = new Function("REP", "prog", "team", "bust", "go", "DEPTS", "ROUTE", "render", js.slice(a0, a2 + 4) + "\nreturn " + name + ";")({ running: false }, (t) => said.push(t), call, () => {}, (p) => went.push(p), depts, { view: "home" }, () => {});
  await f(); return { said, went, last: said[said.length - 1] || "" }; };

let r = await press("runBriefing");
assert(/Briefing ready/.test(r.last), "Run briefing: the screen says it's ready (" + r.last + ")");
assert(rows("briefing").length === 1 && r.went[0] === "reports/" + rows("briefing")[0].id, "...one briefing is saved, and the screen opens it");
assert(ai.length > 0 && /MORNING BRIEFING/.test(asked()[0]) && /Never mention outreach/.test(asked()[0]), "...written for the owner's own business");
const sum = await team("/summary"); assert(sum.latest_briefing && sum.latest_briefing.title === rows("briefing")[0]?.title, "...and it is on the home screen");

clear(); r = await press("runWeekly");
assert(/Weekly reports ready/.test(r.last), "Run weekly reports: the screen says they're ready (" + r.last + ")");
const heads = depts.filter((d) => d.id !== "chief_of_staff"), wk = rows("weekly");
for (const d of heads) assert(wk.filter((x) => x.department === d.id).length === 1, "...one weekly report from the " + d.name);
assert(wk.filter((x) => x.department === "chief_of_staff").length === 1 && wk.length === heads.length + 1, "...then one weekly review, and nothing twice");
const q = asked().join("\n");
const STUDIO = /\bTy\b|\bTy's\b|\bMAP\b|leak.?scan|outbound|prospect|token expiry|registry|\bMRR\b/i;
assert(q.length > 500 && !STUDIO.test(q), "What they're asked for has none of Studio's own work in it" + (q.match(STUDIO) ? " (found: " + q.match(STUDIO)[0] + ")" : ""));
assert((q.match(/REPORT for Test Academy/g) || []).length === heads.length && /students/.test(q) && /waiting on Tess/.test(q), "...it is about Test Academy, its students and Tess");

// the scheduled weekly reports ask for the same
clear(); let j = await team("/shifts/weekly_reports/run", {});
assert(j.ok && rows("weekly").length === heads.length + 1 && !STUDIO.test(asked().join("\n")), "The scheduled weekly reports ask for the same, with none of Studio's work");

// the date is the client's own day. 14:30 UTC on Sat 21 Nov is 10:30 pm in Perth (Saturday), 12:30 am Sunday in Brisbane;
// 13:30 UTC is 12:30 am Sunday in Sydney (daylight saving), 11:30 pm Saturday in Brisbane
for (const [tz, t, day, wkDay] of [["Australia/Perth", RD.UTC(2026, 10, 21, 14, 30), "Saturday 21 November", "21 Nov 2026"], ["Australia/Sydney", RD.UTC(2026, 10, 21, 13, 30), "Sunday 22 November", "22 Nov 2026"]]) {
  await team("/instance", { timezone: tz }); at = t; clear();
  await team("/run/briefing", {}); await team("/run/report", { department: "head_of_sales" }); await team("/run/ceo", {}); at = null;
  assert(rows("briefing")[0]?.title.endsWith(day) && asked()[0]?.includes(day), "In " + tz + " the briefing is dated " + day + " (" + (rows("briefing")[0]?.title || "none") + ")");
  assert(rows("weekly").length === 2 && rows("weekly").every((x) => x.title.endsWith("week ending " + wkDay)), "...and the weekly ones the week ending " + wkDay);
}

// the AI doesn't answer: the screen never says ready
const ce = console.error, cw = console.warn, st = globalThis.setTimeout; console.error = (...a) => { if (String(a[0]).startsWith("FAIL")) ce(...a); }; console.warn = () => {};
clear(); aiDown = true; globalThis.setTimeout = (f, ms, ...a) => st(f, Math.min(ms, 5), ...a);
r = await press("runBriefing");
assert(/stopped early/.test(r.last) && !r.said.some((x) => /ready/i.test(x)) && r.went.length === 1, "When the AI doesn't answer, the briefing button says it stopped early and opens the report (" + r.last + ")");
clear(); r = await press("runWeekly");
assert(/try again/.test(r.last) && !r.said.some((x) => /ready/i.test(x)), "...and Run weekly reports says why and to try again (" + r.last.slice(0, 90) + ")");
aiDown = false; globalThis.setTimeout = st; console.error = ce; console.warn = cw;

// who can press them, and what else opened: nothing
const exp = Date.now() + 36e5, IDS = { manager: "b7b7b7b7b7b7b7b7", staff: "c7c7c7c7c7c7c7c7", support: "d7d7d7d7d7d7d7d7" };
S.DB.team_settings = S.DB.team_settings.filter((x) => x.key !== "members").concat({ key: "members", value: { users: Object.entries(IDS).map(([role, id]) => ({ id, name: "Sam " + role, role, gen: 1, creds: [] })), invites: [], used: [] } });
const sess = (uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", S.env.STUDIO_TEST_KEY + "|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);
const post = async (p, who, b = {}) => { const x = await net("/api/v1/team" + p, { method: "POST", headers: { "Content-Type": "application/json", ...(who ? { Authorization: who } : {}) }, body: JSON.stringify(b) }); let j = {}; try { j = JSON.parse(x.t); } catch {} return { s: x.s, j }; };
clear();
for (const [role, id] of Object.entries(IDS)) for (const [p, b] of [["/run/briefing", {}], ["/run/report", { department: "head_of_finance" }], ["/run/ceo", {}], ["//run//briefing", {}]]) { const x = await post(p, sess(id), b); assert(x.s === (p.startsWith("//") ? 400 : 403) && x.j.ok === false, "A " + role + " can't run " + p + " (" + x.s + " " + (x.j.error || "") + ")"); }
for (const p of ["/run/briefing", "/run/report", "/run/ceo"]) { const x = await post(p, null); assert([401, 403].includes(x.s), "Nobody signed out can run " + p + " (" + x.s + ")"); }
assert(!ai.length && !S.DB.team_reports.length, "...and none of those reached the AI or saved a report");
j = await team("/run/report", { department: "head_of_nothing" }); assert(j.ok === false && /Unknown department/.test(j.error), "A department that doesn't exist is refused");
for (const p of ["/run/anything", "/run/hunt", "/run"]) { j = await team(p, {}); assert(j && j.ok === false, p + " isn't a thing to run"); }
for (const p of ["/hunt", "/outreach/run", "/scout/run", "/nosite/run"]) { j = await team(p, {}); assert(j && j.ok === false && /isn't part of this Command/.test(j.error), "Studio's " + p + " is still refused"); }
await S.close();

// Studio's own Command: its own words, Brisbane's date
const stu = (await import(W + "?s140")).default, sdb = {}, before = hooks.before;
hooks.before = (u, m, init) => { if (!u.includes("sb-stu.test")) return before(u, m, init); const t = sdb[u.split("/rest/v1/")[1].split("?")[0]] ||= []; if (m !== "POST") return Response.json([]);
  const out = [].concat(JSON.parse(init.body)).map((x) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...x })); t.push(...out); return Response.json(out); };
const senv = { ...S.env, FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-stu.test", PUBLIC_ORIGIN: "https://studioflowandsystems.app" }, waits = [];
const shit = async (p, b) => { const x = await stu.fetch(new Request(senv.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: "POST", headers: { Authorization: "Bearer " + senv.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: JSON.stringify(b) }), senv, { waitUntil(w) { waits.push(w); }, passThroughOnException() {} }); const o = await x.json(); await Promise.allSettled(waits.splice(0)); return o; };
ai.length = 0; at = RD.UTC(2026, 10, 21, 14, 30);
j = await shit("/run/briefing", {}); assert(j.ok && !("stopped" in j) && j.report.title.endsWith("Sunday 22 November") && /outreach_snapshot/.test(asked()[0]), "Studio's own briefing is as before, on Brisbane's day (" + (j.report?.title || j.error) + ")");
ai.length = 0; j = await shit("/run/report", { department: "head_of_sales" }); at = null;
assert(j.ok && j.report.title.endsWith("22 Nov 2026") && /outbound prospects contacted/.test(asked()[0]), "...and so are its weekly reports");

if (bad) { console.error(`\n${bad} of ${n + bad} checks failed`); process.exit(1); }
console.log(`\n${n} checks passed`); process.exit(0);
