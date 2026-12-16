// v192 Test Academy approvals: approve (with the owner's edits), skip with a note, bad data, and Telegram down.
// Nothing reaches the customer without an approval; an edit is what gets sent; a broken card fails cleanly; when
// Telegram is down the Inbox still lists and approves everything.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_memory: [] };
const sent = []; let seq = 0, tgCalls = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const ctx = { waitUntil() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { if (/\/contacts\/c1(\?|$)/.test(u) && m === "GET") return Response.json({ contact: { id: "c1", firstName: "Sam", tags: [] } }); // v315 R26b: a customer send checks the contact right before it goes
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "m" + sent.length }); } return Response.json({}); }
  if (u.includes("api.telegram.org")) { tgCalls++; return new Response("Bad Gateway", { status: 502 }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const call = async (path, b) => { const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });
const card = (id, params, type = "ghl_sms") => DB.team_actions.push({ id, type, status: "pending", department: "head_of_sales", title: "Reply to Sam", params: { contact_id: "c1", ...params }, created_at: new Date().toISOString() });
card("a1", { message: "Hi Sam, the course starts Monday." });
card("a2", { message: "Hi Jo, yes we have room." });
card("a3", {}); // broken: no message
const list = await call("/api/v1/team/actions?status=pending");
assert(list.s === 200 && (list.j.actions || []).length >= 3, "Telegram is down, but the Inbox still lists every approval");
assert(!sent.length, "Nothing has gone to a customer before approval");
let r = await call("/api/v1/team/actions/a1/approve", { params: { message: "Hi Sam, the course starts Monday 10am. See you there!" } });
assert(r.s === 200 && sent.length === 1 && sent[0].message === "Hi Sam, the course starts Monday 10am. See you there!", "Approve with edits: the owner's edited words are what get sent");
assert(DB.team_actions.find((a) => a.id === "a1").status === "done", "The approved card is marked done");
r = await call("/api/v1/team/actions/a2/reject", { note: "Jo already booked by phone" });
assert(r.s === 200 && sent.length === 1 && DB.team_actions.find((a) => a.id === "a2").status === "rejected", "Skip: nothing is sent and the card is closed");
assert(DB.team_memory.some((x) => /^Tess rejected/.test(x.fact) && /already booked/.test(x.fact)), "The team learns from Tess's reason (not 'Ty')");
r = await call("/api/v1/team/actions/a3/approve", {})
assert(r.s === 400 && r.j.ok === false && r.j.error && sent.length === 1, "A broken card fails with a plain error and sends nothing");
r = await call("/api/v1/team/actions/a1/approve", {});
assert(sent.length === 1, "Approving the same card twice never sends twice");
console.log("academy approvals: all passed");
