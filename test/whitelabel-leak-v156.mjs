// v156 dry run of a dummy client's Command: a busy day (hourly runs, inbox, approvals, Telegram digest, reminders)
// and nothing that reaches the client or their customers mentions Studio Flow, Ty, Studio's links or Studio's prices.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const crypto = await import("crypto");
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms: "approve", email: "approve", chat: "approve" } }], team_actions: [] };
const out = [], prompts = [];
let seq = 0;
const now = Date.now();
const convo = [{ id: "m1", direction: "inbound", messageType: "TYPE_SMS", body: "Hi there, how much is the meditation weekend and how do I book?", dateAdded: new Date(now - 6e5).toISOString() }];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|neq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : m[1] === "neq" ? String(r[k] ?? "") !== m[2] : String(r[k] ?? "") >= m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.telegram.org")) { if (body && body.text) out.push({ to: "owner telegram", text: body.text }); return Response.json({ ok: true, result: { message_id: 50 + out.length } }); }
  if (u.includes("leadconnectorhq.com")) {
    if (u.includes("/conversations/messages") && m === "POST") { out.push({ to: "customer " + body.type, text: [body.subject, body.message, body.html].filter(Boolean).join("\n") }); return Response.json({ messageId: "x" }); }
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "c1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageDate: now - 6e5 }] });
    if (u.includes("/conversations/c1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.match(/\/contacts\/ct1$/)) return Response.json({ contact: { id: "ct1", firstName: "Mia", phone: "+61400000000", tags: [] } });
    if (u.includes("/contacts/upsert")) return Response.json({ contact: { id: "c9" } });
    return Response.json({}); }
  if (u.includes("api.anthropic.com")) { prompts.push(JSON.stringify(body.system || "")); const names = (body.tools || []).map((t) => t.name);
    if (/QA reviewer/.test(JSON.stringify(body.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    if (/THIS CHANNEL OVERRIDES/.test(JSON.stringify(body.system || ""))) return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Mia! The weekend is $450 and you can book here: https://zen.example/book", handoff: false }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: "All good today." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc1", PUBLIC_ORIGIN: "https://zen.studioflowandsystems.app" };
const ctx = { waitUntil() {} };
const call = async (path, b) => { const r = await w.fetch(new Request("https://zen.studioflowandsystems.app" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
await call("/api/v1/team/instance", { business_name: "Zen Academy", owner_name: "Tom Cronin", industry: "meditation school", template: "fitness_wellness", apply_template: true, modules: {}, booking_link: "https://zen.example/book", website: "https://zen.example", brief: "Meditation teacher training, Vedic meditation weekends ($450), retreats and corporate meditation programs." });
// A busy day.
for (let k = 0; k < 2; k++) { const j = []; await w.scheduled({ scheduledTime: Date.now() }, env, { waitUntil(p) { j.push(p); } }); await Promise.all(j); }
const KEY = crypto.createHash("sha256").update("inbox:client-key").digest("hex").slice(0, 28);
{ const j = []; await w.fetch(new Request("https://zen.studioflowandsystems.app/api/v1/inbox/ghl/" + KEY, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ contact_id: "ct1", message: { body: convo[0].body, type: "SMS" } }) }), { ...env, INBOX_DEBUG: "1" }, { waitUntil(p) { j.push(p); } }); await Promise.all(j); }
const reply = DB.team_actions.find((a) => a.type === "ghl_reply");
assert(reply, "The inbox drafts a reply for the owner's OK");
await call("/api/v1/team/actions/" + reply.id + "/approve", {});
DB.team_actions.push({ id: "f1", type: "ghl_followup", department: "head_of_sales", status: "pending", title: "Follow up Mia", reason: "Asked about weekends", params: { contact_id: "ct1", message: "Hi Mia, just checking you found the booking page okay. Cheers, Tom", send_type: "Email", subject: "The meditation weekend" }, created_at: new Date().toISOString() });
await call("/api/v1/team/actions/f1/approve", {});
await call("/api/v1/fleet/trial", { action: "start", days: 30 }).catch(() => {});
const r = await w.fetch(new Request("https://zen.studioflowandsystems.app/api/v1/fleet/trial", { method: "POST", headers: { Authorization: "Bearer " + "ab".repeat(24), "Content-Type": "application/json" }, body: JSON.stringify({ action: "start", days: 30, convert_url: "https://zen.example/pay" }) }), env, ctx);
assert(r.status === 200, "Studio starts a trial on the dummy client");
const customer = out.filter((o) => /^customer/.test(o.to));
assert(customer.length >= 2, "Messages reached the customer (" + customer.length + ")");
const LEAK = /Studio Flow|studioflowandsystems\.com|links\.studioflowandsystems|instagram\.com\/studioflowandsystems|tfzrthnax3Ldpncejghq|\bTy\b|Brazel|AI Front Desk|\$2,197|\$697|free 30-minute call/;
for (const o of out) { const t = o.text.replace(/https:\/\/zen\.studioflowandsystems\.app[^\s"'<]*/g, ""); if (LEAK.test(t)) { console.error("LEAK in " + o.to + ":", (t.match(new RegExp(".{0,80}(" + LEAK.source + ").{0,80}")) || [])[0]); } }
assert(!out.some((o) => LEAK.test(o.text.replace(/https:\/\/zen\.studioflowandsystems\.app[^\s"'<]*/g, ""))), "Nothing the client or their customers receive mentions Studio Flow, Ty, Studio's links or Studio's prices (" + out.length + " messages checked)");
const inboxSys = prompts.find((p) => /THIS CHANNEL OVERRIDES/.test(p)) || "";
assert(!/AI Front Desk|\$2,197|tfzrthnax3Ldpncejghq|Ty Brazel/.test(inboxSys), "The inbox AI is never given Studio's offers, prices or calendar");
const qaSys = prompts.find((p) => /QA reviewer/.test(p)) || "";
assert(qaSys && /for Zen Academy/.test(qaSys) && /\$450/.test(qaSys) && !/AI Front Desk|\$2,197|\$697/.test(qaSys), "The QA reviewer checks drafts against the client's own prices, not Studio's");
console.log("v156 dummy client dry run: all passed");
process.exit(0);
