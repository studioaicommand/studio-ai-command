// v397 (SHOULD 70c1) Early warnings on a portfolio Command, server side. Each business's status carries its last 7 days
// (bookings Command made, AI cost) as totals only; the portfolio's hourly run keeps one snapshot a week per business and
// flags a business whose bookings fell, first reply got slower, Google rating dropped or AI cost went up two weeks in a
// row; GET /portfolio lists the warnings; the portfolio owner's Telegram hears each issue once (held over quiet hours,
// never twice after a database blip); a recovered number closes its issue and a later slip is a new one; a steady
// business, small wobbles and a week a business wasn't answering never raise one. Academy portfolio ("Coast Group") + 4
// Test Academy sites, all real client builds, everything mocked; each week's numbers are set on the sites' status
// answers (the real 7-day count is checked once). Failed on v396: no week numbers, no warnings, no job.
import { setPlan } from "./lib/plan.mjs";
// a controllable clock, started Monday 15 Dec 2026 9:05am Brisbane
const RD = Date; let off = RD.UTC(2026, 11, 14, 23, 5, 0) - RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } };
const H = 36e5, DAY = 864e5;
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const iso = (d) => new Date(Date.now() - d * DAY).toISOString();
const SITES = ["hub", "a1", "a2", "a3", "a4"];
const DBS = { "sb-studio.test": { team_settings: [] } }; for (const s of SITES) DBS["sb-" + s + ".test"] = { team_settings: [] };
let seq = 0, failWeeksSave = false, failUsage = false; const rawStatus = {}, tg = [];
// each week's numbers per business (bookings and AI cost in the last 7 days, first reply in minutes, Google rating)
let wi = 0;
const WEEKS = {
  a1: [[10, 3, 6, 4.8], [7, 5, 6, 4.8], [4, 8, 6, 4.8], [2, 8, 6, 4.8], [1, 8, 6, 4.8], [1, 8, 6, 4.8]], // bookings falling, cost up then flat
  a2: [[8, 4, 5, 4.6], [8, 4.5, 6, 4.6], [9, 5, 5, 4.6], [7, 5.4, 6, 4.6], [8, 5.6, 5, 4.6], [8, 5.7, 6, 4.6]], // steady, small wobbles
  a3: [[5, 2, 5, 4.9], [5, 2, 8, 4.8], [5, 2, 12, 4.6], [5, 2, 6, 4.6], [5, 2, 9, 4.6], [5, 2, 14, 4.6]], // replies slower, rating down, recovers, slips again
  a4: [[9, 1, 4, 4.5], null, [6, 1, 4, 4.5], [3, 1, 4, 4.5], [1, 1, 4, 4.5], [1, 1, 4, 4.5]] // not answering in week 2, bookings falling
};
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "gte") return val >= m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val); });
const W_ = {}, ENV = {}; const waits = [], ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (failUsage && host === "sb-a1.test" && path === "team_usage") return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (failWeeksSave && host === "sb-hub.test" && path === "team_settings" && m === "POST" && JSON.stringify(body || "").includes('"portfolio_weeks"')) return new Response("down", { status: 503 });
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  const sh = host && host.replace(/\.test$/, "");
  if (W_[sh]) {
    if (sh !== "hub" && sh !== "studio" && /\/api\/v1\/fleet\/status$/.test(u) && WEEKS[sh] && WEEKS[sh][wi] === null) return new Response("upstream down", { status: 503 });
    const res = await W_[sh].fetch(new Request(u, init), ENV[sh], ctx);
    if (sh === "hub" || sh === "studio" || !/\/api\/v1\/fleet\/status$/.test(u) || !res.ok) return res;
    const j = await res.json(); rawStatus[sh] = j;
    const w = WEEKS[sh] && WEEKS[sh][wi];
    if (!w) return Response.json(j);
    return Response.json({ ...j, compare: { ...(j.compare || {}), week: { bookings: w[0], ai_cost: w[1], days: 7 }, reply_minutes: w[2], rating: w[3] } });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(String(init.body || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const NAMES = { hub: "Coast Group", a1: "Test Academy Noosa", a2: "Test Academy Byron", a3: "Test Academy Ballina & Lennox", a4: "Test Academy Lismore" };
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t" };
let k = 0;
for (const s of SITES) { W_[s] = (await import(WC + "?pw-" + s)).default; ENV[s] = { ...base, STUDIO_TEST_KEY: s + "-key", FLEET_TOKEN: String(++k).repeat(48).slice(0, 48), SEAL_KEY: String(k).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
W_.studio = (await import(W + "?pw-studio")).default; ENV.studio = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "f".repeat(64), SUPABASE_URL: "https://sb-studio.test", PUBLIC_ORIGIN: "https://studio.test" };
const go = (s) => async (path, b) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[s].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const HUB = go("hub"), S = go("studio");
const put = (s, key, value) => { const t = DBS["sb-" + s + ".test"].team_settings; const i = t.findIndex((r) => r.key === key); if (i >= 0) t[i] = { key, value }; else t.push({ key, value }); };
const hourly = async (s = "hub") => { waits.length = 0; await W_[s].scheduled({ scheduledTime: Date.now(), cron: "15 * * * *" }, ENV[s], ctx); await Promise.all(waits); };
const step = async (s = "hub") => ((await go(s)("/api/v1/team/cron-health")).j || {}).steps?.["Portfolio warnings"] || null;
const warns = () => tg.filter((t) => /Early warning/.test(t));
const portfolio = async () => (await HUB("/api/v1/team/portfolio")).j || {};
const keys = (p) => (p.warnings || []).map((w) => w.business.replace(/^Test Academy /, "") + ":" + w.metric).sort().join(",");
const weeks = () => (DBS["sb-hub.test"].team_settings.find((r) => r.key === "portfolio_weeks") || {}).value || {};

for (const s of SITES) await go(s)("/api/v1/team/instance", { business_name: NAMES[s], owner_name: "Tess Tester", industry: s === "hub" ? "Investment group" : "Physiotherapy", template: "courses_coaching", apply_template: true, modules: {} });
for (const s of SITES) await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, "multi");
put("hub", "telegram", { chat_id: 555 });
const sfc = "SFC1." + Buffer.from(JSON.stringify({ h: "https://hub.test", t: ENV.hub.FLEET_TOKEN, b: "Coast Group" })).toString("base64url");
assert((await S("/api/v1/team/fleet/add", { code: sfc })).j.ok, "Studio connects Coast Group's Command");
const fid = ((await S("/api/v1/team/fleet")).j.items || [])[0]?.id;
assert((await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [], portfolio: true })).j.portfolio === true, "Studio sets Coast Group to Multi-location in portfolio mode");
for (const s of ["a1", "a2", "a3", "a4"]) { const c = (await go(s)("/api/v1/team/locations/code")).j.code; assert((await HUB("/api/v1/team/locations/add", { code: c })).j.ok, "Coast Group connects " + NAMES[s]); }

// 1. The business's own status counts its last 7 days for real (totals only)
const A1 = DBS["sb-a1.test"];
A1.team_actions = [{ id: "b1", status: "done", type: "ghl_appointment_book", title: "Book Ann Customer", decided_at: iso(2) }, { id: "b2", status: "done", type: "ghl_appointment_book", title: "Book Bob", decided_at: iso(3) }, { id: "b3", status: "done", type: "ghl_appointment_book", title: "Book Cy", decided_at: iso(9) }, { id: "b4", status: "pending", type: "ghl_appointment_book", title: "Book Di", decided_at: iso(1) }, { id: "b5", status: "done", type: "ghl_note", title: "Note", decided_at: iso(1) }];
A1.studio_command_records = [{ source: "call", external_key: "voiceai:c1", occurred_at: iso(1), metadata: { booked: true, who: "Eve Caller" } }, { source: "call", external_key: "voiceai:c2", occurred_at: iso(1), metadata: { booked: false } }];
A1.team_usage = [{ cost_aud: 1.5, created_at: iso(1) }, { cost_aud: 2.25, created_at: iso(5) }, { cost_aud: 5, created_at: iso(10) }];
const saveWi = wi; wi = -1; await HUB("/api/v1/team/portfolio"); wi = saveWi;
const wk = rawStatus.a1?.compare?.week || {};
assert(wk.bookings === 3 && wk.ai_cost === 3.75 && wk.days === 7, "Noosa's status counts its last 7 days: 3 bookings (2 approved, 1 by the Phone AI; the 9-day-old and the waiting one left out) and A$3.75 of AI (" + JSON.stringify(wk) + ")");
assert(!/Ann Customer|Eve Caller|"b1"|voiceai/.test(JSON.stringify(rawStatus.a1?.compare || {})), "...as totals only: no customer names or ids");
failUsage = true; wi = -1; await HUB("/api/v1/team/portfolio"); wi = saveWi; failUsage = false;
const wk2 = rawStatus.a1?.compare?.week || {};
assert(wk2.ai_cost === null && wk2.bookings === 3, "When its AI usage can't be read, the week's AI cost is unknown (null), not A$0");
A1.team_usage = [];

// 2. Week 1: the first snapshot; nothing to compare yet
wi = 0; await hourly();
let st = await step();
assert(st && st.s === "ok", "Coast Group's hourly run has a Portfolio warnings job, and it ran (" + JSON.stringify(st) + ")");
assert(Object.values(weeks().hist || {}).every((h) => h.length === 1) && Object.keys(weeks().hist || {}).length === 4, "One snapshot kept for each of the 4 businesses");
assert(!/Ann Customer|Eve Caller|Tess/.test(JSON.stringify(weeks())), "The snapshots hold numbers only");
off += H; await hourly();
assert(Object.values(weeks().hist || {}).every((h) => h.length === 1), "An hour later no second snapshot is taken (one a week)");
let p = await portfolio();
assert(Array.isArray(p.warnings) && p.warnings.length === 0, "GET /portfolio lists no warnings yet");

// 3. Week 2: one week worse is not a warning
off += 7 * DAY - H; wi = 1; await hourly();
p = await portfolio();
assert(p.warnings.length === 0 && !warns().length, "After one worse week, no warning and no Telegram");

// 4. Week 3, run at 10pm: the slips show on the portfolio but Telegram waits for the morning
off += 7 * DAY + 13 * H; wi = 2; await hourly();
p = await portfolio();
assert(keys(p) === "Ballina & Lennox:rating,Ballina & Lennox:reply_minutes,Noosa:ai_cost,Noosa:bookings", "Two weeks worse: Noosa's bookings and AI cost, Ballina's first reply and rating are flagged; steady Byron and Lismore (a week not answering) aren't (" + keys(p) + ")");
const nb = p.warnings.find((w) => w.metric === "bookings") || {};
assert(/Noosa's bookings fell two weeks running \(10 a week, then 7 a week, then 4 a week\)/.test(nb.text) && nb.since, "The warning says it plainly with the three weeks' numbers (" + nb.text + ")");
assert(!warns().length, "At 10pm nothing is sent (quiet hours)");
off += 10 * H; await hourly();
assert(warns().length === 1, "At 8am the portfolio owner gets one Telegram (" + warns().length + ")");
const t1 = warns()[0] || "";
assert(/Noosa/.test(t1) && /Ballina &amp; Lennox/.test(t1) && !/Byron|Lismore/.test(t1) && /first reply got slower/.test(t1) && /AI cost went up/.test(t1), "...naming every new issue and only those, names escaped");
assert(!/\bTy\b|Studio Flow|Brazel/.test(t1), "...in the portfolio's own words, not Studio's");
assert(Object.values(weeks().hist || {}).every((h) => h.length <= 3) && (weeks().hist[Object.keys(weeks().hist)[0]] || []).length === 3, "The morning run took no extra snapshot");
off += H; await hourly(); off += H; await hourly();
assert(warns().length === 1, "Not again on the next hourly runs");

// 5. Week 4: issues that keep slipping aren't told again; recovered numbers close
off += 7 * DAY - 2 * H; wi = 3; await hourly();
p = await portfolio();
assert(keys(p) === "Noosa:bookings", "Week 4: Noosa's bookings still falling stays flagged; its flat AI cost and Ballina's recovered reply and steady rating close (" + keys(p) + ")");
assert(warns().length === 1, "A slip that goes on isn't told twice");

// 6. Week 5: a new slip, while the database refuses the save: nothing is sent; an hour later it's told once
off += 7 * DAY; wi = 4; failWeeksSave = true; await hourly();
st = await step();
assert(st && st.s === "fail" && warns().length === 1, "The weekly numbers can't be saved: the job fails and no Telegram goes (" + JSON.stringify(st) + ")");
failWeeksSave = false; off += H; await hourly();
p = await portfolio();
assert(keys(p) === "Lismore:bookings,Noosa:bookings", "An hour later the week is counted: Lismore's bookings fell two weeks running after its week offline (" + keys(p) + ")");
assert(warns().length === 2 && /Lismore/.test(warns()[1]) && !/Noosa/.test(warns()[1]), "...and the owner hears about Lismore once, not Noosa again");
off += H; await hourly();
assert(warns().length === 2, "...once only");

// 7. Week 6: a number that recovered and then slips again is a new issue
off += 7 * DAY - 2 * H; wi = 5; await hourly();
p = await portfolio();
assert(/Ballina & Lennox:reply_minutes/.test(keys(p)), "Ballina's first reply slips again (6, 9, 14 minutes) and is flagged again");
assert(warns().length === 3 && /Ballina/.test(warns()[2]) && /first reply/.test(warns()[2]), "...told once as a new issue");
assert(!/Byron/.test(keys(p)) && !warns().some((t) => /Byron/.test(t)), "Steady Byron (small wobbles in cost and reply) is never flagged");

// 8. A business disconnected leaves the portfolio's warnings
const a4id = (p.rows || []).find((r) => /Lismore/.test(r.business))?.id;
assert((await HUB("/api/v1/team/locations/remove", { id: a4id })).j.ok, "Coast Group disconnects Lismore");
p = await portfolio();
assert(!/Lismore/.test(keys(p)), "Its warning goes with it");

// 9. A Multi-location Command that isn't a portfolio has no such job
wi = 5; await hourly("a2");
const s2 = ((await go("a2")("/api/v1/team/cron-health")).j || {}).steps || {};
assert(Object.keys(s2).length > 5 && !("Portfolio warnings" in s2), "Byron's own Command (not a portfolio) has no Portfolio warnings job");

if (bad) { console.error(bad + " failed"); process.exit(1); }
console.log("portfolio early warnings (70c1): all " + n + " passed");
