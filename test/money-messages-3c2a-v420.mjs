// v420 (PREMIUM 3c2a) Messages that could have been money join the weekly "could have been money" list. Test Academy
// (a real client build, worker-client.mjs, Growth plan, Sydney time) has a week of inbox reply cards labelled by v419.
// Only a message labelled money, whose sender hasn't written since that they booked and has no new GoHighLevel
// appointment, lands on the list, one line per person, and nobody already on the calls list: an SMS price question that
// never booked does; a DM that booked, a person with a new appointment, spam, a phone text-back card, last week's message
// and Jay (already on the calls) don't. Each shows the channel, service and where it stands. On Monday the owner's ONE
// Telegram lists the calls and the messages; Sam's SMS (reply sent days ago, no follow-up) gets one follow-up drafted
// as an approval card, never sent by itself even with follow-ups on automatic; someone who asked not to be contacted
// and an Instagram DM (outside Meta's 24 hours) get none. If the reply cards can't be read the list waits an hour.
// Approving Sam's follow-up sends one SMS to Sam. No Studio words. Everything mocked in memory.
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
const tg = [], sent = [], appReads = [];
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
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const ap = u.match(/\/contacts\/(ct\w+)\/appointments/); if (ap && m === "GET") { appReads.push(ap[1]); return Response.json({ events: APPTS[ap[1]] || [] }); }
    const cm = u.match(/\/contacts\/(ct\w+)(?:[?]|$)/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] || { id: cm[1], firstName: "X", tags: [] } });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [], pipelines: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || "");
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, just checking in about the 6-week course. Want me to hold you a spot in January?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const acad = (await import(WC + "?mm420")).default;
const envA = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hour = async (env, iso) => { NOW = Z(iso); waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await drain(); };
const moneyTg = () => tg.filter((t) => /could have been money/i.test(t));
const fups = () => (DB.team_actions || []).filter((a) => a.type === "ghl_followup" && a.params && a.params.source === "money_list");

let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course, weekend classes and private sessions.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");

// The week's inbox reply cards, labelled by v419 (as the inbox saves them)
const L = (type, money, service, channel) => ({ type, word: type, mood: "neutral", money, service, channel, from: "draft", at: "x" });
const reply = (id, ct, name, channel, status, at, label, extra = {}) => ({ id, type: "ghl_reply", status, created_at: at, title: "Reply to " + name, params: { contact_id: ct, contact_name: name, channel, send_type: { sms: "SMS", ig: "IG", fb: "FB", email: "Email", chat: "Live_Chat" }[channel], message: "Thanks!", message_id: "m-" + id, inbound: name + " asked something", label, ...extra } });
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
  reply("r-old", "ctO", "Ola", "sms", "done", "2026-12-10T00:00:00Z", L("new_enquiry", true, "Weekend class", "sms")),
  { id: "r-callcard", type: "ghl_reply", status: "pending", created_at: "2026-12-16T08:00:00Z", params: { contact_id: "ctX", contact_name: "Xan", channel: "sms", message: "Thanks for calling", message_id: "call:cx", label: L("new_enquiry", true, "Weekend class", "sms") } },
  { id: "f-gus", type: "ghl_followup", status: "pending", created_at: "2026-12-17T04:00:00Z", params: { kind: "followup", step: 1, contact_id: "ctG", contact_name: "Gus", channel: "sms", send_type: "SMS", message: "Hi Gus, still keen on a weekend class?" } },
  { id: "f-lee", type: "ghl_followup", status: "done", created_at: "2026-12-17T06:00:00Z", params: { kind: "followup", step: 1, contact_id: "ctL", contact_name: "Lee", channel: "sms", send_type: "SMS", message: "Hi Lee, any questions?" } }
);
// Jay also rang about a private session and wasn't booked: he is on the calls list
DB.studio_command_records.push({ id: "rec-jay", source: "call", external_key: "voiceai:cj", occurred_at: "2026-12-16T07:30:00Z", contact_id: "ctJ", content: "Call", metadata: { call_id: "cj", who: "Jay", from: "+61400000014", booked: false, summary: "Jay asked about private sessions.", label: { type: "new_enquiry", word: "New enquiry", mood: "neutral", money: true, service: "Private session" } } });

// 1. The list
r = await call(envA, "/phone/money?days=7");
assert(r.s === 200 && r.j && r.j.ok, "GET /phone/money answers (" + r.s + " " + JSON.stringify(r.j).slice(0, 120) + ")");
const M = (r.j && r.j.messages) || [];
const who = M.map((x) => x.who).sort().join(",");
assert(who === "Fay,Gus,Ivy,Kim,Lee,Sam", "Messages on the list: Sam, Fay, Gus, Ivy, Kim and Lee; not Dee (booked by DM), Eve (new appointment), Hal (spam), the phone text-back card, Ola (last week) or Jay (already on the calls) (" + who + ")");
assert(r.j.messages_total === 6 && r.j.total === 1 && (r.j.calls || []).map((c) => c.who).join() === "Jay", "6 messages and Jay's call (" + (r.j && r.j.messages_total) + ", " + (r.j && r.j.total) + ")");
const by = Object.fromEntries(M.map((x) => [x.who, x]));
assert(M.filter((x) => x.who === "Sam").length === 1 && by.Sam.id === "r-sam", "Sam is listed once, from his newest message");
assert(by.Sam && by.Sam.kind === "message" && by.Sam.channel === "sms" && by.Sam.channel_word === "SMS" && by.Sam.service === "6-week course" && by.Sam.state === "none" && !by.Sam.text_back, "Sam's SMS shows the channel, the service and no follow-up yet");
assert(by.Fay && by.Fay.state === "reply_waiting" && by.Fay.channel_word === "Email", "Fay's email shows her reply is still waiting for Tess's OK");
assert(by.Gus && by.Gus.state === "waiting" && by.Gus.text_back && by.Gus.text_back.id === "f-gus" && /still keen/.test(by.Gus.text_back.message), "Gus's shows his follow-up waiting for Tess's OK, with the words");
assert(by.Lee && by.Lee.state === "followed" && by.Kim && by.Kim.channel_word === "Instagram", "Lee's shows followed up; Kim's is an Instagram DM");
assert(r.j.messages_open === 5, "Five are still open (all but Lee): " + r.j.messages_open);
assert(M[0] && M[0].who === "Fay", "Newest first");
assert(!fups().length && !sent.length, "Reading the list drafts nothing and sends nothing");

// 2. The reply cards can't be read: the calls still show
FAIL_REPLIES = true;
r = await call(envA, "/phone/money?days=7");
assert(r.s === 200 && r.j && r.j.total === 1 && r.j.messages_error === true && !(r.j.messages || []).length, "If the reply cards can't be read, the calls still show and the list says the messages are missing");

// 3. Follow-ups on automatic must not change anything for the money list
let st = DB.team_settings.find((x) => x.key === "inbox"); if (st) st.value = { ...(st.value || {}), followup: "auto" }; else DB.team_settings.push({ key: "inbox", value: { sms: "approve", ig: "approve", fb: "approve", chat: "approve", followup: "auto" } });

// 4. Monday 8am Sydney with the reply cards unreadable: nothing is sent, tried again
tg.length = 0;
await hour(envA, "2026-12-20T21:00:00Z"); // Mon 21 Dec 8am Sydney
assert(!moneyTg().length && !fups().length, "With the reply cards unreadable no list goes and nothing is drafted (" + moneyTg().length + ")");
FAIL_REPLIES = false;

// 5. Next run: ONE Telegram with the calls and the messages
await hour(envA, "2026-12-20T21:30:00Z"); // still 8am Sydney
const mt = moneyTg();
assert(mt.length === 1, "The owner gets one Telegram with the week's money calls and messages (" + mt.length + ")");
const t0 = mt[0] || "";
assert(/Calls that could have been money this week: 1/.test(t0) && /Jay/.test(t0), "...with Jay's call");
assert(/Messages that could have been money this week: 6/.test(t0), "...and the 6 messages");
assert(/Sam/.test(t0) && /Fay/.test(t0) && /Gus/.test(t0) && /Ivy/.test(t0) && /Kim/.test(t0) && /Lee/.test(t0) && !/Dee|Eve|Hal|Ola|Xan/.test(t0), "...naming Sam, Fay, Gus, Ivy, Kim and Lee, and nobody else");
assert(/SMS/.test(t0) && /Instagram/.test(t0) && /6-week course/.test(t0) && /your reply is waiting for your OK/.test(t0) && /followed up/.test(t0), "...with the channel, service and where each stands");
assert(/approve their text-back and follow-up cards\. Nothing is sent without your OK/.test(t0), "...and says nothing is sent without Tess's OK");
assert(!/Studio Flow|\bTy\b|Brazel/.test(t0), "No Studio words in the list");
const fs = fups();
assert(fs.length === 1 && fs[0].params.contact_id === "ct2" && fs[0].status === "pending" && fs[0].params.reply_id === "r-sam" && /6-week course/.test(fs[0].params.message) && fs[0].params.send_type === "SMS", "Sam's SMS gets one follow-up drafted, waiting for Tess's OK (" + fs.length + ")");
assert(!fs[0] || (!fs[0].auto && fs[0].status === "pending"), "...not sent by itself, though follow-ups are on automatic");
assert(!fs.some((f) => ["ctI", "ctK", "ctF", "ctG", "ctL"].includes(f.params.contact_id)), "No follow-up for Ivy (asked not to be contacted), Kim (Instagram, outside 24 hours), Fay (reply still waiting), Gus (one waiting) or Lee (already followed up)");
assert(!sent.length, "No text or email is sent to any customer (" + sent.length + ")");
assert(tg.some((t) => /Sam/.test(t) && !/could have been money/i.test(t)), "Sam's follow-up card goes to Tess on its own for her OK");
assert(!/Studio Flow|\bTy\b/.test(fs[0] ? fs[0].title + fs[0].reason + fs[0].params.message : ""), "No Studio words on the follow-up card");

// 6. Once a week, and never a second follow-up for the same message
await hour(envA, "2026-12-20T21:45:00Z"); // 8:45am, before the day's usual follow-ups start at 9
assert(moneyTg().length === 1 && fups().length === 1, "Later Monday runs don't send the list again or draft a second follow-up");
r = await call(envA, "/phone/money?days=7");
const sam2 = ((r.j && r.j.messages) || []).find((x) => x.who === "Sam");
assert(sam2 && sam2.state === "waiting" && sam2.text_back && sam2.text_back.id === (fs[0] && fs[0].id), "The list now shows Sam's follow-up waiting for Tess's OK");

// 7. Tess approves Sam's follow-up: one SMS to Sam
NOW = Z("2026-12-20T21:50:00Z");
r = fs[0] ? await call(envA, "/actions/" + fs[0].id + "/approve", {}) : { s: 0 };
assert(r.s === 200 && sent.length === 1 && sent[0].contactId === "ct2" && sent[0].type === "SMS" && /6-week course/.test(sent[0].message), "Approving it sends one SMS to Sam (" + r.s + " " + JSON.stringify(r.j).slice(0, 100) + ")");

console.log(bad ? "money messages 3c2a: " + bad + " failed" : "money messages 3c2a: all " + n + " passed");
if (bad) process.exit(1);
