// v433 (PREMIUM 7b2) "Came back when due" in the value report. Test Academy (a real client build, worker-client.mjs,
// Growth plan, Sydney time).
// - GET /value counts the month's next-visit nudges that went (approved, so sent: Ava, Ben, Cleo and Gus in December;
//   Dev's waiting card, Eli's turned-down one and a rebooking text don't count) and how many of those people came back
//   (Ava, who has a live booking after the visit she was due from; Ben has none, Cleo's was cancelled, Gus's only
//   booking is the visit itself). November had Fay's.
// - The report on the 1st (Telegram, the saved report, Tess's email) says "4 next-visit nudges sent to customers who
//   were due, 1 came back". When the cards can't be read the report waits; when GoHighLevel can't be asked the line
//   leaves the came-back number out instead of saying 0. Core has none. The Value screen shows it.
// Reading Value drafts nothing, sends nothing and asks no AI. No Studio words. Everything mocked in memory.
// Fails on v432: Value has no came-back count and the report has no line.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso), H = 36e5;
const iso = (ms) => new RD(ms).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve", review_link: "https://g.page/r/testacademy" } }], team_actions: [], team_usage: [], studio_command_records: [] };
let seq = 0, FAIL_CARDS = false, FAIL_APPTS = false;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const CALS = [{ id: "cal-class", name: "Reformer class", isActive: true }];
const EVENTS = [{ id: "ev-zoe", calendarId: "cal-class", contactId: "ctZ", appointmentStatus: "noshow", startTime: iso(NOW - 26 * H) }];
const SLOTS = { "cal-class": [iso(NOW + 26 * H), iso(NOW + 52 * H)] };
const CONTACTS = { ctZ: { id: "ctZ", firstName: "Zoe", phone: "+61400000020", tags: [] } };
// what GoHighLevel shows each person has booked (read when the month is counted)
const APPTS = {
  ctA: [{ id: "a0", appointmentStatus: "showed", startTime: "2026-10-20T23:00:00Z", dateAdded: "2026-10-01T05:00:00Z" }, { id: "a1", appointmentStatus: "confirmed", startTime: "2026-12-22T23:00:00Z", dateAdded: "2026-12-08T05:00:00Z" }],
  ctB: [],
  ctC: [{ id: "a2", appointmentStatus: "cancelled", startTime: "2026-12-23T23:00:00Z", dateAdded: "2026-12-09T05:00:00Z" }],
  ctG: [{ id: "a3", appointmentStatus: "showed", startTime: "2026-10-25T23:00:00Z", dateAdded: "2026-10-01T05:00:00Z" }],
  ctF: [{ id: "a4", appointmentStatus: "confirmed", startTime: "2026-11-28T23:00:00Z", dateAdded: "2026-11-22T05:00:00Z" }]
};
const tg = [], sent = [], appReads = [], ais = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_CARDS && path === "team_actions" && /params->>kind=eq\.due/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    const url = new URL(u);
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const ap = url.pathname.match(/^\/contacts\/(ct\w+)\/appointments$/); if (ap && m === "GET") { appReads.push(ap[1]); if (FAIL_APPTS) return new Response("down", { status: 503 }); return Response.json({ events: APPTS[ap[1]] || [] }); }
    if (url.pathname === "/calendars/events") { const cal = url.searchParams.get("calendarId"), a = +url.searchParams.get("startTime"), b = +url.searchParams.get("endTime"); return Response.json({ events: EVENTS.filter((e) => e.calendarId === cal && Date.parse(e.startTime) >= a && Date.parse(e.startTime) < b) }); }
    const fs = url.pathname.match(/^\/calendars\/([^/]+)\/free-slots$/); if (fs) return Response.json({ _dates_: { slots: SLOTS[fs[1]] || [] } });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: CALS });
    const cm = url.pathname.match(/^\/contacts\/(ct\w+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] || { id: cm[1], firstName: "X", tags: [] } });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], events: [], pipelines: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { ais.push(1); return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?due7b2")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const inboxRow = () => (DB.team_settings.find((x) => x.key === "inbox") || {}).value || {};


let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. GET /value: the month's next-visit nudges that went, and how many came back
const due = (id, ct, name, status, at, last) => ({ id, type: "ghl_followup", status, created_at: at, ...(status === "done" ? { decided_at: at } : {}), title: "Due back: " + name, params: { kind: "due", source: "due_visits", contact_id: ct, contact_name: name, offer: "Reformer class pack", gap_weeks: 4, last_visit_at: last, drafted_at: at, channel: "sms", send_type: "SMS", message: "Hi " + name + ", it's been a while." } });
DB.team_actions.push(
  due("ava", "ctA", "Ava", "done", "2026-12-07T23:00:00Z", "2026-10-20T23:00:00Z"),
  due("ben", "ctB", "Ben", "done", "2026-12-07T23:01:00Z", "2026-10-21T23:00:00Z"),
  due("cleo", "ctC", "Cleo", "done", "2026-12-07T23:02:00Z", "2026-10-22T23:00:00Z"),
  due("gus", "ctG", "Gus", "done", "2026-12-07T23:03:00Z", "2026-10-25T23:00:00Z"),
  due("dev", "ctD", "Dev", "pending", "2026-12-14T23:00:00Z", "2026-10-30T23:00:00Z"),
  due("eli", "ctE", "Eli", "rejected", "2026-12-14T23:01:00Z", "2026-10-31T23:00:00Z"),
  due("fay", "ctF", "Fay", "done", "2026-11-09T23:00:00Z", "2026-09-30T23:00:00Z"),
  { id: "rb-other", type: "ghl_followup", status: "done", created_at: "2026-12-15T01:00:00Z", params: { kind: "rebook", missed_at: "2026-12-14T22:00:00Z", contact_id: "ctO", contact_name: "Ola", channel: "sms", send_type: "SMS", message: "Hi Ola!" } }
);
const cards0 = DB.team_actions.length, sent0 = sent.length, ais0 = ais.length;
r = await call("/value");
const v = r.j && r.j.due_back;
assert(r.s === 200 && v && v.sent === 4, "GET /value counts December's 4 next-visit nudges that went: Ava, Ben, Cleo and Gus (Dev's waiting and Eli's turned-down cards and a rebooking text don't count) (" + JSON.stringify(v) + ")");
assert(v && v.came_back === 1, "...and 1 came back, Ava (Ben has nothing booked, Cleo's booking was cancelled, Gus's only booking is the visit he was due from) (" + (v && v.came_back) + ")");
assert(appReads.includes("ctA") && appReads.includes("ctG"), "GoHighLevel is asked what each of them has booked");
assert(DB.team_actions.length === cards0 && sent.length === sent0 && ais.length === ais0, "Reading Value drafts nothing, sends nothing and asks the AI nothing");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.due_back && r.j.due_back.sent === 1 && r.j.due_back.came_back === 1, "November had 1, Fay's, and Fay came back (" + JSON.stringify(r.j && r.j.due_back) + ")");
FAIL_APPTS = true;
r = await call("/value");
assert(r.j && r.j.due_back && r.j.due_back.sent === 4 && r.j.due_back.came_back === null, "When GoHighLevel can't be asked, the came-back number is unknown, not 0 (" + JSON.stringify(r.j && r.j.due_back) + ")");
FAIL_APPTS = false;

// 2. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await call("/value/report", {});
assert(r.s === 200 && r.j && r.j.ok && !r.j.empty, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 120) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(/4 next-visit nudges sent to customers who were due, 1 came back/.test(rep), "The Telegram report says 4 next-visit nudges went, 1 came back");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && /4 next-visit nudges sent to customers who were due, 1 came back/.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /4 next-visit nudges sent to customers who were due/.test(html) && /1 came back/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");

// 3. The nudge cards can't be read: the report waits rather than go without them
FAIL_CARDS = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await call("/value/report", {});
assert(!tg.slice(t1).some((t) => /What Command did for you/.test(t)), "With the nudge cards unreadable, no report goes out (it tries again next hour)");
assert(!((DB.team_settings.find((x) => x.key === "value_ledger") || {}).value || {}).sent, "...and December isn't marked as sent");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.due_back_error === true && r.j.due_back == null && r.j.partial !== true, "Value still opens and says the next-visit nudges couldn't be read");
FAIL_CARDS = false;
r = await call("/value/report", {});
assert(tg.slice(t1).some((t) => /What Command did for you in December 2026/.test(t) && /4 next-visit nudges sent/.test(t)), "Once they can be read the report goes, with the line");

// 4. Core: no came-back count
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.due_back == null && !r.j.due_back_error, "On Core, Value has no came-back count (" + JSON.stringify(r.j && r.j.due_back) + ")");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 5. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), env, ctx)).text();
const a = js.indexOf("// v433 value due start"), b = js.indexOf("// v433 value due end");
assert(a > 0 && b > a && js.includes("+ v433due(d)") && js.indexOf("+ v433due(d)") > js.indexOf("+ v427rebook(d)"), "A client's app ships the came-back section on Value, under the rebooking texts");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v433due;")(esc)(d);
let T = tile({ due_back: { sent: 4, came_back: 1 } });
assert(/CAME BACK WHEN DUE/.test(T) && /4 next-visit nudges sent to customers who were due/.test(T) && /1 person came back\./.test(T), "Value shows 4 nudges sent, 1 person came back");
T = tile({ due_back: { sent: 1, came_back: 0 } });
assert(/1 next-visit nudge sent/.test(T) && /0 people came back/.test(T), "One nudge reads as one nudge");
T = tile({ due_back: { sent: 2, came_back: null } });
assert(/Couldn\u2019t check how many came back/.test(T), "An unknown came-back number says so instead of 0");
assert(/Couldn\u2019t read this month\u2019s next-visit nudges/.test(tile({ due_back: null, due_back_error: true })), "Unreadable nudges say so on Value");
assert(tile({ due_back: { sent: 0, came_back: 0 } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when none went (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

console.log("due 7b2: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
if (bad) console.log(errs.slice(0, 5).join("\n"));
process.exit(bad ? 1 : 0);
