// v393 (SHOULD 70a) Portfolio mode: a Multi-location client Command with no business of its own that oversees the
// businesses connected to it. Studio sets it in Clients › Client Commands › Plan and add-ons (only with Multi-location);
// the client can't set it; its home is the portfolio view (every connected business, none of its own); its own phone
// receptionist and inbox sweep are off. Academy portfolio ("Coast Group") + 3 Test Academy sites connected by location
// code, all real client builds; Studio's own Command from the Studio build. Everything is mocked.
import { setPlan } from "./lib/plan.mjs";
import { readFileSync } from "node:fs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const SITES = ["hub", "a1", "a2", "a3"];
const DBS = { "sb-studio.test": { team_settings: [] } }; for (const s of SITES) DBS["sb-" + s + ".test"] = { team_settings: [] };
const tg = []; let seq = 0; const siteHits = [];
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
  if (u.includes("api.telegram.org")) { tg.push((body && body.text) || ""); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const NAMES = { hub: "Coast Group", a1: "Test Academy Noosa", a2: "Test Academy Byron", a3: "Test Academy Ballina" };
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t" };
let k = 0;
for (const s of SITES) { W_[s] = (await import(WC + "?pf-" + s)).default; ENV[s] = { ...base, STUDIO_TEST_KEY: s + "-key", FLEET_TOKEN: String(++k).repeat(48).slice(0, 48), SEAL_KEY: String(k).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
W_.studio = (await import(W + "?pf-studio")).default; ENV.studio = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "f".repeat(64), SUPABASE_URL: "https://sb-studio.test", PUBLIC_ORIGIN: "https://studio.test" };
const go = (s) => async (path, b, key) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + (key || ENV[s].STUDIO_TEST_KEY), "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const HUB = go("hub"), S = go("studio");
for (const s of SITES) await go(s)("/api/v1/team/instance", { business_name: NAMES[s], owner_name: "Tess Tester", template: "courses_coaching", apply_template: true, modules: {} });
for (const s of SITES) await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, "multi");

// 1. Studio connects Coast Group and sets it to Multi-location in portfolio mode (Clients › Client Commands › Plan and add-ons)
const sfc = "SFC1." + Buffer.from(JSON.stringify({ h: "https://hub.test", t: ENV.hub.FLEET_TOKEN, b: "Coast Group" })).toString("base64url");
let x = await S("/api/v1/team/fleet/add", { code: sfc });
assert(x.j.ok, "Studio connects Coast Group's Command");
const fid = ((await S("/api/v1/team/fleet")).j.items || [])[0]?.id;
x = await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [], portfolio: true });
assert(x.s === 200 && x.j.ok && x.j.portfolio === true, "Studio sets Coast Group to Multi-location in portfolio mode");
x = await HUB("/api/v1/team/instance");
assert(x.j.plan && x.j.plan.plan === "multi" && x.j.plan.portfolio === true, "Coast Group's own Command knows it is a portfolio Command");
x = await S("/api/v1/team/fleet");
assert((x.j.items || [])[0]?.portfolio === true && (x.j.items || [])[0]?.tier === "multi", "Studio's Client Commands list shows Coast Group as Multi-location · Portfolio");

// 2. Only with Multi-location, only yes or no, and only Studio can set it
x = await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "growth", addons: [], portfolio: true });
assert(x.s === 400 && /only for a Multi-location/.test(x.j.error || ""), "Portfolio mode with Growth is refused");
x = await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [], portfolio: "yes" });
assert(x.s === 400, "Portfolio mode that isn't yes or no is refused");
x = await HUB("/api/v1/team/instance");
assert(x.j.plan.portfolio === true && x.j.plan.plan === "multi", "...and the refused changes left Coast Group as it was");
const fp = await W_.hub.fetch(new Request("https://hub.test/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer hub-key", "Content-Type": "application/json" }, body: JSON.stringify({ tier: "core", portfolio: false }) }), ENV.hub, ctx);
assert(fp.status >= 400 && (await HUB("/api/v1/team/instance")).j.plan.portfolio === true, "Coast Group's owner can't change the plan or portfolio mode themselves");
x = await W_.hub.fetch(new Request("https://hub.test/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer " + ENV.hub.FLEET_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ tier: "core", portfolio: true }) }), ENV.hub, ctx);
assert(x.status === 400 && (await HUB("/api/v1/team/instance")).j.plan.plan === "multi", "Even Studio's own link can't put a Core Command in portfolio mode");

// 3. The owner connects the 3 Test Academy sites with their location codes
for (const s of ["a1", "a2", "a3"]) { const c = (await go(s)("/api/v1/team/locations/code")).j.code; x = await HUB("/api/v1/team/locations/add", { code: c }); assert(x.j.ok && x.j.business === NAMES[s], "Coast Group connects " + NAMES[s]); }

// 4. Its home is the portfolio view: every connected business, none of its own
x = await HUB("/api/v1/team/portfolio");
const rows = x.j.rows || [];
assert(x.s === 200 && x.j.ok && x.j.portfolio === true, "GET /portfolio answers on a portfolio Command");
assert(rows.length === 3 && rows.every((r) => !r.self) && ["a1", "a2", "a3"].every((s) => rows.some((r) => r.business === NAMES[s] && r.online)), "The portfolio shows the 3 businesses, all live");
assert(!rows.some((r) => r.business === "Coast Group") && x.j.totals && x.j.totals.sites === 3 && x.j.totals.online === 3, "Coast Group itself is not counted as a business (3 sites, not 4)");
x = await HUB("/api/v1/team/locations");
assert(x.j.ok && (x.j.rows || []).length === 3 && !(x.j.rows || []).some((r) => r.self), "All locations on a portfolio Command leaves out its own row too");
assert(siteHits.every((h) => h === "GET /api/v1/fleet/status"), "The portfolio only ever reads each business's status totals (never customers or messages)");
for (const s of ["a1", "a2", "a3"]) assert(!JSON.stringify(x.j).includes(ENV[s].FLEET_TOKEN), "No site's key shows in the portfolio (" + NAMES[s] + ")");

// 5. Its own phone receptionist and inbox sweep are off
for (const p of ["/api/v1/team/phone/calls", "/api/v1/team/phone/script", "/api/v1/team/inbox-sweep"]) { x = await HUB(p); assert(x.s === 403 && x.j.portfolio === true && /portfolio Command/.test(x.j.error || ""), "Portfolio Command: " + p + " is off (its businesses run their own)"); }

// 6. A business that isn't a portfolio keeps its phone and gets no portfolio view
x = await go("a1")("/api/v1/team/portfolio");
assert(x.s === 403 && x.j.ok === false, "A normal Multi-location Command has no portfolio view");
x = await go("a1")("/api/v1/team/phone/calls");
assert(!x.j.portfolio && x.s !== 403, "A normal Multi-location Command keeps its phone screen");
x = await go("a1")("/api/v1/team/locations");
assert((x.j.rows || []).length === 0 || (x.j.rows || []).some((r) => r.self), "A normal Command's All locations still counts itself");

// 7. Moving off Multi-location turns portfolio mode off; sending the plan again without it keeps what's set
x = await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "growth", addons: [] });
assert(x.j.ok && x.j.portfolio === false && (await HUB("/api/v1/team/instance")).j.plan.portfolio === false, "Moving Coast Group to Growth turns portfolio mode off");
x = await HUB("/api/v1/team/portfolio");
assert(x.s === 403, "...and the portfolio view goes with it");
x = await HUB("/api/v1/team/phone/calls");
assert(!x.j.portfolio, "...and its phone screen is no longer refused for being a portfolio");
x = await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [] });
assert(x.j.portfolio === false, "Back to Multi-location without asking for portfolio: it stays off");
await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [], portfolio: true });
x = await W_.hub.fetch(new Request("https://hub.test/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer " + ENV.hub.FLEET_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ tier: "multi", addons: ["phone"] }) }), ENV.hub, ctx);
assert((await x.json()).portfolio === true && (await HUB("/api/v1/team/instance")).j.plan.portfolio === true, "A plan change that doesn't mention portfolio keeps it on");

// 8. Studio's own Command is never a portfolio, even with the flag saved
DBS["sb-studio.test"].team_settings.push({ key: "plan_tier", value: { tier: "multi", portfolio: true } });
x = await S("/api/v1/team/portfolio");
assert(x.s === 403, "Studio's own Command has no portfolio view");
x = await S("/api/v1/team/instance");
assert(!(x.j.plan && x.j.plan.portfolio), "Studio's own Command never reads as a portfolio");

// 9. Wired into the console: the Plan and add-ons window has the portfolio choice and the card says Portfolio
const src = readFileSync(W, "utf8");
assert(src.includes("data-fl-portfolio=") && src.includes("portfolio: v.tier === 'multi' && v.portfolio === 'yes'") && src.includes("' · Portfolio'"), "Clients › Client Commands › Plan and add-ons offers portfolio mode and the card shows it");
assert(!tg.some((t) => /Coast Group/.test(t) && /Ty/.test(t)), "No message names Ty on the client side");
console.log(n + " passed, " + bad + " failed");
if (bad) process.exit(1);
