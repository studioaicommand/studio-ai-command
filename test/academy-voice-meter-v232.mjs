// v232 Test Academy: ElevenLabs and Cloudflare Workers AI voice notes are metered and capped like OpenAI voice (v231).
// A client who picked their own ElevenLabs voice or a Cloudflare voice has each voice note written to its own usage by
// length, counted toward its AI allowance, and stopped at the hard monthly limit with the plain allowance message (no
// ElevenLabs, Workers AI or OpenAI call goes out, no fallback). Studio is metered but never hard-stopped, and one
// Command's voice use never lands in another's database. All ElevenLabs, Workers AI, OpenAI, Telegram and Supabase are mocked.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; const oa = [], el = [], cf = [], tgv = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true; if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(String(r[k] ?? "")); return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.elevenlabs.io")) { el.push({ u, m, body }); return new Response(new Uint8Array([79, 103, 103, 83, 9, 9]), { headers: { "content-type": "audio/ogg" } }); }
  if (u.includes("api.openai.com")) { oa.push(u); if (u.endsWith("/v1/audio/speech")) return new Response(new Uint8Array([79, 103, 103, 83]), { headers: { "content-type": "audio/ogg" } }); return Response.json({}); }
  if (u.includes("api.telegram.org")) { if (/sendVoice/.test(u)) tgv.push(u); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?v232c")).default, studio = (await import(W + "?v232s")).default;
const AI = { async run(model, inp) { cf.push({ model, text: inp.text }); return new Uint8Array([79, 103, 103, 83, 1]); } };
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", ELEVENLABS_API_KEY: "fake-eleven-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test", AI };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "d".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", ELEVENLABS_API_KEY: "fake-eleven-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app", AI };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await new Promise((r) => setTimeout(r, 20)); } };
const go = async (w, env, origin, key, path, b) => { const r = await w.fetch(new Request(origin + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b == null ? undefined : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j }; };
const setVoice = (DB, v) => { DB.team_settings = DB.team_settings.filter((x) => x.key !== "voice_style"); DB.team_settings.push({ key: "voice_style", value: v }); };
const ELV = { command_eleven: "elTestVoice0123456789", eleven_voices: [{ id: "elTestVoice0123456789", name: "Calm Tess" }], command_cf: "" };
const voiceRows = (DB, re) => (DB.team_usage || []).filter((r) => re.test(r.model || "") && String(r.source).startsWith("meter:"));
const near = (a, b) => Math.abs(+a - b) < 1e-9;

await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", modules: {} });
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];

// 1. A voice note in the client's own ElevenLabs voice is metered by length at the default rate.
setVoice(C, ELV);
let r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/voice-style/test", {});
assert(r.s === 200 && r.j.ok && r.j.engine === "elevenlabs" && el.length === 1 && tgv.length === 1, "An ElevenLabs voice note is made and sent to the client's Telegram (" + r.t.slice(0, 120) + ")");
let chars = String(el[0].body.text).length;
let rows = voiceRows(C, /^elevenlabs\//);
assert(rows.length === 1 && rows[0].model === "elevenlabs/eleven_multilingual_v2", "It is written to the client's own usage with the ElevenLabs model (" + JSON.stringify(rows.map((x) => [x.source, x.model])) + ")");
assert(near(rows[0].cost_usd, chars / 1000 * 0.3), "...at US$0.30 per 1,000 characters (" + chars + " chars, US$" + rows[0].cost_usd + ")");
assert(!oa.length, "No OpenAI voice is used when ElevenLabs works");

// 2. The rate can be set (ELEVENLABS_COST_USD_PER_1K_CHARS) without a code change.
el.length = 0;
r = await go(client, { ...envC, ELEVENLABS_COST_USD_PER_1K_CHARS: "0.1" }, "https://academy.test", "academy-key", "/api/v1/team/voice-style/test", {});
rows = voiceRows(C, /^elevenlabs\//);
assert(rows.length === 2 && near(rows[1].cost_usd, String(el[0].body.text).length / 1000 * 0.1), "A set ElevenLabs rate is used (US$" + rows[1].cost_usd + ")");

// 3. A Cloudflare voice (Workers AI, not a fetch) is metered too.
setVoice(C, { command_cf: "draco", command_eleven: "", eleven_voices: [] });
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/voice-style/test", {});
assert(r.j.ok && r.j.engine === "cloudflare" && cf.length === 1, "A Cloudflare voice note is made (" + r.t.slice(0, 120) + ")");
rows = voiceRows(C, /aura/);
assert(rows.length === 1 && rows[0].model === "@cf/deepgram/aura-2-en" && near(rows[0].cost_usd, cf[0].text.length / 1000 * 0.03), "It is metered at US$0.03 per 1,000 characters with the Workers AI model (" + JSON.stringify(rows.map((x) => [x.model, x.cost_usd])) + ")");
assert(/^meter:/.test(rows[0].source), "...tagged by the meter (" + rows[0].source + ")");
assert(!voiceRows(S, /elevenlabs|aura/).length, "Nothing from the client's voice notes lands in Studio's database");

// 4. Over the hard limit nothing goes out: no ElevenLabs, no Workers AI, and no OpenAI fallback.
C.team_usage.push({ id: "big", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 160 });
await client.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envC, ctx); await settle();
const fu = (C.team_settings.find((x) => x.key === "fair_use_status") || {}).value || {};
assert(fu.hard === true, "The client's hard AI limit is reached (A$" + fu.spend_aud + ")");
globalThis.__sfHardStop = null;
el.length = 0; cf.length = 0; oa.length = 0; tgv.length = 0;
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/voice-style/test", {});
assert(!r.j.ok && /allowance/.test(r.j.error || r.t), "A Cloudflare voice note is refused with the plain allowance message (" + r.t.slice(0, 120) + ")");
setVoice(C, ELV); globalThis.__sfHardStop = null;
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/voice-style/test", {});
assert(!r.j.ok && /allowance/.test(r.j.error || r.t), "An ElevenLabs voice note is refused with the same message (" + r.t.slice(0, 120) + ")");
assert(!el.length && !cf.length && !oa.length && !tgv.length, "No ElevenLabs, Workers AI, OpenAI or Telegram voice call goes out (" + [el.length, cf.length, oa.length, tgv.length] + ")");
assert(!/ElevenLabs \d|Workers AI|OpenAI/.test(r.t), "The owner never sees a provider error");

// 5. Studio's own Command: metered, never hard-stopped, rows stay in Studio's database.
S.team_usage = [{ id: "s1", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 900 }];
setVoice(S, ELV);
await studio.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envS, ctx); await settle();
globalThis.__sfHardStop = null;
const cBefore = voiceRows(C, /elevenlabs|aura/).length;
r = await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/team/voice-style/test", {});
assert(r.j.ok && r.j.engine === "elevenlabs", "Studio's own ElevenLabs voice note is never stopped (" + r.t.slice(0, 100) + ")");
assert(voiceRows(S, /^elevenlabs\//).length === 1, "...and is metered in Studio's database");
assert(voiceRows(C, /elevenlabs|aura/).length === cBefore, "...and nothing lands in the client's database");

// 6. Only ElevenLabs speech is caught.
const src = (await import("fs")).readFileSync(W.replace(/\?.*$/, ""), "utf8");
const kind = new Function(src.match(/function meterVoiceKind[\s\S]*?\n}\n/)[0] + "return meterVoiceKind;")();
const P = { method: "POST", body: "{}" };
assert(kind("https://api.elevenlabs.io/v1/text-to-speech/abc?output_format=opus_48000_64", P) === "eleven", "ElevenLabs text-to-speech is voice");
assert(!kind("https://api.elevenlabs.io/v1/text-to-speech/abc", { method: "GET" }) && !kind("https://api.elevenlabs.io/v1/voices", P) && !kind("https://evil.test/api.elevenlabs.io/v1/text-to-speech/x", P), "ElevenLabs reads, other endpoints and other hosts are not counted");
console.log("academy voice meter v232: all passed");
process.exit(0);
