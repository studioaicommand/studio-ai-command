// v199 Test Academy: the AI provider runs out of credit (Anthropic answers "credit balance is too low").
// The client owner is told once, calmly (never sent to console.anthropic.com, nothing about Ty), the customer's
// message is kept and drafted once credit is back, the website receptionist stays polite, and Studio's hourly
// client check tells Ty to top up. Studio's own Command keeps its Anthropic wording.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const sent = [], tg = []; let seq = 0, ai = 0, credit = true;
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
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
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

// 1. A customer emails while the AI account is out of credit
tg.length = 0; ai = 0;
const sw1 = await C("/api/v1/team/inbox-sweep", { force: true });
assert(ai > 0, "The inbox tried to draft a reply (" + ai + " AI calls)");
assert(!drafts().length && !sent.length, "No draft and nothing sent while the AI is out of credit");
const o1 = owner().join("\n");
assert(owner().length === 1 && /paused for a moment/.test(o1) && /nothing is lost/.test(o1), "The owner is told once, calmly: " + o1.slice(0, 160));
assert(!/console\.anthropic|Anthropic|Ty\b|demos|Studio AI/.test(o1), "...never sent to the Anthropic console, no Ty or Studio features in it");
assert(!ty().length, "Nothing from a client copy goes to Ty's chat");
const seen = (DB.team_settings.find((r) => r.key === "inbox_sweep") || {}).value?.seen || {};
assert(!seen.cv1, "The customer's message is kept for later (not marked as handled)");
assert(/^AI paused/.test(String(sw1.j.results?.[0]?.result?.error || "")), "The sweep says why it stopped (" + JSON.stringify(sw1.j.results?.[0]?.result || {}).slice(0, 120) + ")");

// 2. Next sweep, still out of credit: retried, but the owner isn't told again
await C("/api/v1/team/inbox-sweep", { force: true });
assert(owner().length === 1, "Still out of credit: the owner isn't told again every sweep");
assert(!drafts().length, "...and still no half-written draft");

// 3. The website receptionist while out of credit
const w = await C("/api/v1/team/site-widget");
const r = await client.fetch(new Request("https://academy.test/api/v1/w/" + w.j.key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: "https://academy.test" }, body: JSON.stringify({ session: "sess123456789abc", messages: [{ role: "user", content: "How much is the beginners course?" }] }) }), envC, ctx);
const rj = await r.json();
assert(r.status === 200 && rj.reply && !/Anthropic|credit|Ty\b|Studio/i.test(rj.reply), "A website visitor gets a polite answer with no Studio or provider talk: " + rj.reply);

// 4. Command chat on the client copy explains it in the same calm words
const ch = await C("/api/v1/team/command", { message: "What's in my inbox?" });
assert(!/console\.anthropic/.test(JSON.stringify(ch.j)), "Command chat on a client copy never sends the owner to the Anthropic console");

// 5. Studio's hourly client check tells Ty
tg.length = 0;
waits.length = 0; await studio.scheduled({ scheduledTime: Date.now() }, envS, ctx); await Promise.all(waits);
const t1 = ty().join("\n");
assert(/Test Academy needs a fix/.test(t1) && /Anthropic/.test(t1) && /Billing|Limits/.test(t1), "Ty is told on Studio's chat to top up the Anthropic account: " + (t1.match(/Their AI has stopped[^\n]*/) || [""])[0].slice(0, 140));
const st = await S("/api/v1/team/fleet");
assert(!JSON.stringify(st.j).includes("Beginners course"), "Studio's client list shows health only, never the customer's message");

// 6. Credit topped up: the kept message is drafted on the next sweep
credit = false; ai = 0;
await C("/api/v1/team/inbox-sweep", { force: true });
assert(ai > 0 && drafts().length === 1, "Credit back: the customer's message is drafted for approval (" + drafts().length + " drafts)");
assert(!sent.length, "...and still waits for the owner's OK (nothing sent)");
await C("/api/v1/team/inbox-sweep", { force: true });
assert(drafts().length === 1, "...exactly once (no duplicate draft on the next sweep)");

// 7. Studio's own Command keeps its wording for Ty (his own Anthropic account)
credit = true; tg.length = 0;
const DBs = DBS["sb-studio.test"];
DBs.team_settings = DBs.team_settings.filter((r) => r.key !== "ai_budget_status");
waits.length = 0; await studio.scheduled({ scheduledTime: Date.now() }, envS, ctx); await Promise.all(waits);
const t2 = ty().join("\n");
assert(/Anthropic spend limit/.test(t2) && /console\.anthropic\.com/.test(t2), "On Studio's own Command, Ty still gets the Anthropic console steps");
console.log("academy AI out of credit: all passed");
