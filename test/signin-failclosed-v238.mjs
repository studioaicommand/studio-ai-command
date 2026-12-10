// v238 (backlog 43): when the sign-in lockout state can't be read, code checks are refused, never waved through.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 42 } }], team_actions: [], agent_clients: [] };
const tg = [], ghl = []; let FAIL = false;
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = init.method || "GET"; const body = init.body ? JSON.parse(init.body) : undefined;
  if (u.includes("sb.test/rest/v1/") && FAIL && u.includes("key=eq.security_state")) return new Response("down", { status: 503 });
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") { const k = (qs.match(/key=eq\.([a-z_]+)/) || [])[1]; return Response.json(k ? t.filter((r) => r.key === k) : t); }
    if (m === "POST") { const rows = [].concat(body); if (path === "team_settings") for (const r of rows) { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(...rows); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.telegram.org")) { tg.push(body.text); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("leadconnectorhq.com")) { ghl.push({ u, body }); if (u.includes("/contacts/upsert")) return Response.json({ contact: { id: "ty1" } }); return Response.json({ ok: true }); }
  return Response.json({}); };
const w = (await import(W)).default;
const env = { STUDIO_TEST_KEY: "real-key", SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", TELEGRAM_BOT_TOKEN: "t" };
const call = async (path, { key = "real-key", body, cookie, method, e = env } = {}) => { const h = { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1" }; if (key) h.Authorization = "Bearer " + key; if (cookie) h.Cookie = cookie; const r = await w.fetch(new Request("https://x.app" + path, { method: method || (body ? "POST" : "GET"), headers: h, body: body ? JSON.stringify(body) : undefined }), e, { waitUntil() {} }); return { status: r.status, d: await r.json().catch(() => ({})), set: r.headers.get("set-cookie") || "" }; };
const code = () => (tg.at(-1).match(/<code>(\d{6})<\/code>/) || [])[1];
const cookieOf = (set) => set.split(";")[0];
let r = await call("/api/v1/auth/start", { body: {} });
const ch = r.d.challenge, c1 = code();
assert(r.d.ok && ch && c1, "Normal start sends a code");
const before = JSON.stringify(DB.team_settings.find((x) => x.key === "security_state") || null);
FAIL = true;
r = await call("/api/v1/auth/verify", { body: { challenge: ch, code: c1 } });
assert(r.status === 503 && /busy/.test(r.d.error) && !(r.set || "").includes("sfcs=s1"), "Database blip: even the right code is refused with 'try again in a minute' (no session issued)");
r = await call("/api/v1/auth/start", { body: {} });
assert(r.status === 503 && /busy/.test(r.d.error), "Database blip: no new codes are issued either");
for (let i = 0; i < 6; i++) await call("/api/v1/auth/verify", { body: { challenge: ch, code: "000000" } });
FAIL = false;
assert(JSON.stringify(DB.team_settings.find((x) => x.key === "security_state") || null) === before, "Wrong codes during the blip changed nothing (no blank-default overwrite)");
r = await call("/api/v1/auth/verify", { body: { challenge: ch, code: c1 } });
assert(r.status === 200 && r.d.ok, "Once the database is back, the right code works again");
console.log("v238 sign-in fails closed: all passed");
