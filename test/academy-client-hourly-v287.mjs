// v287 (SHOULD 59 + 62) Test Academy on the client build itself (worker-client.mjs), as a Core and then a Growth
// (Leak watch stays: it is the client-facing Leak Watch product in Schedule A.)
// client: a day of hourly runs must end clean. No failing-job streaks, no "background jobs need a fix" message to the
// owner, no Studio job names in the client's health, and nothing the client's own chat or team rules receive mentions
// Studio Flow, Ty or Studio's own tools. (Red team R7 passed the whole suite because every cron journey ran on worker.mjs.)
import { fileURLToPath } from "node:url";
const W = process.argv[2] || fileURLToPath(new URL("../worker-client.mjs", import.meta.url));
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
const readHealth = async () => { const r = await call("/api/v1/team/cron-health"); return { at: r.j.last_run, steps: r.j.steps || {}, streaks: Object.fromEntries((r.j.failing || []).map((f) => [f.job, f.runs_in_a_row])) }; };
const owner = () => tg.filter((t) => t.startsWith("7:"));
const headsUps = () => owner().filter((t) => /needs a fix/.test(t));
const seenNow = () => (DB.team_settings.find((r) => r.key === "inbox_sweep") || {}).value?.seen?.cv1;
const drafts = () => (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && a.params?.message);
const hour = async () => { clock += 36e5; waits.length = 0; const t0 = realNow(); await w.scheduled({ scheduledTime: clock }, env, ctx); await Promise.all(waits); return realNow() - t0; };

const { setPlan } = await import("./lib/plan.mjs");
phoneOk = true;
const STUDIO_JOBS = /prospect|hunt|call sheet|rankings|sub-account care|outreach|growth pack|leak (?!watch)|leak report|demo|showcase|salon|lost revenue|stream 2|after-hours|no-website|site builder/i;
const STUDIO_TEXT = /\bTy\b|Brazel|Studio Flow|client copies|DM Desk|TikTok|Command Link|Growth Pack|Leak Report|Lost Revenue|prospect/i;
const check = async (label) => {
  const h = await readHealth();
  const streaky = Object.entries(h.streaks).filter(([, n]) => n > 0).map(([j, n]) => j + " x" + n);
  assert(!streaky.length, label + ": no failing-job streaks (" + (streaky.join(", ") || "none") + ")");
  const studioJobs = Object.keys(h.steps).filter((j) => STUDIO_JOBS.test(j));
  assert(!studioJobs.length, label + ": no Studio jobs run on a client (" + (studioJobs.join(", ") || "none") + ")");
  assert(!headsUps().length, label + ": the owner never gets a 'needs a fix' message");
  const leaks = tg.filter((t) => STUDIO_TEXT.test(t)).map((t) => { const m = t.match(STUDIO_TEXT); return "[" + m[0] + "] " + t.slice(Math.max(0, m.index - 150), m.index + 80); });
  assert(!leaks.length, label + ": nothing sent to Telegram mentions Studio Flow, Ty or Studio's tools" + (leaks.length ? " (" + leaks.join(" | ") + ")" : ""));
  const rules = (DB.team_rules || []).map((r) => JSON.stringify(r)).filter((t) => STUDIO_TEXT.test(t)).map((t) => t.slice(0, 160));
  assert(!rules.length, label + ": no team rule mentions Studio Flow, Ty or Studio's tools" + (rules.length ? " (" + rules.join(" | ") + ")" : ""));
};
for (let i = 0; i < 4; i++) await hour();
await check("Core client, 4 hourly runs");
await setPlan(w, env, "https://academy.test", "growth");
for (let i = 0; i < 4; i++) await hour();
await check("Growth client, 4 more hourly runs");
console.log("client hourly runs: all passed");
