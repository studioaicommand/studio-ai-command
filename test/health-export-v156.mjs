// v156: Studio hears when a client copy needs a fix (24-hour fix promise), and an owner can download all their data.
const W = process.argv[2] || "/home/claude/w/worker.mjs";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] }, "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const tg = [];
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
let studio, client, envS, envC;
const waits = [];
const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (host === "client.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
studio = (await import(W + "?studio")).default;
client = (await import(W + "?client")).default;
const FT = "ab".repeat(24);
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: FT, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://client.test" };
const callS = async (path, b) => { const r = await studio.fetch(new Request("https://studioflowandsystems.app" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envS, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const callC = async (path, b) => { const r = await client.fetch(new Request("https://client.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); return { s: r.status, j: await r.json().catch(() => ({})), r }; };
const cron = async (w, env) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now() }, env, ctx); await Promise.all(waits); };
const resetWatch = () => { DBS["sb-studio.test"].team_settings = DBS["sb-studio.test"].team_settings.filter((r) => r.key !== "fleet_fair_use_alerts"); };

await callC("/api/v1/team/instance", { business_name: "Zen Academy", owner_name: "Tom Cronin", template: "fitness_wellness", apply_template: true, modules: {} });
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://client.test", t: FT, b: "Zen Academy" })).toString("base64url");
let x = await callS("/api/v1/team/fleet/add", { code });
assert(x.j.ok, "Studio connects the client's Command");
await cron(client, envC);
x = await callS("/api/v1/team/fleet");
const h = x.j.items[0].live.health;
assert(h && h.last_run_at && Array.isArray(h.failing) && h.failing.length === 0 && h.api_errors_24h === 0, "The console sees the client's health: last hourly run, no failing jobs");

// A job that keeps failing.
const ch = DBS["sb-client.test"].team_settings.find((r) => r.key === "cron_health");
ch.value.streaks = { "Inbox sweep": 3 }; ch.value.steps["Inbox sweep"] = { s: "fail", err: "GHL said 401 Unauthorized" };
resetWatch(); tg.length = 0;
await cron(studio, envS);
assert(tg.some((t) => /^9:/.test(t) && /Zen Academy needs a fix/.test(t) && /Inbox sweep: GHL said 401/.test(t) && /24 hours/.test(t)), "Ty is told which client job is failing and why");
// Same problem again the same day: once only (the seen marker is kept between runs).
const kept = DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet_fair_use_alerts").value;
kept.checked_at = new Date(Date.now() - 7 * 36e5).toISOString();
tg.length = 0;
await cron(studio, envS);
assert(!tg.some((t) => /needs a fix/.test(t)), "The same fault isn't repeated the same day");

// The hourly run stops.
ch.value.streaks = {}; ch.value.at = new Date(Date.now() - 5 * 36e5).toISOString();
const kept2 = DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet_fair_use_alerts").value; kept2.checked_at = new Date(Date.now() - 7 * 36e5).toISOString();
tg.length = 0;
await cron(studio, envS);
assert(tg.some((t) => /Zen Academy needs a fix/.test(t) && /hasn't run since/.test(t)), "Ty is told when a client's hourly run has stopped");

// A client that can't be reached at all.
const fl = DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet").value;
fl.items.push({ ...fl.items[0], id: "down1", host: "https://down.test", business: "Harbour Physio" });
const kept3 = DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet_fair_use_alerts").value; kept3.checked_at = new Date(Date.now() - 7 * 36e5).toISOString();
tg.length = 0;
await cron(studio, envS);
assert(tg.some((t) => /Harbour Physio's Command isn't answering/.test(t)), "Ty is told when a client's Command isn't answering");
fl.items.pop();

// Server errors are counted (path and message only).
DBS["sb-client.test"].team_settings.push({ key: "api_errors", value: { recent: [{ at: new Date().toISOString(), path: "/api/v1/team/chat", error: "boom" }] } });
x = await callS("/api/v1/team/fleet");
assert(x.j.items[0].live.health.api_errors_24h === 1 && x.j.items[0].live.health.last_api_error.path === "/api/v1/team/chat", "Recent server errors show on the console (no customer data)");

// Download my data.
DBS["sb-client.test"].leads = [{ id: "l1", name: "Jane", email: "jane@example.com", created_at: new Date().toISOString() }];
DBS["sb-client.test"].team_settings.push({ key: "vault", value: { ghl: "sealed:v1:abc" } }, { key: "members", value: { users: [{ name: "Tom", creds: ["x"] }] } }, { key: "ghl_link", value: { token: "pit-123", location_id: "loc1", note: "sealed:v1:zzz" } });
const r = await client.fetch(new Request("https://client.test/api/v1/team/export", { headers: { Authorization: "Bearer client-key" } }), envC, ctx);
const dis = r.headers.get("content-disposition") || "";
const d = await r.json();
assert(r.status === 200 && /attachment; filename="zen-academy-data-\d{4}-\d{2}-\d{2}\.json"/.test(dis), "The owner downloads one file named for their business");
assert(d.tables.leads.length === 1 && d.tables.leads[0].email === "jane@example.com" && d.counts.leads === 1, "It has their customer records");
const st = JSON.stringify(d.tables.team_settings);
assert(!/"key":"vault"|"key":"members"|pit-123|sealed:v1/.test(st) && /\[hidden\]/.test(st) && /\[sealed\]/.test(st) && /loc1/.test(st), "Keys, logins and sealed values are never in the file");
x = await callC("/api/v1/members/admin/log");
assert(x.j.recent.some((e) => /Downloaded a full copy/.test(e.summary)), "The download is in their security log");
x = await callS("/api/v1/team/fleet");
const app = await (await client.fetch(new Request("https://client.test/app/app.js"), envC, ctx)).text();
assert(/v156Exp/.test(app) && /Download my data/.test(app), "Settings › Security has the Download my data button");
new Function(app);
console.log("v156 health + export: all passed");
process.exit(0);
