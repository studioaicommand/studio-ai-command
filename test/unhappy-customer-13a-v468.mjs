// v468 (PREMIUM 13a) Unhappy customer alert. On a client Command (Test Academy, Core plan: every plan has it) a message
// or phone call labelled a complaint with an unhappy or angry mood sends the owner ONE Telegram ("Unhappy customer:
// Ava Lane (SMS)", what they wrote, the number to ring) and ONE calm make-it-right approval card (in place of the usual
// reply card or phone follow-up card), never sent on its own even with texts on Auto-send. Once per person per 3 days.
// A calm complaint or a price check gives none; urgent words that already alerted for the same message stop it;
// Studio's own Command is unchanged. Everything mocked in memory.
// Fails on v467: an angry SMS complaint only gets the usual reply (auto-sent), no alert, no make-it-right card.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H;
const fresh = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto" } }], team_actions: [] });
let DB = fresh();
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in|lt)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
["Ava", "Ben", "Cleo", "Dev", "Eve", "Fay", "Gus"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000001" + i, email: f.toLowerCase() + "@example.com", tags: [] }; });
const LAST = {}, LOGS = [];
const at = (minsAgo) => new Date(Date.now() - minsAgo * 6e4).toISOString();
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const tg = [], sent = [];
// The draft the inbox gets back, with its label, by what the customer wrote
function draftFor(text) {
  if (/HANDOFF/.test(text)) return { reply: "", handoff: true, reason: "angry, wants the owner", intent: "client", label: { type: "complaint", mood: "angry", money: false, service: "" } };
  if (/cancelled on me|flooded|still waiting/i.test(text)) return { reply: "I'm really sorry about that, Ava. That's not good enough and I'll sort it today.", handoff: false, intent: "client", label: { type: "complaint", mood: "angry", money: false, service: "" } };
  if (/parking sign/i.test(text)) return { reply: "Thanks for the heads up, we'll fix the sign.", handoff: false, intent: "client", label: { type: "complaint", mood: "neutral", money: false, service: "" } };
  if (/how much/i.test(text)) return { reply: "The 6-week course is $180.", handoff: false, intent: "warm", label: { type: "price_check", mood: "neutral", money: true, service: "6-week course" } };
  return { reply: "Thanks!", handoff: false, intent: "client", label: { type: "existing_customer", mood: "happy", money: false, service: "" } };
}
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date(Date.now()).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings" || path === "studio_command_records") { const i = t.findIndex((x) => (path === "team_settings" ? x.key === r.key : x.id === r.id)); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (u.includes("/voice-ai/dashboard/call-logs")) return Response.json({ callLogs: LOGS.slice().reverse() });
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 }, s = JSON.stringify(body?.system || "");
    if (/You sort phone calls/.test(s)) { const angry = /angry/.test(JSON.stringify(body.messages)); return Response.json({ content: [{ type: "tool_use", id: "t1", name: "label_call", input: angry ? { type: "complaint", mood: "angry", money: false, service: "" } : { type: "other", mood: "neutral", money: false, service: "" } }], stop_reason: "tool_use", usage }); }
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    const msgs = body?.messages || [], lastU = [...msgs].reverse().find((x) => x.role === "user");
    const text = typeof lastU?.content === "string" ? lastU.content : JSON.stringify(lastU?.content || "");
    return Response.json({ content: [{ type: "text", text: JSON.stringify(draftFor(text)) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?unhappy13a")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const mk = (w, e) => ({
  call: async (p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; },
  hook: async (cid, text) => { say(cid, text); const k = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + e.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28); waits.length = 0; await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + k, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: text }) }), e, ctx); await drain(); }
});
const A = mk(acad, env);
const realNow = Date.now; let shift = 0; Date.now = () => realNow() + shift;
const fixes = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "make_it_right" && (!cid || a.params.contact_id === cid));
const replies = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === cid);
const unhappyTg = (from = 0) => tg.slice(from).filter((t) => /Unhappy customer/.test(String(t.text || "")));
const toCt = (cid) => sent.filter((x) => x.contactId === cid);
const STUDIO = /Studio|\bTy\b|Brazel/;

let r = await A.call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await A.call("/settings", { urgent_words: { words: ["flooded"] } });
assert(r.s === 200, "the owner saves an urgent word: flooded");

// 1. An angry SMS complaint: one alert, one make-it-right card, nothing sent, no usual reply card
let t0 = tg.length;
await A.hook("ct1", "This is the second time you've cancelled on me. Really not happy. See www.example.com");
let u = unhappyTg(t0);
assert(u.length === 1, "an angry SMS complaint sends the owner ONE unhappy customer alert (" + u.length + ")");
assert(u[0] && String(u[0].chat_id) === "7" && /Unhappy customer: Ava Lane \(SMS\)/.test(u[0].text) && /They wrote: .*cancelled on me/.test(u[0].text) && /Ring them: \+61400000010/.test(u[0].text), "it says who, the channel, what they wrote and the number to ring, to the owner's own chat");
assert(u[0] && !/www\.example\.com/.test(u[0].text) && !STUDIO.test(u[0].text), "a link in their words is made harmless; no Studio words");
let f = fixes("ct1");
assert(f.length === 1 && f[0].status === "pending" && f[0].params.source === "unhappy" && f[0].params.channel === "sms" && /really sorry/.test(f[0].params.message), "ONE make-it-right card waits for approval, carrying the calm reply the inbox drafted");
assert(!replies("ct1").length, "...in place of the usual reply card, so there is one card, not two");
assert(!toCt("ct1").length && !f[0].auto, "nothing is sent to Ava, even with texts on Auto-send");
assert(!STUDIO.test(JSON.stringify(f[0])), "no Studio words on the card");

// 2. The same message arriving twice makes no second card or alert
t0 = tg.length;
const again = LAST.ct1.body;
{ const k = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + env.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28); waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + k, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: "ct1", messageType: "SMS", body: again }) }), env, ctx); await drain(); }
assert(fixes("ct1").length === 1 && !replies("ct1").length && !unhappyTg(t0).length, "the same message again makes no second card and no second alert");

// 3. A calm complaint and a price check: no alert, no make-it-right card, the usual reply as before
t0 = tg.length;
await A.hook("ct2", "Your parking sign is a bit confusing, took me a while to find you.");
await A.hook("ct3", "How much is the 6-week course?");
assert(!unhappyTg(t0).length && !fixes("ct2").length && !fixes("ct3").length, "a calm complaint and a price check send no alert and make no make-it-right card");
assert(toCt("ct2").length === 1 && toCt("ct3").length === 1, "...and get the usual reply, auto-sent as before");

// 4. The same person again the next day: no second alert or card; the usual reply instead
shift = D;
t0 = tg.length;
await A.hook("ct1", "Still waiting to hear back, this is a joke.");
assert(!unhappyTg(t0).length && fixes("ct1").length === 1, "Ava again the next day: no second alert and no second card (once per person per 3 days)");
assert(replies("ct1").length === 1, "...her message gets the usual reply");

// 5. Urgent words already alerted for the same message: no unhappy alert on top
t0 = tg.length;
await A.hook("ct4", "The hall is flooded and nobody told us, I'm furious.");
assert(tg.slice(t0).some((x) => /Urgent: /.test(String(x.text || ""))), "an urgent word sends the urgent alert");
assert(!unhappyTg(t0).length && !fixes("ct4").length, "...and no unhappy alert or make-it-right card for the same message");

// 6. Handed to the owner (no reply drafted): the card carries a short fixed make-it-right note
t0 = tg.length;
await A.hook("ct5", "HANDOFF I want to talk to the owner right now.");
f = fixes("ct5");
assert(unhappyTg(t0).length === 1 && f.length === 1 && /so sorry about this/.test(f[0].params.message) && /it's Tess from Test Academy/.test(f[0].params.message), "a handed-over angry complaint: one alert and one card with a calm note in the owner's name");
assert(!replies("ct5").length, "...and no 'Needs you' card beside it");

// 7. After 3 days the same person can alert again
shift = 4 * D;
t0 = tg.length;
await A.hook("ct1", "You cancelled on me again!");
assert(unhappyTg(t0).length === 1 && fixes("ct1").length === 2, "after 3 days a new angry complaint from Ava alerts again with a new card");

// 8. A phone call labelled an angry complaint (the phone receptionist is on Growth): one alert, one make-it-right text card, no follow-up card
shift = 0;
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
LOGS.push({ id: "call-old", contactId: "ct7", fromNumber: "+61400000016", createdAt: at(600), duration: 30, summary: "Old call.", executedCallActions: [] });
r = await A.call("/phone/sync", {});
LOGS.push({ id: "call-a", contactId: "ct6", fromNumber: "+61400000015", createdAt: at(5), duration: 80, summary: "Fay was angry her class was moved without notice.", executedCallActions: [] });
LOGS.push({ id: "call-b", contactId: "ct7", fromNumber: "+61400000016", createdAt: at(4), duration: 50, summary: "Gus asked about the next course dates.", executedCallActions: [] });
t0 = tg.length;
const before = DB.team_actions.length;
r = await A.call("/phone/sync", {});
u = unhappyTg(t0);
assert(r.j && r.j.new === 2 && u.length === 1 && /Unhappy customer: Fay Lane \(phone call\)/.test(u[0].text) && /On the call: .*moved without notice/.test(u[0].text), "an angry complaint call sends ONE unhappy alert saying it was a phone call");
f = fixes("ct6");
assert(f.length === 1 && f[0].params.channel === "sms" && f[0].status === "pending" && /make it right/.test(f[0].params.message), "...and ONE make-it-right text card waiting for approval");
const newCards = DB.team_actions.slice(before).filter((a) => a.params && a.params.contact_id === "ct6");
assert(newCards.length === 1, "...in place of the usual phone follow-up card (" + newCards.length + ")");
assert(DB.team_actions.slice(before).some((a) => a.params && a.params.contact_id === "ct7"), "a calm call still gets its usual follow-up card");

// 9. Studio's own Command is unchanged: an angry complaint gets the usual reply, no unhappy alert
DB = fresh();
const studio = (await import(W + "?unhappy13a-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", STUDIO_TEST_KEY: "studio-key" };
const S = mk(studio, envS);
t0 = tg.length;
await S.hook("ct1", "This is the second time you've cancelled on me.");
assert(!unhappyTg(t0).length && !DB.team_actions.some((a) => a.params && a.params.kind === "make_it_right"), "Studio's own Command: no unhappy alert and no make-it-right card");

if (bad) { console.error(bad + " check(s) failed; " + n + " passed"); for (const e of errs.slice(-8)) ce("  log:", e.slice(0, 300)); process.exit(1); }
console.log("All " + n + " checks passed");
