// v195: Studio checks client Commands every hour (not only when outreach is on), and hears when a client's hourly
// run has never run or a client hit the monthly AI limit.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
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
const W2 = DBS["sb-studio.test"].team_settings;
const watch = () => DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet_fair_use_alerts");
// The client's hourly run has never run: first check just notes it, 4 hours later Ty is told
resetWatch(); tg.length = 0;
await cron(studio, envS);
assert(!tg.some((t) => /never run/.test(t)), "A brand-new client isn't flagged straight away");
const v1 = watch().value; const fsid = Object.keys(v1.first_seen || {})[0];
assert(fsid, "Studio remembers when it first saw the client");
v1.first_seen[fsid] = new Date(Date.now() - 4 * 36e5).toISOString(); v1.checked_at = new Date(Date.now() - 55 * 6e4).toISOString();
await cron(studio, envS);
assert(tg.some((t) => /^9:/.test(t) && /Zen Academy needs a fix/.test(t) && /never run/.test(t)), "After 3 hours with no hourly run at all, Ty is told (checked hourly, not every 6 hours)");
// The client hit the monthly AI limit
await cron(client, envC);
DBS["sb-client.test"].team_settings = DBS["sb-client.test"].team_settings.filter((r) => r.key !== "fair_use_status").concat([{ key: "fair_use_status", value: { month: new Date().toISOString().slice(0, 7), hard: true, hard_aud: 155 } }]);
const v2 = watch().value; v2.checked_at = new Date(Date.now() - 55 * 6e4).toISOString(); tg.length = 0;
await cron(studio, envS);
assert(tg.some((t) => /^9:/.test(t) && /Zen Academy needs a fix/.test(t) && /monthly AI limit/.test(t)), "Ty is told when a client's AI is stopped by the monthly limit");
// Studio's outreach module is off: the check still runs
const src = (await import("node:fs")).readFileSync(W, "utf8");
assert(/\["Fleet fair use", \(\) => fleetFairUseWatch\(e\)\]/.test(src), "The client check doesn't depend on the outreach module");
console.log("v195 client monitoring: all passed");
