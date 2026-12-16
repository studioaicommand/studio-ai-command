// v303 red team R12b + R18: voice calls are counted and capped when they start, from the server's own records, not
// from what a browser reports later. A website receptionist runs at most 3 calls at once, refuses the 21st call of the
// day and any call once the month's calls come to its A$40 voice cap, even when no visitor ever said goodbye (no
// conversation rows). Command's own voice runs at most 3 calls at once. Calls started all at once can't all get in.
// A claim that can't be saved refuses the call; a refused call or a failed OpenAI start holds no place; ending a call
// frees its place. Everything (OpenAI, Telegram, Supabase) is mocked; each Command has its own database.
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
    if (/\/hangup$/.test(u)) return new Response(null, { status: 200 });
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
// The visitor's browser never ticks and never says goodbye: move one call (its record and its claim) n minutes back.
const age = (key, id, mins) => { const c = liveRec(key, id); c.at -= mins * 6e4; const cl = C.team_settings.find((x) => x.key === c.claim); if (cl) cl.value.at -= mins * 6e4; };

// 1. A script starts 10 website calls all at once and never ticks: only 3 get through.
let rs = await Promise.all(Array.from({ length: 10 }, () => pub(WK, "voice", SDP, "application/sdp")));
let ok = rs.filter((r) => r.s === 200), no = rs.filter((r) => r.s !== 200);
assert(ok.length === 3 && starts() === 3, "10 website calls at once: 3 start at OpenAI (" + ok.length + " started, " + starts() + " at OpenAI)");
assert(no.every((r) => r.s === 429 && /very busy/.test(r.j.error || "")), "...the other 7 are told voice is very busy (" + no.map((r) => r.s) + ")");
const webOn = ok.map((r) => r.h.get("x-sf-call"));
assert(claims(CL_A).length === 3, "Refused calls hold no place (3 claims kept, " + claims(CL_A).length + ")");
let r = await pub(WK, "voice", SDP, "application/sdp");
assert(r.s === 429 && starts() === 3, "A 4th call while 3 are on is refused before OpenAI is called (" + r.s + ")");

// 2. The visitor says goodbye on one call: its place is free again.
r = await pub(WK, "voice-end", { session: "vabcdefabcdef1", call: webOn[0], seconds: 30, transcript: [] });
assert(r.s === 200 && C.team_settings.find((x) => x.key.startsWith(CL_A) && x.value.ended), "Ending a call marks its claim ended");
r = await pub(WK, "voice", SDP, "application/sdp");
assert(r.s === 200 && starts() === 4, "...and a new call can start (" + r.s + ")");
webOn.push(r.h.get("x-sf-call"));

// 3. Command's own voice: its own 3 at once, separate from the website receptionist's.
const before = starts();
rs = await Promise.all(Array.from({ length: 5 }, () => go("/api/v1/operator/voice", SDP, "application/sdp")));
ok = rs.filter((x) => x.s === 200);
assert(ok.length === 3 && starts() - before === 3, "5 Command calls at once: 3 start, while 3 website calls are also on (" + ok.length + ")");
assert(rs.filter((x) => x.s !== 200).every((x) => x.s === 429 && /Three voice calls/.test(x.j.error || "")), "...the other 2 are told 3 calls are already on");
const cmdOn = ok.map((x) => x.h.get("x-sf-call"));
r = await go("/api/v1/operator/voice", SDP, "application/sdp");
assert(r.s === 429 && starts() - before === 3, "A 4th Command call is refused (" + r.s + ")");
r = await go("/api/v1/operator/voice-tick", { call_id: cmdOn[0], end: true });
assert(r.j.ok, "Ending a Command call works");
r = await go("/api/v1/operator/voice", SDP, "application/sdp");
assert(r.s === 200, "...and frees its place for a new one (" + r.s + ")");

// 4. Calls the browser never ended stop counting once they're past their 5.5 minutes (the server hangs them up).
for (const id of webOn.slice(1)) age(KEY_A, id, 7);
r = await pub(WK, "voice", SDP, "application/sdp");
assert(r.s === 200, "Overdue website calls don't hold places: a new call starts (" + r.s + ")");
assert(webOn.slice(1).every((id) => oa.some((x) => x.u.includes(id + "/hangup"))), "...and the start hung up the overdue ones");
assert(claims(CL_A).filter((x) => x.value.ended).length >= 4 && claims(CL_A).filter((x) => x.value.ended).every((x) => Number.isFinite(x.value.mins)), "...whose claims now say ended, with their minutes");
age(KEY_A, r.h.get("x-sf-call"), 7);

// 5. The day: a script that never says goodbye gets 20 calls today, the 21st is refused, though no conversation was saved.
let webStarted = claims(CL_A).length, refused = null;
for (let i = 0; i < 25 && !refused; i++) {
  r = await pub(WK, "voice", SDP, "application/sdp");
  if (r.s === 200) { webStarted++; age(KEY_A, r.h.get("x-sf-call"), 7); } else refused = r;
}
const convs = (C.client_conversations || []).filter((x) => /^v/.test(x.session || "")).length;
assert(webStarted === 20 && refused && refused.s === 429 && /very busy/.test(refused.j.error || ""), "The 21st website call of the day is refused (" + webStarted + " started, then " + (refused && refused.s) + ")");
assert(convs <= 1, "...counted from the receptionist's own call records, not from saved conversations (" + convs + " saved)");

// 6. The month: past A$40 of calls this month the receptionist rests, whatever the day's count.
const envM = { ...envC, VOICE_DAILY_CALLS: "1000" };
r = await pub(WK, "voice", SDP, "application/sdp", envM);
assert(r.s === 200, "With the day's cap lifted, a call starts (" + r.s + ")");
age(KEY_A, r.h.get("x-sf-call"), 7);
const early = Date.UTC(2026, 10, 5, 2, 0, 0);
for (let i = 0; i < 40; i++) C.team_settings.push({ key: CL_A + String(early + i).padStart(15, "0") + ":" + "ab12cd34ef" + String(10 + i), value: { at: early + i, ended: true, mins: 5.5 }, updated_at: now() });
const b6 = starts();
r = await pub(WK, "voice", SDP, "application/sdp", envM);
assert(r.s === 429 && /resting/.test(r.j.error || "") && starts() === b6, "Once this month's calls come to A$40, the next call is refused before OpenAI (" + r.s + " " + (r.j.error || "") + ")");

// 7. A claim that can't be saved refuses the call (fail closed), for the website and for Command.
globalThis.CLAIMFAIL = true; const b7 = starts();
r = await pub(WK, "voice", SDP, "application/sdp", envM);
const rc = await go("/api/v1/operator/voice", SDP, "application/sdp");
globalThis.CLAIMFAIL = false;
assert(r.s === 503 && rc.s === 503 && starts() === b7, "When the call record can't be saved, no call starts (" + r.s + ", " + rc.s + ")");

// 8. A failed OpenAI start holds no place: after 4 failures Command still has its free place.
const onCmd = C.team_settings.filter((x) => /^voice_live:rtc_/.test(x.key)).flatMap((x) => x.value.calls).map((c) => c.id);
for (const id of onCmd.slice(0, 2)) await go("/api/v1/operator/voice-tick", { call_id: id, end: true });
globalThis.OAFAIL = true;
for (let i = 0; i < 4; i++) { r = await go("/api/v1/operator/voice", SDP, "application/sdp"); if (r.s !== 502) break; }
globalThis.OAFAIL = false;
assert(r.s === 502, "OpenAI failing: Command's call fails (" + r.s + ")");
rs = [];
for (let i = 0; i < 3; i++) rs.push(await go("/api/v1/operator/voice", SDP, "application/sdp"));
assert(rs.filter((x) => x.s === 200).length === 2 && rs[2].s === 429, "...and the failed starts took no places: 2 free places, then refused (" + rs.map((x) => x.s) + ")");

// 9. Data separation: Studio's own database was never touched.
assert(!S.team_settings.some((x) => /^vstart:|^voice_live/.test(x.key)), "Studio's database holds no call records from the Academy");
console.log("redteam r12b: all passed");
process.exit(0);
