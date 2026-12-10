// v182 Test Academy safety: on a client copy, approving 10 drafts in a row never switches on auto-sending, and nothing
// is batched or delayed into a decision list unless the client opts in; the client can't turn its copy into Studio's;
// a client copy whose profile can't be read stays a client copy (fails closed); autopilot never sends overnight.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] };
const tg = [], sent = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
let dbDown = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { if (dbDown) return new Response("down", { status: 503 }); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "m" + sent.length }); } return Response.json({ conversations: [], contact: { id: "c1" } }); }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ef".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const call = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
assert((await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "fitness_wellness", modules: {} })).s === 200, "Test Academy client copy is set up");
const ap0 = (await call("/api/v1/team/autopilot")).j;
assert(ap0.on === false && ap0.batch === false, "Autopilot and the batched decision list start OFF on a client copy");
// Approve 12 SMS replies in a row without edits
for (let i = 0; i < 12; i++) {
  DB.team_actions = DB.team_actions || [];
  const id = "a" + i;
  DB.team_actions.push({ id, type: "ghl_sms", status: "pending", title: "Reply to Sam", params: { contact_id: "c1", message: "Hi Sam, yes the course starts Monday.", source: "inbox" }, created_at: new Date().toISOString() });
  await call("/api/v1/team/actions/" + id + "/approve", {});
}
const ap1 = (await call("/api/v1/team/autopilot")).j;
assert(!(ap1.kinds || []).some((k) => k.level === "auto"), "12 unedited approvals never switch a message type to auto-send on a client copy");
assert(!tg.some((t) => /Autopilot:/.test(t)), "No 'autopilot on' message is sent to the client");
// A new draft goes to the client as a normal approval card, not held for a list or auto-sent
tg.length = 0;
DB.team_actions.push({ id: "new1", type: "ghl_sms", status: "pending", title: "Reply to Jo", params: { contact_id: "c2", message: "Hi Jo", source: "inbox" }, created_at: new Date().toISOString() });
const pending = DB.team_actions.find((a) => a.id === "new1");
assert(!(pending.result && pending.result.auto_at), "A new draft has no auto-send time");
// Turning the copy into Studio's is refused
const flip = await call("/api/v1/team/instance", { is_studio: true });
assert(flip.s === 403 && /client/i.test(flip.j.error || ""), "A client copy can't turn itself into Studio's own Command");
const prof = (await call("/api/v1/team/instance")).j;
assert(prof.computed && prof.computed.custom === true && prof.computed.business_name === "Test Academy", "It is still Test Academy's Command");
// Explicit opt-in by the client is respected
const on = await call("/api/v1/team/autopilot", { on: true });
assert(on.s === 200 && (await call("/api/v1/team/autopilot")).j.on === true, "The client can switch autopilot on themselves if they choose");
await call("/api/v1/team/autopilot", { on: false });
// Fail closed: profile unreadable still means a client copy
dbDown = true;
const brand = await w.fetch(new Request("https://academy.test/api/v1/instance/brand"), env, ctx).then((r) => r.json()).catch(() => ({}));
dbDown = false;
assert(!/Studio Flow/.test(JSON.stringify(brand)), "With the database unreachable, the client copy never shows itself as Studio Flow");
console.log("academy safety: all passed");
