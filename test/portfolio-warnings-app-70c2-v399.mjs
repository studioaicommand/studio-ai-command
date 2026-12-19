// v399 (SHOULD 70c2) Portfolio early warnings, the app side. The portfolio home shows the warnings from GET /portfolio
// (v397) above the list of businesses: each business slipping two weeks running, what slipped, the three weeks' numbers
// and since when; nothing when nobody is slipping; a calm line when the warnings can't be read (never "running well").
// Academy portfolio ("Coast Group") + 4 Test Academy sites, all real client builds, everything mocked; the warnings come
// from the real hourly run over three weeks; the screens are the real shipped app code from /app/app.js. Failed on v398.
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
let seq = 0, failWeeksSave = false, failUsage = false, failWeeksRead = false; const rawStatus = {}, tg = [];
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
    if (failWeeksRead && host === "sb-hub.test" && path === "team_settings" && m === "GET" && qq.includes("portfolio_weeks")) return new Response("down", { status: 503 });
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

// the real shipped app code
const js = await (await W_.hub.fetch(new Request("https://hub.test/app/app.js"), ENV.hub, ctx)).text();
const a = js.indexOf("// v394 portfolio start"), b = js.indexOf("// v394 portfolio end");
assert(a > 0 && b > a, "The client's app ships the portfolio screens");
if (!(a > 0 && b > a)) { console.log(n + " passed, " + (bad + 1) + " failed"); process.exit(1); }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const P = new Function(js.slice(a, b) + "\nreturn { pfoHtml };")();
const home = async () => { const d = await portfolio(); return { d, h: P.pfoHtml(d, esc) }; };
const block = (h) => { const i = h.indexOf("data-pfo-warnings"); return i < 0 ? "" : h.slice(i, h.indexOf("</ul></div>", i)); };

// 1. Week 1 and 2: nobody has slipped two weeks running, so no warnings block
wi = 0; await hourly();
off += 7 * DAY; wi = 1; await hourly();
let { d, h } = await home();
assert(Array.isArray(d.warnings) && d.warnings.length === 0, "After one worse week the portfolio lists no warnings");
assert(!/data-pfo-warnings/.test(h) && !/Early warnings/.test(h), "...and the portfolio home shows no early warnings");

// 2. Week 3: the warnings show on the home, above the businesses
off += 7 * DAY; wi = 2; await hourly();
({ d, h } = await home());
assert(d.warnings.length === 4, "Four slips this week (" + keys(d) + ")");
const w = block(h);
assert(w && /Early warnings/.test(w), "The portfolio home shows the early warnings");
assert(h.indexOf("data-pfo-warnings") < h.indexOf("<table") && h.indexOf("data-pfo-warnings") > h.indexOf("PORTFOLIO"), "...under the portfolio's totals and above the list of businesses");
assert((w.match(/data-pfo-warn="/g) || []).length === 4, "One line for each warning (" + (w.match(/data-pfo-warn="/g) || []).length + ")");
const line = (metric, who) => (w.split("<li").find((x) => x.includes('data-pfo-warn="' + metric + '"') && x.includes(who)) || "");
const nb = line("bookings", "Noosa"), nc = line("ai_cost", "Noosa"), br = line("reply_minutes", "Ballina"), bg = line("rating", "Ballina");
assert(/<b>Test Academy Noosa<\/b>: Bookings fell/.test(nb) && /10 a week → 7 a week → 4 a week/.test(nb), "Noosa: bookings fell, with the three weeks' numbers (" + nb.replace(/<[^>]+>/g, "") + ")");
assert(/AI cost went up/.test(nc) && /\$3\.00 a week → \$5\.00 a week → \$8\.00 a week/.test(nc), "Noosa: AI cost went up, $3.00 → $5.00 → $8.00 a week");
assert(/First reply got slower/.test(br) && /5 min → 8 min → 12 min/.test(br), "Ballina: first reply got slower, 5 → 8 → 12 min");
assert(/Google rating dropped/.test(bg) && /4\.9★ → 4\.8★ → 4\.6★/.test(bg), "Ballina: Google rating dropped, 4.9★ → 4.8★ → 4.6★");
const sinceDay = new Date(d.warnings[0].since).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
assert(/Since \d{1,2} [A-Z][a-z]{2}/.test(nb) && nb.includes("Since " + sinceDay), "Each says since when (" + sinceDay + ")");
assert(w.includes("Ballina &#38; Lennox") && !w.includes("Ballina & Lennox"), "Business names are escaped");
assert(!/Byron|Lismore/.test(w), "Steady Byron and Lismore (a week not answering) aren't on it");
assert(!/Every business is running well/.test(h), "With businesses slipping, the home no longer says every business is running well");

// 3. The warnings can't be read: a calm line, never "running well" and never a stale list
failWeeksRead = true; ({ d, h } = await home()); failWeeksRead = false;
assert(d.warnings_unread === true, "When the warnings can't be read the server says so");
assert(/data-pfo-warn-unread/.test(h) && /Couldn’t check the early warnings just now/.test(h) && !/data-pfo-warnings/.test(h), "...and the home says it couldn't check them");

// 4. Recovered: the issues close and the block goes
off += 7 * DAY; wi = 3; await hourly();
({ d, h } = await home());
assert(!/Ballina/.test(block(h)) && /Noosa/.test(block(h)), "When Ballina recovers its lines leave the home; Noosa's still-falling bookings stay (" + keys(d) + ")");

// 5. Old or odd answers break nothing
assert(!/data-pfo-warn/.test(P.pfoHtml({ ok: true, rows: [{ id: "x", business: "Old Co", online: true }], totals: { sites: 1 } }, esc)), "A portfolio answer without warnings (an older server) shows no warnings block");
assert(!/data-pfo-warn=/.test(P.pfoHtml({ ok: true, rows: [{ id: "x", business: "Old Co", online: true }], totals: { sites: 1 }, warnings: [{ id: "x", business: "Old Co", metric: "mystery", values: [1, 2, 3] }, null] }, esc)), "A warning of a kind the app doesn't know is left out");
const odd = P.pfoHtml({ ok: true, rows: [{ id: "x", business: "Old Co", online: true }], totals: { sites: 1 }, warnings: [{ id: "x", business: "<b>Old</b> Co", metric: "bookings", values: [3], since: "not a date" }] }, esc);
assert(/Bookings fell/.test(odd) && !/→/.test(odd) && !/Since/.test(odd) && !odd.includes("<b>Old</b>"), "A warning without its three numbers or date still reads, with nothing made up");
const calm = { ok: true, rows: [{ id: "x", business: "Old Co", online: true }], totals: { sites: 1 }, notes: [] };
assert(/Every business is running well/.test(P.pfoHtml({ ...calm, warnings: [] }, esc)) && !/Every business is running well/.test(P.pfoHtml({ ...calm, warnings: [{ id: "x", business: "Old Co", metric: "rating", values: [4.9, 4.8, 4.6] }] }, esc)), "With no other notes, \"running well\" shows only while nobody is slipping");
assert(!/data-pfo-warn/.test(P.pfoHtml({ ok: true, empty: true, rows: [] }, esc)), "With nothing connected there are no warnings, only how to connect");
if (bad) { console.error(bad + " check(s) failed"); process.exit(1); }
console.log("v399 portfolio early warnings screen (SHOULD 70c2): all " + n + " checks passed");
