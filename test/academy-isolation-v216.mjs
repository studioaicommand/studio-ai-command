// v216 Test Academy: two client Commands can never reach each other's data. Each copy runs as its own worker (own
// isolate, own database, own keys). (Harness from v197: when the database (Supabase) goes down, the hourly run used to fail silently, because the
// failure streaks and the Telegram chat both live in the database. Now the hourly run pings the database itself,
// the owner gets one urgent, calm alert through the chat remembered from a healthy run (or ALERT_CHAT_ID), it
// repeats only every 6 hours, and a "back" message follows. Studio gets the technical version. One Command never
// learns another Command's chat.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-other.test": { team_settings: [] }, "sb-studio.test": { team_settings: [] } };
const down = new Set();
const tg = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/(sb-[a-z]+\.test)\/rest\/v1\//) || [])[1];
  if (host) {
    if (down.has(host)) throw new TypeError("fetch failed");
    const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]);
  }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], events: [] });
  if (u.includes("api.telegram.org")) { const bot = (u.match(/\/bot([^/]+)\//) || [])[1]; tg.push({ bot, chat: String(body?.chat_id), text: String(body?.text || "") }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const wa = (await import(W + "?a")).default, wo = (await import(W + "?o")).default; const w = wa;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl" };
const academy = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const other = { ...base, STUDIO_TEST_KEY: "other-key", FLEET_TOKEN: "ef".repeat(24), SUPABASE_URL: "https://sb-other.test", TELEGRAM_BOT_TOKEN: "fake-other-bot", GHL_LOCATION_ID: "loc-other", PUBLIC_ORIGIN: "https://other-client.test" };
const studio = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-studio-bot", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app", ALERT_CHAT_ID: "99" };
const call = async (env, path, b, key, wk) => { const r = await (wk || (env === other ? wo : wa)).fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + (key || env.STUDIO_TEST_KEY), "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };

assert((await call(academy, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", brief: "Beginners course $390.", modules: {} })).s === 200, "Client A (Test Academy) is set up");
assert((await call(other, "/api/v1/team/instance", { business_name: "Other Client", owner_name: "Olive Other", brief: "Secret pricing: VIP $9,999.", modules: {} })).s === 200, "Client B is set up");
DBS["sb-other.test"].team_memory = (DBS["sb-other.test"].team_memory || []).concat([{ id: "m1", category: "business", fact: "Olive's private note: VIP $9,999" }]);
// 1. A's access key does nothing on B's Command
for (const p of ["/api/v1/team/instance", "/api/v1/team/memory", "/api/v1/team/actions", "/api/v1/team/client-offers"]) {
  const r = await call(other, p, undefined, academy.STUDIO_TEST_KEY);
  assert(r.s === 401 || r.s === 403, "A's key is refused on B's " + p + " (" + r.s + ")");
}
// 2. A's Studio link (fleet token) can't read B's status
const f = await wo.fetch(new Request(other.PUBLIC_ORIGIN + "/api/v1/fleet/status", { headers: { Authorization: "Bearer " + academy.FLEET_TOKEN } }), other, ctx);
assert(f.status === 401 || f.status === 403 || f.status === 404, "A's fleet token is refused by B (" + f.status + ")");
// 3. Nothing B knows ever shows up through A
const a1 = await call(academy, "/api/v1/team/memory");
assert(!JSON.stringify(a1.j || {}).includes("9,999"), "A's own memory never contains B's facts");
const a2 = await call(academy, "/api/v1/team/instance");
assert(!JSON.stringify(a2.j || {}).includes("Olive") && !JSON.stringify(a2.j || {}).includes("9,999"), "A's profile has nothing of B's");
// 4. Every database call each copy makes goes to its own database only
assert(!JSON.stringify(DBS["sb-academy.test"]).includes("Olive") && !JSON.stringify(DBS["sb-other.test"]).includes("Tess Tester"), "Each copy only ever wrote to its own database");
console.log("v216 cross-client isolation: all passed");
