// v264 Test Academy: two live voice calls on the same Command (or the same website receptionist) that start or tick
// in the same instant each keep their own record, so neither falls back to the US$0.30 estimate (NICE 8). Each call
// has its own row (<scope>:<call id>); a call remembered the old way (one list per scope, from before this version)
// still ticks and ends; records of calls nobody hung up are tidied after 3 hours.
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
    if (m === "GET") { if (globalThis.SLOW) await new Promise((res) => setTimeout(res, 40)); if (globalThis.BARRIER && /key=eq\.voice_live(&|$)/.test(qq)) { const B = globalThis.BARRIER; B.n++; await Promise.race([new Promise((res) => { B.w.push(res); if (B.n >= 2) B.w.forEach((f) => f()); }), new Promise((res) => setTimeout(res, 300))]); } return Response.json(t.filter((r) => match(r, qq))); }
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
const C = DBS["sb-academy.test"];
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", modules: {} });

// 1. Two calls start at the same instant while the database is slow (both would read before either writes).
// (BARRIER holds any read of a shared per-scope call list until both calls have read it, the worst case for a list)
globalThis.SLOW = true; globalThis.BARRIER = { n: 0, w: [] };
const [a, b] = await Promise.all([1, 2].map(() => go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp")));
globalThis.SLOW = false; globalThis.BARRIER = null;
const idA = a.h.get("x-sf-call"), idB = b.h.get("x-sf-call");
assert(a.s === 200 && b.s === 200 && idA && idB && idA !== idB, "Both calls start (" + idA + ", " + idB + ")");
assert(live(C).some((x) => x.id === idA) && live(C).some((x) => x.id === idB), "Both calls are remembered (neither record overwrote the other)");
assert(C.team_settings.some((x) => x.key === "voice_live:" + idA) && C.team_settings.some((x) => x.key === "voice_live:" + idB), "Each call has its own record");

// 2. Both tick in the same instant at 6 minutes: each books its own real length (US$0.60 each), nothing lost.
age(C, idA, 6); age(C, idB, 6);
globalThis.SLOW = true;
const [ta, tb] = await Promise.all([idA, idB].map((id) => go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: id })));
globalThis.SLOW = false; await settle();
assert(ta.j.ok && tb.j.ok && ta.j.minutes >= 6 && tb.j.minutes >= 6, "Both ticks answer with their call's length");
const near = (v, t) => Math.abs(v - t) < 0.005;
assert(near(live(C).find((x) => x.id === idA).billed, 0.6) && near(live(C).find((x) => x.id === idB).billed, 0.6), "Each call's record shows US$0.60 booked");
assert(near(sum(rtRows(C)), 1.2), "Usage shows US$1.20 for the two 6-minute calls (" + sum(rtRows(C)) + ")");

// 3. Hanging up one leaves the other on.
let r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: idA, end: true });
assert(r.j.ok && !live(C).some((x) => x.id === idA) && live(C).some((x) => x.id === idB), "Ending one call forgets only that call");
assert(!C.team_settings.some((x) => x.key === "voice_live:" + idA), "...and its record is removed");

// 4. A call remembered the old way (before this version) still ticks and ends.
C.team_settings.push({ key: "voice_live", value: { calls: [{ id: "rtc_oldcall1", at: Date.now() - 5 * 6e4, billed: 0.3, model: "gpt-realtime-2.1" }] } });
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: "rtc_oldcall1" });
assert(r.s === 200 && r.j.ok && r.j.minutes >= 5, "An old-style call still ticks (" + r.t + ")");
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice-tick", { call_id: "rtc_oldcall1", end: true });
assert(r.j.ok && !live(C).some((x) => x.id === "rtc_oldcall1"), "...and ends");

// 5. A record from a call nobody hung up (closed tab) is tidied after 3 hours, when the next call starts.
C.team_settings.push({ key: "voice_live:rtc_stale1", value: { calls: [{ id: "rtc_stale1", at: Date.now() - 4 * 36e5, billed: 0.3, model: "m" }] }, updated_at: new Date(Date.now() - 4 * 36e5).toISOString() });
r = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/operator/voice", SDP, "application/sdp");
assert(r.s === 200 && !C.team_settings.some((x) => x.key === "voice_live:rtc_stale1"), "An abandoned call's record is tidied away");
assert(live(C).some((x) => x.id === idB), "...while the call still on keeps its record");
console.log("academy voice concurrent: all passed");
