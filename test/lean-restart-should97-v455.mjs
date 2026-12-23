// v455 (SHOULD 97) The 5 Jan outreach restart is a lean test. On Studio's own build (worker.mjs, everything mocked):
// with no email style saved the first email is "Short, ask first (no link)", and "test both" sends at most 1 in 5 the
// standard way (a saved share over 20% is held at 20%); "one niche" keeps every automatic hunt and no-website search to
// one industry and Autopilot settings shows it; the Outreach page's 3-week result line counts emails, follow-ups,
// replies, booked calls, outreach AI cost and cost per booked call only from the restart date (5 Jan 2027) and shows
// that it hasn't started before then; and with Autopilot, the no-website finder and the after-hours check left off,
// hourly runs send nothing, research nothing and turn nothing on. Fails on v454.
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const STUDIO = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const anth = [], ghlPosts = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => {
  if (v === "not.is.null") return r[k] != null; if (v === "is.null") return r[k] == null;
  const m = v.match(/^(eq|gte|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").map((x) => decodeURIComponent(x.replace(/^"|"$/g, ""))).includes(val); return val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
let clock = Date.parse("2027-01-12T02:00:00Z"); // Tue 12 Jan 2027, noon Brisbane: day 8 of the restart
const RD = Date; globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } };
const at = (s) => new Date(s).toISOString();
const DB = {
  team_settings: [
    { key: "outreach_daily", value: { on: false, target: 40, start: "2026-12-01T00:00:00Z", cities: ["Brisbane"], verticals: [], hours: [6, 19], pitch: "growth_pack" } },
    { key: "nosite", value: { on: false } },
    { key: "campaign", value: { per_domain_cap: 40, sending_domains: ["outreach.studioflowandsystems.com"] } },
    { key: "telegram", value: { chat_id: "42" } },
    { key: "out_limits_v179", value: { at: "2026-11-01T00:00:00Z", target: 40 } } // the one-off 40-a-day switch ran long ago
  ],
  agent_prospects: [
    { id: "p1", business_name: "Old Reply Dental", status: "replied", updated_at: at("2026-12-20T03:00:00Z"), email: "a@old.test" },
    { id: "p2", business_name: "New Reply Physio", status: "replied", updated_at: at("2027-01-08T03:00:00Z"), email: "b@new.test" },
    { id: "p3", business_name: "Booked Before", call_status: "booked", last_call_at: at("2026-12-22T03:00:00Z"), status: "sent", updated_at: at("2026-12-22T03:00:00Z") },
    { id: "p4", business_name: "Booked After", call_status: "booked", last_call_at: at("2027-01-09T03:00:00Z"), status: "won", updated_at: at("2027-01-09T03:00:00Z") }
  ],
  team_actions: [
    { id: "a1", type: "campaign_enrol", status: "done", created_at: at("2026-12-19T00:00:00Z"), decided_at: at("2026-12-19T00:00:00Z"), params: { prospect_id: "p1" } },
    { id: "a2", type: "campaign_enrol", status: "done", created_at: at("2027-01-05T23:00:00Z"), decided_at: at("2027-01-05T23:00:00Z"), params: { prospect_id: "p2" } },
    { id: "a3", type: "campaign_enrol", status: "done", created_at: at("2027-01-07T23:00:00Z"), decided_at: at("2027-01-07T23:00:00Z"), params: { prospect_id: "p4" } },
    { id: "a4", type: "campaign_enrol", status: "rejected", created_at: at("2027-01-07T23:00:00Z"), decided_at: at("2027-01-07T23:00:00Z"), params: { prospect_id: "p3" } },
    { id: "a5", type: "ghl_email", status: "done", created_at: at("2027-01-06T01:00:00Z"), params: { source: "studio_cold", prospect_id: "p3" } },
    { id: "a6", type: "ghl_email", status: "done", created_at: at("2026-12-28T01:00:00Z"), params: { source: "studio_cold", prospect_id: "p1" } },
    { id: "a7", type: "ghl_email", status: "done", created_at: at("2027-01-10T01:00:00Z"), params: { source: "studio_fup", prospect_id: "p2" } }
  ],
  team_usage: [
    { id: "u1", source: "meter:lead_finding", department: "head_of_sales", cost_aud: 2.5, created_at: at("2027-01-06T00:00:00Z") },
    { id: "u2", source: "meter:outreach_writing", department: "head_of_sales", cost_aud: 1, created_at: at("2027-01-07T00:00:00Z") },
    { id: "u3", source: "meter:receptionist", department: "head_of_sales", cost_aud: 5, created_at: at("2027-01-07T00:00:00Z") },
    { id: "u4", source: "meter:command_chat", department: "chief_of_staff", cost_aud: 3, created_at: at("2027-01-07T00:00:00Z") },
    { id: "u5", source: "meter:lead_finding", department: "head_of_sales", cost_aud: 9.99, created_at: at("2026-12-30T00:00:00Z") }
  ],
  team_reports: [], team_memory: [], audit_log: [], team_audit: [], agent_demos: []
};
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = [];
      for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { if (m === "POST") ghlPosts.push(u); return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { anth.push(body); return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); };

const SRC = readFileSync(STUDIO, "utf8");
const w = (await import(STUDIO)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-bot", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studio.test", GHL_TIMEOUT_MS: "500", PHONE_NO_RETRY: "1", BRAIN_QA: "off" };
const go = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://studio.test/api/v1/team" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); return r.json(); };
const hour = async () => { clock += 36e5; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: clock }, env, ctx); for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); };
const cfgNow = () => DB.team_settings.find((x) => x.key === "outreach_daily").value;

// 1. The defaults for the restart: short, ask first; a test of both is at most 80/20; one niche off; restart 5 Jan
let d = await go("/outreach/daily");
assert(d.ok && d.cfg.style === "permission", "With no style saved, the first email is \"Short, ask first (no link)\" (" + (d.cfg && d.cfg.style) + ")");
assert(d.cfg.ab_pct === 20 && d.cfg.niche === "" && d.cfg.restart === "2027-01-05" && d.cfg.on === false, "A test of both sends at most 20% the standard way, one niche is off, the restart is 5 Jan, and Autopilot stays off");
const S = new Function(SRC.match(/function outResolveStyle\([\s\S]*?\n}/)[0] + ";return outResolveStyle;")();
const share = (style, cfg) => { const real = clock; let std = 0; for (let i = 0; i < 100; i++) { clock = real + i * 72e5; if (S(style, cfg) === "standard") std++; } clock = real; return std; };
assert(share(undefined, {}) === 0 && share("bogus", {}) === 0, "No saved style, or one Command doesn't know, writes every email the short way");
assert(share("test", {}) === 20 && share("test", { ab_pct: 20 }) === 20, "Testing both: 20 in 100 emails use the standard style, 80 stay short");
assert(share("test", { ab_pct: 60 }) <= 20 && share("test", { ab_pct: 0 }) === 0 && share("test", { ab_pct: 10 }) === 10, "Never more than 80/20, even if a bigger share was saved; 0% and 10% work as set");
assert(share("standard", {}) === 100 && share("permission", {}) === 0, "A fixed choice still sticks");

// 2. Saving settings: the share is held at 20%, one niche is saved, nothing is switched on
d = await go("/outreach/daily", { ab_pct: 50, niche: "dental", style: "test" });
assert(cfgNow().ab_pct === 20 && cfgNow().niche === "dental" && cfgNow().style === "test" && cfgNow().on === false, "Saving a 50% share keeps 20%; one niche Dental is saved; Autopilot is still off");
d = await go("/outreach/daily", { niche: "not-an-industry" });
assert(cfgNow().niche === "" && cfgNow().on === false, "An unknown niche turns one niche off");
d = await go("/outreach/daily", { restart: "next week" });
assert(cfgNow().restart === undefined || cfgNow().restart === "2027-01-05", "A restart date that isn't a date is ignored");

// 3. With Autopilot, the no-website finder and the after-hours check off: hourly runs send and research nothing
const before = { pros: DB.agent_prospects.length, enrols: DB.team_actions.filter((a) => a.type === "campaign_enrol").length, usage: DB.team_usage.length };
clock = Date.parse("2027-01-10T21:30:00Z"); // Mon 11 Jan, 7:30am Brisbane: the runs at 8:30 to 11:30 cover the 9am prospect hunt and the DM Desk's daily fill
for (let i = 0; i < 4; i++) await hour();
const sysOf = (b) => typeof b.system === "string" ? b.system : JSON.stringify(b.system || "");
const researchCalls = anth.filter((b) => /for Studio Flow & Systems' outreach|Social Prospect Finder|DM Writer/i.test(sysOf(b)) || /B2B outreach|Find up to \d+ (decision makers|[a-z ]+ in)|no website/i.test(JSON.stringify(b.messages || "")));
const outreachUsage = DB.team_usage.slice(before.usage).filter((u) => /^meter:(lead_finding|leak_report|outreach_writing|template_demo|demo_research|studio_research|studio_build|after_hours)$/.test(u.source || ""));
assert(!researchCalls.length && !outreachUsage.length, "4 hourly runs with Autopilot off: no AI research, no lead finding, no email writing (" + researchCalls.length + " research calls)");
assert(DB.agent_prospects.length === before.pros && DB.team_actions.filter((a) => a.type === "campaign_enrol").length === before.enrols && !ghlPosts.some((x) => /conversations\/messages|campaigns|workflow/.test(x)), "...no new businesses, no campaign enrolments and nothing sent through GoHighLevel");
assert(cfgNow().on === false && DB.team_settings.find((x) => x.key === "nosite").value.on === false && !(DB.team_settings.find((x) => x.key === "hunts") || { value: [] }).value.length, "...and Autopilot and Find them every day are still off, with no hunt started");

// 4. One niche: an automatic hunt and a no-website search both stay in that industry
await go("/outreach/daily", { niche: "dental", on: true });
clock = Date.parse("2027-01-12T02:00:00Z");
const r = await go("/outreach/run", {});
const hunts = (DB.team_settings.find((x) => x.key === "hunts") || { value: [] }).value;
assert(r.ok && hunts.length >= 1 && hunts.every((j) => j.vertical === "dental"), "With one niche Dental, every hunt Autopilot starts is Dental (" + hunts.map((j) => j.vertical).join(", ") + ")");
const ns = await go("/nosite/run", {});
assert(ns.ok && ns.round && ns.round.vertical === "dental", "...and an automatic no-website search is Dental too (" + (ns.round && ns.round.vertical) + ")");
await go("/outreach/daily", { on: false, niche: "" });
assert(cfgNow().on === false && cfgNow().niche === "", "Turned back off as Ty left it");

// 5. The 3-week result line counts only from the restart date
let sb = await go("/outreach-scoreboard");
const rs = sb.restart || {};
assert(rs.date === "2027-01-05" && rs.started === true && rs.day === 8 && rs.days === 21, "On 12 Jan the result line is on day 8 of 21 from 5 Jan (" + JSON.stringify(rs).slice(0, 120) + ")");
assert(rs.emails === 3 && rs.follow_ups === 1, "Emails since the restart: 2 enrolments and 1 Command cold email, plus 1 follow-up; December's don't count (" + rs.emails + ", " + rs.follow_ups + ")");
assert(rs.replies === 2 && rs.booked === 1, "Replies (one won) and booked calls since the restart only, December's left out (" + rs.replies + " replies, " + rs.booked + " booked)");
assert(rs.ai_cost_aud === 3.5 && rs.cost_per_booked === 3.5, "Outreach AI cost since the restart is A$3.50 (receptionist, chat and December left out), A$3.50 per booked call (" + rs.ai_cost_aud + ")");
clock = Date.parse("2027-01-04T02:00:00Z");
sb = await go("/outreach-scoreboard");
assert(sb.restart && sb.restart.started === false && sb.restart.emails === 0 && sb.restart.ai_cost_aud === 0 && sb.restart.cost_per_booked === null, "Before 5 Jan the line shows the test hasn't started and counts nothing");
clock = Date.parse("2027-02-03T02:00:00Z");
DB.team_actions.push({ id: "a8", type: "campaign_enrol", status: "done", created_at: at("2027-02-01T00:00:00Z"), decided_at: at("2027-02-01T00:00:00Z"), params: {} });
sb = await go("/outreach-scoreboard");
assert(sb.restart.done === true && sb.restart.day === 21 && sb.restart.emails === 3, "After 3 weeks it stops counting (an email on 1 Feb isn't in it)");

// 6. The Outreach page shows it all
const app = SRC.slice(SRC.indexOf("VIEWS.outreach = async"), SRC.indexOf("// v48 streamlined Command"));
assert(app.includes('id="orNiche"') && app.includes("One niche (lean test)") && app.includes("chip ok\">One niche: ") && app.includes("niche: $('#orNiche', el)"), "Autopilot settings has a clear One niche choice and shows when it is on");
assert(app.includes("(c.style || 'permission')") && app.includes('id="orAb"') && app.includes('id="orRestart"'), "The style defaults to short, ask first; the test share and the restart date can be set");
assert(app.includes('id="orRestartLine"') && app.includes("3-week restart test starts") && app.includes("per booked call"), "The Outreach page shows the 3-week result line");
console.log("v455 lean outreach restart: all passed");
