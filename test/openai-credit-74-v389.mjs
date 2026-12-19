// v389 (SHOULD 74, Ty 17 Dec: website voice died silently when the OpenAI balance hit -$0.11). When OpenAI refuses a
// voice call for credit or quota (HTTP 429 insufficient_quota, 402, a billing limit), on a client's website receptionist
// or Command's own voice: the owner is told on Telegram once a day ("Voice is off: the OpenAI balance is empty, top up at
// platform.openai.com › Billing"), the visitor is told voice isn't available and offered the chat (the widget hides the
// mic), Health (/team/health and the Systems screen) shows voice is off for credit until a call starts fine again, and
// Studio's fleet watch tells Ty once a day. Any other OpenAI failure is not counted as credit. Client: worker-client.mjs;
// Studio: worker.mjs. Everything (Supabase, Telegram, OpenAI) is mocked. Fails on v388: no voice_off, no Telegram, no field.
const ROOT = new URL("..", import.meta.url).pathname;
const WS = ROOT + "worker.mjs", WC = ROOT + "worker-client.mjs";
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
// a controllable clock, started on a Brisbane weekday afternoon
const RD = Date; let off = RD.UTC(2026, 11, 16, 4, 2, 0) - RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } };
const MIN = 6e4, DAY = 864e5;
const DBS = { "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] }, "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
let seq = 0, callN = 0, OA = "ok";
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|like|neq)\.(.*)$/); if (!m) return true; const x = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(x); return m[1] === "eq" ? x === m[2] : m[1] === "neq" ? x !== m[2] : m[1] === "gte" ? x >= m[2] : m[1] === "lte" ? x <= m[2] : x < m[2]; });
const tg = [];
let studio, client, envS, envC;
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
const QUOTA = () => Response.json({ error: { message: "You exceeded your current quota, please check your plan and billing details.", type: "insufficient_quota", code: "insufficient_quota" } }, { status: 429 });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") {
      const ignore = /ignore-duplicates/.test(String((init.headers || {}).Prefer || (init.headers || {}).prefer || ""));
      const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })), saved = [];
      for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) { if (ignore) continue; t[i] = r; } else t.push(r); } else t.push(r); saved.push(r); }
      return Response.json(saved); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (host === "client.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("api.openai.com")) {
    if (u.endsWith("/v1/realtime/calls")) {
      if (OA === "quota") return QUOTA();
      if (OA === "402") return Response.json({ error: { message: "Payment required" } }, { status: 402 });
      if (OA === "500") return new Response("upstream error", { status: 500 });
      if (OA === "429rate") return Response.json({ error: { message: "Rate limit reached for requests", type: "requests", code: "rate_limit_exceeded" } }, { status: 429 });
      return new Response("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n", { status: 201, headers: { "content-type": "application/sdp", location: "/v1/realtime/calls/rtc_c74" + (++callN) } });
    }
    if (/\/hangup$/.test(u)) return new Response(null, { status: 200 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
studio = (await import(WS + "?oa74s")).default;
client = (await import(WC + "?oa74c")).default;
const FT = "ab".repeat(24);
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: FT, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://client.test" };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await (globalThis.__sfMeterP || null); await new Promise((r) => setTimeout(r, 10)); } };
const callS = async (path, b, type = "application/json") => { const r = await studio.fetch(new Request("https://studioflowandsystems.app" + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": type }, body: b == null ? undefined : typeof b === "string" ? b : JSON.stringify(b) }), envS, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const callC = async (path, b) => { const r = await client.fetch(new Request("https://client.test" + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b == null ? undefined : JSON.stringify(b) }), envC, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const pub = async (wkey, what, b, type) => { const r = await client.fetch(new Request("https://client.test/api/v1/w/" + wkey + "/" + what, { method: "POST", headers: { "Content-Type": type }, body: b }), envC, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const tick = async (w, env, cron) => { waits.length = 0; await w.scheduled({ cron, scheduledTime: Date.now() }, env, ctx); await settle(); };
const SDP = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const credit = (chat) => tg.filter((t) => t.startsWith(chat + ":") && /OpenAI balance is empty/.test(t));
const watch = () => (DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet_fair_use_alerts") || {}).value;
const fleetCheck = async () => { const v = watch(); if (v) { v.checked_at = new Date(Date.now() - 55 * MIN).toISOString(); for (const k of Object.keys(v.first_seen || {})) v.first_seen[k] = new Date(Date.now() - 50 * MIN).toISOString(); } await tick(studio, envS, "0 * * * *"); };
const fleetFlags = () => tg.filter((t) => t.startsWith("9:") && /needs a fix/.test(t) && /voice is off/i.test(t));

// Set up: a client (Test Academy) with its website receptionist's voice on, connected to Studio's console.
await callC("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", brief: "6-week Beginners Meditation course for $390.", modules: {} });
const wg = await callC("/api/v1/team/site-widget");
const WK = wg.j.key, rowA = (DBS["sb-client.test"].agent_clients || []).find((x) => x.widget_key === WK);
ok(wg.s === 200 && rowA, "The Academy has its own website receptionist (" + wg.s + ")");
rowA.voice_enabled = true; rowA.status = "live";
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://client.test", t: FT, b: "Test Academy" })).toString("base64url");
ok((await callS("/api/v1/team/fleet/add", { code })).j.ok, "Studio connects the client's Command");
await tick(client, envC, "0 * * * *");

// 1. A call starts fine: nothing is off.
let r = await pub(WK, "voice", SDP, "application/sdp");
ok(r.s === 200, "A website voice call starts while OpenAI has credit (" + r.s + ")");
let h = (await callC("/api/v1/team/health")).j;
ok(h.voice && h.voice.on === true && h.voice?.credit_out === false, "Client Health: voice on, not out of credit (" + JSON.stringify(h.voice) + ")");

// 2. Other OpenAI failures are not credit: no Telegram, Health stays fine, visitor sees the usual busy line.
tg.length = 0;
for (const kind of ["500", "429rate"]) {
  OA = kind; r = await pub(WK, "voice", SDP, "application/sdp");
  ok(r.s === 502 && !r.j.voice_off && /busy/.test(r.j.error || ""), "OpenAI " + kind + " is not a credit refusal: the visitor is told voice is busy (" + r.s + " " + JSON.stringify(r.j) + ")");
}
h = (await callC("/api/v1/team/health")).j;
ok(!credit(7).length && h.voice?.credit_out === false, "...no Telegram and Health stays fine (" + credit(7).length + ", " + JSON.stringify(h.voice) + ")");

// 3. OpenAI refuses the call for quota: the visitor is offered the chat, the owner is told once, Health shows it.
OA = "quota"; tg.length = 0;
r = await pub(WK, "voice", SDP, "application/sdp");
ok(r.s === 503 && r.j.voice_off === true && /type your message/i.test(r.j.error || "") && /chat/i.test(r.j.error || ""), "Out of OpenAI credit: the visitor is told voice isn't available and to type in the chat (" + r.s + " " + JSON.stringify(r.j) + ")");
ok(credit(7).length === 1 && /platform\.openai\.com › Billing/.test(credit(7)[0]) && /website receptionist/.test(credit(7)[0]), "...the client's owner gets one Telegram: voice is off, top up at platform.openai.com › Billing (" + credit(7).length + ")");
ok(!credit(9).length, "...the client's own alert never goes to Studio's chat");
for (let i = 0; i < 4; i++) r = await pub(WK, "voice", SDP, "application/sdp");
const both = await Promise.all([pub(WK, "voice", SDP, "application/sdp"), pub(WK, "voice", SDP, "application/sdp"), pub(WK, "voice", SDP, "application/sdp")]);
ok(r.j.voice_off === true && both.some((x) => x.j.voice_off === true) && both.every((x) => x.j.voice_off === true || x.s === 429) && credit(7).length === 1, "...7 more refused calls the same day (3 at once) send no more Telegram (" + credit(7).length + ", " + both.map((x) => x.s) + ")");
h = (await callC("/api/v1/team/health")).j;
ok(h.voice && h.voice?.credit_out === true && /OpenAI balance is empty/.test(h.voice.note || "") && h.voice.since, "Client Health shows voice is off: the OpenAI balance is empty (" + JSON.stringify(h.voice) + ")");
const { readFileSync } = await import("node:fs"); const srcC = readFileSync(WC, "utf8");
ok(srcC.includes('if(j.voice_off&&talk){talk.style.display="none"}'), "The website widget hides its mic when voice is off for credit, so the visitor types");
ok(/th && th\.voice && th\.voice\.credit_out \? \["Voice", "warn"/.test(srcC), "The Systems screen shows Voice as needing you when it's off for credit");

// 4. Studio's fleet watch tells Ty once a day.
const sh = await client.fetch(new Request("https://client.test/api/v1/fleet/status", { headers: { Authorization: "Bearer " + FT } }), envC, ctx).then((x) => x.json()).catch(() => ({}));
ok(sh.health && sh.health.voice_credit_out === true, "The status Studio reads says the client's voice is out of OpenAI credit (" + JSON.stringify(sh.health && sh.health.voice_credit_out) + ")");
await tick(client, envC, "5,10,15,20,25,30,35,40,45,50,55 * * * *"); // the client's 5-minute voice check runs, so only credit is flagged
tg.length = 0; await fleetCheck();
ok(fleetFlags().length === 1 && /Test Academy needs a fix/.test(fleetFlags()[0]) && /platform\.openai\.com › Billing/.test(fleetFlags()[0]) && /owner was told/.test(fleetFlags()[0]), "Studio: Ty gets one flag naming the client and where to top up (" + fleetFlags().length + ")");
tg.length = 0; await fleetCheck();
ok(!fleetFlags().length, "Studio: the next hourly check the same day doesn't flag it again");

// 5. A 402 the next day is credit too, and it's a new day: one more Telegram.
off += DAY; OA = "402"; tg.length = 0;
r = await pub(WK, "voice", SDP, "application/sdp");
ok(r.s === 503 && r.j.voice_off === true && credit(7).length === 1, "Next day, OpenAI 402: the owner is told once again (" + r.s + ", " + credit(7).length + ")");

// 6. Topped up: the next call starts and Health is fine again.
OA = "ok";
r = await pub(WK, "voice", SDP, "application/sdp");
h = (await callC("/api/v1/team/health")).j;
ok(r.s === 200 && h.voice?.credit_out === false, "After a top-up the next call starts and Health no longer says voice is off (" + r.s + ", " + JSON.stringify(h.voice) + ")");
const sh2 = await client.fetch(new Request("https://client.test/api/v1/fleet/status", { headers: { Authorization: "Bearer " + FT } }), envC, ctx).then((x) => x.json()).catch(() => ({}));
ok(sh2.health && sh2.health.voice_credit_out === false, "...and the status Studio reads says so too");

// 7. Studio's own Command voice: out of credit says so plainly, Ty is told once, Health shows it, then recovers.
OA = "quota"; tg.length = 0;
r = await callS("/api/v1/operator/voice", SDP, "application/sdp");
ok(r.s === 503 && r.j.voice_off === true && /OpenAI balance is empty/.test(r.j.error || "") && /platform\.openai\.com › Billing/.test(r.j.error || ""), "Command voice out of credit: Ty is told plainly in the app (" + r.s + " " + JSON.stringify(r.j) + ")");
r = await callS("/api/v1/operator/voice", SDP, "application/sdp");
ok(credit(9).length === 1 && /voice with Command/.test(credit(9)[0]) && !credit(7).length, "...one Telegram to Ty for two refused calls, none to the client (" + credit(9).length + ")");
let hs = (await callS("/api/v1/team/health")).j;
ok(hs.voice && hs.voice?.credit_out === true, "Studio Health shows voice off for credit (" + JSON.stringify(hs.voice) + ")");
OA = "ok";
r = await callS("/api/v1/operator/voice", SDP, "application/sdp");
hs = (await callS("/api/v1/team/health")).j;
ok(r.s === 200 && hs.voice?.credit_out === false, "After a top-up Command voice starts and Health is fine (" + r.s + ", " + JSON.stringify(hs.voice) + ")");

if (fails.length) { for (const f of fails) console.error("FAIL:", f); process.exit(1); }
console.log("all OpenAI credit checks passed");
