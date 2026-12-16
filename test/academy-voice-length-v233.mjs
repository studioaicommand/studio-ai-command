// v233 Test Academy: a live voice call with Command is metered by its real length (SHOULD 13d). The start books the
// US$0.30 estimate and remembers the call; each once-a-minute tick books the minutes since the start (server clock)
// at US$0.10 a minute less what's already booked; past the hard monthly limit or the 16-minute cap the call is hung
// up at OpenAI and the app is told to stop. A tick for another Command's call does nothing. All OpenAI, Telegram and
// Supabase calls are mocked; nothing real is called.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0, callN = 0; const oa = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true; if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(String(r[k] ?? "")); return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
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
    if (u.endsWith("/v1/realtime/calls")) return new Response("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n", { status: 201, headers: { "content-type": "application/sdp", location: "/v1/realtime/calls/rtc_test" + (++callN) } });
    if (/\/hangup$/.test(u)) return new Response(null, { status: 200 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?lc")).default, studio = (await import(W + "?ls")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await (globalThis.__sfMeterP || null); await new Promise((r) => setTimeout(r, 20)); } };
const go = async (w, env, origin, key, path, b, type = "application/json") => { const r = await w.fetch(new Request(origin + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": type }, body: b == null ? undefined : typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j, h: r.headers }; };
const SDP = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const rtRows = (DB) => (DB.team_usage || []).filter((r) => /realtime/.test(r.model || "") && String(r.source).startsWith("meter:"));
const sum = (rows) => Math.round(rows.reduce((a, r) => a + (+r.cost_usd || 0), 0) * 1e4) / 1e4;
const live = (DB) => DB.team_settings.filter((x) => x.key === "voice_live" || x.key.startsWith("voice_live:")).flatMap((x) => (x.value && x.value.calls) || []);
// Move a remembered call's start back in time (stands in for minutes passing on the server's clock).
const age = (DB, id, mins) => { const c = live(DB).find((x) => x.id === id); c.at -= mins * 6e4; };

await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", modules: {} });
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];

// 1. Starting a call books the estimate, remembers the call in the client's own database and tells the app its ID.
let r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
const id1 = r.h.get("x-sf-call");
assert(r.s === 200 && r.t.startsWith("v=0") && id1 === "rtc_test1", "A client's live voice call starts and the app gets the call ID (" + r.s + " " + id1 + ")");
assert(sum(rtRows(C)) === 0.3, "The start books the US$0.30 estimate (" + sum(rtRows(C)) + ")");
assert(live(C).length === 1 && live(C)[0].id === id1 && live(C)[0].billed === 0.3, "The call is remembered in the client's own database");
assert(!live(S).length, "...and not in Studio's");

// 2. Within the first 3 minutes a tick books nothing more (the estimate covers it).
age(C, id1, 2);
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id1 });
assert(r.s === 200 && r.j.ok && !r.j.stop && r.j.minutes >= 2, "A tick at 2 minutes answers ok, no stop (" + r.t + ")");
assert(sum(rtRows(C)) === 0.3, "...and books nothing more (" + sum(rtRows(C)) + ")");

// 3. A 12-minute call is booked at its real length: US$1.20 in all, never twice for the same minutes.
age(C, id1, 10);
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id1 });
assert(r.j.ok && !r.j.stop, "A tick at 12 minutes answers ok (" + r.t + ")");
assert(Math.abs(sum(rtRows(C)) - 1.2) < 0.002, "12 minutes are booked at US$0.10 a minute, US$1.20 in all (" + sum(rtRows(C)) + ")");
const extraRow = rtRows(C).find((x) => x.source === "meter:voice");
assert(extraRow && extraRow.model === "gpt-realtime-2.1", "The extra minutes are tagged as voice with the model used (" + JSON.stringify(extraRow && [extraRow.source, extraRow.model]) + ")");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id1 });
assert(Math.abs(sum(rtRows(C)) - 1.2) < 0.002, "A second tick straight after books nothing twice (" + sum(rtRows(C)) + ")");

// 4. Hanging up books the last part and forgets the call; a later tick for it does nothing.
assert(!oa.some((x) => /hangup/.test(x.u)), "No hang-up was sent to OpenAI while a normal call was ticking");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id1, end: true });
assert(r.j.ok && !live(C).some((x) => x.id === id1), "Hang-up forgets the call (" + r.t + ")");
const afterEnd = sum(rtRows(C));
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id1 });
assert(r.s === 404 && !r.j.ok && sum(rtRows(C)) === afterEnd, "A tick for an ended call does nothing (" + r.s + ")");
assert(oa.filter((x) => /hangup/.test(x.u)).length === 1 && oa.some((x) => x.u.endsWith("/v1/realtime/calls/" + id1 + "/hangup")), "v304 (R24): the goodbye hangs the call up at OpenAI too, once (" + oa.filter((x) => /hangup/.test(x.u)).map((x) => x.u).join(", ") + ")");

// 5. A browser can't inflate or shrink the length: it comes from the server clock, and bad IDs are refused.
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: "rtc_../../x", seconds: 99999 });
assert(r.s === 404 && !r.j.ok, "A made-up call ID is refused");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id1, minutes: 500 });
assert(sum(rtRows(C)) === afterEnd, "Nothing a browser sends changes what's booked");

// 6. Data separation: a client tick can't touch Studio's call and Studio's can't touch a client's.
r = await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/operator/voice", SDP, "application/sdp");
const idS = r.h.get("x-sf-call");
assert(r.s === 200 && idS && live(S).some((x) => x.id === idS), "Studio's own call is remembered in Studio's database (" + idS + ")");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: idS, end: true });
assert(r.s === 404 && live(S).some((x) => x.id === idS), "A client's Command can't tick or end Studio's call");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
const id2 = r.h.get("x-sf-call");
r = await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/operator/voice-tick", { call_id: id2, end: true });
assert(r.s === 404 && live(C).some((x) => x.id === id2), "Studio's Command can't tick or end a client's call");
age(S, idS, 10);
const sBefore = sum(rtRows(S)), cBefore = sum(rtRows(C));
r = await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/operator/voice-tick", { call_id: idS });
assert(r.j.ok && sum(rtRows(S)) > sBefore && sum(rtRows(C)) === cBefore, "Studio's long call is metered in Studio's database only");

// 7. Over the hard monthly limit mid-call: the next tick hangs the call up at OpenAI and tells the app to stop.
C.team_usage.push({ id: "big", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 160 });
await client.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envC, ctx); await settle();
const fu = (C.team_settings.find((x) => x.key === "fair_use_status") || {}).value || {};
assert(fu.hard === true, "The client is over its hard limit");
oa.length = 0;
age(C, id2, 5);
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id2 });
assert(r.j.ok && /allowance/.test(r.j.stop || ""), "The tick tells the app to stop with the plain allowance message (" + r.t.slice(0, 160) + ")");
assert(oa.some((x) => x.u.endsWith("/v1/realtime/calls/" + id2 + "/hangup") && x.m === "POST"), "The call is hung up at OpenAI (" + oa.map((x) => x.u).join(", ") + ")");
assert(!live(C).some((x) => x.id === id2), "...and forgotten");
assert(Math.abs(sum(rtRows(C)) - cBefore - 0.2) < 0.002, "Its 5 minutes are still booked (US$0.50 in all for that call)");

// 8. Studio is never hard-stopped mid-call; a call past the 16-minute cap is ended for anyone.
globalThis.__sfHardStop = null;
oa.length = 0;
r = await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/operator/voice-tick", { call_id: idS });
assert(r.j.ok && !r.j.stop, "Studio's call carries on (no client limit applies)");
age(S, idS, 10);
r = await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/operator/voice-tick", { call_id: idS });
assert(r.j.ok && /16 minutes/.test(r.j.stop || "") && oa.some((x) => /hangup/.test(x.u)), "A call past 16 minutes is hung up (" + (r.j.stop || r.t) + ")");
assert(Math.abs(sum(rtRows(S)) - 1.6) < 0.002, "...and never booked past the cap (US$1.60 for 16 minutes, " + sum(rtRows(S)) + ")");

// 9. Signed-out callers can't tick.
r = await go(client, envC, "https://academy.test", "wrong-key", "/api/v1/operator/voice-tick", { call_id: id2 });
assert(r.s === 401 || r.s === 403, "A tick without the Command's key is refused (" + r.s + ")");

// 10. The app ticks once a minute while a call is on and once at hang-up, and stops when told to.
const app = await (await client.fetch(new Request("https://academy.test/app/app.js"), envC, ctx)).text();
new Function(app);
assert(/X-SF-Call/.test(app) && /\/api\/v1\/operator\/voice-tick/.test(app) && /60000\)/.test(app) && /vtick\(id, true\)/.test(app), "The app reads the call ID, ticks every minute and at hang-up");
console.log("academy voice length: all passed");
process.exit(0);
