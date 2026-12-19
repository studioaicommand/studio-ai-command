// v275 A local Test Academy: the real client build (worker-client.mjs) behind a tiny http server, with Supabase,
// GoHighLevel, Telegram, Stripe and the AI mocked in memory. Used by the client-screen scanner to load every screen
// in a real browser exactly as a client sees it. Never calls anything real.
import http from "node:http";
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|gt|like|neq|in|is)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); if (m[1] === "is") return m[2] === "null" ? r[k] == null : true; if (m[1] === "eq") return val === m[2]; const num = /^-?\d+(\.\d+)?$/.test(val) && /^-?\d+(\.\d+)?$/.test(m[2]); const a = num ? +val : val, z = num ? +m[2] : m[2]; /* v368 numbers compare as numbers, like Postgres */ if (m[1] === "gte") return a >= z; if (m[1] === "lte") return a <= z; if (m[1] === "lt") return a < z; return a > z; });
const realFetch = globalThis.fetch;
// v286 a test can slow or fail one call (return a Response to answer it, or nothing to carry on) without re-wrapping
// fetch, which loops under schema/strict.mjs.
export const hooks = { before: null };
export function installMocks() {
  globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
    if (hooks.before) { const hr = await hooks.before(u, m, init); if (hr) return hr; }
    if (u.startsWith("http://127.0.0.1") || u.startsWith("http://localhost")) return realFetch(u, init);
    if (u.includes("sb-academy.test")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
      if (m === "GET" || m === "HEAD") return Response.json(t.filter((r) => match(r, qq)));
      if (m === "POST") { const rows = [].concat(body || []).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
      if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
      if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
      return Response.json([]); }
    if (u.includes("leadconnectorhq.com")) return Response.json({ calendars: [{ id: "cal1", name: "Classes", isActive: true }], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], invoices: [], total: 0 });
    if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1, username: "test_academy_bot" } });
    if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "All good." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    if (u.includes("api.stripe.com")) return Response.json({ data: [] });
    return Response.json({}); };
}
export async function startClient(workerPath, port = 8787) {
  installMocks();
  const w = (await import(workerPath + "?ui")).default;
  let origin = "http://localhost:" + port;
  const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "fake", ANTHROPIC_API_KEY: "fake-a", TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: origin };
  const ctx = { waitUntil(p) { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const init = { method: req.method, headers: req.headers };
    if (chunks.length && !["GET", "HEAD"].includes(req.method)) init.body = Buffer.concat(chunks);
    let r;
    try { r = await w.fetch(new Request(origin + req.url, init), env, ctx); } catch (e) { res.writeHead(500); return res.end(String(e && e.stack || e)); }
    const h = {}; r.headers.forEach((v, k) => { if (k !== "content-encoding") h[k] = v; });
    res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
  });
  // SHOULD 75: a random port can already be taken (another program, an outgoing connection on a busy
  // runner). Fall back to a free port the system picks, and use the port this server really got.
  const listen = (p) => new Promise((ok, no) => {
    const onErr = (e) => { server.off("listening", onOk); no(e); };
    const onOk = () => { server.off("error", onErr); ok(); };
    server.once("error", onErr); server.once("listening", onOk); server.listen(p);
  });
  try { await listen(port); } catch (e) { if (!e || e.code !== "EADDRINUSE") throw e; await listen(0); }
  origin = "http://localhost:" + server.address().port;
  env.PUBLIC_ORIGIN = origin;
  const call = async (path, b) => (await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx)).json().catch(() => null);
  await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", booking_link: "https://academy.test/book", website: "https://academy.test", location: "Sydney NSW", brief: "A meditation school in Sydney.", colours: { primary: "#0f766e" }, modules: {} });
  return { origin, env, DB, call, close: () => new Promise((ok) => server.close(ok)) };
}
