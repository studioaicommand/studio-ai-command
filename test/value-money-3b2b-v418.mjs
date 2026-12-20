// v418 (PREMIUM 3b2b) The month's calls that could have been money in the value report. Test Academy (a real client
// build, worker-client.mjs, Growth plan, Sydney time) has the same December of labelled phone calls as v416/v417: Sam
// (no text-back yet), Ash (a text-back waiting for Tess), Lu (asked not to be contacted), Mo (texted back) and, earlier
// in the month, Bo (asked about private sessions). GET /value gives the month's money calls (5) and how many were
// followed up (1, Mo); last month has none. The value report on the 1st (Telegram, the saved report and Tess's email)
// says "5 calls could have been money (asked about something you sell, not booked), 1 followed up"; when the text-back
// cards can't be read it still goes out, without a followed-up number. The Value screen shows the same, and nothing when
// there were none. Reading it asks no AI, drafts and sends nothing. No Studio words. Everything mocked in memory.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-17T01:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DBS = { "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_usage: [] } };
const DB = DBS["sb-acad.test"];
let seq = 0;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const at = (iso) => iso;
let LOGS = [
  { id: "call-a", contactId: "ct1", fromNumber: "+61400000001", createdAt: at("2026-12-16T23:00:00Z"), duration: 140, summary: "Jo booked the beginners meditation course intro for Tuesday.", executedCallActions: [{ actionType: "APPOINTMENT_BOOKING" }] },
  { id: "call-b", contactId: "ct2", fromNumber: "+61400000002", createdAt: at("2026-12-16T23:10:00Z"), duration: 120, summary: "Sam asked how much the 6-week course is and when it starts. Didn't book.", executedCallActions: [] },
  { id: "call-c", contactId: "ct3", fromNumber: "+61400000003", createdAt: at("2026-12-16T23:20:00Z"), duration: 20, summary: "Automated message about lowering your energy bills. No caller.", executedCallActions: [] },
  { id: "call-old", contactId: "ct9", fromNumber: "+61400000009", createdAt: at("2026-12-10T23:00:00Z"), duration: 60, summary: "Bo asked about private sessions.", executedCallActions: [] }
];
const CONTACTS = { ct1: { id: "ct1", firstName: "Jo", phone: "+61400000001", tags: [] }, ct2: { id: "ct2", firstName: "Sam", phone: "+61400000002", tags: [] }, ct3: { id: "ct3", firstName: "Robo", phone: "+61400000003", tags: [] }, ct4: { id: "ct4", firstName: "Ash", phone: "+61400000004", tags: [] }, ct5: { id: "ct5", firstName: "Kai", phone: "+61400000005", tags: [] }, ct6: { id: "ct6", firstName: "Lu", phone: "+61400000006", tags: [], dnd: true }, ct7: { id: "ct7", firstName: "Mo", phone: "+61400000007", tags: [] }, ct9: { id: "ct9", firstName: "Bo", phone: "+61400000009", tags: [] } };
const tg = [], sent = [], ais = []; let CARDS_DOWN = false;
const LABELS = [
  [/Jo booked/, { type: "new_booking", mood: "happy", money: false, service: "Beginners Meditation course" }],
  [/6-week course/, { type: "price_check", mood: "neutral", money: true, service: "Beginners Meditation course" }],
  [/energy bills/, { type: "spam", mood: "neutral", money: false, service: "" }],
  [/private sessions/, { type: "new_enquiry", mood: "neutral", money: true, service: "Private session" }],
  [/Ash asked/, { type: "new_enquiry", mood: "happy", money: true, service: "Weekend class" }],
  [/Kai asked/, { type: "new_enquiry", mood: "neutral", money: true, service: "Weekend class" }],
  [/Kai booked/, { type: "new_booking", mood: "happy", money: false, service: "Weekend class" }],
  [/Lu asked/, { type: "price_check", mood: "neutral", money: true, service: "Weekend class" }],
  [/Mo asked/, { type: "new_enquiry", mood: "neutral", money: true, service: "Beginners Meditation course" }]
];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { if (CARDS_DOWN && m === "GET" && /team_actions\?/.test(u) && /message_id=in\./.test(decodeURIComponent(u))) return new Response("bad", { status: 400 }); const D = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[path] || (D[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings" || path === "studio_command_records") { const i = t.findIndex((x) => (path === "team_settings" ? x.key === r.key : x.id === r.id)); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (u.includes("/voice-ai/dashboard/call-logs")) return Response.json({ callLogs: LOGS.slice().reverse() });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = u.match(/\/contacts\/(ct\d)(?:[/?]|$)/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [], pipelines: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { ais.push(1); const s = JSON.stringify(body?.system || "");
    if (/You sort phone calls/.test(s)) {
      const q = String(body.messages?.[0]?.content || "");
      const hit = LABELS.find(([re]) => re.test(q));
      return Response.json({ model: "claude-haiku-5-5", content: [{ type: "tool_use", id: "t1", name: "label_call", input: hit ? hit[1] : { type: "other", mood: "neutral", money: false, service: "" } }], stop_reason: "tool_use", usage: { input_tokens: 600, output_tokens: 40 } });
    }
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi, thanks for calling Test Academy. Happy to help you find a spot, want me to save you one?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const acad = (await import(WC + "?money418")).default;
const envA = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hour = async (env, iso) => { NOW = Z(iso); waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await drain(); };
const card = (callId) => (DB.team_actions || []).find((a) => a.type === "ghl_reply" && a.params && a.params.message_id === "call:" + callId);
const moneyTg = () => tg.filter((t) => /could have been money/i.test(t));

let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course, weekend classes and private sessions.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");
await call(envA, "/client-offers", { items: [{ name: "Beginners Meditation course", price: "$390" }, { name: "Weekend class", price: "$40" }, { name: "Private session", price: "$120" }] });

// 1. The very first sync files its calls quietly: labelled, but no follow-up cards
r = await call(envA, "/phone/sync", {});
assert(r.j && r.j.ok && r.j.new === 4, "The first four calls are filed (" + JSON.stringify(r.j).slice(0, 80) + ")");
assert(!card("call-b"), "The first, quiet sync makes no text-back card for Sam");

// 2. Later calls in the week: follow-up cards as usual
NOW = Z("2026-12-18T01:00:00Z");
LOGS.push(
  { id: "call-d", contactId: "ct4", fromNumber: "+61400000004", createdAt: at("2026-12-17T22:00:00Z"), duration: 80, summary: "Ash asked about weekend classes for two.", executedCallActions: [] },
  { id: "call-e", contactId: "ct5", fromNumber: "+61400000005", createdAt: at("2026-12-17T22:10:00Z"), duration: 60, summary: "Kai asked about weekend classes.", executedCallActions: [] },
  { id: "call-f", contactId: "ct5", fromNumber: "+61400000005", createdAt: at("2026-12-17T23:30:00Z"), duration: 90, summary: "Kai booked a weekend class for Saturday.", executedCallActions: [{ actionType: "APPOINTMENT_BOOKING" }] },
  { id: "call-g", contactId: "ct6", fromNumber: "+61400000006", createdAt: at("2026-12-17T23:40:00Z"), duration: 60, summary: "Lu asked how much weekend classes are.", executedCallActions: [] },
  { id: "call-h", contactId: "ct7", fromNumber: "+61400000007", createdAt: at("2026-12-17T23:50:00Z"), duration: 60, summary: "Mo asked when the next beginners course starts.", executedCallActions: [] });
r = await call(envA, "/phone/sync", {});
assert(r.j && r.j.new === 5, "Five more calls are filed (" + JSON.stringify(r.j).slice(0, 80) + ")");
assert(card("call-d") && card("call-d").status === "pending" && card("call-d").params.message, "Ash's call gets its text-back card, waiting for Tess");
assert(card("call-h") && !card("call-g"), "Mo gets a text-back card; Lu, who asked not to be contacted, gets none");
card("call-h").status = "done"; // Tess approved Mo's text-back and it went
const sentBefore = sent.length;

// 3. The list: only the money calls nobody booked, with where each text-back stands
r = await call(envA, "/phone/money?days=7");
assert(r.s === 200 && r.j && r.j.ok, "GET /phone/money answers (" + r.s + " " + JSON.stringify(r.j).slice(0, 120) + ")");
const L = (r.j && r.j.calls) || [];
const who = L.map((c) => c.who).sort().join(",");
assert(who === "Ash,Lu,Mo,Sam", "Only Sam, Ash, Lu and Mo are on the list: not the booked call, the spam, Kai who rang back and booked, or last week's call (" + who + ")");
assert(r.j.total === 4, "The week's total is 4 (" + (r.j && r.j.total) + ")");
const by = Object.fromEntries(L.map((c) => [c.who, c]));
assert(by.Sam && by.Sam.service === "Beginners Meditation course" && by.Sam.call_back === "tel:+61400000002" && by.Sam.state === "none" && !by.Sam.text_back, "Sam's call shows the service, a call-back link and no text-back yet");
assert(by.Ash && by.Ash.state === "waiting" && by.Ash.text_back && by.Ash.text_back.status === "pending" && /thanks for calling/i.test(by.Ash.text_back.message), "Ash's call shows its text-back waiting for Tess, with the words");
assert(by.Mo && by.Mo.state === "texted" && by.Lu && by.Lu.state === "none", "Mo's shows texted back; Lu's has none");
assert(L[0] && L[0].who === "Mo" && L[L.length - 1].who === "Sam", "Newest call first");
assert(r.j.open === 3, "Three are still open (Sam, Ash and Lu): " + r.j.open);
assert(!card("call-b"), "Reading the list drafts nothing");



// 4. The month on Value: 5 money calls this December (Bo's earlier call counts for the month), 1 followed up (Mo)
const cardsBefore = (DB.team_actions || []).length, aisBefore = ais.length, sentBefore2 = sent.length;
r = await call(envA, "/value");
const mc = r.j && r.j.money_calls;
assert(r.s === 200 && mc && mc.count === 5, "GET /value counts December's 5 calls that could have been money: Sam, Ash, Lu, Mo and Bo (" + JSON.stringify(mc) + ")");
assert(mc && mc.followed_up === 1, "...and 1 followed up with a text back, Mo's (" + (mc && mc.followed_up) + ")");
const callLine = ((r.j && r.j.lines) || []).find((l) => l.key === "call");
assert(callLine && callLine.count === 9, "The rest of the ledger is unchanged: 9 calls answered by the Phone AI (" + (callLine && callLine.count) + ")");
assert((DB.team_actions || []).length === cardsBefore && sent.length === sentBefore2 && ais.length === aisBefore, "Reading Value drafts nothing, sends nothing and asks the AI nothing");
r = await call(envA, "/value?month=last");
assert(r.s === 200 && r.j && r.j.money_calls && r.j.money_calls.count === 0, "November had none (" + JSON.stringify(r.j && r.j.money_calls) + ")");
card("call-d").status = "rejected";
r = await call(envA, "/value");
assert(r.j && r.j.money_calls && r.j.money_calls.count === 5 && r.j.money_calls.followed_up === 1, "A text-back Tess turned down doesn't count as followed up");
card("call-d").status = "pending";

// 5. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await call(envA, "/value/report", {});
assert(r.s === 200 && r.j && r.j.ok, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 100) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(/5 calls could have been money \(asked about something you sell, not booked\), 1 followed up/.test(rep), "The Telegram report says 5 calls could have been money, 1 followed up");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && /5 calls could have been money \(asked about something you sell, not booked\), 1 followed up/.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /5 calls could have been money/.test(html) && /1 followed up/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");
assert(ais.length === aisBefore, "The report asks the AI nothing for this line");

// 6. The text-back cards can't be read: the report still goes out, with no followed-up number
CARDS_DOWN = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await call(envA, "/value/report", {});
const rep2 = tg.slice(t1).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(r.j && r.j.ok && /5 calls could have been money \(asked about something you sell, not booked\)\n/.test(rep2) && !/followed up/.test(rep2), "With the text-back cards unreadable the report still goes, saying 5 calls and no followed-up number");
r = await call(envA, "/value?month=last");
assert(r.j && r.j.money_calls && r.j.money_calls.count === 5 && r.j.money_calls.followed_up === null && r.j.partial !== true, "...and Value (December) shows the count with the followed-up number unknown, without calling the month unreadable");
CARDS_DOWN = false;

// 7. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), envA, ctx)).text();
const a = js.indexOf("// v418 value money calls start"), b = js.indexOf("// v418 value money calls end");
assert(a > 0 && b > a && js.includes("+ v418moneyCalls(d)"), "A client's app ships the money calls section on Value");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v418moneyCalls;")(esc)(d);
let H = tile({ money_calls: { count: 5, followed_up: 1 } });
assert(/CALLS THAT COULD HAVE BEEN MONEY/.test(H) && /5 calls asked about something you sell and weren\u2019t booked/.test(H), "Value shows 5 calls that asked about something Tess sells and weren't booked");
assert(/1 followed up with a text back, 4 not followed up yet/.test(H) && /Phone calls/.test(H), "...1 followed up, 4 not yet, and where the full list is");
H = tile({ money_calls: { count: 1, followed_up: 1 } });
assert(/1 call asked about something you sell and wasn\u2019t booked/.test(H) && /1 followed up with a text back\./.test(H), "One call reads as one call, all followed up");
H = tile({ money_calls: { count: 3, followed_up: null } });
assert(/3 calls/.test(H) && /Couldn\u2019t check how many were followed up/.test(H), "An unknown followed-up number says so instead of 0");
assert(tile({ money_calls: { count: 0, followed_up: 0 } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when there were none (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

console.log("value money calls 3b2b: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
process.exit(bad ? 1 : 0);
