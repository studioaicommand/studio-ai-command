// v415 (PREMIUM 3a) Every synced phone call gets a label, saved with the call. Test Academy (a real client build,
// worker-client.mjs, Growth plan) has three calls from GoHighLevel's Voice AI log: one booked in, one "how much is the
// 6-week course?" that didn't book, and a spam robocall. One small AI ask per call labels each: its kind (new booking,
// new enquiry, price check, spam...), the caller's mood, and whether it "could have been money" with the service asked
// about. Only the unbooked enquiry is money; a booked call and spam never are, whatever the AI says. Each ask is
// metered as call_labels on Test Academy, nothing is sent to anyone, the labels show in Phone calls (and the
// phone_calls tool), and no Studio words are used. With the AI paused, over the monthly AI limit, out of credit, with
// no AI key, or with nothing said on the call, the call is still filed, alerted and followed up as before, unlabelled,
// with why. Everything mocked in memory.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DBS = { "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "phone_status", value: { ok: true, at: new Date().toISOString() } }] } };
const DB = DBS["sb-acad.test"];
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true;
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const at = (mins) => new Date(Date.now() - mins * 6e4).toISOString();
let LOGS = [
  { id: "call-a", contactId: "ct1", fromNumber: "+61400000001", createdAt: at(30), duration: 140, summary: "Jo booked the beginners meditation course intro for Tuesday.", executedCallActions: [{ actionType: "APPOINTMENT_BOOKING" }] },
  { id: "call-b", contactId: "ct2", fromNumber: "+61400000002", createdAt: at(25), duration: 120, summary: "Sam asked how much the 6-week course is and when it starts. Didn't book.", transcript: [{ role: "bot", content: "Thanks for calling." }, { role: "user", content: "How much is the 6-week course?" }], executedCallActions: [] },
  { id: "call-c", contactId: "ct3", fromNumber: "+61400000003", createdAt: at(20), duration: 20, summary: "Automated message about lowering your energy bills. No caller.", executedCallActions: [] }
];
const CONTACTS = { ct1: { id: "ct1", firstName: "Jo", phone: "+61400000001", tags: [] }, ct2: { id: "ct2", firstName: "Sam", phone: "+61400000002", tags: [] }, ct3: { id: "ct3", firstName: "Robo", phone: "+61400000003", tags: [] }, ct4: { id: "ct4", firstName: "Ash", phone: "+61400000004", tags: [] }, ct5: { id: "ct5", firstName: "Kai", phone: "+61400000005", tags: [] }, ct6: { id: "ct6", firstName: "Lu", phone: "+61400000006", tags: [] }, ct7: { id: "ct7", firstName: "Mo", phone: "+61400000007", tags: [] }, ct8: { id: "ct8", firstName: "Bo", phone: "+61400000008", tags: [] } };
const labelAsks = [], tg = [], sent = []; let credit = true;
const LABELS = [
  // the AI wrongly says the booked call could be money: Command never counts a booked call as money
  [/Jo booked/, { type: "new_booking", mood: "happy", money: true, service: "Beginners Meditation course" }],
  [/6-week course/, { type: "price_check", mood: "neutral", money: true, service: "Beginners Meditation course https://evil.test call 0400 000 000" }],
  [/energy bills/, { type: "spam", mood: "neutral", money: true, service: "energy plans" }],
  [/weekend classes/, { type: "new_enquiry", mood: "unhappy", money: true, service: "Weekend class" }]
];
const CREDIT_ERR = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const D = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[path] || (D[path] = []); const qq = decodeURIComponent(qs);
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
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || "");
    if (/You sort phone calls/.test(s)) {
      const q = String(body.messages?.[0]?.content || "");
      labelAsks.push({ sys: s, q, model: body.model, tools: body.tools, tool_choice: body.tool_choice, max_tokens: body.max_tokens });
      if (!credit) return Response.json(CREDIT_ERR, { status: 400 });
      const hit = LABELS.find(([re]) => re.test(q));
      return Response.json({ model: "claude-haiku-5-5", content: [{ type: "tool_use", id: "t1", name: "label_call", input: hit ? hit[1] : { type: "other", mood: "neutral", money: false, service: "" } }], stop_reason: "tool_use", usage: { input_tokens: 600, output_tokens: 40 } });
    }
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    if (!credit) return Response.json(CREDIT_ERR, { status: 400 });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi, thanks for calling Test Academy. The beginners course is $390. Want me to save you a spot?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const acad = (await import(WC + "?labels415")).default;
const envA = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const rec = (id) => ((DB.studio_command_records || []).find((r) => r.source === "call" && r.external_key === "voiceai:" + id) || {}).metadata || null;
const setS = (key, value) => { const i = DB.team_settings.findIndex((x) => x.key === key); if (i >= 0) DB.team_settings[i] = { key, value }; else DB.team_settings.push({ key, value }); };

let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course and weekend classes.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");
await call(envA, "/client-offers", { items: [{ name: "Beginners Meditation course", price: "$390" }, { name: "Weekend class", price: "$40" }] });

// 1. The calls sync: each one gets one label ask
r = await call(envA, "/phone/sync", {});
assert(r.j && r.j.ok && r.j.new === 3, "Three calls are filed (" + JSON.stringify(r.j).slice(0, 80) + ")");
assert(labelAsks.length === 3, "One label ask per new call (" + labelAsks.length + ")");
assert(labelAsks.every((a) => a.tool_choice && a.tool_choice.name === "label_call" && a.tools.length === 1 && a.max_tokens <= 300 && /haiku/.test(a.model)), "Each ask is a small fast-model ask that must answer with the label tool");
assert(labelAsks.some((a) => /Beginners Meditation course/.test(a.q) && /Weekend class/.test(a.q)), "The ask knows Test Academy's own offers, so the service can match them");
assert(labelAsks.every((a) => !/Studio Flow|\bTy\b|Brazel/.test(a.sys + a.q)), "No Studio words in the label ask");
const la = rec("call-a"), lb = rec("call-b"), lc = rec("call-c");
assert(la && la.label && la.label.type === "new_booking" && la.label.mood === "happy" && la.label.money === false, "The booked call is labelled a new booking, happy, and never 'could have been money' (" + JSON.stringify(la && la.label) + ")");
assert(lb && lb.label && lb.label.type === "price_check" && lb.label.money === true && lb.label.word === "Price check", "The unbooked '6-week course' call is a price check that could have been money");
assert(lb.label.service && /^Beginners Meditation course/.test(lb.label.service) && !/https?:|evil|0400/.test(lb.label.service) && lb.label.service.length <= 60, "...with the service asked about, as a short plain phrase (no links or numbers from the call): " + lb.label.service);
assert(lc && lc.label && lc.label.type === "spam" && lc.label.money === false && lc.label.service === "", "The robocall is spam, never money and has no service");
assert([la, lb, lc].every((m) => m.label.at && !m.label_skip), "Each label is saved with its call");
const use = (DB.team_usage || []).filter((x) => x.source === "meter:call_labels");
assert(use.length === 3, "Each label ask is metered as call_labels on Test Academy (" + use.length + ")");
assert(!sent.length && !tg.some((t) => /could have been money|Price check|label/i.test(t)), "Labelling sends nothing to anyone");

// 2. The labels show in Phone calls and the phone_calls tool
r = await call(envA, "/phone/calls?days=7");
const byWho = Object.fromEntries((r.j.calls || []).map((c) => [c.who, c]));
assert(byWho.Sam && byWho.Sam.label && byWho.Sam.label.money === true && byWho.Sam.label.word === "Price check" && /Beginners Meditation course/.test(byWho.Sam.label.service), "Phone calls shows Sam's call as a price check that could be money");
assert(byWho.Jo.label.type === "new_booking" && byWho.Robo.label.type === "spam", "...and the booked and spam calls with their labels");
assert(r.j.totals && r.j.totals.could_be_money === 1, "Only one call in the totals could have been money (" + (r.j.totals && r.j.totals.could_be_money) + ")");

// 3. Again: nothing is labelled twice
r = await call(envA, "/phone/sync", {});
assert(labelAsks.length === 3 && r.j.new === 0, "A second sync labels nothing again");

// 4. AI paused (background AI paused for a while): the call is filed and alerted, unlabelled, and says why
setS("team_pause", { until: new Date(Date.now() + 36e5).toISOString(), by: "Tess" });
LOGS.push({ id: "call-d", contactId: "ct4", fromNumber: "+61400000004", createdAt: at(10), duration: 80, summary: "Ash asked about weekend classes.", executedCallActions: [] });
tg.length = 0;
r = await call(envA, "/phone/sync", {});
const ld = rec("call-d");
assert(r.j.new === 1 && ld && ld.label === null && ld.label_skip === "AI paused" && labelAsks.length === 3, "With the AI paused the call is filed unlabelled with why, and nothing is asked (" + JSON.stringify(ld && ld.label_skip) + ")");
assert(tg.some((t) => /Phone AI took a call/.test(t)), "...and the owner still gets the call alert");
setS("team_pause", { until: null });

// 5. Over this month's AI limit: skipped cleanly
const month = new Date().toISOString().slice(0, 7);
setS("fair_use_status", { month, hard: true });
delete globalThis.__sfHardStop;
LOGS.push({ id: "call-e", contactId: "ct5", fromNumber: "+61400000005", createdAt: at(8), duration: 60, summary: "Kai asked about weekend classes for two.", executedCallActions: [] });
r = await call(envA, "/phone/sync", {});
const le = rec("call-e");
assert(le && le.label === null && le.label_skip === "monthly AI limit reached" && labelAsks.length === 3, "Over the monthly AI limit the call is filed unlabelled and nothing is asked (" + JSON.stringify(le && le.label_skip) + ")");
setS("fair_use_status", { month, hard: false });
delete globalThis.__sfHardStop;

// 6. The AI out of credit: the call still lands, with its call-back card, unlabelled
credit = false;
LOGS.push({ id: "call-f", contactId: "ct6", fromNumber: "+61400000006", createdAt: at(6), duration: 60, summary: "Lu asked about weekend classes.", executedCallActions: [] });
r = await call(envA, "/phone/sync", {});
const lf = rec("call-f");
assert(r.j.ok && lf && lf.label === null && /credit/.test(lf.label_skip || "") && labelAsks.length === 4, "Out of credit the call is filed unlabelled after one try (" + JSON.stringify(lf && lf.label_skip) + ")");
assert((DB.team_actions || []).some((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === "ct6"), "...and Tess still gets the follow-up card for Lu");
credit = true;

// 7. Nothing said on the call: no ask
LOGS.push({ id: "call-g", contactId: "ct7", fromNumber: "+61400000007", createdAt: at(4), duration: 5, summary: "", executedCallActions: [] });
r = await call(envA, "/phone/sync", {});
const lg = rec("call-g");
assert(lg && lg.label === null && lg.label_skip === "nothing said" && labelAsks.length === 4, "A call with nothing said isn't sent to the AI");

// 8. No AI key: no ask
LOGS.push({ id: "call-h", contactId: "ct8", fromNumber: "+61400000008", createdAt: at(2), duration: 60, summary: "Bo asked about weekend classes.", executedCallActions: [] });
{ const hook = String((await call(envA, "/phone/calls")).j.hook || "").replace(envA.PUBLIC_ORIGIN, "");
  waits.length = 0; const hr = await acad.fetch(new Request(envA.PUBLIC_ORIGIN + hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "call", locationId: "loc-acad" }) }), { ...envA, ANTHROPIC_API_KEY: "" }, ctx); await drain();
  assert(hook.startsWith("/api/v1/inbox/ghl/") && hr.status === 200, "GoHighLevel's post-call ping reaches a Command with no AI key (" + hr.status + ")"); }
const lh = rec("call-h");
assert(lh && lh.label === null && lh.label_skip === "no AI key" && labelAsks.length === 4, "With no AI key the call is filed unlabelled and nothing is asked");
r = await call(envA, "/phone/calls?days=7");
assert((r.j.calls || []).length === 8 && r.j.calls.find((c) => c.who === "Bo").label === null, "Phone calls lists unlabelled calls too, without a label");

console.log(bad ? "call labels 3a: " + bad + " failed" : "call labels 3a: all " + n + " passed");
if (bad) process.exit(1);
