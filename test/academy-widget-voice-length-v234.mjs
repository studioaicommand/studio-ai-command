// v234 Test Academy: a website receptionist voice call is metered by its real length (SHOULD 13e), like Command's
// own (v233). The start books the US$0.30 estimate and remembers the call under that receptionist's own key; the
// panel ticks once a minute and at hang-up; the server books the minutes since the start (its clock, never the
// visitor's) at US$0.10 a minute less what's booked, capped at 5.5 minutes; past the hard monthly limit or that cap
// the call is hung up at OpenAI and the visitor is asked to type. One receptionist can never tick or end another's
// call, nor Command's own. All OpenAI, Telegram and Supabase calls are mocked; nothing real is called.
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
    if (/\/hangup$/.test(u)) return new Response(null, { status: 200 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?wc")).default, studio = (await import(W + "?ws")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test" };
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

// The Academy's own website receptionist, with voice on.
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", brief: "6-week Beginners Meditation course for $390.", modules: {} });
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];
const wg = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/site-widget");
const WK = wg.j.key;
const rowA = (C.agent_clients || []).find((x) => x.widget_key === WK);
assert(wg.s === 200 && rowA, "The Academy has its own website receptionist (" + wg.s + ")");
rowA.voice_enabled = true; rowA.status = "live";
const KEY_A = "voice_live_w_" + rowA.id;

// 1. A visitor starts a voice call: the estimate is booked and the call remembered under this receptionist's own key.
let r = await pub(client, envC, "https://academy.test", WK, "voice", SDP, "application/sdp");
const id1 = r.h.get("x-sf-call");
assert(r.s === 200 && r.t.startsWith("v=0") && id1 === "rtc_web1", "A visitor's voice call starts and the panel gets the call ID (" + r.s + " " + id1 + ")");
assert(/X-SF-Call/.test(r.h.get("access-control-expose-headers") || ""), "The call ID header is readable by the panel");
assert(sum(rtRows(C)) === 0.3, "The start books the US$0.30 estimate (" + sum(rtRows(C)) + ")");
assert(liveK(C, KEY_A).length === 1 && liveK(C, KEY_A)[0].id === id1, "The call is remembered under the receptionist's own key");
assert(!liveK(C, "voice_live").length, "...not with Command's own calls");
assert(!allLive(S).length, "...and nothing lands in Studio's database");

// 2. A tick at 2 minutes books nothing more; at 4 minutes the extra minute is booked as the receptionist's.
age(C, KEY_A, id1, 2);
r = await pub(client, envC, "https://academy.test", WK, "voice-tick", { session: "vabcdef1234567", call: id1 });
assert(r.s === 200 && r.j.ok && !r.j.stop && sum(rtRows(C)) === 0.3, "A tick at 2 minutes is ok and books nothing more (" + r.t + ")");
age(C, KEY_A, id1, 2);
r = await pub(client, envC, "https://academy.test", WK, "voice-tick", { session: "vabcdef1234567", call: id1, seconds: 1 });
assert(r.j.ok && !r.j.stop && Math.abs(sum(rtRows(C)) - 0.4) < 0.002, "At 4 minutes the real length is booked, US$0.40 in all, whatever the visitor sends (" + sum(rtRows(C)) + ")");
const extra = rtRows(C).find((x) => x.source === "meter:receptionist");
assert(extra && extra.model === "gpt-realtime-2.1", "The extra minutes are tagged as the website receptionist with the model (" + JSON.stringify(extra && [extra.source, extra.model]) + ")");

// 3. Hang-up books the rest and records the server-measured length, not the visitor's claim.
age(C, KEY_A, id1, 1);
r = await pub(client, envC, "https://academy.test", WK, "voice-end", { session: "vabcdef1234567", call: id1, seconds: 5, transcript: [{ r: "u", t: "How much is the course?" }] });
assert(r.s === 200 && r.j.ok && !liveK(C, KEY_A).length, "Hang-up forgets the call (" + r.t + ")");
assert(Math.abs(sum(rtRows(C)) - 0.5) < 0.002, "A 5-minute call is booked at US$0.50 in all (" + sum(rtRows(C)) + ")");
const conv = (C.client_conversations || []).find((x) => x.session === "vabcdef1234567");
assert(conv && Math.abs(+conv.cost_aud - 0.75) < 0.01, "The conversation records 5 minutes, not the 5 seconds the visitor claimed (A$" + (conv && conv.cost_aud) + ")");
r = await pub(client, envC, "https://academy.test", WK, "voice-tick", { call: id1 });
assert(r.s === 404 && Math.abs(sum(rtRows(C)) - 0.5) < 0.002, "A tick for an ended call does nothing");

// 4. Without a call ID (an older panel) the old visitor-count path still works, capped.
r = await pub(client, envC, "https://academy.test", WK, "voice-end", { session: "voldpanel123456", seconds: 99999 });
const old = (C.client_conversations || []).find((x) => x.session === "voldpanel123456");
assert(r.j.ok && old && +old.cost_aud <= 330 / 60 * 0.15 + 1e-6, "An end without a call ID still records, capped at 5.5 minutes (A$" + (old && old.cost_aud) + ")");

// 5. The call is capped: a 10-minute tick books only 5.5 minutes and hangs up with the visitor message.
r = await pub(client, envC, "https://academy.test", WK, "voice", SDP, "application/sdp");
const id2 = r.h.get("x-sf-call");
const before2 = sum(rtRows(C)); oa.length = 0;
age(C, KEY_A, id2, 10);
r = await pub(client, envC, "https://academy.test", WK, "voice-tick", { call: id2 });
assert(r.j.ok && /our time for this call/.test(r.j.stop || ""), "A call past the cap is ended with the visitor wording (" + (r.j.stop || r.t) + ")");
assert(oa.some((x) => x.u.endsWith("/v1/realtime/calls/" + id2 + "/hangup")), "...and hung up at OpenAI");
assert(Math.abs(sum(rtRows(C)) - before2 - 0.25) < 0.002, "...booked at 5.5 minutes, never past the cap (" + (sum(rtRows(C)) - before2) + ")");

// 6. Data separation: Command's own tick can't touch a receptionist call, a receptionist can't touch Command's call,
//    and on Studio's Command one receptionist client can't tick or end another's call.
r = await pub(client, envC, "https://academy.test", WK, "voice", SDP, "application/sdp");
const id3 = r.h.get("x-sf-call");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id3, end: true });
assert(r.s === 404 && liveK(C, KEY_A).some((x) => x.id === id3), "Command's voice tick can't end a website call");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
const idCmd = r.h.get("x-sf-call");
r = await pub(client, envC, "https://academy.test", WK, "voice-end", { session: "vcrossover12345", call: idCmd, seconds: 3 });
assert(liveK(C, "voice_live").some((x) => x.id === idCmd), "A website visitor can't end Command's own call");
S.agent_clients = [
  { id: "rcA", widget_key: "a1".repeat(12), status: "live", voice_enabled: true, business_name: "Clinic A", kb: {}, checklist: {} },
  { id: "rcB", widget_key: "b2".repeat(12), status: "live", voice_enabled: true, business_name: "Clinic B", kb: {}, checklist: {} }
];
r = await pub(studio, envS, "https://studioflowandsystems.app", "a1".repeat(12), "voice", SDP, "application/sdp");
const idA = r.h.get("x-sf-call");
assert(r.s === 200 && idA && liveK(S, "voice_live_w_rcA").some((x) => x.id === idA), "On Studio's Command, clinic A's call is kept under clinic A only (" + r.s + ")");
r = await pub(studio, envS, "https://studioflowandsystems.app", "b2".repeat(12), "voice-tick", { call: idA });
assert(r.s === 404 && !r.j.stop, "Clinic B's receptionist can't tick clinic A's call");
r = await pub(studio, envS, "https://studioflowandsystems.app", "b2".repeat(12), "voice-end", { session: "vclinicb1234567", call: idA, seconds: 1 });
assert(liveK(S, "voice_live_w_rcA").some((x) => x.id === idA), "...nor end it");
r = await pub(client, envC, "https://academy.test", WK, "voice-tick", { call: idA });
assert(r.s === 404, "The Academy's receptionist can't see Studio's calls");
assert(!liveK(C, "voice_live_w_rcA").length && !allLive(S).some((x) => x.id === id3), "Each Command's calls stay in its own database");

// 7. Over the hard monthly limit mid-call: the next tick hangs up and asks the visitor to type.
C.team_usage.push({ id: "big", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 160 });
await client.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envC, ctx); await settle();
assert(((C.team_settings.find((x) => x.key === "fair_use_status") || {}).value || {}).hard === true, "The Academy is over its hard limit");
oa.length = 0;
age(C, KEY_A, id3, 2);
r = await pub(client, envC, "https://academy.test", WK, "voice-tick", { call: id3 });
assert(r.j.ok && /Voice is resting/.test(r.j.stop || "") && !/allowance|Studio/.test(r.j.stop || ""), "The visitor is asked to type, with no talk of allowances (" + (r.j.stop || r.t) + ")");
assert(oa.some((x) => x.u.endsWith("/v1/realtime/calls/" + id3 + "/hangup")) && !liveK(C, KEY_A).some((x) => x.id === id3), "The call is hung up at OpenAI and forgotten");
globalThis.__sfHardStop = null;

// 8. Studio's receptionist clients are never hard-stopped mid-call.
oa.length = 0;
age(S, "voice_live_w_rcA", idA, 2);
r = await pub(studio, envS, "https://studioflowandsystems.app", "a1".repeat(12), "voice-tick", { call: idA });
assert(r.j.ok && !r.j.stop && !oa.some((x) => /hangup/.test(x.u)), "A call on Studio's Command carries on");

// 9. The panel reads the call ID, ticks once a minute, stops when told and sends the call ID at hang-up.
const panel = await (await client.fetch(new Request("https://academy.test/w/" + WK), envC, ctx)).text();
assert(/X-SF-Call/.test(panel) && /\/voice-tick/.test(panel) && /60000\)/.test(panel) && /call:VC/.test(panel) && /hang\(j\.stop\)/.test(panel), "The panel ticks every minute, stops when told and reports the call at hang-up");
const js = (panel.match(/<script>([\s\S]*?)<\/script>/g) || []).map((x) => x.slice(8, -9));
for (const s of js) new Function(s);
console.log("academy widget voice length: all passed");
process.exit(0);
