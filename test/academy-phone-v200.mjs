// v200 Test Academy: the phone receptionist journey. Calls the AI phone receptionist answered on a client copy land in
// the client's Inbox (Phone calls) and the owner's own Telegram, and a call that wasn't booked becomes a follow-up in
// the owner's approvals: a text back written from the client's own brief and offers, or a "Call back" card for urgent
// calls. Nothing is sent until the owner approves, nobody who opted out is contacted, nothing mentions Studio or Ty,
// nothing goes to Ty's chat, and Studio's own Command behaves as before (no follow-up cards).
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const seed = (chat) => ({ team_settings: [{ key: "telegram", value: { chat_id: chat } }, { key: "phone_status", value: { ok: true, at: new Date().toISOString() } }] });
const DBS = { "sb-academy.test": seed(7), "sb-studio.test": seed(9) };
const sent = [], tg = [], systems = []; let seq = 0, credit = true;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true;
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const at = (mins) => new Date(Date.now() - mins * 6e4).toISOString();
let LOGS = [
  { id: "call-a", contactId: "ct1", fromNumber: "+61400000001", createdAt: at(30), duration: 140, summary: "Sam asked how much the beginners meditation course costs and when the next one starts. Didn't book yet.", transcript: [{ role: "bot", content: "Thanks for calling Test Academy." }, { role: "user", content: "How much is the beginners course?" }], executedCallActions: [] },
  { id: "call-b", contactId: "ct2", fromNumber: "+61400000002", createdAt: at(25), duration: 200, summary: "Jo booked the intro class for Tuesday.", executedCallActions: [{ actionType: "APPOINTMENT_BOOKING" }] },
  { id: "call-c", contactId: "ct3", fromNumber: "+61400000003", createdAt: at(20), duration: 90, summary: "Lee is upset about a refund for the retreat and wants someone to call back straight away.", executedCallActions: [] },
  { id: "call-d", contactId: "ct4", fromNumber: "+61400000004", createdAt: at(15), duration: 60, summary: "Kim asked about corporate workshops.", executedCallActions: [] },
  { id: "call-t", contactId: "ct1", createdAt: at(10), duration: 30, summary: "Test call", trialCall: true, executedCallActions: [] }
];
const CONTACTS = { ct1: { id: "ct1", firstName: "Sam", phone: "+61400000001", tags: [] }, ct2: { id: "ct2", firstName: "Jo", phone: "+61400000002", tags: [] }, ct3: { id: "ct3", firstName: "Lee", phone: "+61400000003", tags: [] }, ct4: { id: "ct4", firstName: "Kim", phone: "+61400000004", tags: ["outreach-opted-out"] }, ct5: { id: "ct5", firstName: "Ash", phone: "+61400000005", tags: [] } };
const CREDIT_ERR = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings" || path === "studio_command_records") { const i = t.findIndex((x) => (path === "team_settings" ? x.key === r.key : x.id === r.id)); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/voice-ai/dashboard/call-logs")) return Response.json({ callLogs: LOGS.slice().reverse() });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = u.match(/\/contacts\/(ct\d)(?:[/?]|$)/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || ""); systems.push(s);
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    if (!credit) return Response.json(CREDIT_ERR, { status: 400 });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, thanks for calling Test Academy.\n\nThe beginners course is $390 and the next one starts in January. Want me to save you a spot?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?c")).default, studio = (await import(W + "?s")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test", PHONE_NO_RETRY: "1" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app", PHONE_NO_RETRY: "1" };
const go = async (w, env, origin, key, path, b, auth = true) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { ...(auth ? { Authorization: "Bearer " + key } : {}), "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const C = (p, b, a) => go(client, envC, "https://academy.test", "academy-key", p, b, a), S = (p, b, a) => go(studio, envS, "https://studioflowandsystems.app", "studio-key", p, b, a);
const DB = DBS["sb-academy.test"], SDB = DBS["sb-studio.test"];
const cards = (db) => (db.team_actions || []).filter((a) => a.type === "ghl_reply");

credit = true;
await C("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course, a Vedic meditation retreat in Bali each May, and corporate workshops.", booking_link: "https://academy.test/book", modules: {} });
await setPlan(client, envC, "https://academy.test", "growth");
await C("/api/v1/team/client-offers", { items: [{ name: "Beginners Meditation course", price: "$390", details: "6 weeks, Tuesday evenings" }] });

// 1. GHL's post-call workflow pings the client's Inbox webhook
const pc = await C("/api/v1/team/phone/calls");
const hook = String(pc.j.hook || "");
assert(pc.s === 200 && hook.startsWith("https://academy.test/api/v1/inbox/ghl/"), "Inbox › Phone calls shows the client's own webhook link");
tg.length = 0; systems.length = 0;
const h = await C(hook.replace("https://academy.test", ""), { event: "call", locationId: "loc-academy" }, false);
assert(h.s === 200, "The client's Inbox webhook accepts the call event (" + h.s + ")");
const recs = (DB.studio_command_records || []).filter((r) => r.source === "call");
assert(recs.length === 4, "Four real calls are filed in the client's Inbox; the GHL test call is ignored (" + recs.length + ")");
const list = await C("/api/v1/team/phone/calls");
assert(list.j.calls?.length === 4 && list.j.totals?.booked === 1 && list.j.totals?.urgent === 1, "Phone calls list: 4 calls, 1 booked, 1 urgent");

// 2. The follow-ups in the owner's approvals
const cs = cards(DB);
const a = cs.find((x) => x.params?.contact_id === "ct1"), c3 = cs.find((x) => x.params?.contact_id === "ct3");
assert(cs.length === 2, "Two follow-ups wait for the owner (not booked + urgent); the booked caller and the opted-out caller get none (" + cs.length + ")");
assert(a && a.status === "pending" && a.params.channel === "sms" && a.params.send_type === "SMS" && /\$390/.test(a.params.message) && /Text back Sam after their call/.test(a.title), "Sam's call becomes a text back for approval, quoting the client's own price: " + (a && a.title));
assert(c3 && c3.params.handoff === true && !c3.params.message && /Call back: Lee/.test(c3.title), "Lee's urgent call becomes a 'Call back' card with no words to send: " + (c3 && c3.title));
assert(!cs.some((x) => x.params?.contact_id === "ct4"), "Kim (opted out) is never offered a text back");
assert(!sent.length, "Nothing was sent to any caller without the owner's OK");
const sys = systems.find((x) => /THIS MESSAGE: This person rang Test Academy/.test(x)) || "";
assert(sys && /Beginners Meditation course/.test(sys) && /\$390/.test(sys) && /sent to Test Academy/.test(sys), "The text back is written from Test Academy's own brief and offers");
assert(!/Studio Flow|HAND TO TY|TY \(THE OWNER\)|call with Ty/.test(sys), "No Studio or Ty wording in the follow-up prompt");
const owner = tg.filter((t) => /^7:/.test(t)).join("\n");
assert(/Text back Sam after their call/.test(owner) && /Call back: Lee/.test(owner) && /Phone AI took a call/.test(owner), "The owner gets the call alerts and both approval cards in their own Telegram");
assert(!tg.some((t) => /^9:/.test(t)), "Nothing from the client's calls reaches Ty's Studio chat");
assert(!/Studio Flow|\bTy\b/.test(owner), "The owner's Telegram never mentions Studio or Ty");
const pend = await C("/api/v1/team/actions?status=pending");
assert(JSON.stringify(pend.j).includes("Text back Sam after their call"), "The text back is also in the web Inbox approvals");

// 3. The same calls again: no duplicates
await C(hook.replace("https://academy.test", ""), { event: "call" }, false);
assert(cards(DB).length === 2 && (DB.studio_command_records || []).filter((r) => r.source === "call").length === 4, "A second ping doesn't file or draft anything twice");

// 4. The owner approves: only then is the text sent, to Sam only
const ap = await C("/api/v1/team/actions/" + a.id + "/approve", {});
assert(ap.s === 200 && sent.length === 1 && sent[0].contactId === "ct1" && sent[0].type === "SMS" && /\$390/.test(sent[0].message), "Approving sends one SMS to Sam (" + ap.s + ")");

// 5. A new call while the AI is out of credit: still lands, as a Call back card, no crash
credit = false;
LOGS.push({ id: "call-e", contactId: "ct5", fromNumber: "+61400000005", createdAt: at(5), duration: 80, summary: "Ash asked about weekend classes.", executedCallActions: [] });
const h2 = await C(hook.replace("https://academy.test", ""), { event: "call" }, false);
const e = cards(DB).find((x) => x.params?.contact_id === "ct5");
assert(h2.s === 200 && e && e.params.handoff === true && /Call back: Ash/.test(e.title) && /AI is paused/.test(e.reason), "With the AI paused the call still lands and Tess is asked to ring Ash back");
assert(sent.length === 1, "...and nothing is sent");

// 6. Studio's own Command: calls are filed and alerted as before, no follow-up cards
credit = true; LOGS = LOGS.filter((l) => l.id !== "call-e");
const sp = await S("/api/v1/team/phone/sync", {});
assert(sp.j.ok && sp.j.new === 4, "Studio's own Command files the same calls (" + JSON.stringify(sp.j).slice(0, 80) + ")");
assert(!cards(SDB).length, "Studio's own Command makes no follow-up cards (unchanged)");
console.log("academy phone: all passed");
