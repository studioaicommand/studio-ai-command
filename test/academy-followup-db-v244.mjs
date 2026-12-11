// v244 Test Academy: the database can't be read while follow-ups are due (SHOULD 30, the part v216 didn't cover).
// A customer had our reply and follow-up 1 already. The owner switched follow-ups to automatic. Through the real
// hourly run on a client copy:
//  - while the follow-up history can't be read, no follow-up is drafted or sent (before v244 a failed read meant
//    "nothing sent yet", so follow-up 1 went to the customer a second time), and the job shows as failing
//  - once the database answers, the job clears and nothing is sent early; when follow-up 2 is really due it goes once
//  - a "job done" review request: if earlier requests can't be checked, none is sent (never asked twice); when the
//    check works it's asked once, and a repeat webhook doesn't ask again
//  - Studio's held outreach job (campaign_enrol) reports a failed read instead of "nothing waiting"
import { fileURLToPath } from "node:url";
const W = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const H = 36e5;
let clock = Date.parse("2026-12-15T00:05:00Z"); // Tuesday 10:05 in Brisbane
const RealDate = Date; // the follow-up job reads the time with new Date(), so the whole clock is moved
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } };
const iso = (t) => new Date(t).toISOString();
const T0 = clock - 50 * H; // they enquired and we replied 50 hours ago; follow-up 1 went 26 hours ago
const DB = {
  team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { followup: "auto", reviews: "auto", review_flow: "command", review_link: "https://g.page/r/test-academy-review", sms_live: true, sms: "approve" } }],
  team_actions: [
    { id: "seed1", type: "ghl_reply", status: "done", created_at: iso(T0), params: { contact_id: "ct1", channel: "sms", inbound: "Hi, is the beginners course still on in January?" } },
    { id: "fu1", type: "ghl_followup", status: "done", created_at: iso(clock - 26 * H), params: { kind: "followup", step: 1, contact_id: "ct1", channel: "sms", message: "Hi Sam, just checking you saw the January dates?" } },
  ],
};
const convo = [
  { id: "m1", direction: "inbound", messageType: "TYPE_SMS", body: "Hi, is the beginners course still on in January?", dateAdded: iso(T0) },
  { id: "m2", direction: "outbound", messageType: "TYPE_SMS", body: "Hi Sam, yes! It starts 12 January, 6 weeks, $390.", dateAdded: iso(T0 + 6e4) },
  { id: "m3", direction: "outbound", messageType: "TYPE_SMS", body: "Hi Sam, just checking you saw the January dates?", dateAdded: iso(clock - 26 * H) },
];
const sent = [], tg = []; let seq = 0, dbDown = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true;
  const kk = k.split("->>"); const val = kk.length > 1 ? (r[kk[0]] || {})[kk[1]] : r[k];
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
// the read of what was already sent fails (the enquiries themselves still read): the worst case for duplicates
const followupRead = (path, qq) => path === "team_actions" && /type=(eq\.ghl_followup|eq\.campaign_enrol)/.test(qq);
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && dbDown && followupRead(path, qq)) return new Response(JSON.stringify({ message: "upstream connect error" }), { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); convo.push({ id: "o" + sent.length, direction: "outbound", messageType: "TYPE_SMS", body: body?.message, dateAdded: iso(clock) }); return Response.json({ messageId: "out" + sent.length }); }
    if (u.includes("/conversations/search") && u.includes("contactId=ct")) return Response.json({ conversations: [{ id: "cv1", contactId: "ct1" }] });
    if (u.includes("/conversations/search")) return Response.json({ conversations: [] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.includes("/appointments")) return Response.json({ events: [] });
    if (u.includes("/contacts/ct")) return Response.json({ contact: { id: "ct1", firstName: "Sam", phone: "+61400000000", email: "sam@example.test", tags: [] } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    const s = JSON.stringify(body?.system || ""); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, no pressure at all. Would a quick chat about the January course help? https://g.page/r/test-academy-review", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const call = async (path, b, key = "academy-key") => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
assert((await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, brief: "We run a 6-week Beginners Meditation course for $390.", modules: {} })).s === 200, "Test Academy client copy is set up");
const readHealth = async () => { const r = await call("/api/v1/team/cron-health"); return { steps: r.j.steps || {}, streaks: Object.fromEntries((r.j.failing || []).map((f) => [f.job, f.runs_in_a_row])) }; };
const followups = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params?.kind === "followup");
const hour = async (n = 1) => { clock += n * H; waits.length = 0; await w.scheduled({ scheduledTime: clock }, env, ctx); await Promise.all(waits); };
const step = (h, job) => h.steps[job] || {};

// 1. The database can't read the follow-up history for three hourly runs
dbDown = true;
await hour(); await hour(); await hour();
let h = await readHealth();
assert(followups().length === 1, "No follow-up drafted while the history can't be read (" + followups().length + " follow-up rows, only the real one)");
assert(!sent.length, "Nothing sent to the customer: before v244 follow-up 1 went to Sam a second time");
assert(step(h, "Inbox follow-ups").s === "fail", "The follow-up job shows as failing, not ok (" + JSON.stringify(step(h, "Inbox follow-ups")).slice(0, 160) + ")");
assert((h.streaks["Inbox follow-ups"] || 0) >= 3, "...with a streak, so the owner's heads-up and Studio's fix alert fire (" + h.streaks["Inbox follow-ups"] + ")");
assert(!JSON.stringify(step(h, "Inbox follow-ups")).includes("fake-"), "The failure note carries no key");
assert(step(h, "Approved messages").s === "fail", "The held-messages job also reports the failed read instead of \"nothing waiting\" (" + JSON.stringify(step(h, "Approved messages")).slice(0, 120) + ")");
assert(tg.every((t) => t.startsWith("7:")), "Anything said went to the client's own chat");

// 2. The database is back: follow-up 2 isn't due yet (needs 3 days), so nothing goes early
dbDown = false;
await hour();
h = await readHealth();
assert(step(h, "Inbox follow-ups").s !== "fail" && !h.streaks["Inbox follow-ups"] && step(h, "Approved messages").s !== "fail", "Once the database answers, both jobs are healthy again");
assert(followups().length === 1 && !sent.length, "...and nothing is sent early: Sam already had follow-up 1");

// 3. A day later follow-up 2 is due: it goes once, as follow-up 2
await hour(21); // Wednesday 10:05 Brisbane, 74 hours after the reply
assert(followups().length === 2, "When follow-up 2 is due it's made once (" + followups().length + ")");
const f2 = followups().find((a) => a.id !== "fu1");
assert(f2.params.step === 2, "...as follow-up 2, not a repeat of follow-up 1 (step " + f2.params.step + ")");
assert(sent.length === 1, "...and, as the owner chose automatic, sent once (" + sent.length + ")");
await hour();
assert(followups().length === 2 && sent.length === 1, "The next hour doesn't send it again");

// 4. "Job done" review request: earlier requests can't be checked, so none is sent
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:academy-key")))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hookUrl = "/api/v1/inbox/ghl/" + hookKey; // this Command's own webhook address
const reviews = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params?.kind === "review");
const before = sent.length;
const fire = async () => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + hookUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "review", contact_id: "ct1" }) }), env, ctx); await Promise.all(waits); return r.status; };
dbDown = true;
assert(await fire() === 200, "The job-done webhook reaches this Command's own address");
assert(!reviews().length && sent.length === before, "Can't check earlier review requests: none sent, so a customer is never asked twice");
dbDown = false;
await fire();
assert(reviews().length === 1 && sent.length === before + 1, "Database back: the review request is sent once (" + reviews().length + ")");
await fire();
assert(reviews().length === 1 && sent.length === before + 1, "A repeat webhook doesn't ask again");
globalThis.Date = RealDate;
console.log("academy follow-ups with the database down: all passed");
