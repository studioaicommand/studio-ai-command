// v251 (SHOULD 51) Test Academy: the monthly "what Command did for you" report goes out once, never again and again.
// On the 1st the hourly run sends last month's value report (Telegram, a Reports row and the owner's branded email).
// Before v251 a failed read of "already sent?" looked like "not sent yet", so every hour the database kept failing sent
// the report again, and the save rebuilt the setting from {} (wiping the owner's per-booking value and hourly rate).
// Now: an unreadable setting or an unreadable month fails the job (it retries next hour), nothing goes out, nothing is
// overwritten, and once the database answers the report goes out exactly once. Runs the real hourly run in the client build.
import fs from "node:fs";
import path from "node:path";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = path.join(path.dirname(W), "worker-client.mjs");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
assert(fs.existsSync(WC), "The client build (worker-client.mjs) exists");
const NOV = (d, h = 3) => new Date(Date.UTC(2026, 10, d, h)).toISOString();
const DB = {
  team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "value_ledger", value: { per_booking: 120, hourly_rate: 50, sent: "October 2026" } }],
  team_actions: [
    { id: "a1", type: "ghl_reply", status: "done", title: "Reply to Sam", params: {}, decided_at: NOV(3), created_at: NOV(3) },
    { id: "a2", type: "ghl_email", status: "done", title: "Email to Jo", params: {}, decided_at: NOV(9), created_at: NOV(9) },
    { id: "a3", type: "ghl_appointment_book", status: "done", title: "Booked Alex into Beginners Meditation", params: {}, decided_at: NOV(20), created_at: NOV(20) }
  ]
};
let seq = 0, failSetting = false, failActions = false, studioCalls = 0;
const tg = [], emails = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lt)\.(.*)$/); if (!m) return true; const x = String(r[k] ?? ""); return m[1] === "eq" ? x === m[2] : m[1] === "gte" ? x >= m[2] : x < m[2]; });
const down = () => new Response(JSON.stringify({ message: "upstream connect error" }), { status: 503, headers: { "Content-Type": "application/json" } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-studio.test")) { studioCalls++; return Response.json([]); }
  if (u.includes("sb-academy.test/rest/v1/")) { const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && failSetting && p === "team_settings" && qq.includes("key=eq.value_ledger")) return down();
    if (m === "GET" && failActions && p === "team_actions") return down();
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/contacts/upsert")) return Response.json({ contact: { id: "owner1" } });
    if (u.includes("/conversations/messages") && m === "POST") { if (body?.type === "Email") emails.push(body); return Response.json({ messageId: "e" + emails.length }); }
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ chat: String(body?.chat_id), text: String(body?.text || "") }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(WC)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-client-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test", ALERT_EMAIL: "tess@academy.example" };
const waits = [], ctx = { waitUntil(p) { waits.push(p); } };
const api = async (p, b) => { waits.length = 0; const r = await client.fetch(new Request("https://academy.test/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const hour = async (iso) => { waits.length = 0; await client.scheduled({ cron: "0 * * * *", scheduledTime: Date.parse(iso) }, env, ctx); await Promise.all(waits); };
const reports = () => (DB.team_reports || []).filter((r) => r.subkind === "value_report");
const tgReports = () => tg.filter((t) => /What Command did for you in November 2026/.test(t.text));
const ledger = () => DB.team_settings.find((s) => s.key === "value_ledger")?.value || {};

await api("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course for $390.", modules: {} });
assert((await api("/instance")).j?.custom !== false, "Test Academy is a client copy");

// 1. The 1st of December, 8am to 10am Sydney/Brisbane: the "already sent?" setting can't be read three hours running.
failSetting = true;
for (const iso of ["2026-11-30T22:05:00Z", "2026-11-30T23:05:00Z", "2026-12-01T00:05:00Z"]) await hour(iso);
assert(reports().length === 0, "Setting unreadable 3 hours running: no value report row made");
assert(tgReports().length === 0, "...no report on Telegram");
assert(emails.length === 0, "...no report emailed to the owner");
const l1 = ledger();
assert(l1.per_booking === 120 && l1.hourly_rate === 50 && l1.sent === "October 2026", "...and the owner's values are untouched (not rebuilt from nothing): " + JSON.stringify(l1));

// 2. The owner saves new values while the setting can't be read: refused, nothing overwritten.
const r2 = await api("/value/settings", { per_booking: 150 });
assert(r2.s === 503 && r2.j.ok === false && /nothing was changed/.test(r2.j.error || ""), "Saving values while they can't be read is refused with a clear message (" + r2.s + ")");
assert(ledger().hourly_rate === 50 && ledger().sent === "October 2026", "...and the stored values and 'report sent' mark are kept");

// 3. The setting reads again but last month's work can't be read: no "quiet month" report, nothing marked sent.
failSetting = false; failActions = true;
await hour("2026-12-01T01:05:00Z");
assert(reports().length === 0 && tgReports().length === 0 && emails.length === 0, "Month's work unreadable: no report goes out with numbers that are too low");
assert(ledger().sent === "October 2026", "...and November isn't marked sent, so it retries next hour");

// 4. The database answers again: the report goes out exactly once, with the real numbers.
failActions = false;
await hour("2026-12-01T02:05:00Z");
assert(reports().length === 1, "Database back: one value report row");
const t4 = tgReports();
assert(t4.length === 1 && t4[0].chat === "7", "...one report on the owner's own Telegram chat");
assert(/1 booking at \$120 each/.test(t4[0].text), "...with November's real booking at the owner's own value");
assert(emails.length === 1 && /What Command did for Test Academy in November 2026/.test(emails[0].subject || ""), "...and one branded email to the owner");
const l4 = ledger();
assert(l4.sent === "November 2026" && l4.per_booking === 120 && l4.hourly_rate === 50, "...marked sent, owner's values kept");

// 5. Later hours on the 1st (and a blip after it's sent): never a second report.
await hour("2026-12-01T03:05:00Z");
failSetting = true; await hour("2026-12-01T04:05:00Z"); failSetting = false;
await hour("2026-12-01T05:05:00Z");
assert(reports().length === 1 && tgReports().length === 1 && emails.length === 1, "Hours after it was sent (one with the setting unreadable): still exactly one report, one message, one email");

// 6. Saving values works normally when the setting reads, and keeps the "sent" mark.
const r6 = await api("/value/settings", { per_booking: 150 });
assert(r6.s === 200 && r6.j.ok && ledger().per_booking === 150 && ledger().hourly_rate === 50 && ledger().sent === "November 2026", "Saving values works when readable and keeps the other values and the sent mark");
assert(studioCalls === 0, "Test Academy never touched Studio's database");
console.log("v251 value report once: all passed");
