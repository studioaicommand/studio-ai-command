// v222 (SHOULD 5e): the login-code sends to Telegram and SMS (GoHighLevel) have a time limit.
// A hung GoHighLevel no longer leaves the sign-in spinning: the code falls back to Telegram in time.
// A hung Telegram gives the clear "couldn't send your code" answer instead of hanging. No code is sent twice.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 42 } }, { key: "security", value: { channel: "sms", sms_phone: "0400000000", hours: 24 } }], team_actions: [], agent_clients: [] };
let hangGhl = false, hangTg = false;
const tg = [], ghl = [];
const hang = (init) => new Promise((_, rej) => { const s = init && init.signal; if (s) s.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }))); });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = init.method || "GET"; const body = init.body ? JSON.parse(init.body) : undefined;
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") { const k = (qs.match(/key=eq\.([a-z_]+)/) || [])[1]; return Response.json(k ? t.filter((r) => r.key === k) : t); }
    if (m === "POST") { const rows = [].concat(body); if (path === "team_settings") for (const r of rows) { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(...rows); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.telegram.org")) { if (!init.signal) throw new Error("Telegram call without a time limit"); if (hangTg) return hang(init); tg.push(body.text); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("leadconnectorhq.com")) { if (!init.signal) throw new Error("GHL call without a time limit"); ghl.push({ u, body }); if (hangGhl) return hang(init); if (u.includes("/contacts/upsert")) return Response.json({ contact: { id: "ty1" } }); return Response.json({ ok: true }); }
  return Response.json({}); };
const keepAlive = setInterval(() => {}, 1000); // Node unrefs AbortSignal.timeout timers; a Worker doesn't
const w = (await import(W)).default;
const env = { STUDIO_TEST_KEY: "fake-test-key", SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc", TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TIMEOUT_MS: "300", TELEGRAM_TIMEOUT_MS: "300" };
const start = async () => { const t0 = Date.now(); const r = await w.fetch(new Request("https://x.app/api/v1/auth/start", { method: "POST", headers: { Authorization: "Bearer fake-test-key", "Content-Type": "application/json" }, body: "{}" }), env, { waitUntil() {} }); return { ms: Date.now() - t0, status: r.status, d: await r.json() }; };

// 1. Normal: SMS goes through GoHighLevel, with a time limit on both calls.
let r = await start();
assert(r.d.ok && r.d.sent_to.includes("phone (SMS)") && ghl.length === 2 && tg.length === 0, "Normal day: the code goes by SMS through GoHighLevel");

// 2. GoHighLevel hangs: the sign-in answers within the limit and the code arrives on Telegram instead.
hangGhl = true; ghl.length = 0;
r = await start();
assert(r.ms < 3000, "A hung GoHighLevel doesn't hang the sign-in (" + r.ms + "ms)");
assert(r.d.ok && r.d.sent_to[0] === "Telegram (SMS didn't send)" && /<code>\d{6}<\/code>/.test(tg.at(-1)), "The code falls back to Telegram when the SMS times out");
assert(ghl.length === 1, "The timed-out contact lookup isn't retried, so no second SMS can go");

// 3. GoHighLevel and Telegram both hang: a clear answer, not an endless spinner.
hangTg = true; const before = tg.length;
r = await start();
assert(r.ms < 3000 && r.status === 503 && /Couldn't send your login code/.test(r.d.error), "Both hung: a clear 'couldn't send your code' answer in time (" + r.ms + "ms)");
assert(tg.length === before, "Nothing reported as sent when nothing was");

// 4. Telegram-only login with Telegram hung also answers in time.
hangGhl = false; DB.team_settings.find((x) => x.key === "security").value.channel = "telegram";
r = await start();
assert(r.ms < 3000 && r.status === 503, "Telegram-only login with Telegram hung answers in time (" + r.ms + "ms)");

// 5. Telegram working again (a stray huge TELEGRAM_TIMEOUT_MS is capped at 10s and changes nothing else).
hangTg = false; env.TELEGRAM_TIMEOUT_MS = "999999";
r = await start();
assert(r.d.ok && r.d.sent_to[0] === "Telegram", "Telegram back: codes flow again");
clearInterval(keepAlive);
console.log("academy-login-timeout-v222 OK");
