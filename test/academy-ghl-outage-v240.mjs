// v240 Test Academy: GoHighLevel fully down for hours (SHOULD 21, the part v181 and v215 didn't cover).
// Every GoHighLevel call fails for 8 hourly runs in a row, in every way it really fails (503, 500, a hang past
// the time limit, a network error, 429). Through the real hourly run on a client copy:
//  - every hourly run finishes and is recorded (no crash, no hang), and the inbox sweep shows as failing with a streak
//  - the client owner gets ONE calm heads-up in their own chat (no raw error codes, nothing to Ty's chat),
//    not one every hour
//  - no customer message goes out while GoHighLevel is down, and the waiting customer's message is kept
//  - Studio's console sees the failing job (what Ty's 24-hour fix alert reads)
//  - once GoHighLevel is back: the streak clears, the kept message is drafted once into approvals (not sent),
//    and the owner isn't told about the outage again
//  - a Command that never used the phone isn't told its phone job is broken; one whose phone worked keeps that memory
import { fileURLToPath } from "node:url";
const W = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] };
const sent = [], tg = []; let seq = 0, down = false, phoneOk = false, faultN = 0, ghlCalls = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
let clock = Date.parse("2026-12-14T21:05:00Z"); const realNow = Date.now; Date.now = () => clock;
const LAST = clock - 10 * 6e4;
const convo = [{ id: "em1", direction: "inbound", messageType: "TYPE_EMAIL", body: "Hi, do you have a beginners meditation course starting in January? What does it cost?", meta: { email: { subject: "Beginners course" } }, dateAdded: new Date(LAST).toISOString() }];
const FAULTS = ["503", "hang", "net", "500", "429"];
const fault = (signal) => {
  const f = FAULTS[faultN % FAULTS.length]; // one kind of failure per hour, so the sweep meets every kind
  if (f === "net") throw new TypeError("fetch failed");
  if (f === "hang") return new Promise((_, rej) => signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))));
  if (f === "429") return new Response(JSON.stringify({ message: "Too many requests" }), { status: 429, headers: { "retry-after": "1" } });
  return new Response(JSON.stringify({ message: f === "503" ? "Service Unavailable" : "Internal Server Error" }), { status: Number(f) });
};
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    ghlCalls++;
    if (u.includes("/conversations/messages") && m === "POST") { if (down) return fault(init.signal); sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if (down) return fault(init.signal);
    if (u.includes("/voice-ai/")) return phoneOk ? Response.json({ callLogs: [] }) : new Response(JSON.stringify({ message: "The token is not authorized for this scope." }), { status: 401 });
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "cv1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageType: "TYPE_EMAIL", lastMessageDate: LAST }] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.includes("/contacts/ct1")) return Response.json({ contact: { id: "ct1", firstName: "Sam" } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    const s = JSON.stringify(body?.system || ""); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, yes, our beginners course starts in January.\n\nWould you like the dates?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const FT = "cd".repeat(24);
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: FT, SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test", GHL_TIMEOUT_MS: "200" };
const call = async (path, b, key = "academy-key") => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
assert((await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, brief: "We run a 6-week Beginners Meditation course for $390.", modules: {} })).s === 200, "Test Academy client copy is set up");
// v287 (R9) the phone receptionist is Growth: this client is on Growth so its phone memory is part of the journey
await (await import("./lib/plan.mjs")).setPlan(w, env, "https://academy.test", "growth");
const readHealth = async () => { const r = await call("/api/v1/team/cron-health"); return { at: r.j.last_run, steps: r.j.steps || {}, streaks: Object.fromEntries((r.j.failing || []).map((f) => [f.job, f.runs_in_a_row])) }; };
const owner = () => tg.filter((t) => t.startsWith("7:"));
const headsUps = () => owner().filter((t) => /needs a fix/.test(t));
const seenNow = () => (DB.team_settings.find((r) => r.key === "inbox_sweep") || {}).value?.seen?.cv1;
const drafts = () => (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && a.params?.message);
const hour = async () => { clock += 36e5; waits.length = 0; const t0 = realNow(); await w.scheduled({ scheduledTime: clock }, env, ctx); await Promise.all(waits); return realNow() - t0; };

// GoHighLevel goes down and stays down for 8 hourly runs
down = true; tg.length = 0;
let slowest = 0, lastAt = null, recorded = 0;
for (let i = 1; i <= 8; i++) {
  faultN = i;
  slowest = Math.max(slowest, await hour());
  const h = await readHealth();
  if (h.at && h.at !== lastAt) recorded++;
  lastAt = h.at;
  if (i === 2) assert(!headsUps().length, "Two hours down: the owner isn't bothered yet");
  if (i === 3) assert(headsUps().length === 1, "Three hours down: the owner gets one heads-up");
}
assert(ghlCalls > 0, "The hourly run really tried GoHighLevel while it was down");
assert(recorded === 8, "All 8 hourly runs finished and were recorded (" + recorded + ")");
assert(slowest < 60e3, "No hourly run hangs on GoHighLevel (slowest " + Math.round(slowest / 1000) + "s)");
const h = await readHealth();
const sw = h.steps["Inbox sweep"] || {};
assert(sw.s === "fail", "The inbox sweep shows as failed, not ok (" + JSON.stringify(sw).slice(0, 140) + ")");
assert((h.streaks["Inbox sweep"] || 0) >= 8, "The failure built a streak of 8 runs (" + h.streaks["Inbox sweep"] + ")");
assert(headsUps().length === 1, "Eight hours down: still only one heads-up to the owner, not one every hour (" + headsUps().length + ")");
const hu = headsUps()[0] || "";
assert(/Inbox sweep/.test(hu) && /24 hours/.test(hu) && /keep running/.test(hu), "The heads-up names the job and calmly says it's being fixed");
assert(!/\b(401|429|500|503)\b|JWT|Service Unavailable|Internal Server Error|fetch failed|abort/i.test(hu), "The heads-up has no raw error codes");
assert(!/Phone calls/.test(hu) && (h.steps["Phone calls"] || {}).s !== "fail", "A Command that never used the phone isn't told its phone job is broken (" + JSON.stringify(h.steps["Phone calls"] || {}).slice(0, 100) + ")");
assert(!/Ty\b|console\.anthropic|leadconnector/i.test(hu), "The heads-up doesn't mention Ty or system internals");
assert(tg.every((t) => t.startsWith("7:")), "Every message went to the client's own chat");
assert(!owner().some((t) => /Couldn't draft/.test(t)), "The waiting customer isn't given up on while GoHighLevel can't even list conversations");
assert(!sent.length, "No customer message went out while GoHighLevel was down");
assert(!seenNow(), "The waiting customer's message is kept for when GoHighLevel is back");
assert(!drafts().length, "No half-made draft from the outage");

// What Studio's console reads for Ty's 24-hour fix alert
const st = await call("/api/v1/fleet/status", undefined, FT);
assert(st.s === 200 && st.j.ok, "Studio can read Test Academy's status with the fleet token");
assert((st.j.health?.failing || []).includes("Inbox sweep"), "Studio's console sees the inbox sweep failing (" + JSON.stringify(st.j.health?.failing) + ")");
assert(!JSON.stringify(st.j.health || {}).includes("fake-ghl"), "The status Studio sees carries no GoHighLevel key");

// GoHighLevel is back
down = false; tg.length = 0;
await hour();
const h2 = await readHealth();
assert((h2.steps["Inbox sweep"] || {}).s !== "fail" && !h2.streaks["Inbox sweep"], "Once GoHighLevel is back the streak clears");
assert(drafts().length === 1, "The kept customer message is drafted once (" + drafts().length + ")");
assert(drafts()[0].status === "pending" && !sent.length, "...into approvals, not sent: the owner still approves it");
assert(seenNow(), "...and marked done, so it isn't drafted twice");
assert(!headsUps().length, "The owner isn't told about the outage again once it's over");
await hour();
assert(drafts().length === 1 && !sent.length, "The next hourly run doesn't draft it again");
const st2 = await call("/api/v1/fleet/status", undefined, FT);
assert(!(st2.j.health?.failing || []).includes("Inbox sweep"), "Studio's console sees it healthy again");

// A Command whose phone receptionist has worked: an outage is a real phone failure, and it doesn't forget the phone worked
const ps = () => (DB.team_settings.find((r) => r.key === "phone_status") || {}).value || {};
ps().ok = true; ps().ever_ok = true; phoneOk = true;
down = true; await hour();
assert(ps().ok === false && ps().ever_ok === true, "A GoHighLevel outage doesn't wipe the memory that the phone worked (" + JSON.stringify(ps()).slice(0, 120) + ")");
assert(((await readHealth()).steps["Phone calls"] || {}).s === "fail", "...so for a Command that uses the phone, the phone job does show as failing");
down = false; await hour();
assert(((await readHealth()).steps["Phone calls"] || {}).s !== "fail", "...and clears when GoHighLevel is back");
Date.now = realNow;
console.log("academy GHL outage: all passed");
