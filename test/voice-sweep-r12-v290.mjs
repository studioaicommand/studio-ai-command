// v290 red team R12 + R18: the server hangs up and bills every live voice call itself, whatever the browser does.
// A website visitor (no key) or anyone signed in to Command starts calls and never ticks: the hourly run (and every
// new call start, for that caller's own calls) bills each call its real minutes, capped at its limit (website
// receptionist 5.5 minutes, Command 16), and hangs it up at OpenAI. Calls still inside their limit carry on. A hang-up
// OpenAI doesn't confirm is kept and tried again without billing twice. Past the hard monthly AI limit every live call
// is ended. One Command's sweep never touches another's calls. Everything (OpenAI, Telegram, Supabase) is mocked.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0, callN = 0; const oa = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq)\.(.*)$/); if (!m) return true; if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(String(r[k] ?? "")); if (m[1] === "neq") return String(r[k] ?? "") !== m[2]; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "DELETE") { const lt = [...new URLSearchParams(qq)].filter(([, v]) => /^lt\./.test(v)); const gone = t.filter((r) => match(r, qq) && lt.every(([k, v]) => String(r[k] ?? "") < v.slice(3))); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.openai.com")) {
    oa.push({ u, m });
    if (u.endsWith("/v1/realtime/calls")) return new Response("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n", { status: 201, headers: { "content-type": "application/sdp", location: "/v1/realtime/calls/rtc_web" + (++callN) } });
    if (/\/hangup$/.test(u)) return new Response(null, { status: globalThis.HANGFAIL ? 500 : 200 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?wc")).default, studio = (await import(W + "?ws")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test" };
// v303 (R12b) calls are now capped when they start (3 at once, 20 a day). This test needs 35 calls a script left
// running in order to sweep them, so it lifts those two caps; test/redteam-r12b-v303.mjs checks the caps themselves.
Object.assign(envC, { VOICE_CALLS_AT_ONCE: "100", VOICE_DAILY_CALLS: "100" });
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await (globalThis.__sfMeterP || null); await new Promise((r) => setTimeout(r, 20)); } };
const go = async (w, env, origin, key, path, b, type = "application/json") => { const r = await w.fetch(new Request(origin + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": type }, body: b == null ? undefined : typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j, h: r.headers }; };
// A website visitor: no Command key, just the receptionist's public address.
const pub = async (w, env, origin, wkey, what, b, type = "application/json") => { const r = await w.fetch(new Request(origin + "/api/v1/w/" + wkey + "/" + what, { method: "POST", headers: { "Content-Type": type }, body: typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j, h: r.headers }; };
const SDP = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const rtRows = (DB) => (DB.team_usage || []).filter((r) => /realtime/.test(r.model || "") && String(r.source).startsWith("meter:"));
const sum = (rows) => Math.round(rows.reduce((a, r) => a + (+r.cost_usd || 0), 0) * 1e4) / 1e4;
const liveK = (DB, key) => DB.team_settings.filter((x) => x.key === key || x.key.startsWith(key + ":")).flatMap((x) => (x.value && x.value.calls) || []);
const allLive = (DB) => DB.team_settings.filter((x) => /^voice_live/.test(x.key)).flatMap((x) => (x.value && x.value.calls) || []);
const age = (DB, key, id, mins) => { const c = liveK(DB, key).find((x) => x.id === id); c.at -= mins * 6e4; };

const hangups = () => oa.filter((x) => /\/hangup$/.test(x.u)).map((x) => x.u.split("/calls/")[1].split("/")[0]);
const hour = async (w = client, env = envC) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now() }, env, ctx); await settle(); };

// The Academy's own website receptionist, with voice on.
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", brief: "6-week Beginners Meditation course for $390.", modules: {} });
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];
const wg = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/site-widget");
const WK = wg.j.key;
const rowA = (C.agent_clients || []).find((x) => x.widget_key === WK);
assert(wg.s === 200 && rowA, "The Academy has its own website receptionist (" + wg.s + ")");
rowA.voice_enabled = true; rowA.status = "live";
const KEY_A = "voice_live_w_" + rowA.id;

// Studio has a receptionist call of its own that has run 20 minutes: the Academy's sweep must never touch it.
S.team_settings.push({ key: "voice_live_w_rcS:rtc_studio001", value: { calls: [{ id: "rtc_studio001", at: Date.now() - 20 * 6e4, billed: 0.3, model: "gpt-realtime-2.1" }] }, updated_at: now() });

// 1. A script starts 30 website calls and Command's own voice starts 5, and nothing ever ticks.
const web = [], cmd = [];
for (let i = 0; i < 30; i++) { const r = await pub(client, envC, "https://academy.test", WK, "voice", SDP, "application/sdp"); web.push(r.h.get("x-sf-call")); }
for (let i = 0; i < 5; i++) { const r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp"); cmd.push(r.h.get("x-sf-call")); }
assert(web.every(Boolean) && cmd.every(Boolean) && new Set([...web, ...cmd]).size === 35, "30 website calls and 5 Command calls start and are remembered (" + web.filter(Boolean).length + "/" + cmd.filter(Boolean).length + ")");
assert(!hangups().length && Math.abs(sum(rtRows(C)) - 35 * 0.3) < 0.01, "Fresh calls aren't hung up; each books the US$0.30 start (" + sum(rtRows(C)) + ")");

// 2. 20 minutes on for the website calls, 50 for Command's; one more of each is still inside its limit.
for (const id of web) age(C, KEY_A, id, 20);
for (const id of cmd) age(C, "voice_live", id, 50);
let r = await pub(client, envC, "https://academy.test", WK, "voice", SDP, "application/sdp");
const webFresh = r.h.get("x-sf-call");
// that new start already ended and billed this receptionist's own 30 overdue calls, but not Command's
assert(web.every((id) => hangups().includes(id)) && !cmd.some((id) => hangups().includes(id)) && !hangups().includes(webFresh), "A new website call start hangs up that receptionist's 30 overdue calls, and nobody else's (" + hangups().length + ")");
assert(liveK(C, "voice_live").length === 5, "Command's own calls are left for the hourly run");
age(C, KEY_A, webFresh, 1);
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
const cmdFresh = r.h.get("x-sf-call");
age(C, "voice_live", cmdFresh, 5);
assert(cmd.every((id) => hangups().includes(id)), "A new Command call start hangs up Command's 5 overdue calls");
oa.length = 0;
// Five more Command calls left running 50 minutes with only the start booked, and no new call to sweep them: the hourly run must.
const cmdH = [1, 2, 3, 4, 5].map((n) => "rtc_cmdhour" + n);
for (const id of cmdH) C.team_settings.push({ key: "voice_live:" + id, value: { calls: [{ id, at: Date.now() - 50 * 6e4, billed: 0.3, model: "gpt-realtime-2.1" }] }, updated_at: now() });
const before = sum(rtRows(C));
await hour();
assert(cmdH.every((id) => hangups().includes(id)) && !liveK(C, "voice_live").some((x) => cmdH.includes(x.id)), "The hourly run hangs up every Command call past 16 minutes and forgets it");
assert(Math.abs(sum(rtRows(C)) - before - 5 * 1.3) < 0.002, "...booking each one's real minutes up to 16 (US$1.30 more each; " + (sum(rtRows(C)) - before) + ")");
assert(!hangups().includes(webFresh) && !hangups().includes(cmdFresh) && liveK(C, KEY_A).some((x) => x.id === webFresh) && liveK(C, "voice_live").some((x) => x.id === cmdFresh), "Calls still inside their limit carry on");
const want = 30 * 0.55 + 5 * 1.6 + 5 * 1.3 + 2 * 0.3; // (the five injected calls never booked their start here)
assert(Math.abs(sum(rtRows(C)) - want) < 0.02, "Each website call is billed its 5.5 capped minutes (US$0.55) and each Command call its 16 (US$1.60) (US$" + sum(rtRows(C)) + " of " + want + ")");
assert(rtRows(C).filter((x) => x.source === "meter:receptionist").length >= 30, "The website calls' minutes are booked as the website receptionist");
assert(!liveK(C, KEY_A).some((x) => web.includes(x.id)), "The 30 website calls are forgotten");

// 3. The hourly run with nothing overdue hangs up nothing and books nothing.
oa.length = 0; const b3 = sum(rtRows(C));
await hour();
assert(!hangups().length && Math.abs(sum(rtRows(C)) - b3) < 0.002, "A second hourly run hangs up nothing more and bills nothing more");

// 4. A hang-up OpenAI doesn't confirm: the call is billed once and kept, and the next sweep ends it without billing again.
r = await pub(client, envC, "https://academy.test", WK, "voice", SDP, "application/sdp");
const idF = r.h.get("x-sf-call");
age(C, KEY_A, idF, 10);
globalThis.HANGFAIL = true; oa.length = 0; const b4 = sum(rtRows(C));
await hour();
assert(hangups().includes(idF) && liveK(C, KEY_A).some((x) => x.id === idF), "A failed hang-up keeps the call to try again");
assert(Math.abs(sum(rtRows(C)) - b4 - 0.25) < 0.002, "...and books its 5.5 minutes once (" + (sum(rtRows(C)) - b4) + ")");
globalThis.HANGFAIL = false; oa.length = 0;
await hour();
assert(hangups().includes(idF) && !liveK(C, KEY_A).some((x) => x.id === idF) && Math.abs(sum(rtRows(C)) - b4 - 0.25) < 0.002, "The next hourly run hangs it up and books nothing more");

// 5. The old one-list record (calls remembered before v264) is swept too.
C.team_settings.push({ key: KEY_A, value: { calls: [{ id: "rtc_oldlist1", at: Date.now() - 30 * 6e4, billed: 0.3, model: "gpt-realtime-2.1" }, { id: "rtc_oldlist2", at: Date.now() - 6e4, billed: 0.3, model: "gpt-realtime-2.1" }] }, updated_at: now() });
oa.length = 0;
await hour();
const ol = (C.team_settings.find((x) => x.key === KEY_A) || { value: { calls: [] } }).value.calls.map((x) => x.id);
assert(hangups().includes("rtc_oldlist1") && !hangups().includes("rtc_oldlist2") && ol.join() === "rtc_oldlist2", "An old-style list keeps its live call and drops the overdue one (" + ol + ")");

// 6. Data separation: Studio's own 20-minute receptionist call was never touched by the Academy.
assert(!oa.some((x) => /rtc_studio001/.test(x.u)) && S.team_settings.some((x) => x.key === "voice_live_w_rcS:rtc_studio001"), "The Academy's sweep never touches Studio's calls");
assert(!(S.team_usage || []).length, "...and books nothing in Studio's database");

// 7. Past the hard monthly AI limit every live call is ended at the next hourly run, however young.
C.team_usage.push({ id: "big", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 160 });
await hour();
assert(((C.team_settings.find((x) => x.key === "fair_use_status") || {}).value || {}).hard === true, "The Academy is over its hard limit");
oa.length = 0;
await hour();
assert(hangups().includes(webFresh) && hangups().includes(cmdFresh) && hangups().includes("rtc_oldlist2"), "Over the hard limit, every live call is hung up (" + hangups() + ")");
assert(!liveK(C, KEY_A).length && !liveK(C, "voice_live").length, "...and none is left running");
globalThis.__sfHardStop = null;
console.log("voice sweep r12 r18: all passed");
process.exit(0);
