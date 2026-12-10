// v226 Test Academy: Anthropic is slow or overloaded (SHOULD 5c).
// Every Claude call has a time limit (AI_TIMEOUT_MS) and one calm retry on 529/overloaded. A hung AI never hangs
// the inbox, the website receptionist or Command chat: the owner gets "The AI is slow right now", the customer's
// message is kept for the next sweep, nothing is sent, and a timeout is never retried (no doubled wait).
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const sent = [], tg = []; let seq = 0, ai = 0, mode = "ok", overloads = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const LAST = Date.now() - 10 * 6e4;
const convo = [{ id: "sm1", direction: "inbound", messageType: "TYPE_SMS", body: "Hi, is there a beginners meditation course in January?", dateAdded: new Date().toISOString() }];
const OVERLOADED = { type: "error", error: { type: "overloaded_error", message: "Overloaded" } };
const hang = (init) => new Promise((_, rej) => { const s = init && init.signal; if (s) s.addEventListener("abort", () => rej(s.reason || new DOMException("The operation was aborted", "AbortError"))); });
const GOOD = () => Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi! Yes, our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
let client, envC;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "cv1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageType: "TYPE_SMS", lastMessageDate: LAST }] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out1" }); }
    if (u.includes("/contacts/ct1")) return Response.json({ contact: { id: "ct1", firstName: "Sam" } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { ai++;
    if (mode === "hang") return hang(init);
    if (mode === "caller-timeout") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    if (mode === "overloaded" || (mode === "overloaded-once" && overloads < 1)) { overloads++; return Response.json(OVERLOADED, { status: 529 }); }
    const s = JSON.stringify(body?.system || ""); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return GOOD(); }
  return Response.json({}); };
globalThis.caches = undefined;
client = (await import(W + "?c")).default;
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test", AI_TIMEOUT_MS: "300", AI_RETRY_MS: "0" };
const C = async (path, b) => { waits.length = 0; const r = await client.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const DB = DBS["sb-academy.test"];
const drafts = () => (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && a.status === "pending" && a.params?.message);
const seen = () => (DB.team_settings.find((r) => r.key === "inbox_sweep") || {}).value?.seen || {};
const timed = async (f) => { const t = Date.now(); const out = await f(); return [out, Date.now() - t]; };

await C("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course for $390.", booking_link: "https://academy.test/book", modules: {} });

// 0. Baseline: how many AI calls one healthy reply takes (draft + check)
mode = "ok"; ai = 0;
await C("/api/v1/team/inbox-sweep", { force: true });
const BASE = ai;
assert(BASE >= 1 && drafts().length === 1, "Healthy AI: the reply is drafted (" + BASE + " AI calls)");
DB.team_actions = []; DB.team_settings = DB.team_settings.filter((r) => r.key !== "inbox_sweep");

// 1. The AI hangs while a customer's SMS comes in
mode = "hang"; ai = 0;
const [sw1, t1] = await timed(() => C("/api/v1/team/inbox-sweep", { force: true }));
assert(ai >= 1 && t1 < 5000, "A hung AI is stopped at the time limit, the sweep finishes (" + t1 + "ms, " + ai + " AI call(s))");
assert(ai <= 2, "A timed-out call isn't retried over and over (" + ai + " calls)");
assert(!drafts().length && !sent.length, "No draft and nothing sent while the AI hangs");
assert(!seen().cv1, "The customer's message is kept for the next sweep");
assert(JSON.stringify(sw1.j).length > 2, "The sweep reports what happened: " + JSON.stringify(sw1.j.results?.[0]?.result || sw1.j).slice(0, 140));

// 2. Anthropic overloaded once (529): one calm retry, then the draft is written
mode = "overloaded-once"; overloads = 0; ai = 0;
await C("/api/v1/team/inbox-sweep", { force: true });
assert(overloads === 1 && ai === BASE + 1, "Overloaded once: retried exactly once (" + ai + " calls, healthy is " + BASE + ")");
assert(drafts().length === 1 && !sent.length, "...and the reply is drafted for the owner's approval, nothing sent");
assert(!!seen().cv1, "...and the message is now handled");

// 3. Overloaded on every try: exactly 2 calls per reply, then it waits for the next sweep
DB.team_actions = []; DB.team_settings = DB.team_settings.filter((r) => r.key !== "inbox_sweep");
mode = "overloaded"; overloads = 0; ai = 0;
const [, t3] = await timed(() => C("/api/v1/team/inbox-sweep", { force: true }));
assert(ai === 2, "Overloaded twice: gives up after one retry (" + ai + " calls)");
assert(!drafts().length && !seen().cv1 && !sent.length, "...the message is kept, nothing drafted or sent (" + t3 + "ms)");

// 4. Command chat when its own time limit runs out: a plain answer, not a raw error
mode = "caller-timeout";
const ch = await C("/api/v1/operator/chat", { message: "What's in my inbox?" });
const chs = JSON.stringify(ch.j);
assert(/AI is slow right now/.test(chs), "Command chat says the AI is slow right now: " + chs.slice(0, 160));
assert(!/TimeoutError|aborted|HTTP 50|Claude 5/.test(chs), "...with no raw timeout or HTTP error text");

// 5. Command chat when Anthropic hangs with no time limit of its own is still answered (chat uses its own limit;
//    the guard covers everything else). Overloaded twice in chat: same calm answer.
mode = "overloaded"; ai = 0;
const ch2 = await C("/api/v1/operator/chat", { message: "What's in my inbox?" });
assert(/AI is slow right now/.test(JSON.stringify(ch2.j)) && ai === 2, "Overloaded chat: one retry, then 'the AI is slow right now' (" + ai + " calls)");

// 6. The website receptionist when the AI hangs: the visitor still gets an answer quickly
mode = "hang"; ai = 0;
const w = await C("/api/v1/team/site-widget");
const [r6, t6] = await timed(() => client.fetch(new Request("https://academy.test/api/v1/w/" + w.j.key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: "https://academy.test" }, body: JSON.stringify({ session: "sess123456789abc", messages: [{ role: "user", content: "How much is the beginners course?" }] }) }), envC, ctx));
const rj = await r6.json().catch(() => ({}));
assert(t6 < 5000 && rj.reply && !/Anthropic|timeout|Ty\b|Studio/i.test(rj.reply), "A website visitor gets a polite answer in " + t6 + "ms: " + String(rj.reply).slice(0, 120));
assert(ai <= 4, "...without piling up AI calls (" + ai + ")");

// 7. Back to normal: everything works and no extra calls are made
mode = "ok"; ai = 0;
DB.team_actions = []; DB.team_settings = DB.team_settings.filter((r) => r.key !== "inbox_sweep");
await C("/api/v1/team/inbox-sweep", { force: true });
assert(ai === BASE && drafts().length === 1, "AI healthy again: no extra calls and the draft is waiting (" + ai + " calls)");
assert(!sent.length && !tg.some((t) => !/^7:/.test(t)), "Nothing was sent to a customer and no message left the owner's own chat");
console.log("ALL OK");
