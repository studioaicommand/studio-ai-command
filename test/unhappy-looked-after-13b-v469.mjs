// v469 (PREMIUM 13b) "Unhappy customers looked after" in the value report. Test Academy (a real client build,
// worker-client.mjs, Core plan to show it's on every plan, Sydney time).
// - Two angry SMS complaints (Ava, Ben) make two unhappy customer alerts with a make-it-right card each, and each
//   alert is written to the alert log. The owner approves Ava's card; Ben's still waits.
// - GET /value counts that as 1 of 2. A card turned down still counts as an alert, not as looked after; an alert that
//   couldn't make a card (from the log) counts; a make-it-right card after a low "how did we go?" score is Fixed it,
//   not an unhappy alert; November's alert is November's.
// - The report on the 1st (Telegram, the saved report, Tess's email) says "Unhappy customers looked after: 1 of 3 got
//   a make-it-right message". When the cards can't be read the report waits; when only the alert log can't be read the
//   cards alone are counted. The Value screen shows the section. Studio's own Command has none.
// Reading Value sends nothing, drafts nothing and asks no AI. No Studio words. Everything mocked in memory.
// Fails on v468: Value has no unhappy count, the alert keeps no log and the report has no line.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-10T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [], team_usage: [], studio_command_records: [] };
let seq = 0, FAIL_CARDS = false, FAIL_LOG = false;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
["Ava", "Ben", "Cleo"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000001" + i, email: f.toLowerCase() + "@example.com", tags: [] }; });
const LAST = {};
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new RD(NOW - 6e4).toISOString() }; };
const tg = [], sent = [], ais = [];
const draftFor = (text) => /cancelled on me|not happy/i.test(text)
  ? { reply: "I'm really sorry about that. That's not good enough and I'll sort it today.", handoff: false, intent: "client", label: { type: "complaint", mood: "angry", money: false, service: "" } }
  : { reply: "Thanks!", handoff: false, intent: "client", label: { type: "existing_customer", mood: "happy", money: false, service: "" } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_CARDS && path === "team_actions" && /params->>kind=eq\.make_it_right/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET" && FAIL_LOG && path === "team_settings" && /key=eq\.unhappy_alerts/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    const url = new URL(u);
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({ contacts: [], conversations: [], messages: [], events: [], pipelines: [], opportunities: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    ais.push(1);
    const usage = { input_tokens: 1, output_tokens: 1 }, s = JSON.stringify(body?.system || "");
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    const msgs = body?.messages || [], lastU = [...msgs].reverse().find((x) => x.role === "user");
    const text = typeof lastU?.content === "string" ? lastU.content : JSON.stringify(lastU?.content || "");
    return Response.json({ content: [{ type: "text", text: JSON.stringify(draftFor(text)) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?unhappy13b")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const mk = (w, e) => ({
  call: async (p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; },
  hook: async (cid, text) => { say(cid, text); const k = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + e.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28); waits.length = 0; await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + k, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: text }) }), e, ctx); await drain(); }
});
const A = mk(acad, env);
const fixes = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "make_it_right" && a.params.source === "unhappy" && (!cid || a.params.contact_id === cid));
const rec = () => ((DB.team_settings.find((x) => x.key === "unhappy_alerts") || {}).value) || {};

let r = await A.call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");

// 1. Two angry complaints: two alerts, two cards, each written to the alert log
await A.hook("ct1", "This is the second time you've cancelled on me. Really not happy.");
NOW = Z("2026-12-11T02:00:00Z");
await A.hook("ct2", "You cancelled on me with no notice, not happy at all.");
const fa = fixes("ct1")[0], fb = fixes("ct2")[0];
assert(fa && fb && fa.status === "pending" && fb.status === "pending", "two angry SMS complaints make two make-it-right cards waiting for approval (Ava, Ben)");
const log0 = Array.isArray(rec().log) ? rec().log : [];
assert(log0.length === 2 && fa && fb && log0.some((x) => x.card === fa.id) && log0.some((x) => x.card === fb.id) && log0.every((x) => x.channel === "sms" && x.at), "each alert is written to the alert log with its card (" + JSON.stringify(log0) + ")");
r = await A.call("/actions/" + (fa && fa.id) + "/approve", {});
assert(r.s === 200 && (DB.team_actions.find((a) => a.id === (fa && fa.id)) || {}).status === "done", "the owner approves Ava's make-it-right message (" + r.s + " " + JSON.stringify(r.j).slice(0, 120) + ")");

// 2. GET /value: 1 of 2 looked after
const cards0 = DB.team_actions.length, sent0 = sent.length, ais0 = ais.length, tg0 = tg.length;
r = await A.call("/value");
let v = r.j && r.j.unhappy;
assert(r.s === 200 && v && v.alerts === 2 && v.looked_after === 1, "GET /value counts one approved and one waiting as 1 of 2 (" + JSON.stringify(v) + ")");
assert(DB.team_actions.length === cards0 && sent.length === sent0 && ais.length === ais0 && tg.length === tg0, "Reading Value drafts nothing, sends nothing, alerts nobody and asks the AI nothing");

// 3. What counts and what doesn't
const mr = (id, cid, status, at, source = "unhappy") => ({ id, type: "ghl_followup", status, created_at: at, ...(status !== "pending" ? { decided_at: at } : {}), title: "Make it right with " + cid, params: { kind: "make_it_right", source, contact_id: cid, contact_name: cid, channel: "sms", send_type: "SMS", message: "Hi, I'm so sorry." } });
DB.team_actions.push(
  mr("cleo", "ct3", "rejected", "2026-12-12T02:00:00Z"),
  mr("rf1", "ctR", "done", "2026-12-12T03:00:00Z", "review_first"),
  mr("nov", "ctN", "done", "2026-11-20T02:00:00Z")
);
const st = DB.team_settings.find((x) => x.key === "unhappy_alerts");
st.value = { ...st.value, log: [...st.value.log, { at: "2026-12-13T02:00:00Z", card: null, channel: "phone" }, { at: "2026-12-12T02:00:00Z", card: "cleo", channel: "sms" }, { at: "2026-11-20T02:00:00Z", card: "nov", channel: "sms" }, { at: "2026-11-21T02:00:00Z", card: null, channel: "phone" }] };
NOW = Z("2026-12-18T02:00:00Z");
r = await A.call("/value");
v = r.j && r.j.unhappy;
assert(v && v.alerts === 4 && v.looked_after === 1, "December: Ava, Ben, Cleo (turned down: an alert, not looked after) and a call that couldn't make a card; Cleo's card isn't counted twice and a low-score make-it-right card isn't an unhappy alert (" + JSON.stringify(v) + ")");
assert(r.j && r.j.fixed_it && r.j.fixed_it.sent === 1, "...the low-score one stays in Fixed it (" + JSON.stringify(r.j && r.j.fixed_it) + ")");
r = await A.call("/value?month=last");
assert(r.j && r.j.unhappy && r.j.unhappy.alerts === 2 && r.j.unhappy.looked_after === 1, "November: its approved card and its cardless call alert (" + JSON.stringify(r.j && r.j.unhappy) + ")");
// approve Ben's later in the month
DB.team_actions.find((a) => a.id === fb.id).status = "done";

// 4. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await A.call("/value/report", {});
assert(r.s === 200 && r.j && r.j.ok && !r.j.empty, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 120) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(/Unhappy customers looked after: 2 of 4 got a make-it-right message/.test(rep), "The Telegram report says Unhappy customers looked after: 2 of 4 got a make-it-right message");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && /Unhappy customers looked after: 2 of 4/.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /Unhappy customers looked after: 2 of 4 got a make-it-right message/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");

// 5. Cards unreadable: the report waits. Only the log unreadable: the cards alone are counted
FAIL_CARDS = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await A.call("/value/report", {});
assert(!tg.slice(t1).some((t) => /What Command did for you/.test(t)), "With the make-it-right cards unreadable, no report goes out (it tries again next hour)");
assert(!((DB.team_settings.find((x) => x.key === "value_ledger") || {}).value || {}).sent, "...and December isn't marked as sent");
r = await A.call("/value?month=last");
assert(r.s === 200 && r.j && r.j.unhappy_error === true && r.j.unhappy == null, "Value still opens and says the unhappy customer alerts couldn't be read");
FAIL_CARDS = false;
FAIL_LOG = true;
r = await A.call("/value?month=last");
assert(r.j && r.j.unhappy && r.j.unhappy.alerts === 3 && r.j.unhappy.looked_after === 2 && r.j.unhappy.log_unread === true, "When only the alert log can't be read, the cards alone are counted and it says so (" + JSON.stringify(r.j && r.j.unhappy) + ")");
FAIL_LOG = false;
r = await A.call("/value/report", {});
assert(tg.slice(t1).some((t) => /What Command did for you in December 2026/.test(t) && /Unhappy customers looked after: 2 of 4/.test(t)), "Once they can be read the report goes, with the line");

// 6. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), env, ctx)).text();
const a = js.indexOf("// v469 value unhappy start"), b = js.indexOf("// v469 value unhappy end");
assert(a > 0 && b > a && js.includes("+ v469unhappy(d)") && js.indexOf("+ v469unhappy(d)") > js.indexOf("+ v446fixed(d)"), "A client's app ships the section on Value, under Fixed it");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v469unhappy;")(esc)(d);
let T = tile({ unhappy: { alerts: 2, looked_after: 1 } });
assert(/UNHAPPY CUSTOMERS LOOKED AFTER/.test(T) && /1 of 2 looked after/.test(T) && /2 unhappy customers this month, 1 sent a make-it-right message\./.test(T) && /still waiting for you or were turned down/.test(T), "Value shows 1 of 2 looked after");
T = tile({ unhappy: { alerts: 1, looked_after: 1 } });
assert(/1 of 1 looked after/.test(T) && /1 unhappy customer this month/.test(T) && !/still waiting/.test(T), "One reads as one, all looked after");
assert(/Couldn\u2019t read this month\u2019s unhappy customer alerts/.test(tile({ unhappy: null, unhappy_error: true })), "Unreadable cards say so on Value");
assert(tile({ unhappy: { alerts: 0, looked_after: 0 } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when there were none (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

// 7. Studio's own Command has no unhappy count
for (const k of Object.keys(DB)) DB[k] = [];
DB.team_settings.push({ key: "telegram", value: { chat_id: 7 } });
DB.team_actions.push(fa);
const studio = (await import(W + "?unhappy13b-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", STUDIO_TEST_KEY: "studio-key" };
r = await mk(studio, envS).call("/value");
assert(r.s === 200 && r.j && r.j.unhappy == null && !r.j.unhappy_error, "(" + r.s + " " + JSON.stringify(r.j && r.j.unhappy) + ") Studio's own Command: no unhappy customer count on Value");

console.log("unhappy looked after 13b: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
if (bad) for (const e of errs.slice(-6)) ce("  log:", e.slice(0, 300));
process.exit(bad ? 1 : 0);
