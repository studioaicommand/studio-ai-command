// v231 Test Academy: OpenAI voice is metered and capped. A client's live voice call (realtime) and voice notes
// (speech) are written to the client's own usage, count toward its AI allowance, and stop at the hard monthly limit
// with a plain message (no OpenAI call goes out). Studio's own Command is metered too but never hard-stopped, and
// one Command's voice use never lands in another's database. All OpenAI, Telegram and Supabase calls are mocked.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; const oa = []; const tg = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true; if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(String(r[k] ?? "")); return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.openai.com")) {
    oa.push({ u, m });
    if (u.endsWith("/v1/realtime/calls")) return new Response("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n", { headers: { "content-type": "application/sdp" } });
    if (u.endsWith("/v1/audio/speech")) return new Response(new Uint8Array([79, 103, 103, 83, 0, 1, 2, 3]), { headers: { "content-type": "audio/ogg" } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(String(body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?vc")).default, studio = (await import(W + "?vs")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await new Promise((r) => setTimeout(r, 20)); } };
const go = async (w, env, origin, key, path, b, type = "application/json") => { const r = await w.fetch(new Request(origin + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": type }, body: b == null ? undefined : typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j }; };
const SDP = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const voiceRows = (DB) => (DB.team_usage || []).filter((r) => /gpt|openai|realtime|tts/i.test(r.model || "") && String(r.source).startsWith("meter:"));

await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", modules: {} });
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];

// 1. A live voice call with Command on the client's copy is metered at the estimate, with the model used.
let r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
assert(r.s === 200 && r.t.startsWith("v=0"), "A client's live voice call with Command starts (" + r.s + ")");
let rows = voiceRows(C);
const rt = rows.find((x) => /realtime/.test(x.model));
assert(rt && Math.abs(+rt.cost_usd - 0.3) < 1e-9 && Math.abs(+rt.cost_aud - 0.465) < 1e-6, "The live call is written to the client's own usage at US$0.30 (A$0.465) (" + JSON.stringify(rows.map((x) => [x.source, x.model, x.cost_usd])) + ")");
assert(rt.model === "gpt-realtime-2.1", "...with the voice model used (" + rt.model + ")");

// 2. A voice note (Settings voice test) is metered by length.
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/voice-style/test", { voice: "marin" });
assert(r.s === 200 && r.j.ok, "A voice note is made and sent to the client's Telegram (" + r.t.slice(0, 160) + ")");
rows = voiceRows(C);
const sp = rows.find((x) => /tts|speech/.test(x.model));
assert(sp && +sp.cost_usd > 0 && +sp.cost_usd < 0.02 && sp.model === "gpt-4o-mini-tts", "The voice note is metered by length (US$" + (sp && sp.cost_usd) + ", " + (sp && sp.model) + ")");
assert(rows.every((x) => /^meter:/.test(x.source)), "Both are tagged by the meter (" + rows.map((x) => x.source).join(", ") + ")");
assert(!voiceRows(S).length, "Nothing from the client's voice use lands in Studio's database");

// 3. Voice counts toward the allowance: over the hard limit, no voice call or voice note goes out.
C.team_usage.push({ id: "big", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 160 });
await client.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envC, ctx); await settle();
const fu = (C.team_settings.find((x) => x.key === "fair_use_status") || {}).value || {};
assert(fu.hard === true && fu.spend_aud > 160, "Voice spend is counted in the month's AI spend and the hard limit is reached (A$" + fu.spend_aud + ")");
globalThis.__sfHardStop = null;
oa.length = 0;
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
assert(r.s === 429 && /allowance/.test(r.j.error || ""), "A live voice call is refused with the plain allowance message (" + r.s + " " + (r.j.error || r.t).slice(0, 90) + ")");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/voice-style/test", { voice: "marin" });
assert(!r.j.ok && /allowance/.test(r.j.error || r.t), "A voice note is refused with the same message (" + r.t.slice(0, 120) + ")");
assert(oa.length === 0, "No OpenAI call goes out at all once the limit is reached (" + oa.map((x) => x.u).join(", ") + ")");
assert(!/OpenAI voice returned|Check API billing/.test(r.t), "The owner is never pointed at OpenAI billing");

// 4. Studio's own Command: metered, never hard-stopped, and its rows stay in Studio's database.
S.team_usage = [{ id: "s1", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 900 }];
await studio.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envS, ctx); await settle();
globalThis.__sfHardStop = null;
const cBefore = voiceRows(C).length;
r = await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/operator/voice", SDP, "application/sdp");
assert(r.s === 200 && r.t.startsWith("v=0"), "Studio's own voice call is never stopped by a client limit (" + r.s + ")");
assert(voiceRows(S).some((x) => /realtime/.test(x.model)), "Studio's voice call is metered in Studio's database");
assert(voiceRows(C).length === cBefore, "...and nothing lands in the client's database");

// 5. Only voice is caught: hanging up, reads and text answers pass straight through.
const src = (await import("fs")).readFileSync(W.replace(/\?.*$/, ""), "utf8");
const kind = new Function(src.match(/function meterVoiceKind[\s\S]*?\n}\n/)[0] + "return meterVoiceKind;")();
const P = { method: "POST", body: "{}" };
assert(kind("https://api.openai.com/v1/realtime/calls", P) === "realtime" && kind("https://api.openai.com/v1/audio/speech", P) === "speech", "Realtime calls and speech are voice");
assert(kind("https://api.openai.com/v1/chat/completions", { method: "POST", body: JSON.stringify({ modalities: ["text", "audio"] }) }) === "speech", "The spoken fallback (chat with audio) is voice");
assert(!kind("https://api.openai.com/v1/realtime/calls/abc/hangup", P) && !kind("https://api.openai.com/v1/realtime/calls", { method: "GET" }) && !kind("https://api.openai.com/v1/chat/completions", { method: "POST", body: JSON.stringify({ messages: [] }) }) && !kind("https://api.openai.com/v1/responses", P) && !kind("https://evil.test/api.openai.com/v1/audio/speech", P), "Hang-ups, reads, text answers and other hosts are not counted as voice");
console.log("academy voice meter: all passed");
process.exit(0);
