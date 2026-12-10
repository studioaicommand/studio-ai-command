// v184 Test Academy: a client's Command reads the client's OWN booking calendars (discovered from their GHL
// location) and never Studio's calendar IDs; Studio's own Command keeps its calendars.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const STUDIO_IDS = ["tfzrthnax3Ldpncejghq", "letd3kiR8QpsaVL6SXkJ", "HIEyBHL0FJ5rzvGOpLA5"];
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const ghl = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    ghl.push(u);
    if (globalThis.__ghl401 && u.includes("/contacts")) return new Response("no", { status: 401 });
    if (/\/calendars\/\?/.test(u)) return Response.json({ calendars: [{ id: "acadIntro01", name: "Intro meditation class", isActive: true }, { id: "acadRetreat2", name: "Retreat info call", isActive: true }, { id: "oldOff", name: "Old", isActive: false }] });
    if (u.includes("/calendars/events")) return Response.json({ events: [] });
    return Response.json({ conversations: [], contacts: [] });
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?c")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess", modules: {} });
waits.length = 0; await client.scheduled({ scheduledTime: Date.parse("2026-12-09T01:00:00Z") }, envC, ctx); await Promise.all(waits);
const evs = ghl.filter((u) => u.includes("/calendars/events"));
assert(!ghl.some((u) => STUDIO_IDS.some((id) => u.includes(id))), "The client's Command never asks GHL about Studio's calendars");
assert(evs.length > 0 && evs.every((u) => /acadIntro01|acadRetreat2/.test(u)), "It reads bookings from the client's own active calendars (" + evs.length + " calls)");
assert(!evs.some((u) => u.includes("oldOff")), "Inactive calendars are skipped");
const cached = DBS["sb-academy.test"].team_settings.find((r) => r.key === "ghl_calendars");
assert(cached && cached.value.list.length === 2, "The client's calendars are remembered for a day");
const n = ghl.filter((u) => /\/calendars\/\?/.test(u)).length;
waits.length = 0; await client.scheduled({ scheduledTime: Date.parse("2026-12-09T02:00:00Z") }, envC, ctx); await Promise.all(waits);
assert(ghl.filter((u) => /\/calendars\/\?/.test(u)).length === n, "...so GHL isn't asked for the calendar list every hour");
// An explicit calendar setting wins
ghl.length = 0; const env2 = { ...envC, GHL_CALENDAR_ID: "pickedCal9" };
waits.length = 0; await client.scheduled({ scheduledTime: Date.parse("2026-12-09T03:00:00Z") }, env2, ctx); await Promise.all(waits);
const evs2 = ghl.filter((u) => u.includes("/calendars/events"));
assert(evs2.length > 0 && evs2.every((u) => u.includes("pickedCal9")), "A calendar the client picked (GHL_CALENDAR_ID) is used instead");
// v241 (NICE 1): the health check tests GoHighLevel and counts this Command's own calendars live.
const hj = async (env) => (await client.fetch(new Request("https://academy.test/api/v1/team/health", { headers: { Authorization: "Bearer academy-key" } }), env, ctx)).json();
let h = await hj(envC);
assert(h.ghl_live === true && h.calendars === 2 && h.ghl_calendar === true, "Health: GoHighLevel answers live and the client's 2 calendars are counted (" + JSON.stringify({ ghl_live: h.ghl_live, calendars: h.calendars }) + ")");
globalThis.__ghl401 = true; h = await hj(envC); globalThis.__ghl401 = false;
assert(h.ghl_live === false && h.ghl_calendar === false, "Health: a GoHighLevel key that stopped working shows as not working, never a fixed 'fine'");
console.log("academy calendars: all passed");
