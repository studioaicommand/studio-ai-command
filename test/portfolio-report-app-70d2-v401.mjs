// v401 (SHOULD 70d2) Monthly portfolio report, the app side. The portfolio home shows the report (GET /portfolio/report,
// v400): who gets it, a box to change the list (POST /portfolio/report/recipients), and the latest reports, each linked
// to Reports with where its email stands: waiting for approval (with Approve and email / Skip right there, since a
// portfolio Command has no Approvals screen), emailed, couldn't be emailed, skipped, not emailed. A card that can't be
// read is said so, never shown as emailed; a report that can't be loaded gets a calm line. Academy portfolio ("Coast
// Group") + 3 Test Academy sites, all real client builds, everything mocked; the screens are the real shipped app code
// from /app/app.js. Failed on v400: no report section on the portfolio home and no email status from the server.
import { setPlan } from "./lib/plan.mjs";
const RD = Date; let off = RD.UTC(2026, 10, 28, 23, 0, 0) - RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } };
const H = 36e5, DAY = 864e5;
const at = (y, mo, d, h) => RD.UTC(y, mo - 1, d, h - 11, 0, 0); // Sydney wall clock (AEDT) to ms
const goTo = (t) => { off = t - RD.now(); };
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const SITES = ["hub", "a1", "a2", "a3"];
const DBS = {}; for (const s of SITES) DBS["sb-" + s + ".test"] = { team_settings: [] };
let seq = 0, failReportSave = false, failSend = null, failCardsRead = false, failReportRead = false; const tg = [], mails = [];
const offline = new Set();
// last month's numbers each business's own status gives (valueSummary's last_month) and its like-for-like numbers
let MONTH = {
  a1: { label: "November 2026", total: 4200, bookings: 21, hours: 14, roi: 3.1, reply: 6, missed: 2, rating: 4.8, reviews: 52 },
  a2: { label: "November 2026", total: 2500, bookings: 12, hours: 9.5, roi: 1.8, reply: 11, missed: 5, rating: 4.6, reviews: 18 },
  a3: { label: "November 2026", total: 900, bookings: 4, hours: 3, roi: null, reply: null, missed: null, rating: null, reviews: null }
};
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "gte") return val >= m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val); });
const W_ = {}, ENV = {}; const waits = [], ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
const hdr = (init, k) => { const h = init.headers || {}; if (typeof h.get === "function") return h.get(k) || ""; const f = Object.keys(h).find((x) => x.toLowerCase() === k.toLowerCase()); return f ? String(h[f]) : ""; };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (failCardsRead && host === "sb-hub.test" && path === "team_actions" && m === "GET") return new Response("down", { status: 503 });
    if (failReportRead && host === "sb-hub.test" && path === "team_settings" && m === "GET" && qq.includes("portfolio_report")) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (failReportSave && host === "sb-hub.test" && path === "team_settings" && m === "POST" && JSON.stringify(body || "").includes('"portfolio_report"')) return new Response("down", { status: 503 });
    if (m === "POST") {
      const conflict = (new URLSearchParams(qs).get("on_conflict")) || (path === "team_settings" ? "key" : "id"), ignore = /ignore-duplicates/.test(hdr(init, "Prefer"));
      const out = [];
      for (const r0 of [].concat(body)) { const r = { id: r0.id || "id" + (++seq), created_at: new Date().toISOString(), ...r0 }; const i = t.findIndex((x) => x[conflict] != null && x[conflict] === r[conflict]); if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; out.push(t[i]); } else { t.push(r); out.push(r); } }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (/leadconnectorhq\.com/.test(u)) {
    if (/\/contacts\/upsert/.test(u) && m === "POST") return Response.json({ contact: { id: "c-" + String(body?.email || "").replace(/[^a-z0-9]/gi, "") } });
    if (/\/conversations\/messages$/.test(u) && m === "POST") { if (failSend && String(body?.contactId).includes(failSend)) return new Response("down", { status: 500 }); mails.push(body); return Response.json({ messageId: "m" + mails.length }); }
    return Response.json({});
  }
  const sh = host && host.replace(/\.test$/, "");
  if (W_[sh]) {
    if (sh !== "hub" && /\/api\/v1\/fleet\/status$/.test(u) && offline.has(sh)) return new Response("upstream down", { status: 503 });
    const res = await W_[sh].fetch(new Request(u, init), ENV[sh], ctx);
    if (sh === "hub" || !/\/api\/v1\/fleet\/status$/.test(u) || !res.ok) return res;
    const j = await res.json(); const x = MONTH[sh];
    if (!x) return Response.json(j);
    return Response.json({ ...j, value: { ...(j.value || {}), last_month: { label: x.label, total: x.total, bookings: x.bookings, hours: x.hours, roi: x.roi, cost: 0 } }, compare: { ...(j.compare || {}), reply_minutes: x.reply, missed_calls: x.missed, rating: x.rating, reviews: x.reviews } });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(String(init.body || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const NAMES = { hub: "Coast Group", a1: "Test Academy Noosa", a2: "Test Academy Byron", a3: "Test Academy Lismore" };
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t" };
let k = 0;
for (const s of SITES) { W_[s] = (await import(WC + "?pra-" + s)).default; ENV[s] = { ...base, STUDIO_TEST_KEY: s + "-key", FLEET_TOKEN: String(++k).repeat(48).slice(0, 48), SEAL_KEY: String(k).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
Object.assign(ENV.hub, { GHL_TOKEN: "ghl-hub", GHL_LOCATION_ID: "loc-hub", ALERT_EMAIL: "tess@coastgroup.test" });
const go = (s) => async (path, b) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[s].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const HUB = go("hub");
const put = (s, key, value) => { const t = DBS["sb-" + s + ".test"].team_settings; const i = t.findIndex((r) => r.key === key); if (i >= 0) t[i] = { key, value }; else t.push({ key, value }); };
const get = (s, key) => (DBS["sb-" + s + ".test"].team_settings.find((r) => r.key === key) || {}).value;
const hourly = async (s = "hub") => { waits.length = 0; await W_[s].scheduled({ scheduledTime: Date.now(), cron: "15 * * * *" }, ENV[s], ctx); await Promise.all(waits); };
const step = async (s = "hub") => ((await go(s)("/api/v1/team/cron-health")).j || {}).steps?.["Portfolio report"] || null;
const reports = () => (DBS["sb-hub.test"].team_reports || []).filter((r) => r.subkind === "portfolio_report");
const cards = () => (DBS["sb-hub.test"].team_actions || []).filter((r) => r.type === "portfolio_report");
const tgReport = () => tg.filter((t) => /portfolio report/i.test(t));

for (const s of SITES) await go(s)("/api/v1/team/instance", { business_name: NAMES[s], owner_name: "Tess Tester", industry: s === "hub" ? "Investment group" : "Physiotherapy", template: "courses_coaching", apply_template: true, modules: {} });
for (const s of SITES) await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, "multi");
{ const pr = await W_.hub.fetch(new Request("https://hub.test/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer " + ENV.hub.FLEET_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ tier: "multi", addons: [], portfolio: true }) }), ENV.hub, ctx); assert((await pr.json()).portfolio === true, "Coast Group is a Multi-location Command in portfolio mode"); }
put("hub", "telegram", { chat_id: 555 });
for (const s of ["a1", "a2", "a3"]) { const c = (await go(s)("/api/v1/team/locations/code")).j.code; assert((await HUB("/api/v1/team/locations/add", { code: c })).j.ok, "Coast Group connects " + NAMES[s]); }

// the real shipped app code
const js = await (await W_.hub.fetch(new Request("https://hub.test/app/app.js"), ENV.hub, ctx)).text();
const a = js.indexOf("// v394 portfolio start"), b = js.indexOf("// v394 portfolio end");
assert(a > 0 && b > a, "The client's app ships the portfolio screens");
if (!(a > 0 && b > a)) { console.log(n + " passed, " + (bad + 1) + " failed"); process.exit(1); }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const P = new Function(js.slice(a, b) + "\nreturn { pfoHtml, pfrHtml: typeof pfrHtml === 'function' ? pfrHtml : null, pfrBody: typeof pfrBody === 'function' ? pfrBody : null };")();
assert(typeof P.pfrHtml === "function" && typeof P.pfrBody === "function", "The portfolio screens include the monthly report");
if (!P.pfrHtml || !P.pfrBody) { console.error((bad) + " failed"); process.exit(1); }
const report = async () => (await HUB("/api/v1/team/portfolio/report")).j || {};
// the home exactly as the app draws it: GET /portfolio and GET /portfolio/report, then pfoHtml
const home = async () => { const d = (await HUB("/api/v1/team/portfolio")).j || {}, rp = await report(); return P.pfoHtml({ ...d, report: rp }, esc); };
const sect = (h) => { const i = h.indexOf("data-pfr"); return i < 0 ? "" : h.slice(i, h.indexOf("<summary", i) < 0 ? undefined : h.indexOf("<summary", i)); };
const month = (h, k) => { const s = sect(h), i = s.indexOf('data-pfr-month="' + k + '"'); return i < 0 ? "" : s.slice(i, s.indexOf("</li>", i)); };
const txt = (x) => x.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

// 1. Before any report: the section, who it would go to and that the first one comes on the 1st
let h = await home(), s = sect(h);
assert(s && /MONTHLY REPORT/.test(s), "The portfolio home has a monthly report section");
assert(h.indexOf("data-pfr") > h.indexOf("LIKE FOR LIKE") && h.indexOf("data-pfr") < h.indexOf("Connect another business"), "...under the comparison, above Connect another business");
assert(/No one is on the list yet, so it goes to you at <b>tess@coastgroup\.test<\/b>/.test(s), "Nobody on the list: it says it goes to the owner's own email (" + txt((s.match(/data-pfr-to[^]*?<\/p>/) || [""])[0]) + ")");
assert(/data-pfr-none/.test(s) && /first one is made on the 1st/.test(s), "...and that no report has been made yet");
assert(/Nothing is emailed until you approve it/.test(s), "It says nothing is emailed before the owner approves");

// 2. The owner saves the list with the box, exactly as the Save list button sends it
assert(JSON.stringify(P.pfrBody("  Investor@Fund.test, partner@fund.test ")) === JSON.stringify({ emails: "Investor@Fund.test, partner@fund.test" }), "Save list sends the box's text as it is");
let r = await HUB("/api/v1/team/portfolio/report/recipients", P.pfrBody("Investor@Fund.test, partner@fund.test"));
assert(r.j.ok, "The list saves (" + JSON.stringify(r.j) + ")");
h = await home(); s = sect(h);
assert(/Goes to: <b>investor@fund\.test, partner@fund\.test<\/b>/.test(s), "The home shows who gets it (" + txt((s.match(/data-pfr-to[^]*?<\/p>/) || [""])[0]) + ")");
assert(/id="pfrTo"[^>]*value="investor@fund\.test, partner@fund\.test"/.test(s), "...and the box holds the list, ready to change");
r = await HUB("/api/v1/team/portfolio/report/recipients", P.pfrBody("investor@fund.test, oops"));
assert(r.s === 400 && /isn't an email address: oops/.test(r.j.error), "A wrong address in the box is refused with the reason, which the button shows (" + r.j.error + ")");
assert(/Goes to: <b>investor@fund\.test, partner@fund\.test<\/b>/.test(sect(await home())), "...and the list is as it was");
// the buttons call the real routes
const wire = js.slice(js.indexOf("async function v394portfolio"), js.indexOf("const H394"));
assert(/data-pfr-save[^]*'\/portfolio\/report\/recipients'[^]*pfrBody\(\$\('#pfrTo'/.test(wire), "Save list posts the box to the report's list");
assert(/data-pfr-approve[^]*'\/actions\/' \+ b\.dataset\.pfrApprove \+ '\/approve'/.test(wire) && /data-pfr-skip[^]*'\/actions\/' \+ b\.dataset\.pfrSkip \+ '\/reject'/.test(wire), "Approve and email, and Skip, use the same approve and skip as Approvals");

// 3. 1 December: November's report waits for approval, linked to Reports
goTo(at(2026, 12, 1, 9) + 15 * 6e4); await hourly();
const nov = reports()[0] || {}, ncard = cards()[0] || {};
assert(nov.id && ncard.status === "pending", "November's report and its card are made");
let rp = await report();
assert(rp.months?.[0]?.status === "waiting", "GET /portfolio/report says the card is waiting (" + JSON.stringify(rp.months?.[0]) + ")");
h = await home(); let mo = month(h, "2026-11");
assert(mo.includes('href="#/reports/' + nov.id + '"') && /<b>November 2026<\/b>/.test(mo), "The home lists November 2026, linked to the report in Reports");
assert(/Waiting for your approval/.test(mo) && /Goes to investor@fund\.test, partner@fund\.test once you approve it/.test(mo), "...waiting for approval, saying who it goes to (" + txt(mo) + ")");
assert(mo.includes('data-pfr-approve="' + ncard.id + '"') && mo.includes('data-pfr-skip="' + ncard.id + '"'), "...with Approve and email, and Skip, for that card");
assert(!mails.length, "Nothing has been emailed");

// 4. Approve and email: sent, and the home says so (no buttons left)
r = await HUB("/api/v1/team/actions/" + ncard.id + "/approve", {});
assert(r.j.ok && mails.length === 2, "Approving sends it to both (" + mails.length + ")");
rp = await report();
assert(rp.months[0].status === "emailed" && rp.months[0].sent === 2, "The server says it was emailed to 2 (" + JSON.stringify(rp.months[0]) + ")");
mo = month(await home(), "2026-11");
assert(/Emailed to 2 people/.test(mo) && !/data-pfr-approve/.test(mo), "The home says it was emailed to 2 people, with no buttons (" + txt(mo) + ")");

// 5. January: one email fails, so the card waits again and says why
MONTH = { a1: { ...MONTH.a1, label: "December 2026" }, a2: { ...MONTH.a2, label: "December 2026" }, a3: { ...MONTH.a3, label: "December 2026" } };
goTo(at(2027, 1, 1, 9)); await hourly();
const dcard = cards().find((x) => x.params?.month === "2026-12");
failSend = "partner";
r = await HUB("/api/v1/team/actions/" + dcard.id + "/approve", {});
failSend = null;
assert(!r.j.ok && /couldn't be emailed to partner@fund\.test/.test(r.j.error), "December's email to partner fails (" + r.j.error + ")");
h = await home(); mo = month(h, "2026-12");
assert(h.indexOf('data-pfr-month="2026-12"') < h.indexOf('data-pfr-month="2026-11"'), "Newest first");
assert(/Waiting for your approval/.test(mo) && /couldn&#39;t be emailed to partner@fund\.test/.test(mo) && /Approve it again in a minute/.test(mo) && mo.includes('data-pfr-approve="' + dcard.id + '"'), "December waits again, saying who it couldn't reach and to approve again (" + txt(mo) + ")");
r = await HUB("/api/v1/team/actions/" + dcard.id + "/approve", {});
assert(r.j.ok && /Emailed to 2 people/.test(month(await home(), "2026-12")), "Approved again: emailed to 2 people (investor once, partner once)");

// 6. February: Skip
goTo(at(2027, 2, 1, 9)); await hourly();
const jcard = cards().find((x) => x.params?.month === "2027-01");
r = await HUB("/api/v1/team/actions/" + jcard.id + "/reject", {});
assert(r.j.ok, "The owner skips January's report");
mo = month(await home(), "2027-01");
assert(/Skipped, not emailed/.test(mo) && !/data-pfr-approve/.test(mo), "The home says it was skipped (" + txt(mo) + ")");
assert(mails.length === 4, "...and nothing more was sent (" + mails.length + ")");

// 7. March with nobody to send it to: kept in Reports, not emailed
await HUB("/api/v1/team/portfolio/report/recipients", P.pfrBody(""));
delete ENV.hub.ALERT_EMAIL;
goTo(at(2027, 3, 1, 9)); await hourly();
h = await home(); s = sect(h); mo = month(h, "2027-02");
assert(/Not emailed/.test(mo) && /No one was on the list/.test(mo) && /href="#\/reports\//.test(mo), "February's report is linked but not emailed, and says why (" + txt(mo) + ")");
assert(/No one is on the list yet, so it can’t be emailed/.test(s), "With no list and no owner email, the home says it can't be emailed until someone is added");

// 8. The cards can't be read: never shown as emailed or waiting, and no buttons
failCardsRead = true; rp = await report(); h = await home(); failCardsRead = false;
assert(rp.ok && rp.cards_unread === true && rp.months.filter((x) => x.action_id).every((x) => x.status === null), "When the cards can't be read the server says so and gives no status (" + JSON.stringify(rp.months.map((x) => x.status)) + ")");
s = sect(h);
assert(/Couldn’t check whether it was emailed/.test(month(h, "2026-11")) && !/Emailed to|Waiting for your approval|data-pfr-approve/.test(s), "...and the home says it couldn't check, never emailed or waiting");
assert(/Not emailed/.test(month(h, "2027-02")), "...a report that never had a card still says not emailed");

// 9. The report can't be loaded: a calm line, and the rest of the portfolio home still shows
failReportRead = true; r = await HUB("/api/v1/team/portfolio/report"); failReportRead = false;
assert(r.s === 503, "GET /portfolio/report says it couldn't read (" + r.s + ")");
const d0 = (await HUB("/api/v1/team/portfolio")).j;
h = P.pfoHtml({ ...d0, report: { ok: false } }, esc);
assert(/data-pfr-unread/.test(h) && /Couldn’t load the monthly report just now/.test(h) && !/data-pfr-months|Goes to/.test(sect(h)), "The home says it couldn't load the report");
assert(/<table/.test(h) && /LIKE FOR LIKE/.test(h), "...and still shows the businesses and the comparison");
assert(!/data-pfr/.test(P.pfoHtml(d0, esc)), "No report answer at all draws no section (nothing made up)");

if (bad) { console.error(bad + " failed"); process.exit(1); }
console.log("portfolio monthly report, app side (70d2): all " + n + " passed");
