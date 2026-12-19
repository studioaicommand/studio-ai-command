// v396 (SHOULD 70b2) Like-for-like comparison, the app side. On a portfolio Command the home shows the comparison from
// GET /portfolio (v395): per industry, ranked by value per staff member or per $1,000 of revenue, with a size box
// (staff, monthly revenue) on each business that saves through POST /portfolio/size. Academy portfolio ("Coast Group")
// + 4 Test Academy sites (3 physios of very different size, 1 salon) connected by location code, all real client
// builds; everything is mocked. The screens are the real shipped app code from /app/app.js.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DAY = 864e5, NOW = Date.now(), iso = (d) => new Date(NOW - d * DAY).toISOString();
const SITES = ["hub", "a1", "a2", "a3", "a4"];
const DBS = { "sb-studio.test": { team_settings: [] } }; for (const s of SITES) DBS["sb-" + s + ".test"] = { team_settings: [] };
let seq = 0;
const VALUE = { a1: { total: 20000, bookings: 40 }, a2: { total: 5000, bookings: 12 }, a3: { total: 6000, bookings: 15 }, a4: { total: 3000, bookings: 30 } };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "gte") return val >= m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val); });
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
  if (W_[sh]) {
    const res = await W_[sh].fetch(new Request(u, init), ENV[sh], ctx);
    if (sh === "hub" || sh === "studio" || !/\/api\/v1\/fleet\/status$/.test(u) || !res.ok) return res;
    const j = await res.json();
    return Response.json({ ...j, value: { ...(j.value || {}), month: "December 2026", total: VALUE[sh].total, bookings: VALUE[sh].bookings, hours: 10 } });
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const NAMES = { hub: "Coast Group", a1: "Test Academy Noosa", a2: "Test Academy Byron", a3: "Test <i>Academy</i> Ballina", a4: "Test Academy Lismore" };
const INDUSTRY = { hub: "Investment group", a1: "Physiotherapy", a2: "physiotherapy", a3: "Physiotherapy", a4: "Hair salon" };
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t" };
let k = 0;
for (const s of SITES) { W_[s] = (await import(WC + "?pca-" + s)).default; ENV[s] = { ...base, STUDIO_TEST_KEY: s + "-key", FLEET_TOKEN: String(++k).repeat(48).slice(0, 48), SEAL_KEY: String(k).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
W_.studio = (await import(W + "?pca-studio")).default; ENV.studio = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "f".repeat(64), SUPABASE_URL: "https://sb-studio.test", PUBLIC_ORIGIN: "https://studio.test" };
const go = (s) => async (path, b) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[s].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const HUB = go("hub");
const put = (s, key, value) => { const t = DBS["sb-" + s + ".test"].team_settings; const i = t.findIndex((r) => r.key === key); if (i >= 0) t[i] = { key, value }; else t.push({ key, value }); };
for (const s of SITES) await go(s)("/api/v1/team/instance", { business_name: NAMES[s], owner_name: "Tess Tester", industry: INDUSTRY[s], template: "courses_coaching", apply_template: true, modules: {} });
for (const s of SITES) await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, "multi");
// Studio sets Coast Group up as a portfolio Command
const S = go("studio");
const sfc = "SFC1." + Buffer.from(JSON.stringify({ h: "https://hub.test", t: ENV.hub.FLEET_TOKEN, b: "Coast Group" })).toString("base64url");
assert((await S("/api/v1/team/fleet/add", { code: sfc })).j.ok, "Studio connects Coast Group's Command");
const fid = ((await S("/api/v1/team/fleet")).j.items || [])[0]?.id;
assert((await S("/api/v1/team/fleet/" + fid + "/plan", { tier: "multi", addons: [], portfolio: true })).j.portfolio === true, "Studio sets Coast Group to Multi-location in portfolio mode");
put("a1", "leak_scan_last", { at: iso(2), metrics: { median_reply_minutes: 7.4 }, findings: [] });
put("a1", "review_desk", { asked: {}, seen: {}, rating: 4.8, count: 120 });
put("a1", "missed_calls_log", { since: iso(40), calls: { m1: iso(1), m2: iso(3) } });
for (const s of ["a1", "a2", "a3", "a4"]) { const c = (await go(s)("/api/v1/team/locations/code")).j.code; assert((await HUB("/api/v1/team/locations/add", { code: c })).j.ok, "Coast Group connects " + NAMES[s]); }

// the real shipped app code
const js = await (await W_.hub.fetch(new Request("https://hub.test/app/app.js"), ENV.hub, ctx)).text();
const a = js.indexOf("// v394 portfolio start"), b = js.indexOf("// v394 portfolio end");
assert(a > 0 && b > a, "The client's app ships the portfolio screens");
if (!(a > 0 && b > a)) { console.log(n + " passed, " + (bad + 1) + " failed"); process.exit(1); }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const P = new Function(js.slice(a, b) + "\nreturn { pfoHtml, pfoCmpHtml: typeof pfoCmpHtml === 'function' ? pfoCmpHtml : null, pfoSizeBody: typeof pfoSizeBody === 'function' ? pfoSizeBody : null };")();
const cmp = (d) => { const h = P.pfoHtml(d, esc), i = h.indexOf("LIKE FOR LIKE"); return { h, c: i >= 0 ? h.slice(i) : "" }; };
const order = (html, group) => { const g = html.split('data-pfo-group="').find((x) => x.startsWith(group + '"')) || ""; return [...g.matchAll(/data-pfo-rank="(\d+)"><td[^>]*><b>\d+\. ([^<]*(?:&#60;[^&]*)*[^<]*)</g)].map((m) => m[2]); };
const pageOf = async () => (await HUB("/api/v1/team/portfolio")).j;

// 1. Before any size: the comparison is on the home, nobody is ranked, and each business has a size box
let d = await pageOf();
let { h, c } = cmp(d);
assert(P.pfoCmpHtml && /Compared by size, within each industry/.test(c), "The portfolio home shows the like-for-like comparison");
assert(/data-pfo-group="Hair salon"/.test(c) && /data-pfo-group="Physiotherapy"/.test(c) && (c.match(/data-pfo-group="/g) || []).length === 2, "Grouped by industry (physiotherapy written two ways is one group)");
assert(!/data-pfo-rank="/.test(c) && (c.match(/data-pfo-unranked/g) || []).length === 4 && /Enter its number of staff to compare it/.test(c), "With no sizes, nobody is ranked and each business says what to enter");
assert(/Physiotherapy comparison yet\. Enter the number of staff to compare fairly\./.test(c) && /Hair salon comparison yet/.test(c), "The server's notes on what's missing are shown");
assert((c.match(/data-pfo-size="/g) || []).length === 4 && (c.match(/data-pfo-save="/g) || []).length === 4 && (c.match(/data-pfo-staff/g) || []).length === 4 && (c.match(/data-pfo-rev/g) || []).length === 4, "Every business has a size box: staff and monthly revenue, with a Save button");
assert(/<details style="margin-top:12px" open>/.test(c), "...open while nothing can be ranked yet");
assert(!c.includes("<i>Academy</i>") && c.includes("Test &#60;i&#62;Academy&#60;/i&#62; Ballina"), "Business names are escaped in the comparison and size boxes");
assert(!c.includes("Coast Group"), "The portfolio's own Command isn't in the comparison");
assert(h.indexOf("LIKE FOR LIKE") > h.indexOf("</table>") && h.indexOf("LIKE FOR LIKE") < h.indexOf("Connect another business"), "It sits under the list of businesses, above Connect another business");

// 2. The size box saves through the server, as the owner types it
const idOf = Object.fromEntries((d.rows || []).map((r) => [Object.keys(NAMES).find((s) => NAMES[s] === r.business), r.id]));
const save = async (s, staff, rev) => { const body = P.pfoSizeBody ? P.pfoSizeBody(idOf[s], staff, rev) : {}; return HUB("/api/v1/team/portfolio/size", body); };
for (const [s, staff, rev] of [["a1", "20", ""], ["a2", " 2 ", ""], ["a3", "5", ""], ["a4", "", "$30,000"]]) { const r = await save(s, staff, rev); assert(r.s === 200 && r.j.ok, "Saving " + NAMES[s] + "'s size from the box works (" + JSON.stringify([staff, rev]) + ")"); }
assert(JSON.stringify(P.pfoSizeBody && P.pfoSizeBody("x", " 7 ", "$1,250 ")) === JSON.stringify({ id: "x", staff: "7", revenue: "1250" }), "The box sends what was typed, spaces, $ and commas taken off");
let r0 = await save("a2", "0", "");
assert(r0.s === 400 && /whole number/.test(r0.j.error || ""), "A wrong size is refused by the server, with the reason the app shows");
assert(js.includes("team('/portfolio/size', { method: 'POST', body: pfoSizeBody(b.dataset.pfoSave, $('[data-pfo-staff]', row).value, $('[data-pfo-rev]', row).value) })") && js.includes("$$('[data-pfo-save]', box).forEach("), "Each Save button sends its own business's two boxes and redraws the portfolio");

// 3. Ranked fairly on the screen
d = await pageOf(); ({ h, c } = cmp(d));
assert(order(c, "Physiotherapy").join("|") === ["Test Academy Byron", "Test &#60;i&#62;Academy&#60;/i&#62; Ballina", "Test Academy Noosa"].join("|"), "Physiotherapy is ranked per staff member: Byron, Ballina, then Noosa, though Noosa earns the most (" + order(c, "Physiotherapy").join(", ") + ")");
const phys = c.split('data-pfo-group="').find((x) => x.startsWith("Physiotherapy")) || "", salon = c.split('data-pfo-group="').find((x) => x.startsWith("Hair salon")) || "";
assert(/per staff member/.test(phys) && /per \$1,000 of revenue/.test(salon), "Each industry says what it's compared by");
const rowOf = (g, name) => (g.split("<tr").find((x) => x.includes(name)) || "");
const noosa = rowOf(phys, "Test Academy Noosa"), byron = rowOf(phys, "Test Academy Byron");
assert(/>\$1,000</.test(noosa) && />2</.test(noosa) && />7 min</.test(noosa) && /4\.8★ \(120\)/.test(noosa) && /20 staff/.test(noosa), "Noosa's row: $1,000 of value and 2 bookings a staff member, first reply 7 min, 4.8★ from 120 reviews, 20 staff");
assert(/>\$2,500</.test(byron) && /<td>–<\/td>/.test(byron), "Byron's row: $2,500 a staff member, and what isn't known shows as a dash (not 0)");
assert(/>\$100</.test(rowOf(salon, "Lismore")) && /\$30,000 revenue a month/.test(rowOf(salon, "Lismore")), "The salon: $100 of value per $1,000 of revenue, its $30,000 a month shown");
assert(/value="20"/.test(c) && /value="30000"/.test(c) && !/<details style="margin-top:12px" open>/.test(c), "The size boxes show the saved sizes and stay closed once businesses are ranked");

// 4. Clearing a box takes the business out of the ranking
assert((await save("a1", "", "")).j.size === null, "Emptying both boxes clears a size");
d = await pageOf(); ({ c } = cmp(d));
assert(order(c, "Physiotherapy").length === 2 && /Test Academy Noosa<\/b>: Enter its number of staff/.test(c), "...and that business leaves the ranking and says what to enter");

// 5. Nothing connected: no comparison
assert(P.pfoCmpHtml && P.pfoCmpHtml({ ok: true, empty: true, rows: [], compare: { groups: [], notes: [] } }, esc) === "" && !/LIKE FOR LIKE/.test(P.pfoHtml({ ok: true, empty: true, rows: [] }, esc)), "With nothing connected there's no comparison, only how to connect");
assert(P.pfoCmpHtml && !/data-pfo-rank/.test(P.pfoCmpHtml({ rows: [{ id: "x", business: "Old Co", online: true }] }, esc)) && /data-pfo-size="x"/.test(P.pfoCmpHtml({ rows: [{ id: "x", business: "Old Co", online: true }] }, esc)), "A portfolio answer without comparison numbers still shows the size boxes and breaks nothing");
if (bad) { console.error(bad + " check(s) failed"); process.exit(1); }
console.log("v396 portfolio comparison screen (SHOULD 70b2): all " + n + " checks passed");
