// v258 Test Academy: a client's scheduled shifts and follow-up hours follow the client's own time zone (SHOULD 52g, first part).
// A Sydney Test Academy and a Perth Test Academy (each its own Command, database, bot and GoHighLevel) and Studio's own Command:
//  - a shift set for 9am runs at 9am THEIR time through the real hourly run (Studio: still 9am Brisbane), once a day,
//    and its report is dated on their own day
//  - customer follow-ups only go 9am to 6pm Monday to Saturday in THEIR time (Studio: Brisbane, as before)
//  - Command's team_control reads a shift time back in the client's place ("09:00 Sydney time"), and "Sun" saves as a
//    day the hourly run really uses (before v258 it saved as 0, so a Sunday shift never ran)
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-14T10:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);

const DBS = { "sb-syd.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-per.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const tg = { syd: [], per: [], studio: [] }; let seq = 0; let script = [], results = [], saying = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] });
  if (u.includes("api.telegram.org")) { const who = u.includes("fake-tg-syd") ? "syd" : u.includes("fake-tg-per") ? "per" : "studio"; tg[who].push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 + seq++ } }); }
  if (u.includes("api.anthropic.com")) {
    const names = (body?.tools || []).map((t) => t.name), last = body?.messages?.at(-1);
    if (names.includes("team_control") && saying) {
      if (Array.isArray(last?.content) && last.content.some((c) => c.type === "tool_result")) for (const c of last.content) if (c.type === "tool_result") results.push(JSON.parse(typeof c.content === "string" ? c.content : c.content[0].text));
      const next = script.shift();
      if (next) return Response.json({ content: [{ type: "tool_use", id: "tc" + (++seq), name: "team_control", input: typeof next === "function" ? next() : next }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
    }
    return Response.json({ content: [{ type: "text", text: "Finance check done: all fine." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  }
  return Response.json({}); };
globalThis.caches = undefined;

const syd = (await import(W + "?ls-syd")).default, per = (await import(W + "?ls-per")).default, studio = (await import(W + "?ls-studio")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envP = { ...base, STUDIO_TEST_KEY: "fake-per-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-per.test", TELEGRAM_BOT_TOKEN: "fake-tg-per", GHL_LOCATION_ID: "loc-per", PUBLIC_ORIGIN: "https://test-academy-perth.test" };
const envT = { ...base, STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const drain = async (w, env) => { for (const b of (env.COMMAND_QUEUE?.box || []).splice(0)) { waits.length = 0; await w.queue({ messages: [{ body: b, ack() {}, retry() {} }] }, env, ctx); await Promise.all(waits); } };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); await drain(w, env); };
const reports = (db) => (DBS[db].team_reports || []).filter((r) => r.kind === "shift" && r.subkind === "finance_check");
const shiftsOf = (db) => DBS[db].team_settings.find((x) => x.key === "shifts")?.value || [];

// Profiles: Sydney sets no time zone (the default), Perth sets its own.
assert((await go(syd, envS, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Sydney Test Academy is set up (no time zone: Sydney)");
assert((await go(per, envP, "/api/v1/team/instance", { business_name: "Test Academy Perth", owner_name: "Pat Perth", owner_first: "Pat", timezone: "Australia/Perth", modules: {} })).status === 200, "Perth Test Academy is set up on Australia/Perth");
// Studio's first hourly run applies its release changes (one switches the finance check off), so let it run first.
await hour(studio, envT, "2026-12-14T12:00:00Z");
// Each Command's finance check is set for 9am every day.
const nine = { shifts: [{ id: "finance_check", enabled: true, hour: 9, days: [1, 2, 3, 4, 5, 6, 7] }] };
for (const [w, env] of [[syd, envS], [per, envP], [studio, envT]]) assert((await go(w, env, "/api/v1/team/settings", nine)).status === 200, "Finance check set to 9am every day on " + env.PUBLIC_ORIGIN);

// Tue 15 Dec 2026. 9am Sydney = 22:00Z Mon; 9am Brisbane = 23:00Z Mon; 9am Perth = 01:00Z Tue.
await hour(syd, envS, "2026-12-14T21:00:00Z"); // 8am Sydney
assert(reports("sb-syd.test").length === 0, "Sydney: the 9am shift doesn't run at 8am Sydney time");
await hour(syd, envS, "2026-12-14T22:00:00Z"); // 9am Sydney (8am Brisbane)
assert(reports("sb-syd.test").length === 1, "Sydney: the 9am shift runs at 9am Sydney time (Brisbane is still 8am)");
assert(/Tue,? 15 Dec/.test(reports("sb-syd.test")[0].title), "Its report is dated on Sydney's Tuesday (" + reports("sb-syd.test")[0].title + ")");
assert(shiftsOf("sb-syd.test").find((s) => s.id === "finance_check").last_run === "2026-12-15T09", "The run is remembered as Sydney's 9am slot");
await hour(syd, envS, "2026-12-14T23:00:00Z"); // 10am Sydney = 9am Brisbane
assert(reports("sb-syd.test").length === 1, "Sydney: it doesn't run again at Brisbane's 9am");

await hour(per, envP, "2026-12-14T23:00:00Z"); // 7am Perth = 9am Brisbane
assert(reports("sb-per.test").length === 0, "Perth: nothing at 7am Perth (when Brisbane's 9am used to run it)");
await hour(per, envP, "2026-12-15T00:00:00Z"); // 8am Perth
assert(reports("sb-per.test").length === 0, "Perth: nothing at 8am Perth");
await hour(per, envP, "2026-12-15T01:00:00Z"); // 9am Perth
assert(reports("sb-per.test").length === 1, "Perth: the 9am shift runs at 9am Perth time");
await hour(per, envP, "2026-12-15T02:00:00Z");
assert(reports("sb-per.test").length === 1, "Perth: once that day");

await hour(studio, envT, "2026-12-14T22:00:00Z"); // 8am Brisbane
assert(reports("sb-studio.test").length === 0, "Studio: nothing at 8am Brisbane");
await hour(studio, envT, "2026-12-14T23:00:00Z"); // 9am Brisbane
assert(reports("sb-studio.test").length === 1 && shiftsOf("sb-studio.test").find((s) => s.id === "finance_check").last_run === "2026-12-15T09", "Studio: still 9am Brisbane, as before");
assert(!JSON.stringify(DBS["sb-syd.test"]).includes("Perth") && !JSON.stringify(DBS["sb-per.test"]).includes("Tess"), "Each Command's shifts and reports stay in its own database");

// Follow-up hours: GET <hook>?run=followups&at=... runs the real follow-up check at that moment.
const hookKey = async (k) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + k)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
for (const [w, env] of [[syd, envS], [per, envP], [studio, envT]]) await go(w, env, "/api/v1/team/settings", { inbox: { followup: "auto" } });
const fu = async (w, env, iso) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + (await hookKey(env.STUDIO_TEST_KEY)) + "?run=followups&at=" + encodeURIComponent(iso)), env, ctx); const j = await r.json(); return j.skipped === "outside 9am-6pm Mon-Sat" ? "closed" : j.ok ? "open" : "error:" + JSON.stringify(j); };
assert(await fu(per, envP, "2026-12-15T00:00:00Z") === "closed", "Perth: no follow-ups at 8am Perth (10am Brisbane used to send them)");
assert(await fu(per, envP, "2026-12-15T09:30:00Z") === "open", "Perth: follow-ups go at 5:30pm Perth (7:30pm Brisbane used to stop them)");
assert(await fu(per, envP, "2026-12-15T10:00:00Z") === "closed", "Perth: none from 6pm Perth");
assert(await fu(syd, envS, "2026-12-15T07:30:00Z") === "closed", "Sydney: none at 6:30pm Sydney in daylight saving (Brisbane's 5:30pm used to send)");
assert(await fu(syd, envS, "2026-12-14T22:00:00Z") === "open", "Sydney: follow-ups go at 9am Sydney (Brisbane's 8am)");
assert(await fu(syd, envS, "2026-12-19T22:30:00Z") === "closed", "Sydney: none on Sunday 9:30am Sydney (still Saturday in UTC)");
assert(await fu(studio, envT, "2026-12-14T22:30:00Z") === "closed" && await fu(studio, envT, "2026-12-14T23:30:00Z") === "open", "Studio: follow-ups still start at 9am Brisbane");
assert(await fu(studio, envT, "2026-12-15T07:30:00Z") === "open" && await fu(studio, envT, "2026-12-15T08:00:00Z") === "closed", "Studio: and stop at 6pm Brisbane");

// Command's team_control, from the owner's own Telegram, on the Sydney Test Academy.
const sec = async (k) => (await import("node:crypto")).createHash("sha256").update(k + "|telegram").digest("hex").slice(0, 48);
let upd = 9000;
const say = async (w, env, chat, text, steps) => { script = steps; results = []; saying = true; waits.length = 0; NOW += 5 * 6e4;
  await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await sec(env.STUDIO_TEST_KEY) }, body: JSON.stringify({ update_id: ++upd, message: { message_id: upd, chat: { id: chat }, from: { username: "owner" }, text } }) }), env, ctx);
  await Promise.all(waits);
  await drain(w, env);
  script = []; saying = false; return results; };
for (const env of [envS, envT]) { const box = []; env.COMMAND_QUEUE = { box, send: async (b) => { box.push(b); } }; }
// v337 (R32) the owner's yes is its own message: a code only works in a later message than the one that produced it.
let r = await say(syd, envS, 7, "move the finance check to Sunday 9am", [{ action: "shift_time", shift_id: "finance_check", hour: 9, days: ["Sun"] }]);
const rb0 = r[0];
r = await say(syd, envS, 7, "yes", [() => ({ action: "shift_time", shift_id: "finance_check", hour: 9, days: ["Sun"], confirm_code: rb0.confirm_code })]);
r = [rb0, r[0]];
const [w2, env2, db2, chat2, place] = [syd, envS, "sb-syd.test", 7, "Sydney"];
assert(r[0]?.needs_confirmation && new RegExp("09:00 " + place + " time on Sun").test(r[0].read_back), "The read-back names the business's own place: " + r[0]?.read_back);
assert(r[1]?.ok, "After the owner's yes the shift moves");
assert(JSON.stringify(shiftsOf(db2).find((s) => s.id === "finance_check").days) === "[7]", "Sunday is saved as day 7, the day the hourly run uses (was 0, which never ran)");
r = await say(w2, env2, chat2, "show the team", [{ action: "overview" }]);
assert(r[0]?.shifts?.find((s) => s.id === "finance_check").days === "Sun", "The overview shows it as Sun (" + r[0]?.shifts?.find((s) => s.id === "finance_check").days + ")");
const before = reports(db2).length;
await hour(w2, env2, "2026-12-19T22:00:00Z"); // Sunday 20 Dec, 9am Sydney
assert(reports(db2).length === before + 1, "The Sunday shift really runs on Sunday at 9am " + place + " time");
assert(!tg.syd.some((t) => /Brisbane/.test(t)), "Nothing the Sydney owner was told says Brisbane");
console.log("academy local shifts: all passed");
