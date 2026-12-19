// v306 red team R12c: a voice call left running with no ticks and no later call start used to run on until the next
// hourly run (up to an hour). A second, short trigger (every 5 minutes, never on the hour) now runs the voice sweep and
// nothing else, so a website receptionist call 6 minutes old is hung up and billed its 5.5 capped minutes within
// minutes. The short trigger runs no other hourly job (no job health record, no Telegram, no AI, no GoHighLevel). The
// hourly trigger still runs everything. The setup kit gives new clients both triggers, and "Update all clients" adds
// the short one to existing clients (keeping their hourly one, never twice, never stopping the rollout if it can't).
// Everything (OpenAI, Telegram, Supabase, Cloudflare) is mocked.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const VOICE_CRON = "5,10,15,20,25,30,35,40,45,50,55 * * * *";
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
let seq = 0, callN = 0; const oa = [], other = [], dbHits = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|like|neq)\.(.*)$/); if (!m) return true; if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(String(r[k] ?? "")); if (m[1] === "neq") return String(r[k] ?? "") !== m[2]; if (m[1] === "lte") return String(r[k] ?? "") <= m[2]; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path_, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path_] || (DB[path_] = []); const qq = decodeURIComponent(qs);
    dbHits.push({ m, path: path_, qs: qq, keys: m === "GET" ? [] : [].concat(body || []).map((r) => r && r.key).filter(Boolean) });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path_ === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "DELETE") { const lt = [...new URLSearchParams(qq)].filter(([, v]) => /^lt\./.test(v)); const gone = t.filter((r) => match(r, qq) && lt.every(([k, v]) => String(r[k] ?? "") < v.slice(3))); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.openai.com")) {
    oa.push({ u, m });
    if (u.endsWith("/v1/realtime/calls")) return new Response("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n", { status: 201, headers: { "content-type": "application/sdp", location: "/v1/realtime/calls/rtc_web" + (++callN) } });
    if (/\/hangup$/.test(u)) return new Response(null, { status: 200 });
    return Response.json({});
  }
  other.push(u);
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?wc")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test" };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await (globalThis.__sfMeterP || null); await new Promise((r) => setTimeout(r, 20)); } };
const go = async (w, env, origin, key, p, b, type = "application/json") => { const r = await w.fetch(new Request(origin + p, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": type }, body: b == null ? undefined : typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j, h: r.headers }; };
const pub = async (w, env, origin, wkey, what, b, type = "application/json") => { const r = await w.fetch(new Request(origin + "/api/v1/w/" + wkey + "/" + what, { method: "POST", headers: { "Content-Type": type }, body: typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j, h: r.headers }; };
const SDP = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const rtRows = (DB) => (DB.team_usage || []).filter((r) => /realtime/.test(r.model || "") && String(r.source).startsWith("meter:"));
const sum = (rows) => Math.round(rows.reduce((a, r) => a + (+r.cost_usd || 0), 0) * 1e4) / 1e4;
const liveK = (DB, key) => DB.team_settings.filter((x) => x.key === key || x.key.startsWith(key + ":")).flatMap((x) => (x.value && x.value.calls) || []);
const age = (DB, key, id, mins) => { const c = liveK(DB, key).find((x) => x.id === id); c.at -= mins * 6e4; };
const hangups = () => oa.filter((x) => /\/hangup$/.test(x.u)).map((x) => x.u.split("/calls/")[1].split("/")[0]);
const tick = async (cron) => { waits.length = 0; const r = await client.scheduled({ cron, scheduledTime: Date.now() }, envC, ctx); await settle(); return r; };

// The Academy's own website receptionist, with voice on.
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", brief: "6-week Beginners Meditation course for $390.", modules: {} });
const C = DBS["sb-academy.test"];
const wg = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/site-widget");
const rowA = (C.agent_clients || []).find((x) => x.widget_key === wg.j.key);
assert(wg.s === 200 && rowA, "The Academy has its own website receptionist (" + wg.s + ")");
rowA.voice_enabled = true; rowA.status = "live";
const KEY_A = "voice_live_w_" + rowA.id;

// 1. One website call and one Command call start, and nothing ever ticks. 6 minutes on.
let r = await pub(client, envC, "https://academy.test", wg.j.key, "voice", SDP, "application/sdp");
const web6 = r.h.get("x-sf-call");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
const cmd6 = r.h.get("x-sf-call");
assert(web6 && cmd6, "A website call and a Command call start and are remembered");
age(C, KEY_A, web6, 6); age(C, "voice_live", cmd6, 6);
// a Command call left 17 minutes (past its 16) is due too
const cmd17 = "rtc_cmdlong17";
C.team_settings.push({ key: "voice_live:" + cmd17, value: { calls: [{ id: cmd17, at: Date.now() - 17 * 6e4, billed: 0.3, model: "gpt-realtime-2.1" }] }, updated_at: now() });
const healthBefore = JSON.stringify(C.team_settings.find((x) => x.key === "cron_health") || null);
const keysBefore = new Set(C.team_settings.map((x) => x.key));
oa.length = 0; other.length = 0; dbHits.length = 0;
const b1 = sum(rtRows(C));

// 2. The short trigger fires.
await tick(VOICE_CRON);
assert(hangups().includes(web6) && !liveK(C, KEY_A).some((x) => x.id === web6), "The 5-minute trigger hangs up the 6-minute-old website call (past its 5.5) and forgets it");
assert(hangups().includes(cmd17) && !liveK(C, "voice_live").some((x) => x.id === cmd17), "...and the Command call past its 16 minutes");
assert(!hangups().includes(cmd6) && liveK(C, "voice_live").some((x) => x.id === cmd6), "A Command call still inside its 16 minutes carries on");
assert(Math.abs(sum(rtRows(C)) - b1 - (0.25 + 1.3)) < 0.002, "Each ended call is billed its real minutes up to its limit, once (US$" + Math.round((sum(rtRows(C)) - b1) * 1e4) / 1e4 + " more, want 1.55)");
// 3. ...and nothing else.
const healthAfter = JSON.stringify(C.team_settings.find((x) => x.key === "cron_health") || null);
assert(healthAfter === healthBefore, "The 5-minute trigger runs no other hourly job: no job health record is written");
assert(!other.length, "...no Telegram, AI, GoHighLevel or any other outside call (" + other.slice(0, 3).join(", ") + ")");
const newKeys = C.team_settings.map((x) => x.key).filter((k) => !keysBefore.has(k));
assert(newKeys.every((k) => /^(voice_live|vstart:|fair_use|meter)/.test(k) || k === "voice_check"), "...and saves nothing but voice call records and its own last-run record (v382 SHOULD 76) (" + newKeys.join(", ") + ")");
assert(dbHits.filter((x) => x.m !== "GET").every((x) => x.path === "team_usage" || (x.path === "team_settings" && (x.keys.length ? x.keys.every((k) => /^(voice_live|vstart:)/.test(k) || k === "voice_check") : /voice_live|vstart:/.test(x.qs)))), "...every database write is a voice record or its bill");

// 4. A second short trigger with nothing due does nothing.
oa.length = 0; const b4 = sum(rtRows(C));
await tick(VOICE_CRON);
assert(!hangups().length && Math.abs(sum(rtRows(C)) - b4) < 0.002, "A second 5-minute trigger hangs up and bills nothing more");

// 5. The hourly trigger still runs everything (and its job list).
await tick("0 * * * *");
const ch = (C.team_settings.find((x) => x.key === "cron_health") || {}).value || {};
assert(ch.steps && ch.steps["Voice calls"] && Object.keys(ch.steps).length > 10, "The hourly trigger still runs the full hourly run, voice sweep included (" + Object.keys(ch.steps || {}).length + " jobs)");

// 6. The worker knows the short trigger; the setup kit gives new clients both triggers.
const src = fs.readFileSync(W, "utf8");
assert(src.includes('voice: "' + VOICE_CRON + '"'), "Command's code names the 5-minute voice trigger");
const kit = fs.readFileSync(new URL("../kit/New client Command.command", import.meta.url), "utf8");
const sched = (kit.match(/\/schedules" -H "Content-Type: application\/json" -d '([^']+)'/) || [])[1] || "";
let crons = []; try { crons = JSON.parse(sched).map((x) => x.cron); } catch {}
assert(crons.includes("0 * * * *") && crons.includes(VOICE_CRON) && crons.length === 2, "A new client gets the hourly trigger and the 5-minute voice trigger (" + crons.join(" | ") + ")");

// 7. "Update all clients" adds the short trigger to existing clients, keeping the hourly one, never twice.
const { run } = await import(new URL("../scripts/update-clients.mjs", import.meta.url));
const OLD = "x".repeat(600000) + '\nvar APP = { "v": "aaaaaaaaaa" };', NEW = "y".repeat(600000) + '\nvar APP = { "v": "bbbbbbbbbb" };';
const workers = { "command-test-academy": OLD, "command-zen-academy": OLD, "command-byte-me": NEW };
const schedules = { "command-test-academy": ["0 * * * *"], "command-zen-academy": ["0 * * * *", VOICE_CRON], "command-byte-me": ["0 * * * *"] };
const puts = []; let schedDown = "";
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase();
  if (u.startsWith("https://cf.test")) {
    const p = u.slice("https://cf.test".length);
    if (p.endsWith("/workers/scripts") && m === "GET") return Response.json({ result: Object.keys(workers).map((id) => ({ id })) });
    if (p.endsWith("/workers/domains")) return Response.json({ result: Object.keys(workers).map((n) => ({ service: n, hostname: n.replace("command-", "") + ".test" })) });
    let mm = p.match(/\/workers\/scripts\/([^/]+)\/schedules$/);
    if (mm) { if (schedDown === mm[1]) return Response.json({ success: false }, { status: 500 }); if (m === "PUT") { const b = JSON.parse(init.body); puts.push(mm[1]); schedules[mm[1]] = b.map((x) => x.cron); return Response.json({ success: true, result: { schedules: b } }); } return Response.json({ success: true, result: { schedules: (schedules[mm[1]] || []).map((cron) => ({ cron })) } }); }
    mm = p.match(/\/workers\/scripts\/([^/]+)\/content\/v2$/); if (mm) return new Response(workers[mm[1]] || "", { status: workers[mm[1]] ? 200 : 404 });
    mm = p.match(/\/workers\/scripts\/([^/]+)$/); if (mm && m === "PUT") { workers[mm[1]] = await init.body.get("worker.mjs").text(); return Response.json({ success: true }); }
    return Response.json({}, { status: 404 });
  }
  const hm = u.match(/^https:\/\/h\.test\/([^/]+)\.test\/api\/v1\/instance\/health/);
  if (hm) { const v = (workers["command-" + hm[1]].match(/"v": "([0-9a-f]+)"/) || [])[1]; return Response.json({ ok: true, db: true, version: v }); }
  return new Response("", { status: 404 }); };
const logs = [];
const base = { api: "https://cf.test", token: "t", account: "acc", code: NEW, canary: "command-test-academy", hostOverride: "https://h.test", pollMs: 0, tries: 2, minSize: 1000, log: (x) => logs.push(x), backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "bk-")) };
let out = await run(base);
assert(out.updated.length === 2 && out.skipped.includes("command-byte-me") && !out.failed, "Every client is updated as before (" + out.updated.join(", ") + ")");
assert(schedules["command-test-academy"].join("|") === "0 * * * *|" + VOICE_CRON && schedules["command-byte-me"].join("|") === "0 * * * *|" + VOICE_CRON, "Each client gets the 5-minute voice trigger next to its hourly one, also one already on the newest version");
assert(!puts.includes("command-zen-academy") && schedules["command-zen-academy"].length === 2, "A client that already has it isn't touched, and never gets it twice");
// a client whose schedule can't be read is still updated, and Ty is told what to add
for (const k of Object.keys(workers)) workers[k] = OLD;
schedules["command-zen-academy"] = ["0 * * * *"]; schedDown = "command-zen-academy"; logs.length = 0;
out = await run({ ...base, backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "bk-")) });
assert(out.updated.length === 3 && !out.failed && schedules["command-zen-academy"].join() === "0 * * * *", "A schedule Cloudflare won't show never stops the rollout");
assert(logs.some((l) => /command-zen-academy/.test(l) && /5-minute voice call check isn't on/.test(l) && l.includes(VOICE_CRON)), "...and the update says plainly which trigger to add, and where");
console.log("redteam r12c v306: all passed");
process.exit(0);
