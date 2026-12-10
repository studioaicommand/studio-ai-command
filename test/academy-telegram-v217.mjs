// v217 Test Academy: a client's alerts and approvals go to the client's own Telegram bot and chat, never to Ty's.
// (Harness from v199: the AI provider runs out of credit (Anthropic answers "credit balance is too low").
// The client owner is told once, calmly (never sent to console.anthropic.com, nothing about Ty), the customer's
// message is kept and drafted once credit is back, the website receptionist stays polite, and Studio's hourly
// client check tells Ty to top up. Studio's own Command keeps its Anthropic wording.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const sent = [], tg = []; let seq = 0, ai = 0, credit = false; const bots = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const LAST = Date.now() - 10 * 6e4;
const convo = [{ id: "em1", direction: "inbound", messageType: "TYPE_EMAIL", body: "Hi, do you have a beginners meditation course starting in January? What does it cost?", meta: { email: { subject: "Beginners course" } }, dateAdded: new Date().toISOString() }];
const CREDIT_ERR = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } };
let client, studio, envC, envS;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (host === "academy.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "cv1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageType: "TYPE_EMAIL", lastMessageDate: LAST }] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out1" }); }
    if (u.includes("/contacts/ct1")) return Response.json({ contact: { id: "ct1", firstName: "Sam" } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { bots.push({ bot: (u.match(/\/bot([^/]+)\//) || [])[1], chat: String(body?.chat_id) }); tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { ai++;
    if (credit) return Response.json(CREDIT_ERR, { status: 400 });
    const s = JSON.stringify(body?.system || ""); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, yes, our beginners course starts in January.\n\nWould you like the dates?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
client = (await import(W + "?c")).default; studio = (await import(W + "?s")).default;
const FT = "ab".repeat(24);
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: FT, SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const C = (p, b) => go(client, envC, "https://academy.test", "academy-key", p, b), S = (p, b) => go(studio, envS, "https://studioflowandsystems.app", "studio-key", p, b);
const DB = DBS["sb-academy.test"];
const drafts = () => (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && a.status === "pending" && a.params?.message);
const owner = () => tg.filter((t) => /^7:/.test(t)), ty = () => tg.filter((t) => /^9:/.test(t));

await C("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course for $390.", booking_link: "https://academy.test/book", modules: {} });
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://academy.test", t: FT, b: "Test Academy" })).toString("base64url");
assert((await S("/api/v1/team/fleet/add", { code })).j.ok, "Studio is connected to Test Academy's Command");

// make the two bots different so we can tell them apart
envC.TELEGRAM_BOT_TOKEN = "client-bot-token"; envS.TELEGRAM_BOT_TOKEN = "studio-bot-token";
bots.length = 0; tg.length = 0;
await C("/api/v1/team/inbox-sweep", { force: true });
assert(drafts().length === 1, "A customer email on the client copy becomes a draft reply waiting for approval");
await C("/api/v1/team/approvals-digest", {}).catch(() => null);
const fromClient = bots.filter((b) => b.bot === "client-bot-token");
assert(fromClient.length > 0, "The client copy sent its approval card (" + bots.length + " Telegram calls)");
assert(bots.every((b) => b.bot === "client-bot-token" && b.chat === "7"), "Every message from the client copy used the client's own bot and chat: " + JSON.stringify(bots.slice(0, 4)));
console.log("v217 client Telegram stays with the client: all passed");
