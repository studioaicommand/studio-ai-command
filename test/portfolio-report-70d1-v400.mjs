// v400 (SHOULD 70d1) Monthly portfolio report, server side. On the 1st from 8am (the portfolio's own time zone) a
// portfolio Command's hourly run writes last month's report (every business's numbers, trend and the early warnings,
// totals only), saves it once in Reports and puts ONE approval card to email it to the owner's report list; nothing is
// sent until the owner approves, only to people on the list, and never twice (a database blip, more hourly runs, a
// second approval). A business not answering holds the report up to a day, then it says so. Academy portfolio
// ("Coast Group") + 3 Test Academy sites, all real client builds, everything mocked; each business's last-month numbers
// are set on its status answer. Failed on v399: no report, no card, no job, no routes.
import { setPlan } from "./lib/plan.mjs";
// a controllable clock, started Sunday 29 Nov 2026 10:00am Sydney (AEDT, UTC+11)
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
let seq = 0, failReportSave = false, failSend = null; const tg = [], mails = [];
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
for (const s of SITES) { W_[s] = (await import(WC + "?pr-" + s)).default; ENV[s] = { ...base, STUDIO_TEST_KEY: s + "-key", FLEET_TOKEN: String(++k).repeat(48).slice(0, 48), SEAL_KEY: String(k).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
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
const items = get("hub", "locations").items, idOf = (nm) => items.find((x) => x.business === nm).id;
// last week's early warning (from the weekly job) and the weekly bookings it keeps
const wkAt = new Date(at(2026, 11, 28, 9)).toISOString();
put("hub", "portfolio_weeks", { at: wkAt, hist: { [idOf(NAMES.a2)]: [{ at: new Date(at(2026, 11, 14, 9)).toISOString(), online: true, bookings: 4 }, { at: new Date(at(2026, 11, 21, 9)).toISOString(), online: true, bookings: 3 }, { at: wkAt, online: true, bookings: 2 }] }, issues: { [idOf(NAMES.a2) + ":bookings"]: { id: idOf(NAMES.a2), business: NAMES.a2, metric: "bookings", label: "Bookings", values: [4, 3, 2], text: "Test Academy Byron's bookings fell two weeks running (4 a week, then 3 a week, then 2 a week).", since: wkAt, told: true } } });

// 1. The owner's list of who gets the report
let r = await HUB("/api/v1/team/portfolio/report");
assert(r.s === 200 && r.j.ok && Array.isArray(r.j.recipients) && !r.j.recipients.length && r.j.fallback === "tess@coastgroup.test", "GET /portfolio/report: nobody on the list yet, so it would go to the owner's alert email (" + JSON.stringify(r.j) + ")");
r = await HUB("/api/v1/team/portfolio/report/recipients", { emails: "investor@fund.test, not-an-email" });
assert(r.s === 400 && /isn't an email address: not-an-email/.test(r.j.error), "A list with something that isn't an email address is refused (" + JSON.stringify(r.j) + ")");
r = await HUB("/api/v1/team/portfolio/report/recipients", { emails: "Investor@Fund.test; partner@fund.test investor@fund.test" });
assert(r.j.ok && r.j.recipients.join(",") === "investor@fund.test,partner@fund.test", "The owner sets two investors (lower case, once each) (" + JSON.stringify(r.j) + ")");
assert(/portfolio_report_recipients/.test(JSON.stringify(DBS["sb-hub.test"].team_audit || [])), "...and it's in the audit log");
r = await go("a1")("/api/v1/team/portfolio/report");
assert(r.s === 403, "A business that isn't a portfolio gets no report routes (" + r.s + ")");

// 2. Before the 1st, and on the 1st before 8am, nothing
await hourly();
let st = await step();
assert(st && !reports().length && !cards().length, "29 Nov: the hourly run has a Portfolio report job and it makes nothing (" + JSON.stringify(st) + ")");
goTo(at(2026, 12, 1, 7)); await hourly();
assert(!reports().length && !cards().length && !tgReport().length, "1 Dec 7am Sydney: not yet");

// 3. 8am: Lismore isn't answering, so the report waits (no failure)
offline.add("a3"); goTo(at(2026, 12, 1, 8) + 15 * 6e4); await hourly();
st = await step();
assert(!reports().length && !cards().length && st && st.s !== "fail", "8am with Lismore not answering: the report waits, and the job isn't failing (" + JSON.stringify(st) + ")");

// 4. 9am, everyone answering, but the database refuses to save the month's mark: report and card made once, job fails
offline.delete("a3"); failReportSave = true; goTo(at(2026, 12, 1, 9) + 15 * 6e4); await hourly();
st = await step();
assert(reports().length === 1 && cards().length === 1, "9am: one report in Reports and one approval card (" + reports().length + ", " + cards().length + ")");
assert(st && st.s === "fail", "...the month's mark couldn't be saved, so the job shows it failed (" + JSON.stringify(st) + ")");
const rep = reports()[0] || {}, card = cards()[0] || {};
assert(/Portfolio report · November 2026/.test(rep.title), "The report is November's (" + rep.title + ")");
const b = String(rep.body || "");
assert(/Test Academy Noosa: worth about \$4,200/.test(b) && /3\.1x return/.test(b) && /21 bookings/.test(b) && /14 hours of staff time saved/.test(b) && /first reply in about 6 min/.test(b) && /2 unanswered calls/.test(b) && /Google rating 4\.8 \(52 reviews\)/.test(b), "Each business's numbers are in it (Noosa's value, return, bookings, hours, first reply, missed calls, rating)");
assert(b.indexOf("Noosa") < b.indexOf("Byron") && b.indexOf("Byron") < b.indexOf("Lismore"), "...biggest value first");
assert(/3 businesses · worth about \$7,600 together · 37 bookings/.test(b), "...with the portfolio's totals (" + (b.match(/\d+ businesses[^\n]*/) || [""])[0] + ")");
assert(/Byron: [^\n]*bookings week by week: 4, 3, 2/.test(b), "...the trend week by week where it's known");
assert(/Early warnings[\s\S]*Byron's bookings fell two weeks running/.test(b), "...and the early warnings");
assert(!/Lismore: [^\n]*(first reply|unanswered|Google rating)/.test(b), "A number a business doesn't know is left out, never made up");
assert(!/\bTy\b|Studio Flow|Brazel/.test(b), "In the portfolio's own words, not Studio's");
const p = card.params || {};
assert(card.status === "pending" && p.recipients.join(",") === "investor@fund.test,partner@fund.test" && /Coast Group: portfolio report for November 2026/.test(p.subject) && /Noosa/.test(p.body), "The card waits for approval, to the owner's two investors, with the report (" + card.title + ")");
assert(/To: investor@fund\.test, partner@fund\.test/.test(card.reason) && /Nothing is sent until you approve/.test(card.reason), "...it says who it goes to and that nothing goes until approved");
assert(tgReport().length === 1 && /investor@fund\.test/.test(tgReport()[0]), "The owner's Telegram gets the card once (" + tgReport().length + ")");
assert(!mails.length, "No email has gone yet");

// 5. The next hour the mark is saved; nothing made or told twice
failReportSave = false; goTo(Date.now() + H); await hourly();
st = await step();
assert(st && st.s === "ok", "10am: the month is marked done (" + JSON.stringify(st) + ")");
assert(reports().length === 1 && cards().length === 1 && tgReport().length === 1, "...still one report, one card, one Telegram");
for (let i = 0; i < 3; i++) { goTo(Date.now() + 5 * H); await hourly(); }
assert(reports().length === 1 && cards().length === 1 && tgReport().length === 1, "Later runs on the 1st and 2nd make nothing more");
r = await HUB("/api/v1/team/portfolio/report");
assert(r.j.months?.[0]?.month === "2026-11" && r.j.months[0].label === "November 2026" && r.j.months[0].report_id === rep.id && r.j.months[0].action_id === card.id, "GET /portfolio/report lists November with its report and card (" + JSON.stringify(r.j.months) + ")");

// 6. The owner approves: one email to each investor, and a second approval sends nothing
failSend = "partner";
r = await HUB("/api/v1/team/actions/" + card.id + "/approve", {});
assert(!r.j.ok && /couldn't be emailed to partner@fund\.test/.test(r.j.error) && mails.length === 1, "Partner's email fails: investor got it, and the card says so (" + JSON.stringify(r.j) + ")");
let c2 = cards()[0];
assert(c2.status === "pending", "...the card waits again");
failSend = null;
r = await HUB("/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.j.ok && mails.length === 2, "Approved again: only partner gets it now (" + mails.length + " emails)");
assert(mails.every((x) => /portfolio report for November 2026/.test(x.subject) && /Noosa/.test(x.html) && /Byron/.test(x.html)), "Both emails carry the report");
assert(new Set(mails.map((x) => x.contactId)).size === 2, "...one each");
const html = mails[0].html || "";
assert(/color:#1f2933/.test(html) && !/Studio Flow/.test(html), "The email is in the portfolio's own plain brand, its words dark on white");
r = await HUB("/api/v1/team/actions/" + card.id + "/approve", {});
assert(!r.j.ok && mails.length === 2, "A second approval sends nothing (" + JSON.stringify(r.j) + ")");

// 7. December: trend against November; someone not on the list never gets it
MONTH = { a1: { ...MONTH.a1, label: "December 2026", total: 4620 }, a2: { ...MONTH.a2, label: "December 2026", total: 2000 }, a3: { ...MONTH.a3, label: "December 2026", total: 900 } };
goTo(at(2027, 1, 1, 9)); await hourly();
const dec = reports().find((x) => /December 2026/.test(x.title)) || {};
assert(/Noosa: worth about \$4,620 \(up 10% on November\)/.test(dec.body) && /Byron: worth about \$2,000 \(down 20% on November\)/.test(dec.body) && /Lismore: worth about \$900 \(the same as November\)/.test(dec.body), "January's report says each business's trend on November (" + ((dec.body || "").match(/Noosa[^·]*/) || [""])[0] + ")");
const dcard = cards().find((x) => x.params?.month === "2026-12");
assert(dcard && dcard.status === "pending" && tgReport().length === 2, "...with its own card, told once");
await HUB("/api/v1/team/portfolio/report/recipients", { emails: "investor@fund.test" });
r = await HUB("/api/v1/team/actions/" + dcard.id + "/approve", { params: { recipients: ["thief@evil.test", "investor@fund.test", "partner@fund.test"] } });
const decMails = mails.slice(2);
assert(r.j.ok && decMails.length === 1 && /investorfund/.test(decMails[0].contactId), "Approved with an address added and one taken off the list since: it goes to the investor only (" + decMails.map((x) => x.contactId).join(",") + ")");
assert(/thief@evil\.test/.test(JSON.stringify(cards().find((x) => x.id === dcard.id).result || {})) && /partner@fund\.test/.test(JSON.stringify(cards().find((x) => x.id === dcard.id).result || {})), "...and the card's result names who was left out");

// 8. No list and no owner email: the report is still made, the owner told it's in Reports, no card
await HUB("/api/v1/team/portfolio/report/recipients", { emails: "" });
delete ENV.hub.ALERT_EMAIL;
goTo(at(2027, 2, 1, 9)); await hourly();
assert(reports().some((x) => /January 2027/.test(x.title)) && !cards().some((x) => x.params?.month === "2027-01"), "February 1st with nobody to send to: January's report is in Reports and there's no card");
assert(tg.some((t) => /January 2027 portfolio report is ready/.test(t) && /Add who gets it/.test(t)), "...and the owner hears it's ready and how to email it");

// 9. A missed week: made up on the 3rd, not after the 7th; a Command that isn't a portfolio has no such job
goTo(at(2027, 3, 9, 9)); await hourly();
assert(!reports().some((x) => /February 2027/.test(x.title)), "On 9 March, February's missed report isn't made a week late");
await hourly("a2");
const s2 = ((await go("a2")("/api/v1/team/cron-health")).j || {}).steps || {};
assert(Object.keys(s2).length > 5 && !("Portfolio report" in s2), "Byron's own Command (not a portfolio) has no Portfolio report job");

// 10. The card is read back in full before a spoken or typed yes, and never goes in a one-tap Approve all
const src = (await import("node:fs")).readFileSync(WC, "utf8");
assert(/var CONFIRM_TYPES = [^\n]*"portfolio_report"/.test(src) && /var AP_NEVER_BULK = [^\n]*"portfolio_report"/.test(src), "The chat reads the card back before a yes, and Approve all leaves it out");

if (bad) { console.error(bad + " failed"); process.exit(1); }
console.log("portfolio monthly report (70d1): all " + n + " passed");
