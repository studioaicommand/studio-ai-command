// v198: "You've reached your AI limit, buy more". The client sees a buy link; Studio checks the Stripe payment
// itself, then the client's allowance goes up and its AI starts again. Each payment counts once; tampering fails.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] }, "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const tg = [], stripeCalls = []; const SESS = {};
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
let studio, client, envS, envC;
const waits = [];
const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (host === "client.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.startsWith("https://api.stripe.com/v1/")) { const pth = u.slice("https://api.stripe.com/v1".length); stripeCalls.push(pth); if (/^\/checkout\/sessions\/[^/?]+\/line_items/.test(pth)) return Response.json({ data: [{ quantity: 1, price: { unit_amount: 9900 } }] }); const mm = pth.match(/^\/checkout\/sessions\/([^/?]+)$/); if (mm) return SESS[mm[1]] ? Response.json(SESS[mm[1]]) : Response.json({ error: { message: "No such session" } }, { status: 404 }); if (/^\/checkout\/sessions\?/.test(pth)) return Response.json({ data: Object.values(SESS).filter((x) => x.listed) }); return Response.json({}); }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
studio = (await import(W + "?studio")).default;
client = (await import(W + "?client")).default;
const FT = "ab".repeat(24);
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", STRIPE_SECRET_KEY: "sk_test_fake", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: FT, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://client.test" };
const callS = async (path, b) => { const r = await studio.fetch(new Request("https://studioflowandsystems.app" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envS, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const callC = async (path, b) => { const r = await client.fetch(new Request("https://client.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); return { s: r.status, j: await r.json().catch(() => ({})), r }; };
const cron = async (w, env) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now() }, env, ctx); await Promise.all(waits); };
const resetWatch = () => { DBS["sb-studio.test"].team_settings = DBS["sb-studio.test"].team_settings.filter((r) => r.key !== "fleet_fair_use_alerts"); };
const topups = async () => { const j = (await callC("/api/v1/team/ai-allowance")).j; return j.topup_usd || 0; };
await callC("/api/v1/team/instance", { business_name: "Zen Academy", owner_name: "Tom Cronin", template: "fitness_wellness", apply_template: true, modules: {} });
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://client.test", t: FT, b: "Zen Academy" })).toString("base64url");
let x = await callS("/api/v1/team/fleet/add", { code });
assert(x.j.ok, "Studio connects the client's Command");
const itemId = (await callS("/api/v1/team/fleet")).j.items[0].id;
// The client runs out of AI
const CDB = DBS["sb-client.test"];
CDB.team_usage = [{ id: "u1", created_at: new Date().toISOString(), cost_aud: 170 }];
await cron(client, envC);
let a = (await callC("/api/v1/team/ai-allowance")).j;
assert(a.ok && a.stopped === true, "The client's AI has stopped at the monthly limit");
// Ty sets the buy link once; every client gets its own
x = await callS("/api/v1/team/topup-config", { url: "https://buy.stripe.com/test_abc123", link_id: "plink_1Abc", usd_per_pack: 50 });
assert(x.j.ok && x.j.pushed === 1, "Ty sets the Stripe link once and it goes to every client");
a = (await callC("/api/v1/team/ai-allowance")).j;
assert(a.buy_url === "https://buy.stripe.com/test_abc123?client_reference_id=" + itemId && a.pack_usd === 50, "The client sees an 'Add US$50 more AI' link that identifies their Command");
// The owner can't give themselves allowance
x = await callC("/api/v1/team/fleet-topup", { usd: 500, session: "cs_test_fake1234567" });
assert(x.s === 404, "A client can't add allowance to their own Command");
// Unpaid or tampered checkouts are refused
SESS.cs_test_unpaid99 = { id: "cs_test_unpaid99", currency: "aud", amount_total: 9900, payment_status: "unpaid", payment_link: "plink_1Abc", client_reference_id: itemId };
let r = await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_unpaid99"), envS, ctx); await Promise.all(waits);
assert((await topups()) === 0, "An unpaid checkout adds nothing");
SESS.cs_test_other999 = { id: "cs_test_other999", currency: "aud", amount_total: 9900, payment_status: "paid", payment_link: "plink_SomethingElse", client_reference_id: itemId };
r = await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_other999"), envS, ctx); await Promise.all(waits);
assert((await topups()) === 0, "A payment for something else adds nothing");
// A real payment
SESS.cs_test_paid0001 = { id: "cs_test_paid0001", currency: "aud", amount_total: 9900, payment_status: "paid", payment_link: "plink_1Abc", client_reference_id: itemId };
tg.length = 0;
r = await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_paid0001"), envS, ctx); await Promise.all(waits);
assert(r.status === 302 && /^https:\/\/client\.test\/command-next\?topup=ok/.test(r.headers.get("location") || ""), "After paying, the owner lands back in their Command");
assert((await topups()) === 50, "Stripe confirmed the payment, so US$50 of AI is added");
a = (await callC("/api/v1/team/ai-allowance")).j;
assert(a.stopped === false && a.topup_usd === 50, "The client's AI is working again straight away");
assert(tg.some((t) => /^7:/.test(t) && /Extra AI added/.test(t)) && tg.some((t) => /^9:/.test(t) && /bought extra AI/.test(t)), "The owner and Ty are both told");
r = await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_paid0001"), envS, ctx); await Promise.all(waits);
assert((await topups()) === 50, "Opening the link again never adds it twice");
// A payment whose redirect never happened is picked up by Studio's hourly check
SESS.cs_test_missed01 = { id: "cs_test_missed01", currency: "aud", amount_total: 9900, payment_status: "paid", payment_link: "plink_1Abc", client_reference_id: itemId, listed: true };
await cron(studio, envS);
assert((await topups()) === 100, "Studio's hourly check credits a payment whose redirect was missed");
// v212 an underpaid checkout through the right link adds nothing, and Ty is told
SESS.cs_test_under001 = { id: "cs_test_under001", currency: "aud", amount_total: 100, payment_status: "paid", payment_link: "plink_1Abc", client_reference_id: itemId };
r = await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_under001"), envS, ctx); await Promise.all(waits);
assert((await topups()) === 100 && tg.some((t) => /didn't add up/.test(t)), "An underpaid checkout adds nothing and Ty is told");
SESS.cs_test_usd00001 = { id: "cs_test_usd00001", currency: "usd", amount_total: 9900, payment_status: "paid", payment_link: "plink_1Abc", client_reference_id: itemId };
r = await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_usd00001"), envS, ctx); await Promise.all(waits);
assert((await topups()) === 100, "A payment in another currency adds nothing");
SESS.cs_test_nolink01 = { id: "cs_test_nolink01", currency: "aud", amount_total: 9900, payment_status: "paid", client_reference_id: itemId };
r = await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_nolink01"), envS, ctx); await Promise.all(waits);
assert((await topups()) === 100, "A payment made outside the extra-AI link adds nothing");
console.log("v198 AI top-up: all passed");
