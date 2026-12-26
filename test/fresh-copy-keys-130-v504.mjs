// v504 (SHOULD 130) A client's Command that starts up while its database isn't answering, as a job is marked done. The client
// pasted its GoHighLevel and Telegram keys into Get set up, so they're in that database: the fresh copy answered GoHighLevel
// "received", took it as "not connected" and dropped the job, and nobody was told. Now the sealed keys are also kept in
// Cloudflare's cache; with no copy there they're asked for again within the webhook's time, and when they still can't be read
// GoHighLevel gets an error (its workflow shows the step failed) and the job is noted, or the owner told, if either can be done.
// Runs at the normal limits with real waits, every Command side by side. Everything mocked in memory. Fails on v503.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), clock = () => performance.now();
// Cloudflare's cache: one for everyone on the same web zone, as it is live
const CACHE = new Map(), ck = (r) => String(r.url || r);
globalThis.caches = { default: { async match(r) { const h = CACHE.get(ck(r)); return h ? new Response(h.text, { headers: h.headers }) : undefined; }, async put(r, x) { CACHE.set(ck(r), { text: await x.text(), headers: Object.fromEntries(x.headers) }); }, async delete(r) { return CACHE.delete(ck(r)); } } };

// Each with its own database, GoHighLevel location, Telegram chat and running copy; "studx" is Studio's own Command
const TOK = { ghl: (id) => "pit-" + id.repeat(8), tg: (id) => "12345678" + id.length + ":" + id.repeat(12).slice(0, 35) };
const C = {};
for (const [n, id] of ["copy", "hung", "back", "slow", "gone", "held", "tele", "save", "none", "mess", "odd", "secr", "studx"].entries()) C[id] = {
  id, chat: 71 + n, db: { team_settings: [{ key: "telegram", value: { chat_id: 71 + n } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "command", review_first: "on", review_link: "https://g.page/r/" + id + "-review" } }], team_actions: [] },
  down: () => false, hang: () => false, calls: [], ghl: 0, pings: [], notes: new Map(), sent: [], jobs: [] };
let seq = 0, ids = 100;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/s); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  if (m[1] === "lte") return val != null && String(val) <= m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const url = new URL(u), c = C[(url.hostname.match(/^sb-([a-z]+)\.test$/) || [])[1]];
  if (c) { const db = c.db, ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})), [path, qs = ""] = u.split("/rest/v1/")[1].split("?"), t = db[path] || (db[path] = []), qq = decodeURIComponent(qs);
    const call = { path, m, qs: qq, at: clock(), hung: !!c.hang() }, down = c.down(m, qs); c.calls.push(call);
    // takes the call and never answers: it ends only when Command gives up on it
    if (call.hung) return new Promise((_, no) => { const end = () => { call.waited = clock() - call.at; no(init.signal.reason || new DOMException("aborted", "AbortError")); }; if (init.signal) { if (init.signal.aborted) end(); else init.signal.addEventListener("abort", end); } });
    if (down) return new Response('{"message":"upstream unavailable"}', { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })), out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null, i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (url.hostname === "services.leadconnectorhq.com") {
    const auth = String(init.headers?.Authorization || ""), g = Object.values(C).find((x) => auth === "Bearer " + TOK.ghl(x.id)), p = url.pathname; let mm;
    if (!g) return new Response('{"message":"Invalid token"}', { status: 401 });
    g.ghl++;
    if (p === "/contacts/" || p === "/conversations/search") return Response.json({ contacts: [], conversations: [] });
    if (p === "/conversations/messages" && m === "POST") { g.sent.push(body); return Response.json({ messageId: "out" + g.sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return Response.json({ contact: { id: mm[1], firstName: "Cust" + mm[1].slice(2), lastName: "Lane", phone: "+6140000010" + mm[1].slice(2), email: mm[1] + "@cust.test", tags: [] } });
    return Response.json({}); }
  if (url.hostname === "api.telegram.org") {
    const g = Object.values(C).find((x) => u.includes("/bot" + TOK.tg(x.id) + "/")), how = u.split("/").pop();
    if (!g) return new Response('{"ok":false,"description":"Unauthorized"}', { status: 401 });
    if (how === "sendMessage") { const id = ++ids; g.notes.set(id, body.text); g.pings.push({ at: clock(), chat: body.chat_id, text: body.text }); return Response.json({ ok: true, result: { message_id: id } }); }
    if (how === "editMessageText") { g.notes.set(body.message_id, body.text); }
    return Response.json({ ok: true, result: how === "getMe" ? { username: g.id + "_bot" } : { message_id: body?.message_id || 1 } }); }
  if (url.hostname === "api.anthropic.com") return Response.json({ content: [{ type: "text", text: "Thanks so much. Would you leave us a quick review?" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };

const PASTED = ["copy", "hung", "back", "slow", "gone", "held", "tele", "save", "mess", "odd"];
for (const c of Object.values(C)) {
  const studio = c.id === "studx", keys = c.keys = { GHL_TOKEN: TOK.ghl(c.id), GHL_LOCATION_ID: "loc" + c.id + "0001", TELEGRAM_BOT_TOKEN: TOK.tg(c.id) };
  // No SUPABASE_TIMEOUT_MS: the normal 15 seconds. "secr" and Studio have their keys in Cloudflare, "tele" its Telegram one; "none" never connected anything.
  c.env = { COMMAND_2FA: "off", SEAL_KEY: c.id.repeat(16), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", BRAIN_QA: "off", PHONE_NO_RETRY: "1", ALERT_CHAT_ID: String(c.chat), STUDIO_TEST_KEY: c.id + "-key", SUPABASE_URL: "https://sb-" + c.id + ".test", PUBLIC_ORIGIN: studio ? "https://studioflowandsystems.app" : "https://" + c.id + ".test",
    ...(studio ? {} : { FLEET_TOKEN: "ab".repeat(24) }), ...(studio || c.id === "secr" ? keys : c.id === "tele" ? { TELEGRAM_BOT_TOKEN: keys.TELEGRAM_BOT_TOKEN } : {}) };
  c.w = (await import((studio ? W : WC) + "?" + c.id)).default;
}
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const team = async (c, p, b) => { const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + c.env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), c.env, ctx); await Promise.all(waits.splice(0)); return r.status; };
const pasted = [];
for (const c of Object.values(C)) if (c.id !== "studx") {
  await team(c, "/instance", { business_name: c.id + " Pottery", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes in Sydney.", modules: {} }); await setPlan(c.w, c.env, c.env.PUBLIC_ORIGIN, "growth");
  if (!PASTED.includes(c.id)) continue;
  pasted.push(await team(c, "/setup-guide/key", { kind: "ghl", token: c.keys.GHL_TOKEN, location_id: c.keys.GHL_LOCATION_ID }));
  if (c.id !== "tele") pasted.push(await team(c, "/setup-guide/key", { kind: "telegram", token: c.keys.TELEGRAM_BOT_TOKEN }));
  c.db.team_settings.find((x) => x.key === "telegram").value = { chat_id: c.chat };
  await team(c, "/memory"); // the next thing anyone opens
}
assert(pasted.length === 19 && pasted.every((s) => s === 200) && !C.copy.env.GHL_TOKEN, "ten clients paste their keys into Get set up, saved in their own databases");

// The copies in Cloudflare's cache: sealed, one a client, and only the first two clients still have theirs
const all1 = [...CACHE].filter(([k]) => /keys/.test(k)), plain = [...CACHE.values()].map((x) => x.text).join("\n");
assert(all1.length === 10 && all1.every(([, x]) => /sealed:v1:/.test(x.text)) && !Object.values(C).some((c) => plain.includes(c.keys.GHL_TOKEN) || plain.includes(c.keys.TELEGRAM_BOT_TOKEN) || plain.includes(c.keys.GHL_LOCATION_ID)), "each has one sealed copy in Cloudflare's cache, with no key readable in it (" + all1.length + ")");
const oddAt = all1.find(([k]) => k.includes("sb-odd"))?.[0];
for (const [k] of all1) if (!/sb-(copy|hung)\b/.test(k)) CACHE.delete(k);
if (oddAt) CACHE.set(oddAt, { ...CACHE.get(all1.find(([k]) => k.includes("sb-copy"))[0]) }); // another client's copy where this one's should be

// Two minutes later, and every Command is a copy that has just started: it remembers nothing
{ const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + 12e4])); } static now() { return D0.now() + 12e4; } }; }
globalThis.__SF_CLIENT_KEYS = null;
for (const c of Object.values(C)) { c.w = (await import((c.id === "studx" ? W : WC) + "?fresh-" + c.id)).default; c.calls.length = c.pings.length = c.sent.length = c.ghl = 0; c.notes.clear(); }
const keyOf = (c) => crypto.createHash("sha256").update("inbox:" + c.env.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
const hook = (c, key, body, own) => c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + key, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), c.env, { waitUntil(p) { own.push(p); }, passThroughOnException() {} });
// A job marked done, with when it came in, when it was answered and when its last bit of work ended
const job = async (c, cid, what = { event: "review" }) => { const j = { cid, at: clock() }, own = []; c.jobs.push(j);
  const r = await hook(c, keyOf(c), { ...what, contact_id: cid }, own);
  j.status = r.status; j.answered = clock(); for (let i = 0; i < 20 && own.length; i++) await Promise.all(own.splice(0)); j.done = clock(); };
const secs = (ms) => (ms / 1000).toFixed(1) + "s";
const T0 = clock(), until = (ms) => () => clock() - T0 < ms;
C.copy.down = C.gone.down = C.tele.down = C.mess.down = C.odd.down = C.secr.down = C.studx.down = () => true; C.hung.hang = C.held.hang = () => true;
C.back.down = until(3e3); C.slow.down = until(8500); // back after 3 seconds; after 8 and a half
C.save.down = (m, qs) => m === "GET" && /client_keys/.test(qs); // everything answers but the read of the keys
let wrong = null;
const all = (async () => { const ps = Object.values(C).map((c) => (c.id === "mess" ? job(c, "ct1", { type: "SMS", message: { body: "Do you have Saturday classes?", type: "SMS" } }) : job(c, "ct1")));
  ps.push((async () => { const t = clock(), r = await hook(C.gone, "0".repeat(28), { event: "review", contact_id: "ct1" }, []); wrong = { status: r.status, ms: clock() - t }; })());
  await Promise.all(ps); })();
await Promise.race([all, sleep(36e3)]);

const NOTE = /couldn't be made/, has = (t, cid) => new RegExp("detail/" + cid + "\\b").test(t || "");
const within = (c, s) => c.jobs.every((j) => j.done && j.done - j.answered < s * 1000), took = (c) => c.jobs.map((j) => (j.done ? "answered " + j.status + " in " + secs(j.answered - j.at) + ", over in " + secs(j.done - j.at) : "not finished")).join(", ");
const told = (c) => c.pings.filter((p) => NOTE.test(p.text)), flat = (t) => String(t || "never").replace(/https?:\S+/g, "").replace(/\s+/g, " ").slice(0, 130), st = (c) => c.jobs[0].status, later = (c) => c.db.team_settings.filter((x) => x.key.startsWith("review_later:")).length;

// 1. The copy in the cache: the keys are known, so the owner hears, whether the database refuses or hangs
for (const [c, how] of [[C.copy, "refuses every call"], [C.hung, "never answers"]]) {
  const b = told(c);
  assert(b.length === 1 && String(b[0].chat) === String(c.chat) && has(b[0].text, "ct1") && /Cust1 Lane/.test(b[0].text) && b[0].at - T0 < 25e3, "a fresh copy, the database " + how + ": the owner is told in time, in their own chat, with the customer's name and link (" + flat(b[0]?.text) + ")");
  assert(st(c) === 200 && c.jobs[0].answered - c.jobs[0].at < 11e3 && within(c, 28) && !c.sent.length, "...GoHighLevel is answered as usual, and nobody is messaged (" + took(c) + ")");
}
// 2. No copy in the cache: asked for again
assert(C.back.sent.length === 1 && C.back.sent[0].contactId === "ct1" && st(C.back) === 200 && !told(C.back).length, "no copy, and the database is back after 3 seconds: the customer is asked, once, as usual (" + C.back.sent.length + ", " + took(C.back) + ")");
assert(C.slow.sent.length === 1 && st(C.slow) === 503 && within(C.slow, 28), "...back after 8 and a half: GoHighLevel had its error by then, and the customer is still asked, once (" + C.slow.sent.length + ", " + took(C.slow) + ")");
// 3. No copy and no database: GoHighLevel's workflow shows it
assert(st(C.gone) === 503 && C.gone.jobs[0].answered - C.gone.jobs[0].at < 11e3 && within(C.gone, 28) && !C.gone.sent.length, "no copy and the database stays down: GoHighLevel gets an error, not \"received\", within 11 seconds (" + took(C.gone) + ")");
assert(st(C.held) === 503 && C.held.jobs[0].answered - C.held.jobs[0].at < 11e3 && within(C.held, 28) && !C.held.sent.length, "...the same when it takes calls and never answers (" + took(C.held) + ")");
{ const b = told(C.tele); assert(b.length === 1 && String(b[0].chat) === String(C.tele.chat) && /A customer/.test(b[0].text) && b[0].at - T0 < 28e3 && st(C.tele) === 503, "...with its Telegram key in Cloudflare the owner is told as well, without the name (" + flat(b[0]?.text) + ", " + took(C.tele) + ")"); }
assert(later(C.save) === 1 && st(C.save) === 503 && !C.save.sent.length && !told(C.save).length, "...and when only the keys can't be read the job is noted for the hourly run (" + later(C.save) + ", " + took(C.save) + ")");
assert(st(C.mess) === 503 && !C.mess.sent.length && within(C.mess, 28), "a customer's own message gets the error too, and no answer goes (" + took(C.mess) + ")");
// 4. Another client's copy can't be opened or used
assert(st(C.odd) === 503 && !C.odd.sent.length && !told(C.odd).length && told(C.copy).length === 1 && !has(C.copy.pings.map((p) => p.text).join(" "), "ct9"), "a copy sealed by another client's Command is never used (" + took(C.odd) + ")");
// 5. Nobody else is touched
assert(st(C.none) === 200 && C.none.jobs[0].done - C.none.jobs[0].at < 4e3 && !C.none.ghl && !C.none.sent.length, "a client that never connected GoHighLevel is answered straight away, as before (" + took(C.none) + ")");
{ const c = C.secr; assert(st(c) === 200 && told(c).length === 1 && has(told(c)[0].text, "ct1") && c.jobs[0].answered - c.jobs[0].at < 6e3, "a client with its keys in Cloudflare never waits for them: told as before (" + took(c) + ")"); }
assert(st(C.studx) === 200 && C.studx.ghl > 0 && C.studx.jobs[0].done - C.studx.jobs[0].at < 6e3 && !C.studx.calls.some((x) => /client_keys/.test(x.qs)) && ![...CACHE.keys()].some((k) => /keys/.test(k) && k.includes("studx")), "Studio's own Command goes straight on, and never looks for pasted keys (" + took(C.studx) + ")");
assert(wrong && wrong.status === 404 && wrong.ms < 6e3, "a webhook with the wrong address is turned away without the wait (" + (wrong && wrong.status + ", " + secs(wrong.ms)) + ")");

// 6. The hourly run asks the one that was noted, once the keys can be read
C.save.down = () => false; globalThis.__SF_CLIENT_KEYS = null;
for (let i = 0; i < 2; i++) { await C.save.w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, C.save.env, ctx); await Promise.all(waits.splice(0)); }
assert(C.save.sent.filter((x) => x.contactId === "ct1").length === 1 && !later(C.save), "the hourly run then asks the one that was noted, once (" + C.save.sent.length + ")");
// 7. Keys taken away in the database are gone from the cache at the next look
C.copy.down = () => false; globalThis.__SF_CLIENT_KEYS = null; C.copy.db.team_settings = C.copy.db.team_settings.filter((x) => x.key !== "client_keys"); await team(C.copy, "/memory");
assert(![...CACHE.keys()].some((k) => /keys/.test(k) && k.includes("sb-copy")), "keys taken out of the database are taken out of the cache too");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) console.log(errs.slice(-12).join("\n"));
process.exit(bad ? 1 : 0);
