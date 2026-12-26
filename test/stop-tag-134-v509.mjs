// v509 (SHOULD 134) GoHighLevel tells Command once when someone unsubscribes, marks an email as spam or their email bounces.
// Command saved its email numbers first, so with the database down the "stop sending" tag never went on; a read that failed
// counted as "no numbers yet", and the save after it wiped 60 days of them; and a tag GoHighLevel didn't take was dropped and
// reported as done, a customer's own "stop" included. Now the tag goes first, a tag that isn't taken is noted and the hourly
// run puts it on before anything sends, and the owner is told when neither can be done.
// Client Commands and Studio's own, side by side, at the normal time limits. Everything mocked in memory. Fails on v508.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), clock = () => performance.now(), secs = (ms) => (ms / 1000).toFixed(1) + "s";
globalThis.caches = undefined;

const TOK = { ghl: (id) => "pit-" + id.repeat(8), tg: (id) => "12345678" + id.length + ":" + id.repeat(12).slice(0, 35) };
const OLD = () => ({ days: { "2026-11-05": { opened: 41, opened_total: 60, bounced: 2, bounced_total: 2 } }, recent: [{ at: "2026-11-05T01:00:00Z", event: "bounced", contact_id: "old1", email: "old@cust.test" }], seen: { "2026-11-05|bounced|old1": 1 }, updated_at: "2026-11-05T01:00:00Z" });
const C = {};
for (const [i, id] of ["down", "read", "save", "hang", "tagx", "once", "slow", "both", "bhung", "gone", "days", "word", "wordx", "fine", "keys", "studd", "studt"].entries()) C[id] = {
  id, chat: 71 + i, studio: id.startsWith("stud"), db: { team_settings: [{ key: "telegram", value: { chat_id: 71 + i } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }, { key: "email_stats", value: OLD() }], team_actions: [] },
  dbDown: () => false, dbHang: () => false, ghl: () => 0, tags: {}, order: [], pings: [], jobs: [], inbound: "hi" };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/s); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  if (m[1] === "lte") return val != null && String(val) <= m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const never = (init) => new Promise((_, no) => { const end = () => no(init.signal.reason || new DOMException("aborted", "AbortError")); if (init.signal) { if (init.signal.aborted) end(); else init.signal.addEventListener("abort", end); } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const url = new URL(u), c = C[(url.hostname.match(/^sb-([a-z]+)\.test$/) || [])[1]];
  if (c) { const db = c.db, ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})), [path, qs = ""] = u.split("/rest/v1/")[1].split("?"), t = db[path] || (db[path] = []), qq = decodeURIComponent(qs);
    if (c.dbHang()) return never(init);
    if (c.dbDown(m, path, qq, body)) return new Response('{"message":"upstream unavailable"}', { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })), out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null, i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (url.hostname === "services.leadconnectorhq.com") {
    const auth = String(init.headers?.Authorization || ""), g = Object.values(C).find((x) => auth === "Bearer " + TOK.ghl(x.id)), p = url.pathname; let mm;
    if (!g) return new Response('{"message":"Invalid token"}', { status: 401 });
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST") { const how = g.ghl(mm[1]); g.order.push("tag " + mm[1]);
      if (how === "hang") return never(init);
      if (how) return new Response(JSON.stringify({ message: how === 404 ? "Contact not found" : "upstream unavailable" }), { status: how });
      (g.tags[mm[1]] ||= []).push(...body.tags); g.at ??= clock(); return Response.json({ tags: body.tags }); }
    if (p === "/conversations/search") { g.order.push("inbox"); return Response.json({ conversations: g.id.startsWith("word") ? [{ id: "conv1", contactId: "ct1" }] : [] }); }
    if (p === "/conversations/conv1/messages") return Response.json({ messages: { messages: [{ id: "in1", direction: "inbound", messageType: "TYPE_SMS", body: g.inbound, dateAdded: new Date().toISOString() }] } });
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return Response.json({ contact: { id: mm[1], firstName: "Cust" + mm[1].slice(2), lastName: "Lane", phone: "+6140000010" + mm[1].slice(2), email: mm[1] + "@cust.test", tags: g.tags[mm[1]] || [] } });
    return Response.json({}); }
  if (url.hostname === "api.telegram.org") {
    const g = Object.values(C).find((x) => u.includes("/bot" + TOK.tg(x.id) + "/")), how = u.split("/").pop();
    if (!g) return new Response('{"ok":false,"description":"Unauthorized"}', { status: 401 });
    if (how === "sendMessage") g.pings.push({ at: clock(), chat: body.chat_id, text: body.text });
    return Response.json({ ok: true, result: how === "getMe" ? { username: g.id + "_bot" } : { message_id: 100 + g.pings.length } }); }
  if (url.hostname === "api.anthropic.com") return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };

for (const c of Object.values(C)) {
  const keys = { GHL_TOKEN: TOK.ghl(c.id), GHL_LOCATION_ID: "loc" + c.id + "0001", TELEGRAM_BOT_TOKEN: TOK.tg(c.id) };
  c.env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", BRAIN_QA: "off", PHONE_NO_RETRY: "1", ALERT_CHAT_ID: String(c.chat), STUDIO_TEST_KEY: c.id + "-key", SUPABASE_URL: "https://sb-" + c.id + ".test", PUBLIC_ORIGIN: c.studio ? "https://studioflowandsystems.app" : "https://" + c.id + ".test",
    ...(c.studio ? {} : { FLEET_TOKEN: "ab".repeat(24) }), ...(c.id === "keys" ? {} : keys) }; // "keys" pasted its keys into Get set up
  c.w = (await import((c.studio ? W : WC) + "?" + c.id)).default;
}
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); };
const team = async (c, p, b) => { const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + c.env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), c.env, ctx); await drain(); return r.status; };
for (const c of Object.values(C)) if (!c.studio) { globalThis.__SF_CLIENT_KEYS = null;
  await team(c, "/instance", { business_name: c.id + " Pottery", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes in Sydney.", modules: {} }); await setPlan(c.w, c.env, c.env.PUBLIC_ORIGIN, "growth");
  if (c.id === "keys") { await team(c, "/setup-guide/key", { kind: "ghl", token: TOK.ghl("keys"), location_id: "lockeys0001" }); await team(c, "/setup-guide/key", { kind: "telegram", token: TOK.tg("keys") }); c.db.team_settings.find((x) => x.key === "telegram").value = { chat_id: c.chat }; c.w = (await import(WC + "?fresh-keys")).default; } }
let shift = 12e4; { const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } }; }
globalThis.__SF_CLIENT_KEYS = null;
for (const c of Object.values(C)) { c.pings.length = c.order.length = 0; c.tags = {}; delete c.at; }

const keyOf = (c) => crypto.createHash("sha256").update("inbox:" + c.env.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
const hook = async (c, cid, what) => { const j = { cid, at: clock() }, own = []; c.jobs.push(j);
  const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(c), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contact_id: cid, full_name: "Cust" + cid.slice(2) + " Lane", email: cid + "@cust.test", ...what }) }), c.env, { waitUntil(p) { own.push(p); }, passThroughOnException() {} });
  j.status = r.status; for (let i = 0; i < 20 && own.length; i++) await Promise.all(own.splice(0)); j.done = clock(); };
const ev = (c, cid, e) => hook(c, cid, { customData: { contact_id: cid, event: "email_" + e } });
const has = (c, cid, ...t) => t.every((x) => (c.tags[cid] || []).includes(x)), notes = (c) => c.db.team_settings.filter((r) => r.key.startsWith("stop_tag:"));
const stats = (c) => c.db.team_settings.find((r) => r.key === "email_stats").value, kept = (c) => { const s = stats(c); return s.days["2026-11-05"]?.opened === 41 && s.recent.some((x) => x.contact_id === "old1"); };
const today = (c) => { const s = stats(c), d = Object.keys(s.days).sort().at(-1); return d === "2026-11-05" ? {} : s.days[d]; }, took = (c) => c.jobs.map((j) => (j.done ? secs(j.done - j.at) : "not finished")).join(", ");
const within = (c, s) => c.jobs.every((j) => j.done && j.done - j.at < s * 1000), STOP = /Do not disturb/, told = (c) => c.pings.filter((p) => STOP.test(p.text)), flat = (t) => String(t || "never").replace(/https?:\S+/g, "(link)").replace(/\s+/g, " ").slice(0, 240);
const log = (c) => (c.db.team_settings.find((r) => r.key === "inbox_log")?.value || [])[0]?.result || {};

C.down.dbDown = C.studd.dbDown = C.both.dbDown = () => true; C.hang.dbHang = C.bhung.dbHang = () => true;
C.read.dbDown = (m, path, qs) => m === "GET" && /key=eq\.email_stats/.test(qs); // only the read of the numbers fails
C.save.dbDown = (m, path, qs, body) => m === "POST" && [].concat(body)[0]?.key === "email_stats"; // only their save does
C.tagx.ghl = C.studt.ghl = C.both.ghl = C.days.ghl = C.word.ghl = C.wordx.ghl = () => 500; C.slow.ghl = C.bhung.ghl = () => "hang"; C.gone.ghl = () => 404;
let first = 0; C.once.ghl = () => (first++ ? 0 : 502);
C.word.inbound = C.wordx.inbound = "Please stop texting me"; C.wordx.dbDown = (m, path, qs, body) => m === "POST" && String([].concat(body)[0]?.key).startsWith("stop_tag:");
C.keys.dbDown = (m, path, qs) => m === "GET" && /client_keys/.test(qs); // a copy that has just started and can't read its keys
const all = (async () => { const ps = [];
  for (const id of ["down", "studd"]) ps.push((async () => { await ev(C[id], "ct1", "unsubscribed"); await ev(C[id], "ct2", "complained"); await ev(C[id], "ct3", "bounced"); await ev(C[id], "ct4", "opened"); })());
  ps.push((async () => { await ev(C.read, "ct1", "unsubscribed"); await ev(C.read, "ct4", "opened"); })());
  for (const id of ["save", "hang", "once", "slow", "gone", "days", "keys"]) ps.push(ev(C[id], "ct1", "unsubscribed"));
  for (const id of ["tagx", "studt"]) ps.push((async () => { await ev(C[id], "ct1", "unsubscribed"); await ev(C[id], "ct1", "unsubscribed"); await ev(C[id], "ct3", "bounced"); })());
  ps.push((async () => { await ev(C.both, "ct1", "unsubscribed"); await ev(C.both, "ct2", "complained"); await ev(C.both, "ct3", "bounced"); })(), ev(C.bhung, "ct1", "unsubscribed"));
  ps.push((async () => { for (const [cid, e] of [["ct1", "opened"], ["ct1", "opened"], ["ct2", "clicked"], ["ct1", "unsubscribed"], ["ct3", "bounced"]]) await ev(C.fine, cid, e); })());
  for (const id of ["word", "wordx"]) ps.push(hook(C[id], "ct1", { type: "SMS", message: { body: C[id].inbound, type: "SMS" } }));
  await Promise.all(ps); })();
await Promise.race([all, sleep(45e3)]);

// 1. The database is down: the tags still go on, on a client's Command and on Studio's own
for (const c of [C.down, C.studd]) {
  assert(has(c, "ct1", "outreach-opted-out") && has(c, "ct2", "outreach-opted-out"), (c.studio ? "Studio's own Command" : "a client's Command") + ", database down: whoever unsubscribed or marked it as spam gets the stop tag (" + JSON.stringify(c.tags) + ")");
  assert(has(c, "ct3", "email-bounced", "hold-do-not-send"), "...and whoever's email bounced is put on hold");
  assert(!c.tags.ct4 && !told(c).length && within(c, 25), "...an opened email tags nobody, and the owner isn't bothered (" + took(c) + ")");
}
assert(has(C.hang, "ct1", "outreach-opted-out") && C.hang.at - C.hang.jobs[0].at < 10e3 && within(C.hang, 28), "the database takes calls and never answers: the tag is on as soon as Command gives up on reading the keys (" + (C.hang.at ? secs(C.hang.at - C.hang.jobs[0].at) : "never") + ")");
// 2. Numbers that couldn't be read are never saved over
assert(kept(C.read) && !today(C.read).opened, "only the read of the email numbers fails: the last 60 days are still there (" + JSON.stringify(Object.keys(stats(C.read).days)) + ")");
assert(has(C.read, "ct1", "outreach-opted-out"), "...and the tag went on");
assert(has(C.save, "ct1", "outreach-opted-out") && kept(C.save) && log(C.save).tagged === "outreach-opted-out" && /isn't in the email numbers/.test(log(C.save).error || ""), "only their save fails: the tag is on, and the log says the numbers missed one (" + JSON.stringify(log(C.save)) + ")");
// 3. As before when all is well
{ const d = today(C.fine); assert(kept(C.fine) && d.opened === 1 && d.opened_total === 2 && d.clicked === 1 && d.unsubscribed === 1 && d.bounced === 1 && has(C.fine, "ct1", "outreach-opted-out") && has(C.fine, "ct3", "email-bounced", "hold-do-not-send") && !notes(C.fine).length && !told(C.fine).length, "all well: counted and tagged as before (" + JSON.stringify(d) + ")"); }
// 4. GoHighLevel doesn't take the tag
assert(has(C.once, "ct1", "outreach-opted-out") && C.once.tags.ct1.length === 1 && !notes(C.once).length, "GoHighLevel has one bad moment: the tag goes on at the second try, a second later");
for (const c of [C.tagx, C.studt]) assert(!c.tags.ct1 && notes(c).length === 2 && !JSON.stringify(notes(c)).includes("Lane") && !told(c).length && today(c).unsubscribed === 1, (c.studio ? "Studio's own: " : "") + "GoHighLevel is down: each is noted once, with no name in it, and still counted (" + notes(c).map((r) => r.key).join(" ") + ")");
assert(log(C.tagx).tagged === null && log(C.tagx).tag_later === "email-bounced", "...and the log no longer says a tag went on that didn't (" + JSON.stringify(log(C.tagx)) + ")");
assert(notes(C.slow).length === 1 && within(C.slow, 20), "GoHighLevel takes the call and never answers: noted well before Cloudflare ends the work (" + took(C.slow) + ")");
assert(!notes(C.gone).length && !told(C.gone).length, "a contact that isn't in GoHighLevel any more: nothing to note");
// 5. Neither GoHighLevel nor the database: the owner is told
assert(told(C.both).length === 2 && told(C.both).every((p) => String(p.chat) === String(C.both.chat)) && /unsubscribed from your emails/.test(told(C.both)[0].text) && /Cust1 Lane/.test(told(C.both)[0].text) && /as spam/.test(told(C.both)[1].text) && /Cust2 Lane/.test(told(C.both)[1].text), "GoHighLevel and the database both down: the owner is told who, and what to do, and not about a bounce (" + flat(told(C.both)[0]?.text) + ")");
assert(told(C.bhung).length === 1 && told(C.bhung)[0].at - C.bhung.jobs[0].at < 28e3, "...in time also when both take calls and never answer (" + (told(C.bhung)[0] ? secs(told(C.bhung)[0].at - C.bhung.jobs[0].at) : "never") + ")");
// 6. A customer writes "stop"
assert(notes(C.word).length === 1 && /hold-do-not-send/.test(notes(C.word)[0]?.key) && C.word.pings.some((p) => /asked not to be contacted/.test(p.text) && /keep trying every hour/.test(p.text)) && !C.word.pings.some((p) => /Nothing to do/.test(p.text)), "a customer texts \"stop\" while GoHighLevel is down: noted, and the owner isn't told it's all done (" + flat(C.word.pings[0]?.text) + ")");
assert(C.wordx.pings.some((p) => /couldn't mark them/.test(p.text) && STOP.test(p.text)) && !C.wordx.pings.some((p) => /Nothing to do/.test(p.text)), "...and when it can't be noted either, the owner is asked to do it (" + flat(C.wordx.pings[0]?.text) + ")");
// 7. A copy that couldn't read the client's keys
assert(notes(C.keys).length === 1 && !C.keys.tags.ct1, "a copy that can't read the client's keys notes it too (" + notes(C.keys).length + ", answered " + C.keys.jobs[0].status + ")");

// 8. The hourly run
const hourly = async (c, after = 36e5) => { shift += after; globalThis.__SF_CLIENT_KEYS = null; c.order.length = 0; waits.length = 0; await c.w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, c.env, ctx); await drain(); };
const health = (c) => (c.db.team_settings.find((r) => r.key === "cron_health")?.value?.jobs || {})["Stop sending to them"];
await hourly(C.tagx);
assert(notes(C.tagx).length === 2 && !C.tagx.tags.ct1 && !told(C.tagx).length && JSON.stringify(C.tagx.db.team_settings.find((r) => r.key === "cron_health")?.value || {}).includes("didn't take the stop-sending tag"), "the hourly run, GoHighLevel still down: both stay noted, and Health shows it");
for (const c of [C.tagx, C.studt, C.slow, C.word]) { c.ghl = () => 0; c.inbound = "hi"; await hourly(c); }
for (const c of [C.tagx, C.studt]) assert(has(c, "ct1", "outreach-opted-out") && has(c, "ct3", "email-bounced", "hold-do-not-send") && !notes(c).length, (c.studio ? "Studio's own: " : "") + "GoHighLevel is back: the next hourly run puts the tags on, and nothing stays noted");
assert(C.tagx.order[0]?.startsWith("tag ") && C.word.order[0] === "tag ct1", "...before anything else in that run (" + C.word.order.slice(0, 3).join(", ") + ")");
assert(has(C.slow, "ct1", "outreach-opted-out") && has(C.word, "ct1", "outreach-opted-out", "hold-do-not-send") && !notes(C.slow).length && !notes(C.word).length, "...for the tag that went unanswered and for the customer who wrote \"stop\" as well");
C.keys.dbDown = () => false; await hourly(C.keys); assert(has(C.keys, "ct1", "outreach-opted-out") && !notes(C.keys).length, "...and for the client whose keys couldn't be read");
{ const before = C.tagx.tags.ct1.length; await hourly(C.tagx); assert(C.tagx.tags.ct1.length === before && !C.tagx.order.some((x) => x.startsWith("tag ")), "...and it isn't done again the hour after"); }
// 9. Two weeks of no
shift += 13 * 864e5; await hourly(C.days, 0); assert(notes(C.days).length === 1 && !told(C.days).length, "refused for 13 days: still trying, nobody bothered");
shift += 2 * 864e5; await hourly(C.days, 0); await hourly(C.days, 0);
assert(told(C.days).length === 1 && /detail\/ct1\b/.test(told(C.days)[0].text) && !notes(C.days).length, "after 14 days the owner is told once, with a link to the contact, and it stops (" + flat(told(C.days)[0]?.text) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) console.log(errs.slice(-15).join("\n"));
process.exit(bad ? 1 : 0);
