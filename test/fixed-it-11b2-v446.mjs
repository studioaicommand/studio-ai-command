// v446 (PREMIUM 11b2) "Fixed it" in the value report. Test Academy (a real client build, worker-client.mjs, Core
// plan to show it's on every plan, Sydney time).
// - GET /value counts December's low "how did we go?" answers (Ava 2, Ben 1, Cleo unhappy words; Dev answered low in
//   November) and the make-it-right messages the owner approved that month after one (Ava and Cleo, each once even
//   with a second card; Ben's card still waits, Eli's was turned down, a review-rescue card and a quote check-in
//   don't count). November: Dev's.
// - The report on the 1st (Telegram, the saved report, Tess's email) says "Fixed it: 3 low scores, 2 make-it-right
//   messages sent", and its work list counts them as "Unhappy customers messaged privately to make it right" (not as
//   follow-ups). When the cards can't be read the report waits; when the low-score record can't be read the line
//   leaves the low number out. The Value screen shows a Fixed it section.
// Reading Value sends nothing, drafts nothing and asks no AI. No Studio words. Everything mocked in memory.
// Fails on v445: Value has no fixed-it count and the report has no line.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve", quotes: "on", quote_pipeline: "pipe-jobs", quote_stage: "st-quote" } }], team_actions: [], team_usage: [], studio_command_records: [] };
let seq = 0, FAIL_CARDS = false, FAIL_OPPS = false, FAIL_STATE = false;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
// what GoHighLevel shows for each deal now (read when the month is counted)
const deal = (id, status, changed) => ({ id, name: "Bathroom job", contactId: "ct-" + id, pipelineId: "pipe-jobs", pipelineStageId: "st-quote", status, updatedAt: changed, lastStatusChangeAt: changed, monetaryValue: 1850 });
const OPPS = {
  oA: deal("oA", "won", "2026-12-10T01:00:00Z"),
  oB: deal("oB", "open", "2026-12-05T01:00:00Z"),
  oC: deal("oC", "won", "2026-12-08T01:00:00Z"),
  oD: deal("oD", "won", "2026-12-04T01:00:00Z"),
  oE: deal("oE", "lost", "2026-12-11T01:00:00Z"),
  oG: deal("oG", "won", "2026-11-15T01:00:00Z"),
  oH: deal("oH", "won", "2026-12-12T01:00:00Z"),
  oI: deal("oI", "won", "2026-12-13T01:00:00Z")
};
const tg = [], sent = [], oppReads = [], ais = [], ghlWrites = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_CARDS && path === "team_actions" && /params->>kind=eq\.make_it_right/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET" && FAIL_STATE && path === "team_settings" && /key=eq\.review_first/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    const url = new URL(u);
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const om = url.pathname.match(/^\/opportunities\/(o[A-Z])$/); if (om && m === "GET") { oppReads.push(om[1]); if (FAIL_OPPS) return new Response("down", { status: 503 }); return Response.json({ opportunity: OPPS[om[1]] }); }
    if (/^\/opportunities\//.test(url.pathname) && m !== "GET" && !/search/.test(url.pathname)) { ghlWrites.push(u); return Response.json({}); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    const cm = url.pathname.match(/^\/contacts\/([\w-]+)$/); if (cm && m === "GET") return Response.json({ contact: { id: cm[1], firstName: "X", tags: [] } });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], events: [], pipelines: [], opportunities: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { ais.push(1); return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?fixed11b2")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Bathroom and shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");

// 1. GET /value: the month's low scores and make-it-right messages sent
const mr = (id, cid, name, status, at, extra = {}) => ({ id, type: "ghl_followup", status, created_at: at, ...(status === "done" || status === "rejected" ? { decided_at: at } : {}), title: "Make it right with " + name, params: { kind: "make_it_right", source: "review_first", score: 2, contact_id: cid, contact_name: name, channel: "sms", send_type: "SMS", message: "Hi " + name + ", I'm so sorry it wasn't what you hoped.", ...extra } });
DB.team_actions.push(
  mr("ava", "ctA", "Ava", "done", "2026-12-03T23:00:00Z"),
  mr("ava2", "ctA", "Ava", "done", "2026-12-04T23:00:00Z"),
  mr("ben", "ctB", "Ben", "pending", "2026-12-05T23:00:00Z"),
  mr("cleo", "ctC", "Cleo", "done", "2026-12-06T23:00:00Z"),
  mr("dev", "ctD", "Dev", "done", "2026-11-20T23:00:00Z"),
  mr("eli", "ctE", "Eli", "rejected", "2026-12-07T23:00:00Z"),
  { id: "rescue1", type: "ghl_followup", status: "done", created_at: "2026-12-08T01:00:00Z", decided_at: "2026-12-08T01:00:00Z", params: { kind: "review_rescue", source: "google_reviews", contact_id: "ctR", contact_name: "Ray", channel: "sms", send_type: "SMS", message: "Hi Ray" } },
  { id: "quote1", type: "ghl_followup", status: "done", created_at: "2026-12-08T01:00:00Z", decided_at: "2026-12-08T01:00:00Z", params: { kind: "quote", source: "quote_followups", opportunity_id: "oA", contact_id: "ctQ", contact_name: "Quinn", channel: "sms", send_type: "SMS", message: "Hi Quinn" } }
);
const low = (at, score) => ({ asked: at, answered: at, low: { at, score, text: "not great", alerted: at } });
DB.team_settings.push({ key: "review_first", value: { people: { ctA: low("2026-12-03T22:00:00Z", 2), ctB: low("2026-12-05T22:00:00Z", 1), ctC: low("2026-12-06T22:00:00Z", null), ctD: low("2026-11-20T22:00:00Z", 3), ctH: { asked: "2026-12-06T22:00:00Z", answered: "2026-12-06T23:00:00Z", linked: "2026-12-06T23:00:00Z" } } } });
const cards0 = DB.team_actions.length, sent0 = sent.length, ais0 = ais.length;
r = await call("/value");
const v = r.j && r.j.fixed_it;
assert(r.s === 200 && v && v.sent === 2, "GET /value counts December's 2 make-it-right messages sent: Ava (two cards, once) and Cleo; Ben's waiting, Eli's turned down, a review rescue and a quote check-in don't count (" + JSON.stringify(v) + ")");
assert(v && v.low === 3, "...after 3 low scores in December: Ava, Ben and Cleo; Dev's was November, and a happy answer doesn't count (" + (v && v.low) + ")");
assert(DB.team_actions.length === cards0 && sent.length === sent0 && ais.length === ais0, "Reading Value drafts nothing, sends nothing and asks the AI nothing");
assert(r.j.lines && r.j.lines.some((l) => l.key === "makeright" && l.count === 3 && /Unhappy customers messaged privately to make it right/.test(l.label)) && !r.j.lines.some((l) => l.key === "followup" && l.count >= 2), "The work list counts each approved message (3) as an unhappy customer messaged privately, not as a follow-up (" + JSON.stringify(r.j.lines) + ")");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.fixed_it && r.j.fixed_it.sent === 1 && r.j.fixed_it.low === 1, "November: Dev's low score and make-it-right message (" + JSON.stringify(r.j && r.j.fixed_it) + ")");

// 2. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await call("/value/report", {});
assert(r.s === 200 && r.j && r.j.ok && !r.j.empty, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 120) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(/Fixed it: 3 low scores, 2 make-it-right messages sent/.test(rep), "The Telegram report says Fixed it: 3 low scores, 2 make-it-right messages sent");
assert(/Unhappy customers messaged privately to make it right: 3/.test(rep), "...and lists them in the work done");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && /Fixed it: 3 low scores, 2 make-it-right messages sent/.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /3 low scores, 2 make-it-right messages sent/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");

// 3. The make-it-right cards can't be read: the report waits rather than go without them
FAIL_CARDS = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await call("/value/report", {});
assert(!tg.slice(t1).some((t) => /What Command did for you/.test(t)), "With the make-it-right cards unreadable, no report goes out (it tries again next hour)");
assert(!((DB.team_settings.find((x) => x.key === "value_ledger") || {}).value || {}).sent, "...and December isn't marked as sent");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.fixed_it_error === true && r.j.fixed_it == null, "Value still opens and says the make-it-right messages couldn't be read");
FAIL_CARDS = false;
FAIL_STATE = true;
r = await call("/value?month=last");
assert(r.j && r.j.fixed_it && r.j.fixed_it.sent === 2 && r.j.fixed_it.low === null, "When the low-score record can't be read, the low number is unknown, not 0 (" + JSON.stringify(r.j && r.j.fixed_it) + ")");
FAIL_STATE = false;
r = await call("/value/report", {});
assert(tg.slice(t1).some((t) => /What Command did for you in December 2026/.test(t) && /Fixed it: 3 low scores, 2 make-it-right/.test(t)), "Once they can be read the report goes, with the line");

// 4. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), env, ctx)).text();
const a = js.indexOf("// v446 value fixed start"), b = js.indexOf("// v446 value fixed end");
assert(a > 0 && b > a && js.includes("+ v446fixed(d)") && js.indexOf("+ v446fixed(d)") > js.indexOf("+ v441quotes(d)"), "A client's app ships the Fixed it section on Value, under the quotes won");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v446fixed;")(esc)(d);
let T = tile({ fixed_it: { sent: 2, low: 3 } });
assert(/FIXED IT/.test(T) && /2 make-it-right messages sent/.test(T) && /After 3 low scores this month\./.test(T), "Value shows 2 make-it-right messages sent after 3 low scores");
T = tile({ fixed_it: { sent: 1, low: 1 } });
assert(/1 make-it-right message sent/.test(T) && /After 1 low score this month\./.test(T), "One reads as one");
T = tile({ fixed_it: { sent: 0, low: 1 } });
assert(/0 make-it-right messages sent/.test(T) && /1 low score/.test(T), "A low score with no message sent yet still shows");
T = tile({ fixed_it: { sent: 2, low: null } });
assert(/Each one after a low score/.test(T), "An unknown low number isn't shown as 0");
assert(/Couldn\u2019t read this month\u2019s make-it-right messages/.test(tile({ fixed_it: null, fixed_it_error: true })), "Unreadable cards say so on Value");
assert(tile({ fixed_it: { sent: 0, low: 0 } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when there were none (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

console.log("fixed it 11b2: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
if (bad) console.log(errs.slice(0, 5).join("\n"));
process.exit(bad ? 1 : 0);
