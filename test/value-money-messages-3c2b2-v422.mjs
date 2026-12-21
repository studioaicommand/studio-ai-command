// v422 (PREMIUM 3c2b2) The month's messages that could have been money in the value report. Test Academy (a real
// client build, worker-client.mjs, Growth plan, Sydney time) has the same labelled inbox reply cards as v420/v421 plus
// Ola's earlier December message and Pat's in November. GET /value counts December's money messages, one per person
// (Sam, Fay, Gus, Ivy, Kim, Lee, Ola, Ned: not Dee who wrote that she booked, not Eve whom GoHighLevel shows booked,
// not Jay who is already on the money calls, not the spam or the call's text-back card) and how many were followed up
// (Lee, whose follow-up went; Gus's waiting one and Kim's turned-down one don't count). The report on the 1st
// (Telegram, the saved report, Tess's email) says "8 messages could have been money (asked about something you sell,
// not booked), 1 followed up" beside the calls line; when the reply cards can't be read the report waits instead of
// going without it; on Core there is no such line. The Value screen shows a section under the calls. Reading drafts
// nothing, sends nothing and asks no AI. No Studio words. Everything mocked in memory.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DBS = { "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_usage: [], studio_command_records: [] } };
const DB = DBS["sb-acad.test"];
let seq = 0, FAIL_REPLIES = false;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const CONTACTS = { ct2: { id: "ct2", firstName: "Sam", phone: "+61400000002", tags: [] }, ctI: { id: "ctI", firstName: "Ivy", phone: "+61400000011", tags: [], dnd: true }, ctK: { id: "ctK", firstName: "Kim", tags: [] }, ctF: { id: "ctF", firstName: "Fay", email: "fay@example.com", tags: [] }, ctG: { id: "ctG", firstName: "Gus", phone: "+61400000012", tags: [] }, ctL: { id: "ctL", firstName: "Lee", phone: "+61400000013", tags: [] } };
const APPTS = { ctE: [{ id: "ap1", appointmentStatus: "confirmed", dateAdded: "2026-12-16T05:00:00Z", startTime: "2026-12-19T23:00:00Z" }] };
const tg = [], sent = [], appReads = [], ais = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const D = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[path] || (D[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_REPLIES && path === "team_actions" && /type=eq\.ghl_reply&created_at=gte/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const ap = u.match(/\/contacts\/(ct\w+)\/appointments/); if (ap && m === "GET") { appReads.push(ap[1]); return Response.json({ events: APPTS[ap[1]] || [] }); }
    const cm = u.match(/\/contacts\/(ct\w+)(?:[?]|$)/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] || { id: cm[1], firstName: "X", tags: [] } });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [], pipelines: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { ais.push(1); const s = JSON.stringify(body?.system || "");
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, just checking in about the 6-week course. Want me to hold you a spot in January?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const acad = (await import(WC + "?mm422")).default;
const envA = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hour = async (env, iso) => { NOW = Z(iso); waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await drain(); };
const moneyTg = () => tg.filter((t) => /could have been money/i.test(t));
const fups = () => (DB.team_actions || []).filter((a) => a.type === "ghl_followup" && a.params && a.params.source === "money_list");
let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course, weekend classes and private sessions.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");

const L = (type, money, service, channel) => ({ type, word: type, mood: "neutral", money, service, channel, from: "draft", at: "x" });
const reply = (id, ct, name, channel, status, at, label) => ({ id, type: "ghl_reply", status, created_at: at, ...(status === "done" ? { decided_at: at } : {}), title: "Reply to " + name, params: { contact_id: ct, contact_name: name, channel, send_type: { sms: "SMS", ig: "IG", fb: "FB", email: "Email", chat: "Live_Chat" }[channel], message: "Thanks!", message_id: "m-" + id, inbound: name + " asked something", label } });
DB.team_actions.push(
  reply("r-sam0", "ct2", "Sam", "sms", "done", "2026-12-15T23:00:00Z", L("new_enquiry", true, "6-week course", "sms")),
  reply("r-sam", "ct2", "Sam", "sms", "done", "2026-12-16T00:00:00Z", L("price_check", true, "6-week course", "sms")),
  reply("r-dee", "ctD", "Dee", "ig", "done", "2026-12-16T01:00:00Z", L("new_enquiry", true, "Weekend class", "ig")),
  reply("r-dee2", "ctD", "Dee", "ig", "done", "2026-12-16T03:00:00Z", L("new_booking", false, "Weekend class", "ig")),
  reply("r-eve", "ctE", "Eve", "sms", "done", "2026-12-16T02:00:00Z", L("new_enquiry", true, "Private session", "sms")),
  reply("r-fay", "ctF", "Fay", "email", "pending", "2026-12-17T00:00:00Z", L("new_enquiry", true, "Private session", "email")),
  reply("r-gus", "ctG", "Gus", "sms", "done", "2026-12-16T04:00:00Z", L("price_check", true, "Weekend class", "sms")),
  reply("r-hal", "ctH", "Hal", "sms", "done", "2026-12-16T05:00:00Z", L("spam", false, "", "sms")),
  reply("r-ivy", "ctI", "Ivy", "sms", "done", "2026-12-16T05:30:00Z", L("new_enquiry", true, "Weekend class", "sms")),
  reply("r-kim", "ctK", "Kim", "ig", "done", "2026-12-16T06:30:00Z", L("new_enquiry", true, "6-week course", "ig")),
  reply("r-lee", "ctL", "Lee", "sms", "done", "2026-12-16T06:00:00Z", L("price_check", true, "6-week course", "sms")),
  reply("r-jay", "ctJ", "Jay", "sms", "done", "2026-12-16T07:00:00Z", L("new_enquiry", true, "Private session", "sms")),
  reply("r-ola", "ctO", "Ola", "sms", "done", "2026-12-03T00:00:00Z", L("new_enquiry", true, "Weekend class", "sms")),
  reply("r-ned", "ctN", "Ned", "email", "done", "2026-12-16T09:00:00Z", L("new_enquiry", true, "Private session", "email")),
  reply("r-pat", "ctP", "Pat", "sms", "done", "2026-11-20T00:00:00Z", L("price_check", true, "Weekend class", "sms")),
  { id: "r-callcard", type: "ghl_reply", status: "pending", created_at: "2026-12-16T08:00:00Z", params: { contact_id: "ctX", contact_name: "Xan", channel: "sms", message: "Thanks for calling", message_id: "call:cx", label: L("new_enquiry", true, "Weekend class", "sms") } },
  { id: "f-gus", type: "ghl_followup", status: "pending", created_at: "2026-12-17T04:00:00Z", params: { kind: "followup", step: 1, contact_id: "ctG", contact_name: "Gus", channel: "sms", send_type: "SMS", message: "Hi Gus, still keen on a weekend class?" } },
  { id: "f-lee", type: "ghl_followup", status: "done", created_at: "2026-12-17T06:00:00Z", decided_at: "2026-12-17T06:30:00Z", params: { kind: "followup", step: 1, contact_id: "ctL", contact_name: "Lee", channel: "sms", send_type: "SMS", message: "Hi Lee, any questions?" } },
  { id: "f-kim", type: "ghl_followup", status: "rejected", created_at: "2026-12-17T07:00:00Z", params: { kind: "followup", step: 1, contact_id: "ctK", contact_name: "Kim", channel: "ig", send_type: "IG", message: "Hi Kim!" } },
  { id: "f-ned", type: "ghl_followup", status: "pending", created_at: "2026-12-17T09:00:00Z", params: { kind: "followup", source: "money_list", step: 1, reply_id: "r-ned", contact_id: "ctN", contact_name: "Ned", channel: "email", send_type: "Email", subject: "Your private session", message: "Hi Ned,\n\nJust checking in." } },
  { id: "f-pat", type: "ghl_followup", status: "done", created_at: "2026-11-22T00:00:00Z", decided_at: "2026-11-22T01:00:00Z", params: { kind: "followup", step: 1, contact_id: "ctP", contact_name: "Pat", channel: "sms", send_type: "SMS", message: "Hi Pat!" } }
);
DB.studio_command_records.push({ id: "rec-jay", source: "call", external_key: "voiceai:cj", occurred_at: "2026-12-16T07:30:00Z", contact_id: "ctJ", content: "Call", metadata: { call_id: "cj", who: "Jay", from: "+61400000014", booked: false, summary: "Jay asked about private sessions.", label: { type: "new_enquiry", word: "New enquiry", mood: "neutral", money: true, service: "Private session" } } });

// 1. GET /value: December's money messages, one per person, and how many were followed up
const cards0 = DB.team_actions.length, sent0 = sent.length, ais0 = ais.length;
r = await call(envA, "/value");
const mm = r.j && r.j.money_messages;
assert(r.s === 200 && mm && mm.count === 8, "GET /value counts December's 8 messages that could have been money: Sam, Fay, Gus, Ivy, Kim, Lee, Ola and Ned (" + JSON.stringify(mm) + ")");
assert(mm && mm.followed_up === 1, "...and 1 followed up, Lee's (Gus's waiting follow-up and Kim's turned-down one don't count) (" + (mm && mm.followed_up) + ")");
assert(r.j && r.j.money_calls && r.j.money_calls.count === 1, "Jay is counted once, on the money calls (" + JSON.stringify(r.j && r.j.money_calls) + ")");
assert(appReads.includes("ctE"), "GoHighLevel is asked whether they've booked (Eve has, so she isn't counted)");
assert(DB.team_actions.length === cards0 && sent.length === sent0 && ais.length === ais0, "Reading Value drafts nothing, sends nothing and asks the AI nothing");
r = await call(envA, "/value?month=last");
assert(r.s === 200 && r.j && r.j.money_messages && r.j.money_messages.count === 1 && r.j.money_messages.followed_up === 1, "November had 1, Pat's, followed up (" + JSON.stringify(r.j && r.j.money_messages) + ")");

// 2. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await call(envA, "/value/report", {});
assert(r.s === 200 && r.j && r.j.ok && !r.j.empty, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 100) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(/8 messages could have been money \(asked about something you sell, not booked\), 1 followed up/.test(rep), "The Telegram report says 8 messages could have been money, 1 followed up");
assert(/1 call could have been money/.test(rep), "...beside the calls line (Jay)");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && /8 messages could have been money \(asked about something you sell, not booked\), 1 followed up/.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /8 messages could have been money/.test(html) && /1 followed up/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");

// 3. The reply cards can't be read: the report waits rather than go without the messages
FAIL_REPLIES = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await call(envA, "/value/report", {});
assert(!tg.slice(t1).some((t) => /What Command did for you/.test(t)), "With the reply cards unreadable, no report goes out (it tries again next hour)");
assert(!((DB.team_settings.find((x) => x.key === "value_ledger") || {}).value || {}).sent, "...and December isn't marked as sent");
r = await call(envA, "/value?month=last");
assert(r.s === 200 && r.j && r.j.money_messages_error === true && r.j.money_messages == null && r.j.partial !== true, "Value still opens, says the messages couldn't be read, and doesn't call the month unreadable");
FAIL_REPLIES = false;
r = await call(envA, "/value/report", {});
assert(tg.slice(t1).some((t) => /What Command did for you in December 2026/.test(t) && /8 messages could have been money/.test(t)), "Once they can be read the report goes, with the line");

// 4. Core: no money messages (same people as the money card)
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "core");
r = await call(envA, "/value?month=last");
assert(r.s === 200 && r.j && r.j.money_messages == null && !r.j.money_messages_error, "On Core, Value has no money messages (" + JSON.stringify(r.j && r.j.money_messages) + ")");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");

// 5. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), envA, ctx)).text();
const a = js.indexOf("// v422 value money messages start"), b = js.indexOf("// v422 value money messages end");
assert(a > 0 && b > a && js.includes("+ v422moneyMessages(d)") && js.indexOf("+ v422moneyMessages(d)") > js.indexOf("+ v418moneyCalls(d)"), "A client's app ships the money messages section on Value, under the calls");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v422moneyMessages;")(esc)(d);
let H = tile({ money_messages: { count: 8, followed_up: 1 } });
assert(/MESSAGES THAT COULD HAVE BEEN MONEY/.test(H) && /8 messages asked about something you sell and weren\u2019t booked/.test(H), "Value shows 8 messages that asked about something Tess sells and weren't booked");
assert(/1 followed up, 7 not followed up yet/.test(H) && /home screen/.test(H), "...1 followed up, 7 not yet, and where this week's are");
H = tile({ money_messages: { count: 1, followed_up: 1 } });
assert(/1 message asked about something you sell and wasn\u2019t booked/.test(H) && /1 followed up\./.test(H), "One message reads as one message, all followed up");
H = tile({ money_messages: { count: 3, followed_up: null } });
assert(/3 messages/.test(H) && /Couldn\u2019t check how many were followed up/.test(H), "An unknown followed-up number says so instead of 0");
H = tile({ money_messages: null, money_messages_error: true });
assert(/Couldn\u2019t read this month\u2019s messages/.test(H), "Unreadable messages say so on Value");
assert(tile({ money_messages: { count: 0, followed_up: 0 } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when there were none (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

console.log("value money messages 3c2b2: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
process.exit(bad ? 1 : 0);
