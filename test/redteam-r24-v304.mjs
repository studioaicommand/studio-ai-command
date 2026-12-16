// v304 red team R24: a goodbye from the app ("voice-end" on a website receptionist, voice-tick {end:true} on Command's
// own voice) hangs the call up at OpenAI too, not only on the server's books. A script that starts a call and says
// goodbye straight away, keeping the WebRTC call open, used to leave every call live at OpenAI, unbilled, with its place
// freed. Now each goodbye sends a hang-up; only a confirmed hang-up frees the call's place, and an unconfirmed one keeps
// the call (marked ending, its place taken) for the next sweep to hang up. Everything is mocked; each Command has its own database.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0, callN = 0; const oa = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|lte|lt|like|neq)\.(.*)$/); if (!m) return true;
  const x = String(r[k] ?? "");
  if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(x);
  return m[1] === "eq" ? x === m[2] : m[1] === "neq" ? x !== m[2] : m[1] === "gte" ? x >= m[2] : m[1] === "lte" ? x <= m[2] : x < m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    // a little latency, so requests sent at once really overlap (all save, then all read)
    await new Promise((r) => setTimeout(r, 3));
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") {
      const rows = [].concat(body);
      if (path === "team_settings" && globalThis.CLAIMFAIL && rows.some((r) => /^vstart:/.test(r.key || ""))) return new Response("busy", { status: 503 });
      const out = rows.map((r) => ({ id: "id" + (++seq), created_at: now(), ...r }));
      for (const r of out) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); }
      return Response.json(out); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.openai.com")) {
    oa.push({ u, m });
    if (u.endsWith("/v1/realtime/calls")) {
      if (globalThis.OAFAIL) return new Response("err", { status: 500 });
      return new Response("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n", { status: 201, headers: { "content-type": "application/sdp", location: "/v1/realtime/calls/rtc_r12b" + (++callN) } });
    }
    if (/\/hangup$/.test(u)) return new Response(null, { status: globalThis.HANGFAIL ? 500 : 200 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?wc")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test" };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await (globalThis.__sfMeterP || null); await new Promise((r) => setTimeout(r, 20)); } };
const go = async (path, b, type = "application/json", env = envC) => { const r = await client.fetch(new Request("https://academy.test" + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": type }, body: b == null ? undefined : typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j, h: r.headers }; };
// A website visitor: no Command key, just the receptionist's public address.
const pub = async (wkey, what, b, type = "application/json", env = envC) => { const r = await client.fetch(new Request("https://academy.test/api/v1/w/" + wkey + "/" + what, { method: "POST", headers: { "Content-Type": type }, body: typeof b === "string" ? b : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j, h: r.headers }; };
const SDP = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const starts = () => oa.filter((x) => x.u.endsWith("/v1/realtime/calls")).length;

await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", brief: "6-week Beginners Meditation course for $390.", modules: {} });
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];
const wg = await go("/api/v1/team/site-widget");
const WK = wg.j.key;
const rowA = (C.agent_clients || []).find((x) => x.widget_key === WK);
assert(wg.s === 200 && rowA, "The Academy has its own website receptionist (" + wg.s + ")");
rowA.voice_enabled = true; rowA.status = "live";
const KEY_A = "voice_live_w_" + rowA.id, CL_A = "vstart:w_" + rowA.id + ":";
const claims = (pre) => C.team_settings.filter((x) => x.key.startsWith(pre));
const liveRec = (key, id) => C.team_settings.filter((x) => x.key === key + ":" + id).flatMap((x) => x.value.calls)[0];
const hangs = (id) => oa.filter((x) => x.u.endsWith("/v1/realtime/calls/" + id + "/hangup") && x.m === "POST").length;
const envM = { ...envC, VOICE_DAILY_CALLS: "1000" };

// 1. A website script: start a call, say goodbye at once (0 seconds), repeat. Every call is hung up at OpenAI.
const webIds = [];
let r, refused = null;
for (let i = 0; i < 25 && !refused; i++) {
  r = await pub(WK, "voice", SDP, "application/sdp");
  if (r.s !== 200) { refused = r; break; }
  const id = r.h.get("x-sf-call"); webIds.push(id);
  const e = await pub(WK, "voice-end", { session: "vabcdefabcdef" + (i % 10), call: id, seconds: 0, transcript: [] });
  assert(e.s === 200, "Goodbye " + (i + 1) + " answers ok");
}
assert(webIds.length === 20 && refused && refused.s === 429, "20 website calls start, then the daily cap refuses the 21st (" + webIds.length + ")");
assert(webIds.every((id) => hangs(id) === 1), "Each of the 20 goodbyes hung its call up at OpenAI, once (" + webIds.filter((id) => hangs(id) === 1).length + " of 20)");
assert(claims(CL_A).length === 20 && claims(CL_A).every((x) => x.value.ended), "...and only then their places were freed (20 claims ended)");
assert(!C.team_settings.some((x) => x.key.startsWith(KEY_A + ":rtc_")), "...and the calls are forgotten");

// 2. When OpenAI doesn't confirm the hang-up, the call keeps its place (and its record, marked ending): 3 such calls
// fill the receptionist, so a 4th is refused instead of a script piling up open calls.
globalThis.HANGFAIL = true;
const stuck = [];
for (let i = 0; i < 3; i++) {
  r = await pub(WK, "voice", SDP, "application/sdp", envM);
  assert(r.s === 200, "With hang-ups failing, call " + (i + 1) + " starts (" + r.s + ")");
  const id = r.h.get("x-sf-call"); stuck.push(id);
  await pub(WK, "voice-end", { session: "vabcdefabcdef1", call: id, seconds: 0, transcript: [] }, "application/json", envM);
}
assert(stuck.every((id) => hangs(id) >= 1), "Each goodbye tried the hang-up at OpenAI");
assert(stuck.every((id) => { const c = liveRec(KEY_A, id); return c && c.ending; }), "...an unconfirmed hang-up keeps the call, marked ending");
assert(stuck.every((id) => { const c = liveRec(KEY_A, id); const cl = C.team_settings.find((x) => x.key === c.claim); return cl && !cl.value.ended; }), "...and its place stays taken");
const b2 = starts();
r = await pub(WK, "voice", SDP, "application/sdp", envM);
assert(r.s === 429 && starts() === b2, "A 4th call is refused while 3 goodbyes are still live at OpenAI (" + r.s + ")");

// 3. Once OpenAI answers again, the next call start in that receptionist retries the hang-ups and frees the places.
globalThis.HANGFAIL = false;
r = await pub(WK, "voice", SDP, "application/sdp", envM);
assert(r.s === 200, "OpenAI back: a new call starts (" + r.s + ")");
assert(stuck.every((id) => !liveRec(KEY_A, id)), "...its start hung up the 3 ending calls and forgot them");
assert(stuck.every((id) => oa.filter((x) => x.u.endsWith(id + "/hangup")).length >= 2), "...by trying their hang-up again");
await pub(WK, "voice-end", { session: "vabcdefabcdef2", call: r.h.get("x-sf-call"), seconds: 0, transcript: [] }, "application/json", envM);

// 4. Command's own voice: 10 start-and-goodbye pairs, 10 hang-ups at OpenAI.
const cmdIds = [];
for (let i = 0; i < 10; i++) {
  r = await go("/api/v1/operator/voice", SDP, "application/sdp");
  assert(r.s === 200, "Command call " + (i + 1) + " starts (" + r.s + ")");
  const id = r.h.get("x-sf-call"); cmdIds.push(id);
  const e = await go("/api/v1/operator/voice-tick", { call_id: id, end: true });
  assert(e.j.ok, "...and its goodbye answers ok");
}
assert(cmdIds.every((id) => hangs(id) === 1), "Each Command goodbye hung its call up at OpenAI (" + cmdIds.filter((id) => hangs(id) === 1).length + " of 10)");
globalThis.HANGFAIL = true;
r = await go("/api/v1/operator/voice", SDP, "application/sdp");
const cid = r.h.get("x-sf-call");
await go("/api/v1/operator/voice-tick", { call_id: cid, end: true });
globalThis.HANGFAIL = false;
const cr = liveRec("voice_live", cid);
assert(cr && cr.ending && !C.team_settings.find((x) => x.key === cr.claim).value.ended, "A Command goodbye OpenAI didn't confirm keeps the call and its place");
r = await go("/api/v1/operator/voice", SDP, "application/sdp");
assert(r.s === 200 && !liveRec("voice_live", cid) && hangs(cid) >= 2, "...and the next Command call start hangs it up (" + r.s + ")");

// 5. Data separation: Studio's own database was never touched.
assert(!S.team_settings.some((x) => /^vstart:|^voice_live/.test(x.key)), "Studio's database holds no call records from the Academy");
console.log("redteam r24: all passed");
process.exit(0);
