// v293 Red team R22 (16 Dec): on a client's Command, "Approve all" on the decision list (v289 allow-list) still
// applied every tag card in one tap, so one tap could take a customer's "unsubscribed" and "do-not-contact" tags off
// or add a tag that starts a GoHighLevel workflow which messages them. Now, in one tap, only a tag card that removes
// nothing and adds only stop-sending or status tags goes through; every other tag card waits to be read on its own.
// Runs the client build (worker-client.mjs, Test Academy) end to end: a real Telegram "Approve all" tap (da:list)
// with the hook's secret, mocked Supabase, GoHighLevel and Telegram. Studio's own Command is unchanged.
const W = process.argv[2] || new URL("../worker-client.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = new Date().toISOString();
const cards = () => [
  { id: "t_jo", type: "ghl_tags", status: "pending", department: "head_of_operations", title: "Tags on Jo Bloggs: -unsubscribed -do-not-contact +vip-promo", params: { contact_id: "c_jo", remove: ["unsubscribed", "do-not-contact"], add: ["vip-promo"] }, result: {}, created_at: now },
  { id: "t_sam", type: "ghl_tags", status: "pending", department: "head_of_operations", title: "Tags on Sam: +reengage-sequence", params: { contact_id: "c_sam", add: ["reengage-sequence"] }, result: {}, created_at: now },
  { id: "t_hold", type: "ghl_tags", status: "pending", department: "head_of_operations", title: "Tags on Lee: +hold-do-not-send", params: { contact_id: "c_lee", add: ["Hold-Do-Not-Send"] }, result: {}, created_at: now },
  { id: "k1", type: "ghl_task", status: "pending", department: "head_of_operations", title: "Call Jo back", params: { contact_id: "c_jo", title: "Call Jo back", details: "About January" }, result: {}, created_at: now },
  { id: "e1", type: "ghl_email", status: "pending", department: "head_of_operations", title: "Email Jo", params: { contact_id: "c_jo", subject: "Hi", body: "Hello Jo" }, result: {}, created_at: now }
];
const mkDb = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "autopilot", value: { client_opt_in: true, client_batch_opt_in: true, batch: true } }, { key: "ap_list", value: { ids: ["t_jo", "t_sam", "t_hold", "k1", "e1"], at: now } }], team_actions: cards() });
const DBS = { "sb-academy.test": mkDb(), "sb-studio.test": mkDb() };
let ghl = [], tgSent = [], seq = 0;
const parseQ = (qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k));
const match = (r, qs) => parseQ(qs).every(([k, v]) => {
  const key = k.split("->>")[0], val = k.includes("->>") ? (r[key] || {})[k.split("->>")[1]] : r[k];
  let m = v.match(/^(eq|neq|gte|lte)\.(.*)$/);
  if (m) { const a = String(val ?? ""); return m[1] === "eq" ? a === m[2] : m[1] === "neq" ? a !== m[2] : m[1] === "gte" ? a >= m[2] : a <= m[2]; }
  m = v.match(/^in\.\((.*)\)$/); if (m) return m[1].split(",").includes(String(val ?? ""));
  return true;
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); if (path.startsWith("rpc/")) return Response.json(null); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const keep = t.filter((r) => !match(r, qq)); DB[path] = keep; return Response.json([]); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (/\/contacts\/[^/]+\/tags/.test(u)) { ghl.push(m + " " + u.split("leadconnectorhq.com")[1].split("?")[0] + " " + JSON.stringify(body?.tags || [])); return Response.json({ tags: body?.tags || [] }); }
    if (/\/contacts\/[^/]+\/tasks/.test(u)) { ghl.push(m + " " + u.split("leadconnectorhq.com")[1].split("?")[0]); return Response.json({ task: { id: "tk1" } }); }
    if (/\/contacts\/c_\w+$/.test(u.split("?")[0])) return Response.json({ contact: { id: u.split("/contacts/")[1].split("?")[0], firstName: "Jo", email: "jo@example.test", tags: [] } });
    if (u.includes("/conversations/messages") && m === "POST") { ghl.push("SEND " + JSON.stringify(body)); return Response.json({ messageId: "x" }); }
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tgSent.push({ u, body }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?c")).default, studio = (await import(W + "?s")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const sec = async (k) => { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k + "|telegram")); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48); };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
let upd = 100;
const tap = async (w, env) => {
  waits.length = 0;
  const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await sec(env.STUDIO_TEST_KEY) }, body: JSON.stringify({ update_id: ++upd, callback_query: { id: "cb" + upd, data: "da:list", from: { username: "owner" }, message: { message_id: 55, chat: { id: 7 }, text: "📋 5 things need you" } } }) }), env, ctx);
  for (let i = 0; i < 5 && waits.length; i++) { const w2 = waits.splice(0); await Promise.all(w2.map((p) => Promise.resolve(p).catch(() => {}))); }
  return r.status;
};
const st = (db, id) => (DBS[db].team_actions.find((a) => a.id === id) || {}).status;
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "A meditation school.", modules: {} });
ghl = []; tgSent = [];
assert(await tap(client, envC) === 200, "Client: the Telegram Approve all tap is accepted");
const said = tgSent.map((x) => JSON.stringify(x.body || {})).join(" ");
assert(st("sb-academy.test", "k1") !== "pending", "Client: the task card is approved in the one tap (" + st("sb-academy.test", "k1") + ")");
assert(st("sb-academy.test", "t_hold") !== "pending", "Client: a card that only adds hold-do-not-send still goes through in one tap");
assert(st("sb-academy.test", "t_jo") === "pending", "Client: the tag card that takes Jo's opt-out tags off waits to be read on its own");
assert(st("sb-academy.test", "t_sam") === "pending", "Client: the tag card that adds a workflow tag to Sam waits to be read on its own");
assert(st("sb-academy.test", "e1") === "pending", "Client: the email still waits");
assert(!ghl.some((g) => /c_jo\/tags|c_sam\/tags/.test(g)), "Client: GoHighLevel gets no tag change for Jo or Sam (" + ghl.join(" | ") + ")");
assert(!ghl.some((g) => /^SEND/.test(g)), "Client: nothing is sent to a customer");
assert(ghl.some((g) => /c_lee\/tags/.test(g)), "Client: the stop tag reaches GoHighLevel for Lee");
assert(/Approved 2 \(3 already done or held back/.test(said), "Client: the reply says 2 approved and 3 held back");
// Studio's own Command keeps approving its whole list in one tap (Ty's behaviour unchanged)
ghl = []; tgSent = [];
assert(await tap(studio, envS) === 200, "Studio: the Approve all tap is accepted");
assert(["t_jo", "t_sam", "k1"].every((id) => st("sb-studio.test", id) !== "pending"), "Studio: Approve all still covers tag cards on Ty's own Command");
console.log("R22 tag cards in Approve all: all passed");
