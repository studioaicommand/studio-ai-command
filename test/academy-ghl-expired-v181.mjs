// v181 Test Academy: when the client's GHL key expires, the inbox sweep fails for real (not "ok"),
// builds a streak through the real hourly run, and after 3 runs the client gets a calm heads-up and
// Studio's console sees the failure (so Ty's 24-hour fix promise can work). A Command that has never
// used the phone isn't flagged for missing Voice AI scopes.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] };
const tg = []; let seq = 0, ghlDown = true;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/voice-ai/")) return new Response(JSON.stringify({ message: "The token is not authorized for this scope." }), { status: 401 });
    if (ghlDown) return new Response(JSON.stringify({ message: "Invalid JWT" }), { status: 401 });
    if (u.includes("/conversations/search")) return Response.json({ conversations: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const call = async (path, b) => { const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const r0 = await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "fitness_wellness", apply_template: true, modules: {} });
assert(r0.s === 200, "Test Academy client copy is set up");
const health = () => (DB.team_settings.find((r) => r.key === "cron_health") || {}).value || {};
const cron = async (i) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.parse("2026-12-09T01:00:00Z") + i * 36e5 }, env, ctx); await Promise.all(waits); };
// health is stored sealed; read it the way the app does
const readHealth = async () => { const r = await call("/api/v1/team/cron-health"); return { steps: r.j.steps || {}, streaks: Object.fromEntries((r.j.failing || []).map((f) => [f.job, f.runs_in_a_row])) }; };
tg.length = 0;
for (let i = 0; i < 3; i++) await cron(i);
const h = (await readHealth()) || {};
const st = (h.steps || {})["Inbox sweep"] || {};
assert(st.s === "fail" && /401|JWT/i.test(st.err || ""), "Expired GHL key shows the inbox sweep as failed, not ok (" + JSON.stringify(st).slice(0, 120) + ")");
assert(((h.streaks || {})["Inbox sweep"] || 0) >= 3, "The failure builds a streak through the real hourly run");
assert(tg.some((t) => /^7:/.test(t) && /needs a fix/.test(t) && /Inbox sweep/.test(t)), "After 3 runs the client gets one calm heads-up naming the job");
assert(!tg.some((t) => /Voice AI|Phone calls/.test(t)), "A Command that never used the phone isn't alerted about Voice AI scopes");
assert(((h.steps || {})["Phone calls"] || {}).s !== "fail", "Phone sync without Voice AI set up is not a failure");
ghlDown = false; await cron(4);
const h2 = (await readHealth()) || {};
assert(((h2.steps || {})["Inbox sweep"] || {}).s !== "fail" && !(h2.streaks || {})["Inbox sweep"], "Once the key works again the streak clears");
console.log("academy GHL expired: all passed");
