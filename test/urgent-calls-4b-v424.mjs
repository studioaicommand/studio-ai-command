// v424 (PREMIUM 4b) Urgent words in phone calls. The owner's urgent words (Settings › Brand & features › Urgent words,
// v423) now also cover the calls the phone receptionist takes: a synced call whose summary, or what the caller said
// on it, has one of the words sends ONE urgent Telegram to the owner's own chat ("Urgent: Mia Lane on a phone call",
// what was said, the word, the number to ring), once per caller for 3 days. The receptionist's own words don't count,
// a word inside another word doesn't count, the very first quiet sync (old calls) never alerts, and every call is
// still filed as normal. Client build (worker-client.mjs, Test Academy on Growth), everything mocked in memory.
// Fails on v423: a call never sends an urgent-word alert.
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
const ROOT = new URL("..", import.meta.url).pathname;
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true;
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const at = (mins) => new Date(Date.now() - mins * 6e4).toISOString();
let LOGS = [
  // filed on the very first (quiet) sync: an old call, never alerted
  { id: "call-old", contactId: "ct5", fromNumber: "+61400000005", createdAt: at(300), duration: 60, summary: "Kai said the car park was flooded last week.", executedCallActions: [] }
];
const CONTACTS = { ct1: { id: "ct1", firstName: "Mia", lastName: "Lane", phone: "+61400000001", tags: [] }, ct2: { id: "ct2", firstName: "Sam", phone: "+61400000002", tags: [] }, ct3: { id: "ct3", firstName: "Ash", phone: "+61400000003", tags: [] }, ct4: { id: "ct4", firstName: "Lu", phone: "+61400000004", tags: [] }, ct5: { id: "ct5", firstName: "Kai", phone: "+61400000005", tags: [] } };
const tg = [], sent = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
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
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || ""); const usage = { input_tokens: 1, output_tokens: 1 };
    if (/You sort phone calls/.test(s)) return Response.json({ model: "claude-haiku-5-5", content: [{ type: "tool_use", id: "t1", name: "label_call", input: { type: "other", mood: "neutral", money: false, service: "" } }], stop_reason: "tool_use", usage });
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi, thanks for calling Test Academy. We'll be in touch shortly.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?urgent4b")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const filed = (id) => (DB.studio_command_records || []).some((r) => r.source === "call" && r.external_key === "voiceai:" + id);
const urgentTg = () => tg.filter((t) => t && /Urgent: /.test(String(t.text || "")));

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
r = await call("/settings", { urgent_words: { words: ["flooded", "burst pipe", "no power"] } });
assert(r.s === 200, "the owner saves urgent words: flooded, burst pipe, no power");

// 1. The very first sync only files old calls: no urgent alert for an old call, even with an urgent word
r = await call("/phone/sync", {});
assert(r.j && r.j.ok && filed("call-old"), "the first sync files the old call");
assert(!urgentTg().length, "...and never sends an urgent alert for it");

// 2. A new call whose summary has an urgent word: one urgent alert to the owner's own chat
LOGS.push({ id: "call-a", contactId: "ct1", fromNumber: "+61400000001", createdAt: at(30), duration: 90, summary: "Mia says the studio is FLOODED and asked if tonight's class is cancelled. See www.example.com", transcript: [{ role: "bot", content: "Thanks for calling." }, { role: "user", content: "The studio is flooded." }], executedCallActions: [] });
LOGS.push({ id: "call-b", contactId: "ct2", fromNumber: "+61400000002", createdAt: at(28), duration: 60, summary: "Sam asked when the January course starts. He's unflooded by questions and keen.", executedCallActions: [] });
tg.length = 0;
r = await call("/phone/sync", {});
assert(r.j && r.j.new === 2 && filed("call-a") && filed("call-b"), "both new calls are filed as normal (" + JSON.stringify(r.j).slice(0, 80) + ")");
let u = urgentTg();
assert(u.length === 1, "only the call with an urgent word sends an urgent alert (" + u.length + ")");
assert(u[0] && String(u[0].chat_id) === "7", "...to this Command's own linked chat, the owner");
assert(u[0] && /Urgent: Mia Lane on a phone call/.test(u[0].text) && /On the call: .*FLOODED/.test(u[0].text) && /Urgent word: flooded/.test(u[0].text) && /Ring them: \+61400000001/.test(u[0].text), "it says who, that it was a phone call, what was said, the word and the number to ring");
assert(u[0] && !/www\.example\.com/.test(u[0].text), "a link in the summary is made harmless");
assert(u[0] && !/Studio|\bTy\b|Brazel/.test(u[0].text), "no Studio words in the alert");
assert(tg.some((t) => /Phone AI took a call|Urgent call/.test(String(t.text || "")) && /Mia/.test(String(t.text || ""))), "the usual call alert still goes too");

// 3. The same caller rings again: no second urgent alert; a word only the receptionist said doesn't count
LOGS.push({ id: "call-c", contactId: "ct1", fromNumber: "+61400000001", createdAt: at(20), duration: 40, summary: "Mia rang back, the studio is still flooded.", executedCallActions: [] });
LOGS.push({ id: "call-d", contactId: "ct4", fromNumber: "+61400000004", createdAt: at(18), duration: 50, summary: "Lu asked about parking.", transcript: [{ role: "bot", content: "Is the car park flooded or is there no power at all?" }, { role: "user", content: "No, I just wanted to know where to park." }], executedCallActions: [] });
tg.length = 0;
r = await call("/phone/sync", {});
assert(r.j && r.j.new === 2 && filed("call-c") && filed("call-d"), "both calls are filed");
assert(!urgentTg().length, "a second urgent call from the same caller doesn't alert again, and the receptionist's own words don't count");

// 4. The caller's own words on the call count even when the summary doesn't have the word
LOGS.push({ id: "call-e", contactId: "ct3", fromNumber: "+61400000003", createdAt: at(10), duration: 70, summary: "Ash asked to speak to the owner about the hall.", transcript: [{ role: "assistant", content: "How can I help?" }, { role: "user", content: "There's a Burst  Pipe in the hall, water is coming through the ceiling." }], executedCallActions: [] });
tg.length = 0;
r = await call("/phone/sync", {});
u = urgentTg();
assert(u.length === 1 && /Urgent: Ash on a phone call/.test(u[0].text) && /Urgent word: burst pipe/.test(u[0].text) && /On the call: .*speak to the owner/.test(u[0].text), "a word the caller said (any case, extra spaces) alerts once, showing the call summary");

// 5. Remembered per caller in this Command's own database
const al = (DB.team_settings.find((x) => x.key === "urgent_alerts") || {}).value || {};
const keys = Object.keys(al.items || {});
assert(keys.length === 2 && keys.includes("phone:ct1") && keys.includes("phone:ct3"), "two callers remembered as alerted (" + keys.join(", ") + ")");
assert(!sent.length || sent.every((x) => !/Urgent/.test(JSON.stringify(x))), "nothing urgent is sent to the callers");

assert(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "no crashes" + (errs.length ? " (" + (errs.find((e) => /TypeError|ReferenceError/.test(e)) || "") + ")" : ""));
const mod = fs.readFileSync(ROOT + "src/085-urgent-words.mjs", "utf8").split("\n").filter((x) => !/^\s*\/\//.test(x)).join("\n");
assert(!/Studio|\bTy\b|Brazel/.test(mod), "no Studio words in the urgent words module");
if (bad) { console.error(bad + " check(s) failed"); process.exit(1); }
console.log("urgent calls 4b OK (" + n + " checks)");
