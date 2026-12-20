// v403 (SHOULD 70e2) Data separation across all sites. Coast Group (a portfolio Command) + 3 Test Academy sites
// connected by location code, all real client builds, Studio's own Command from the Studio build, everything mocked.
// (1) The portfolio owner sees totals only, never customers or messages: a location code's key reads a status with
// just the numbers and yes/no ticks (no error text, which can quote a customer; no trial link, support or upgrade
// state), and nothing else on that site; Studio's own FLEET_TOKEN still gets the whole status for its fix promise.
// (2) Each business's manager signs in to only their own business's Command: a manager's sign-in opens that one
// business and no other, nor the portfolio; the portfolio owner's sign-in opens no business.
import { setPlan } from "./lib/plan.mjs";
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const SITES = ["hub", "a1", "a2", "a3"];
const DBS = { "sb-studio.test": { team_settings: [] } }; for (const s of SITES) DBS["sb-" + s + ".test"] = { team_settings: [] };
let seq = 0; const siteHits = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const W_ = {}, ENV = {}; const ctx = { waitUntil() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  const sh = host && host.replace(/\.test$/, "");
  if (W_[sh]) { if (sh !== "hub" && sh !== "studio") siteHits.push(m + " " + u.replace(/^https:\/\/[^/]+/, "")); return W_[sh].fetch(new Request(u, init), ENV[sh], ctx); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const NAMES = { hub: "Coast Group", a1: "Test Academy Noosa", a2: "Test Academy Byron", a3: "Test Academy Ballina" };
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t" };
let k = 0;
for (const s of SITES) { W_[s] = (await import(WC + "?sep-" + s)).default; ENV[s] = { ...base, STUDIO_TEST_KEY: s + "-key", FLEET_TOKEN: String(++k).repeat(48).slice(0, 48), SEAL_KEY: String(k).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
W_.studio = (await import(W + "?sep-studio")).default; ENV.studio = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "f".repeat(64), SUPABASE_URL: "https://sb-studio.test", PUBLIC_ORIGIN: "https://studio.test" };
const go = (s) => async (path, b, auth) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: auth || "Bearer " + ENV[s].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const HUB = go("hub"), S = go("studio");
const put = (s, key, value) => { const t = DBS["sb-" + s + ".test"].team_settings; const i = t.findIndex((r) => r.key === key); if (i >= 0) t[i] = { key, value }; else t.push({ key, value }); };
for (const s of SITES) await go(s)("/api/v1/team/instance", { business_name: NAMES[s], owner_name: "Tess Tester", industry: "Dance school", template: "courses_coaching", apply_template: true, modules: {} });
for (const s of SITES) await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, "multi");
const sfc = "SFC1." + Buffer.from(JSON.stringify({ h: "https://hub.test", t: ENV.hub.FLEET_TOKEN, b: "Coast Group" })).toString("base64url");
assert((await S("/api/v1/team/fleet/add", { code: sfc })).j.ok, "Studio connects Coast Group's Command");
const fid = ((await S("/api/v1/team/fleet")).j.items || [])[0]?.id;
assert((await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [], portfolio: true })).j.portfolio === true, "Studio sets Coast Group to Multi-location in portfolio mode");

// Each business has its own manager, customers and messages; Noosa's last errors quote a customer
const IDS = { a1: "a1a1a1a1a1a1a1a1", a2: "a2a2a2a2a2a2a2a2", a3: "a3a3a3a3a3a3a3a3", hub: "b0b0b0b0b0b0b0b0" };
for (const s of SITES) put(s, "members", { users: [{ id: IDS[s], name: NAMES[s] + " manager", role: "manager", gen: 1, creds: [] }], invites: [], used: [] });
const exp = Date.now() + 36e5;
const sess = (s, uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", ENV[s].STUDIO_TEST_KEY + "|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);
const SECRET = ["Jane Citizen", "jane.citizen@mail.test", "0412 555 019", "my studio is flooded", "Ballet for Mia"];
for (const s of ["a1", "a2", "a3"]) {
  const DB = DBS["sb-" + s + ".test"];
  (DB.team_actions = DB.team_actions || []).push({ id: "act-" + s, department: "chief_of_staff", type: "ghl_reply", title: "Reply to Jane Citizen", reason: "Jane Citizen wrote: my studio is flooded, can we move Ballet for Mia?", params: { to: "jane.citizen@mail.test", phone: "0412 555 019", body: "So sorry Jane Citizen, Ballet for Mia moves to Thursday." }, status: "pending", created_at: new Date().toISOString() });
}
put("a1", "api_errors", { recent: [{ at: new Date().toISOString(), path: "/api/v1/team/inbox", error: "GHL 422 for jane.citizen@mail.test (Jane Citizen, 0412 555 019): my studio is flooded" }] });
put("a1", "cron_health", { at: new Date().toISOString(), streaks: { "Inbox sweep": 4 }, steps: { "Inbox sweep": { s: "fail", ms: 10, err: "couldn't draft for Jane Citizen jane.citizen@mail.test: my studio is flooded" } } });
put("a1", "support", { status: "requested", requested_at: new Date().toISOString() });
put("a1", "review_desk", { asked: { c1: { name: "Jane Citizen" } }, seen: {}, rating: 4.7, count: 88 });

// The owner connects the 3 sites with their location codes
const codes = {};
for (const s of ["a1", "a2", "a3"]) { codes[s] = (await go(s)("/api/v1/team/locations/code")).j.code; assert((await HUB("/api/v1/team/locations/add", { code: codes[s] })).j.ok, "Coast Group connects " + NAMES[s]); }
const keyOf = (c) => JSON.parse(Buffer.from(c.replace(/^SFL1\./, ""), "base64url").toString()).k;
const has = (x) => { const t = JSON.stringify(x || {}); return SECRET.filter((w) => t.includes(w)); };

// 1. The portfolio owner holds each site's location key: that key reads totals only
const LK = keyOf(codes.a1);
let r = await go("a1")("/api/v1/fleet/status", null, "Bearer " + LK);
assert(r.s === 200 && r.j.ok && r.j.business === NAMES.a1, "Noosa's location key still reads Noosa's status");
assert(r.j.approvals_waiting === 1 && r.j.value && typeof r.j.value.total === "number" && r.j.compare && r.j.compare.rating === 4.7 && r.j.compare.reviews === 88, "...with its totals (1 waiting, value, Google rating 4.7 from 88 reviews)");
assert(r.j.health && (r.j.health.failing || []).includes("Inbox sweep") && r.j.setup && r.j.setup.channels && typeof r.j.setup.channels.inbox === "boolean", "...and which background job isn't running and the yes/no channel ticks");
assert(!has(r.j).length, "...but no customer's name, email, phone or words (found: " + has(r.j).join(", ") + ")");
assert(!r.j.health.failing_detail && !r.j.health.last_api_error, "No error text reaches the location key (it can quote a customer)");
for (const f of ["support", "trial", "upgrade_asks", "people", "passkeys", "custom_domain", "fair_use_aud", "template", "product", "version"]) assert(!(f in r.j), "The location key's status leaves out " + f);
assert(!JSON.stringify(r.j).includes(ENV.a1.FLEET_TOKEN), "...and never shows Studio's FLEET_TOKEN");
// Studio's own link still gets the whole status for its 24-hour fix promise
const full = await go("a1")("/api/v1/fleet/status", null, "Bearer " + ENV.a1.FLEET_TOKEN);
assert(full.s === 200 && (full.j.health.failing_detail || []).some((x) => /Inbox sweep/.test(x)) && full.j.support && full.j.support.status === "requested", "Studio's FLEET_TOKEN still gets the job's error and the support state, as before");
// Nothing else on the site opens with the location key
for (const [m, p] of [["POST", "/api/v1/fleet/trial"], ["POST", "/api/v1/fleet/billing"], ["POST", "/api/v1/fleet/plan"], ["POST", "/api/v1/fleet/support"], ["GET", "/api/v1/fleet/support"], ["POST", "/api/v1/fleet/fair-use"]]) {
  const q = await W_.a1.fetch(new Request("https://a1.test" + p, { method: m, headers: { Authorization: "Bearer " + LK, "Content-Type": "application/json" }, body: m === "POST" ? "{}" : undefined }), ENV.a1, ctx);
  assert(q.status === 404, "The location key opens nothing else: " + m + " " + p);
}
for (const p of ["/api/v1/team/actions?status=pending", "/api/v1/team/instance", "/api/v1/team/reports", "/api/v1/team/audit"]) {
  const q = await go("a1")(p, null, "Bearer " + LK);
  assert(q.s === 401 || q.s === 403, "The location key is no sign-in to Noosa's Command: " + p + " (" + q.s + ")");
  assert(!has(q.j).length, "...and shows none of Noosa's customers there");
}

// 2. What the portfolio owner sees in their own Command: totals only, from all 3 sites
siteHits.length = 0;
const pf = await HUB("/api/v1/team/portfolio"), lo = await HUB("/api/v1/team/locations");
assert(pf.s === 200 && (pf.j.rows || []).length === 3 && (pf.j.rows || []).every((x) => x.online), "The portfolio shows the 3 businesses, all live");
assert(!has(pf.j).length && !has(lo.j).length, "The portfolio home and All locations hold no customer's name, email, phone or words");
assert(!JSON.stringify(pf.j).includes("Inbox sweep:") && !JSON.stringify(pf.j).includes("GHL 422"), "...and no error text from a business");
assert(siteHits.length > 0 && siteHits.every((h) => h === "GET /api/v1/fleet/status"), "The portfolio only ever reads each business's status");
const saved = DBS["sb-hub.test"].team_settings;
assert(!has(saved).length, "Coast Group's own database keeps none of the businesses' customers");

// 3. Each business's manager signs in to only their own business's Command
for (const s of ["a1", "a2", "a3"]) {
  const K = sess(s, IDS[s]);
  const own = await go(s)("/api/v1/team/actions?status=pending", null, K);
  assert(own.s === 200 && (own.j.actions || []).some((a) => a.id === "act-" + s), NAMES[s] + "'s manager signs in to " + NAMES[s] + "'s Command");
  const code = await go(s)("/api/v1/team/locations/code", null, K);
  assert(code.s === 403 && !code.j.code, "...but can't copy its location code (that's the owner's)");
  for (const o of SITES.filter((x) => x !== s)) {
    const q = await go(o)("/api/v1/team/actions?status=pending", null, K);
    assert(q.s === 401 && !(q.j.actions || []).length, NAMES[s] + "'s manager can't sign in to " + NAMES[o] + "'s Command");
    const st = await go(o)("/api/v1/fleet/status", null, K);
    assert((st.s === 401 || st.s === 404) && !st.j.business && !st.j.value, "...nor read " + NAMES[o] + "'s status with that sign-in");
  }
}
// the portfolio's own manager and the portfolio owner open no business
const HK = sess("hub", IDS.hub);
for (const s of ["a1", "a2", "a3"]) {
  for (const [who, K] of [["The portfolio's manager", HK], ["The portfolio owner", "Bearer " + ENV.hub.STUDIO_TEST_KEY]]) {
    const q = await go(s)("/api/v1/team/actions?status=pending", null, K);
    assert(q.s === 401 && !has(q.j).length, who + " can't sign in to " + NAMES[s] + "'s Command");
  }
}
// and one site's location key opens no other site
for (const s of ["a2", "a3"]) { const q = await go(s)("/api/v1/fleet/status", null, "Bearer " + LK); assert(q.s === 404, "Noosa's location key opens nothing on " + NAMES[s]); }

console.log("\n" + n + " passed, " + bad + " failed");
process.exit(bad ? 1 : 0);
