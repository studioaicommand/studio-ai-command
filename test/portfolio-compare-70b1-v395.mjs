// v395 (SHOULD 70b1) Like-for-like comparison on a portfolio Command. Each business's status carries, as totals only,
// its typical first reply, its unanswered calls in the last 30 days and its Google rating and review count; the portfolio
// owner enters each business's size (staff or monthly revenue); GET /portfolio ranks the businesses within each industry
// by value per staff member (or per $1,000 revenue), so a big site doesn't win just for being big, and one with no size
// isn't ranked. Only the owner sees the portfolio. Academy portfolio ("Coast Group") + 4 Test Academy sites (3 physios of
// very different size, 1 salon) connected by location code, all real client builds; everything is mocked. Each site's
// value this month is set on its status answer (the value ledger has its own tests).
import { setPlan } from "./lib/plan.mjs";
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DAY = 864e5, NOW = Date.now(), iso = (d) => new Date(NOW - d * DAY).toISOString();
const SITES = ["hub", "a1", "a2", "a3", "a4"];
const DBS = { "sb-studio.test": { team_settings: [] } }; for (const s of SITES) DBS["sb-" + s + ".test"] = { team_settings: [] };
let seq = 0, failLocSave = false; const siteHits = [], rawStatus = {};
// each site's value this month (what its value ledger would say)
const VALUE = { a1: { total: 20000, bookings: 40 }, a2: { total: 5000, bookings: 12 }, a3: { total: 6000, bookings: 15 }, a4: { total: 3000, bookings: 30 } };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "gte") return val >= m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val); });
const W_ = {}, ENV = {}; const ctx = { waitUntil() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (failLocSave && host === "sb-hub.test" && path === "team_settings" && m === "POST" && JSON.stringify(body || "").includes('"locations"')) return new Response("down", { status: 503 });
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  const sh = host && host.replace(/\.test$/, "");
  if (W_[sh]) {
    const res = await W_[sh].fetch(new Request(u, init), ENV[sh], ctx);
    if (sh === "hub" || sh === "studio") return res;
    siteHits.push(m + " " + u.replace(/^https:\/\/[^/]+/, ""));
    if (!/\/api\/v1\/fleet\/status$/.test(u) || !res.ok) return res;
    const j = await res.json(); rawStatus[sh] = j;
    return Response.json({ ...j, value: { ...(j.value || {}), month: "December 2026", total: VALUE[sh].total, bookings: VALUE[sh].bookings, hours: 10 } });
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const NAMES = { hub: "Coast Group", a1: "Test Academy Noosa", a2: "Test Academy Byron", a3: "Test Academy Ballina", a4: "Test Academy Lismore" };
const INDUSTRY = { hub: "Investment group", a1: "Physiotherapy", a2: "physiotherapy", a3: "Physiotherapy ", a4: "Hair salon" };
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t" };
let k = 0;
for (const s of SITES) { W_[s] = (await import(WC + "?pc-" + s)).default; ENV[s] = { ...base, STUDIO_TEST_KEY: s + "-key", FLEET_TOKEN: String(++k).repeat(48).slice(0, 48), SEAL_KEY: String(k).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
W_.studio = (await import(W + "?pc-studio")).default; ENV.studio = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "f".repeat(64), SUPABASE_URL: "https://sb-studio.test", PUBLIC_ORIGIN: "https://studio.test" };
const go = (s) => async (path, b, key) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: key && key.startsWith("Bearer ") ? key : "Bearer " + (key || ENV[s].STUDIO_TEST_KEY), "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const HUB = go("hub"), S = go("studio");
const put = (s, key, value) => { const t = DBS["sb-" + s + ".test"].team_settings; const i = t.findIndex((r) => r.key === key); if (i >= 0) t[i] = { key, value }; else t.push({ key, value }); };
// team members of Coast Group (for 7), set before anything reads the team
const IDS = { manager: "0123456789abcdef", staff: "1123456789abcdef", support: "2123456789abcdef" };
put("hub", "members", { users: Object.entries(IDS).map(([role, uid]) => ({ id: uid, name: role + " person", role, gen: 1, creds: [] })), invites: [], used: [] });
const exp = Date.now() + 36e5;
const sess = (uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", "hub-key|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);
for (const s of SITES) await go(s)("/api/v1/team/instance", { business_name: NAMES[s], owner_name: "Tess Tester", industry: INDUSTRY[s], template: "courses_coaching", apply_template: true, modules: {} });
for (const s of SITES) await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, "multi");
// Studio sets Coast Group up as a portfolio Command
const sfc = "SFC1." + Buffer.from(JSON.stringify({ h: "https://hub.test", t: ENV.hub.FLEET_TOKEN, b: "Coast Group" })).toString("base64url");
assert((await S("/api/v1/team/fleet/add", { code: sfc })).j.ok, "Studio connects Coast Group's Command");
const fid = ((await S("/api/v1/team/fleet")).j.items || [])[0]?.id;
assert((await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [], portfolio: true })).j.portfolio === true, "Studio sets Coast Group to Multi-location in portfolio mode");

// 1. Each business's status carries its like-for-like numbers, as totals only
put("a1", "leak_scan_last", { at: iso(2), metrics: { median_reply_minutes: 7.4, enquiry_threads: 30 }, findings: [] });
put("a1", "review_desk", { asked: { c1: { name: "Ann Customer" } }, seen: {}, rating: 4.8, count: 120 });
put("a1", "missed_calls_log", { since: iso(40), calls: { m1: iso(1), m2: iso(3), m3: iso(35) } });
put("a3", "leak_scan_last", { at: iso(60), metrics: { median_reply_minutes: 3 }, findings: [] }); // an old scan says nothing about now
put("a3", "missed_calls_log", { since: iso(5), calls: {} });
for (const s of ["a1", "a2", "a3", "a4"]) { const c = (await go(s)("/api/v1/team/locations/code")).j.code; assert((await HUB("/api/v1/team/locations/add", { code: c })).j.ok, "Coast Group connects " + NAMES[s]); }
let x = await HUB("/api/v1/team/portfolio");
const st1 = rawStatus.a1 || {}, st2 = rawStatus.a2 || {}, st3 = rawStatus.a3 || {};
assert(st1.compare && st1.compare.reply_minutes === 7 && st1.compare.missed_calls === 2 && st1.compare.rating === 4.8 && st1.compare.reviews === 120, "Noosa's status says: first reply about 7 minutes, 2 unanswered calls in 30 days (the 35-day-old one left out), 4.8 stars from 120 reviews");
assert(st1.industry === "Physiotherapy", "...and its industry");
assert(st2.compare && st2.compare.reply_minutes === null && st2.compare.missed_calls === null && st2.compare.rating === null && st2.compare.reviews === null, "Byron, with nothing measured yet, says nothing (no made-up zeros)");
assert(st3.compare && st3.compare.reply_minutes === null && st3.compare.missed_calls === 0, "Ballina: a 60-day-old scan gives no reply time; calls counted and none missed is 0");
assert(!/Ann Customer|"c1"|"m1"/.test(JSON.stringify(st1.compare)), "The status carries totals only: no customer names or call ids");
const sStudio = await W_.studio.fetch(new Request("https://studio.test/api/v1/fleet/status", { headers: { Authorization: "Bearer studio-key" } }), ENV.studio, ctx).then((r) => r.json()).catch(() => ({}));
assert(!sStudio.compare, "Studio's own Command keeps no comparison numbers");

// 2. With no sizes entered nobody is ranked, and the owner is told what to enter
const g0 = (x.j.compare && x.j.compare.groups) || [];
assert(x.s === 200 && g0.length === 2 && g0.map((g) => g.industry).join("|") === "Hair salon|Physiotherapy", "The portfolio groups the businesses by industry (Physiotherapy written 3 ways is one group)");
assert(g0.every((g) => !g.rows.length && g.unranked.length), "With no sizes entered no business is ranked");
assert((x.j.compare.notes || []).some((t) => /Byron/.test(t) && /number of staff/.test(t)), "...and the portfolio says to enter the number of staff");
assert((x.j.rows || [])[0]?.business === NAMES.a1, "The plain list still shows the biggest earner first (Noosa, $20,000)");

// 3. The owner enters each business's size
const id = Object.fromEntries((x.j.rows || []).map((r) => [Object.keys(NAMES).find((s) => NAMES[s] === r.business), r.id]));
for (const [s, staff] of [["a1", 20], ["a2", 2], ["a3", "5"]]) { const r = await HUB("/api/v1/team/portfolio/size", { id: id[s], staff }); assert(r.s === 200 && r.j.ok && r.j.size.staff === +staff, "The owner enters " + NAMES[s] + "'s staff: " + staff); }
for (const bad of [{ staff: 0 }, { staff: 2.5 }, { staff: -3 }, { staff: "lots" }, { staff: 20000 }, { revenue: 0 }, { revenue: "$5k" }, {}]) { const r = await HUB("/api/v1/team/portfolio/size", { id: id.a4, ...bad }); assert(r.s === 400 && !r.j.ok, "A wrong size is refused: " + JSON.stringify(bad)); }
assert((await HUB("/api/v1/team/portfolio/size", { id: "nope", staff: 3 })).s === 404, "A business that isn't connected can't be given a size");

// 4. Like-for-like: within physio, the small busy clinic ranks first and the big one last
x = await HUB("/api/v1/team/portfolio");
const phys = ((x.j.compare && x.j.compare.groups) || []).find((g) => g.industry === "Physiotherapy") || { rows: [] };
assert(phys.basis === "staff" && phys.per_label === "per staff member", "Physiotherapy is compared per staff member");
assert(phys.rows.map((r) => r.business).join("|") === [NAMES.a2, NAMES.a3, NAMES.a1].join("|") && phys.rows.map((r) => r.rank).join() === "1,2,3", "Ranked fairly: Byron ($2,500 a staff member) 1st, Ballina ($1,200) 2nd, Noosa ($1,000) 3rd, though Noosa earns the most");
const noosa = phys.rows.find((r) => r.business === NAMES.a1) || { per: {} };
assert(noosa.per.value === 1000 && noosa.per.bookings === 2 && noosa.per.missed_calls === 0.1 && noosa.reply_minutes === 7 && noosa.rating === 4.8 && noosa.reviews === 120, "Each business shows value, bookings and missed calls per staff member, with its reply time and reviews as they are");
assert((phys.rows.find((r) => r.business === NAMES.a2) || {}).per.missed_calls === null, "A number that isn't known stays unknown per staff member too");
const salon = ((x.j.compare && x.j.compare.groups) || []).find((g) => g.industry === "Hair salon") || { rows: [], unranked: [] };
assert(!salon.rows.length && salon.unranked.some((u) => u.business === NAMES.a4), "The salon, a different industry, isn't ranked against the physios (and has no size yet)");

// 5. Revenue works as the size too, and clearing a size takes it out of the ranking
let r = await HUB("/api/v1/team/portfolio/size", { id: id.a4, revenue: 30000 });
assert(r.j.ok && r.j.size.revenue === 30000 && !r.j.size.staff, "The owner enters the salon's monthly revenue ($30,000)");
x = await HUB("/api/v1/team/portfolio");
const salon2 = ((x.j.compare && x.j.compare.groups) || []).find((g) => g.industry === "Hair salon") || { rows: [] };
assert(salon2.basis === "revenue" && salon2.per_label === "per $1,000 of revenue" && salon2.rows[0]?.per.value === 100 && salon2.rows[0]?.rank === 1, "The salon is compared per $1,000 of revenue ($100 of value each)");
r = await HUB("/api/v1/team/portfolio/size", { id: id.a1, staff: "" });
assert(r.j.ok && r.j.size === null, "The owner can clear a size");
x = await HUB("/api/v1/team/portfolio");
const phys2 = ((x.j.compare && x.j.compare.groups) || []).find((g) => g.industry === "Physiotherapy") || { rows: [], unranked: [] };
assert(phys2.rows.length === 2 && phys2.unranked.some((u) => u.business === NAMES.a1), "...and that business leaves the ranking until a size is entered again");
assert((x.j.rows || []).find((r) => r.business === NAMES.a2)?.size?.staff === 2, "The plain list shows each business's size");

// 6. A failed save says so
failLocSave = true;
r = await HUB("/api/v1/team/portfolio/size", { id: id.a2, staff: 9 });
failLocSave = false;
assert(r.s === 503 && !r.j.ok && /Couldn't save/.test(r.j.error || ""), "When the database won't save a size, the owner is told (not a pretend tick)");
x = await HUB("/api/v1/team/portfolio");
assert((x.j.rows || []).find((r) => r.business === NAMES.a2)?.size?.staff === 2, "...and the old size is still there");

// 7. Only the owner sees the portfolio (value, AI cost and revenue are money)
const sanity = await HUB("/api/v1/team/actions", null, sess(IDS.manager));
assert(sanity.s === 200, "A manager's session opens Coast Group's ordinary screens (" + sanity.s + ")");
for (const [role, uid] of Object.entries(IDS)) {
  const a = await HUB("/api/v1/team/portfolio", null, sess(uid)), b = await HUB("/api/v1/team/portfolio/size", { id: id.a2, staff: 50 }, sess(uid));
  assert(a.s === 403 && !JSON.stringify(a.j || {}).includes("5000") && b.s === 403, "A " + role + " can't see the portfolio or change a size");
}
x = await HUB("/api/v1/team/portfolio");
assert((x.j.rows || []).find((r) => r.business === NAMES.a2)?.size?.staff === 2, "...and no size was changed by them");
assert(siteHits.every((h) => h === "GET /api/v1/fleet/status"), "The portfolio still only reads each business's status totals");
for (const s of ["a1", "a2", "a3", "a4"]) assert(!JSON.stringify(x.j).includes(ENV[s].FLEET_TOKEN), "No site's key shows in the portfolio (" + NAMES[s] + ")");

// 8. A normal Multi-location Command has no portfolio to size
const a1 = go("a1");
assert((await a1("/api/v1/team/portfolio/size", { id: "x", staff: 3 })).s === 403, "A normal Multi-location Command has no portfolio sizes to set");
if (bad) { console.error(bad + " check(s) failed"); process.exit(1); }
console.log("v395 portfolio like-for-like comparison (SHOULD 70b1): all " + n + " checks passed");
