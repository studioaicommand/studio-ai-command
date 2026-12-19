// v382 (SHOULD 76) The 5-minute voice call check can be missing or failing and nobody knew: its errors only reached the
// console. Now each run keeps one small record (voice_check: when it ran, how each step went, the last failure of each),
// sends nothing itself, and Health (cron-health, system_check, the Claude link's system_health, the status Studio reads
// and Studio's client card) shows when it last ran. Studio's fleet watch tells Ty (never the client) when a client with voice on
// hasn't had the check run in 30 minutes, or its last run failed; once a day per problem. A client copy records only its
// voice step; Studio's own Command also records its two cloud browser steps. Client: worker-client.mjs; Studio: worker.mjs.
// Everything (Supabase, Telegram, OpenAI) is mocked. Failed on v381: no record, no health field, no flag.
const ROOT = new URL("..", import.meta.url).pathname;
const WS = ROOT + "worker.mjs", WC = ROOT + "worker-client.mjs";
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const VOICE_CRON = "5,10,15,20,25,30,35,40,45,50,55 * * * *";
// a controllable clock, started on a Brisbane weekday afternoon (no quiet hours)
const RD = Date; let off = RD.UTC(2026, 11, 16, 4, 2, 0) - RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } };
const MIN = 6e4;
const DBS = { "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] }, "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
let seq = 0, sweepBroken = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|like|neq)\.(.*)$/); if (!m) return true; const x = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(x); if (m[1] === "neq") return x !== m[2]; if (m[1] === "eq") return x === m[2]; return m[1] === "gte" ? x >= m[2] : x <= m[2]; });
const tg = [];
let studio, client, envS, envC;
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    // the voice sweep's read of the live call records breaks (a throwing sweep)
    if (sweepBroken && host === "sb-client.test" && m === "GET" && path === "team_settings" && /key=like\.voice_live/.test(qq)) return new Response("down", { status: 500 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (host === "client.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
studio = (await import(WS + "?vc76s")).default;
client = (await import(WC + "?vc76c")).default;
const FT = "ab".repeat(24);
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: FT, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://client.test" };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await new Promise((r) => setTimeout(r, 10)); } };
const callS = async (path, b) => { const r = await studio.fetch(new Request("https://studioflowandsystems.app" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envS, ctx); const j = await r.json().catch(() => ({})); await settle(); return { s: r.status, j }; };
const callC = async (path, b, auth = true) => { const r = await client.fetch(new Request("https://client.test" + path, { method: b ? "POST" : "GET", headers: { ...(auth ? { Authorization: "Bearer client-key" } : {}), "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); const j = await r.json().catch(() => ({})); await settle(); return { s: r.status, j }; };
const tick = async (w, env, cron) => { waits.length = 0; await w.scheduled({ cron, scheduledTime: Date.now() }, env, ctx); await settle(); };
const watch = () => (DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet_fair_use_alerts") || {}).value;
const fleetCheck = async () => { const v = watch(); if (v) v.checked_at = new Date(Date.now() - 55 * MIN).toISOString(); await tick(studio, envS, "0 * * * *"); };
const flags = (chat) => tg.filter((t) => t.startsWith(chat + ":") && /voice call check/i.test(t));
const five = async () => (await callC("/api/v1/team/cron-health")).j.five_minute;

await callC("/api/v1/team/instance", { business_name: "Zen Academy", owner_name: "Tom Cronin", template: "fitness_wellness", apply_template: true, modules: {} });
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://client.test", t: FT, b: "Zen Academy" })).toString("base64url");
ok((await callS("/api/v1/team/fleet/add", { code })).j.ok, "Studio connects the client's Command");
await tick(client, envC, "0 * * * *"); // the client's hourly run has run (so only the voice check can be stale)

// 1. Never run yet: Health says so.
let f = await five();
ok(f && f.last_run === null && f.stale === true, "Client: before the 5-minute trigger has ever run, Health says the voice call check hasn't run (" + JSON.stringify(f) + ")");

// 2. The short trigger runs: the record is kept, Health shows it, nothing is sent.
tg.length = 0;
await tick(client, envC, VOICE_CRON);
const rec = (DBS["sb-client.test"].team_settings.find((r) => r.key === "voice_check") || {}).value;
ok(rec && rec.at && rec.steps && rec.steps["Voice calls"]?.s === "ok", "Client: the 5-minute trigger records when it ran and that the voice step went fine (" + JSON.stringify(rec) + ")");
ok(rec && Object.keys(rec.steps).length === 1, "Client: a client copy records only its voice step, no cloud browser steps (" + Object.keys(rec?.steps || {}).join(", ") + ")");
ok(!tg.length, "Client: the 5-minute trigger sends no Telegram");
f = await five();
ok(f && f.minutes_ago === 0 && f.stale === false && /last ran just now/.test(f.note), "Client: Health shows \"voice call check last ran just now\" (" + JSON.stringify(f) + ")");
const sh = await client.fetch(new Request("https://client.test/api/v1/fleet/status", { headers: { Authorization: "Bearer " + FT } }), envC, ctx).then((r) => r.json()).catch(() => ({}));
ok(sh.health && sh.health.voice_on === true && sh.health.voice_check_at === rec.at, "Client: the status Studio reads carries voice on and when the check last ran (" + JSON.stringify(sh.health && { voice_on: sh.health.voice_on, at: sh.health.voice_check_at }) + ")");

// 3. Studio's fleet watch: it just ran, so no flag.
const v0 = watch(); if (v0) for (const k of Object.keys(v0.first_seen || {})) v0.first_seen[k] = new Date(Date.now() - 50 * MIN).toISOString();
tg.length = 0; await fleetCheck();
ok(!flags(9).length, "Studio: a client whose voice call check just ran isn't flagged");

// 4. 40 minutes with no short trigger (voice on): one flag to Ty, none to the client.
off += 40 * MIN; tg.length = 0;
await fleetCheck();
ok(flags(9).length === 1 && /Zen Academy needs a fix/.test(flags(9)[0]) && /hasn't run since/.test(flags(9)[0]) && flags(9)[0].includes(VOICE_CRON.split(" ")[0]), "Studio: 40 minutes with no voice call check, Ty gets one flag naming the client and the trigger to add (" + flags(9).length + ")");
ok(!/They've been told/.test(flags(9)[0] || ""), "Studio: ...which doesn't claim the client was told");
ok(!flags(7).length && !tg.some((t) => t.startsWith("7:")), "Client: the client isn't told");
f = await five();
ok(f && f.minutes_ago === 40 && f.stale === true, "Client: Health shows it last ran 40 minutes ago (" + (f && f.minutes_ago) + ")");
off += 60 * MIN; tg.length = 0;
await fleetCheck();
ok(!flags(9).length, "Studio: not flagged again on the next hourly check the same day");

// 5. A throwing sweep still records the failure (and the run), and Ty hears it's failing.
sweepBroken = true; tg.length = 0;
await tick(client, envC, VOICE_CRON);
sweepBroken = false;
f = await five();
ok(f && f.minutes_ago === 0 && f.steps["Voice calls"]?.s === "fail" && f.steps["Voice calls"].err && f.failing.length === 1 && f.last_fail["Voice calls"]?.at, "Client: a throwing voice sweep still records the run and its failure (" + JSON.stringify(f && f.steps) + ")");
ok(!tg.length, "Client: ...and still sends no Telegram from the 5-minute trigger");
await fleetCheck();
ok(flags(9).length === 1 && /is failing/.test(flags(9)[0]), "Studio: Ty hears the client's voice call check is failing (" + flags(9).length + ")");
await tick(client, envC, VOICE_CRON);
f = await five();
ok(f && f.steps["Voice calls"]?.s === "ok" && !f.failing.length && f.last_fail["Voice calls"], "Client: the next good run shows healthy again and keeps when it last failed");
tg.length = 0; await fleetCheck();
ok(!flags(9).length, "Studio: a healthy voice call check isn't flagged");

// 6. Studio's own Command records its voice step and both cloud browser steps; its Health shows them.
await tick(studio, envS, VOICE_CRON);
const srec = (DBS["sb-studio.test"].team_settings.find((r) => r.key === "voice_check") || {}).value;
ok(srec && srec.steps && srec.steps["Voice calls"]?.s === "ok" && srec.steps["Cloud browser carry on"] && srec.steps["Cloud browser sign-in"], "Studio: its own 5-minute trigger records the voice step and both cloud browser steps (" + Object.keys(srec?.steps || {}).join(", ") + ")");
const sf = (await callS("/api/v1/team/cron-health")).j.five_minute;
ok(sf && sf.minutes_ago === 0 && sf.steps["Cloud browser carry on"], "Studio: its Health shows the 5-minute check");

// 7. The client card on Studio's console shows the voice call check.
const src = (await import("node:fs")).readFileSync(WS, "utf8");
ok(/voice call check ' \+ esc\(h\.voice_check_at/.test(src), "Studio's client card shows when the voice call check last ran");

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("5-minute voice call check health: all passed");
