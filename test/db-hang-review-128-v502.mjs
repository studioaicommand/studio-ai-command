// v502 (SHOULD 128) A database that takes calls and never answers, as jobs are marked done. Each call used to wait its full 15
// seconds and a webhook made 14 of them before the owner's note, while Cloudflare ends the work 30 seconds after the webhook's
// answer: the review request was lost and nobody was told. Now a webhook gives up on the first after 8 seconds and on the rest
// after one or two, so the note goes in time. Also: the GoHighLevel and Telegram keys a client pasted in are kept when the
// database doesn't answer (they were dropped for a minute, so nothing could be sent at all), and the app waits as it always did.
// Runs at the normal 15-second limit with real waits, every Command side by side. Everything mocked in memory. Fails on v501.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), clock = () => performance.now();
globalThis.caches = undefined;

// Four clients and Studio's own Command, each with its own database, GoHighLevel location, Telegram chat and running copy
const TOK = { ghl: (id) => "pit-" + id.repeat(8), tg: (id) => "12345678" + (id.charCodeAt(0) % 10) + ":" + id.repeat(9).slice(0, 35) };
const C = {};
for (const [id, chat] of [["acad", 71], ["blip", 72], ["flip", 73], ["fine", 74], ["stud", 75]]) C[id] = {
  id, chat, db: { team_settings: [{ key: "telegram", value: { chat_id: chat } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "command", review_first: "on", review_link: "https://g.page/r/" + id + "-review" } }], team_actions: [] },
  hang: () => false, calls: [], pings: [], edits: [], notes: new Map(), sent: [], tagDown: false, jobs: [] };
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
    const call = { path, m, at: clock(), hung: !!c.hang() }; c.calls.push(call);
    // takes the call and never answers: it ends only when Command gives up on it
    if (call.hung) return new Promise((_, no) => { const end = () => { call.waited = clock() - call.at; no(init.signal.reason || new DOMException("aborted", "AbortError")); }; if (init.signal) { if (init.signal.aborted) end(); else init.signal.addEventListener("abort", end); } });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })), out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null, i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (url.hostname === "services.leadconnectorhq.com") {
    const auth = String(init.headers?.Authorization || ""), g = Object.values(C).find((x) => auth === "Bearer " + TOK.ghl(x.id)), p = url.pathname; let mm;
    if (!g) return new Response('{"message":"Invalid token"}', { status: 401 });
    if (p === "/contacts/" || p === "/conversations/search") return Response.json({ contacts: [], conversations: [] });
    if (p === "/conversations/messages" && m === "POST") { g.sent.push(body); return Response.json({ messageId: "out" + g.sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return Response.json({ contact: { id: mm[1], firstName: "Cust" + mm[1].slice(2), lastName: "Lane", phone: "+6140000010" + mm[1].slice(2), email: mm[1] + "@cust.test", tags: [] } });
    if (/^\/contacts\/ct\d+\/tags$/.test(p) && g.tagDown) return new Response('{"message":"upstream unavailable"}', { status: 503 });
    return Response.json({}); }
  if (url.hostname === "api.telegram.org") {
    const g = Object.values(C).find((x) => u.includes("/bot" + TOK.tg(x.id) + "/")), how = u.split("/").pop();
    if (!g) return new Response('{"ok":false,"description":"Unauthorized"}', { status: 401 });
    if (how === "sendMessage") { const id = ++ids; g.notes.set(id, body.text); g.pings.push({ at: clock(), chat: body.chat_id, text: body.text }); return Response.json({ ok: true, result: { message_id: id } }); }
    if (how === "editMessageText") { g.notes.set(body.message_id, body.text); g.edits.push({ at: clock(), text: body.text }); }
    return Response.json({ ok: true, result: how === "getMe" ? { username: g.id + "_bot" } : { message_id: body?.message_id || 1 } }); }
  if (url.hostname === "api.anthropic.com") return Response.json({ content: [{ type: "text", text: "Thanks so much. Would you leave us a quick review?" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };

for (const c of Object.values(C)) {
  const studio = c.id === "stud", keys = { GHL_TOKEN: TOK.ghl(c.id), GHL_LOCATION_ID: "loc" + c.id + "0001", TELEGRAM_BOT_TOKEN: TOK.tg(c.id) };
  // No SUPABASE_TIMEOUT_MS: the normal 15 seconds. The academy's keys aren't in its settings: its owner pastes them in, as clients do.
  c.env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", BRAIN_QA: "off", PHONE_NO_RETRY: "1", ALERT_CHAT_ID: String(c.chat), STUDIO_TEST_KEY: c.id + "-key", SUPABASE_URL: "https://sb-" + c.id + ".test", PUBLIC_ORIGIN: studio ? "https://studioflowandsystems.app" : "https://" + c.id + ".test",
    ...(studio ? {} : { FLEET_TOKEN: "ab".repeat(24) }), ...(c.id === "acad" ? {} : keys) };
  c.keys = keys;
  c.w = (await import((studio ? W : WC) + "?" + c.id)).default;
}
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const team = async (c, p, b) => { const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + c.env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), c.env, ctx); await Promise.all(waits.splice(0)); return r.status; };
for (const c of Object.values(C)) if (c.id !== "stud") { globalThis.__SF_CLIENT_KEYS = null; await team(c, "/instance", { business_name: c.id + " Pottery", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes in Sydney.", modules: {} }); await setPlan(c.w, c.env, c.env.PUBLIC_ORIGIN, "growth"); }
globalThis.__SF_CLIENT_KEYS = null;
const pasted = [await team(C.acad, "/setup-guide/key", { kind: "ghl", token: C.acad.keys.GHL_TOKEN, location_id: C.acad.keys.GHL_LOCATION_ID }), await team(C.acad, "/setup-guide/key", { kind: "telegram", token: C.acad.keys.TELEGRAM_BOT_TOKEN })];
{ const s = C.acad.db.team_settings.find((x) => x.key === "telegram"); s.value = { chat_id: C.acad.chat }; }
await team(C.acad, "/memory");
assert(pasted.every((s) => s === 200) && !C.acad.env.GHL_TOKEN, "a client's GoHighLevel and Telegram keys are pasted in and saved in its own database (" + pasted.join(", ") + ")");

// Two minutes later, so nothing Command remembers for a few seconds helps
{ const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + 12e4])); } static now() { return D0.now() + 12e4; } }; }
for (const c of Object.values(C)) { c.calls.length = c.pings.length = c.sent.length = 0; c.notes.clear(); }
const keyOf = (c) => crypto.createHash("sha256").update("inbox:" + c.env.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
// A job marked done, with when it came in, when it was answered and when its last bit of work ended
const job = async (c, cid) => { const j = { cid, at: clock() }, own = []; c.jobs.push(j);
  const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(c), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "review", contact_id: cid }) }), c.env, { waitUntil(p) { own.push(p); }, passThroughOnException() {} });
  j.status = r.status; j.answered = clock(); for (let i = 0; i < 20 && own.length; i++) await Promise.all(own.splice(0)); j.done = clock(); };
const secs = (ms) => (ms / 1000).toFixed(1) + "s";
C.acad.hang = C.stud.hang = () => true; C.stud.tagDown = true;
let b = 0; C.blip.hang = () => b++ === 0; // one call goes unanswered, then all is well
let f = 0; C.flip.hang = () => f++ % 2 === 0; // it comes and goes
const T0 = clock();
const all = (async () => { const ps = [];
  ps.push(job(C.acad, "ct1"), job(C.stud, "ct1"), job(C.blip, "ct1"), job(C.flip, "ct1"), job(C.fine, "ct1"));
  // the app, on the same client: its calls aren't hurried
  ps.push(C.acad.w.fetch(new Request(C.acad.env.PUBLIC_ORIGIN + "/api/v1/team/memory", { headers: { Authorization: "Bearer acad-key" } }), C.acad.env, ctx).catch(() => {}));
  await sleep(1000); ps.push(job(C.acad, "ct2"), job(C.stud, "ct2")); await sleep(1000); ps.push(job(C.acad, "ct3"));
  await Promise.all(ps); })();
await Promise.race([all, sleep(36e3)]);

const NOTE = /couldn't be made/, has = (t, cid) => new RegExp("detail/" + cid + "\\b").test(t || "");
const within = (c, s) => c.jobs.every((j) => j.done && j.done - j.answered < s * 1000), took = (c) => c.jobs.map((j) => (j.done ? secs(j.done - j.answered) : "not finished")).join(", ");
const flat = (t) => String(t || "").replace(/https?:\S+/g, "").replace(/\s+/g, " ").slice(0, 200);

// 1. The database never answers
let A = C.acad, buzz = A.pings.filter((p) => NOTE.test(p.text)), t = [...A.notes.values()].find((x) => NOTE.test(x));
assert(buzz.length >= 1 && buzz[0].at - T0 < 25e3, "the database never answers: the owner is told within 25 seconds of the first job (" + (buzz[0] ? secs(buzz[0].at - T0) : "never") + ")");
assert(buzz.length === 1 && String(buzz[0].chat) === "71", "...with one ping for the three jobs, in the owner's own chat (" + buzz.length + ")");
assert(["ct1", "ct2", "ct3"].every((c) => has(t, c)), "...and all three are in it by the end (" + flat(t) + ")");
assert(within(A, 30), "...and each webhook's work is over before Cloudflare ends it (" + took(A) + ")");
assert(A.jobs.every((j) => j.status === 200 && j.answered - j.at < 11e3), "...and GoHighLevel got its answer within 11 seconds (" + A.jobs.map((j) => secs(j.answered - j.at)).join(", ") + ")");
assert(!A.sent.length, "...and no customer was messaged");

// 2. Studio's own Command, with GoHighLevel's tag refused as well
A = C.stud; buzz = A.pings.filter((p) => NOTE.test(p.text)); t = [...A.notes.values()].find((x) => NOTE.test(x));
assert(buzz.length === 1 && buzz[0].at - T0 < 25e3 && has(t, "ct1") && has(t, "ct2") && !has(t, "ct3"), "Studio's own Command: told in time too, about its own two only (" + (buzz[0] ? secs(buzz[0].at - T0) : "never") + ")");
assert(within(A, 30), "...with the work over in time (" + took(A) + ")");

// 3. One call unanswered, then all is well: the customer is asked, once
A = C.blip;
assert(A.sent.filter((x) => x.contactId === "ct1").length === 1 && !A.pings.some((p) => NOTE.test(p.text)) && within(A, 30), "one call goes unanswered and the next are fine: the customer is asked once, and there's no note (" + A.sent.length + ", " + took(A) + ")");

// 4. It comes and goes: nobody is lost
A = C.flip; const later = A.db.team_settings.some((x) => x.key === "review_later:ct1"), card = A.db.team_actions.some((x) => x.params?.contact_id === "ct1"), told = [...A.notes.values()].some((x) => NOTE.test(x) && has(x, "ct1"));
assert(within(A, 30), "every second call goes unanswered: the work is still over in time (" + took(A) + ")");
assert((later || card || told) && A.sent.length <= 1, "...and the customer is asked, waiting to be asked or in a note to the owner (" + JSON.stringify({ later, card, told, sent: A.sent.length }) + ")");

// 5. A client whose database is fine isn't touched by any of it
A = C.fine;
assert(A.sent.length === 1 && A.jobs[0].done - A.jobs[0].at < 6e3 && !A.pings.some((p) => NOTE.test(p.text)), "another client at the same moment: asked straight away, no note (" + A.sent.length + ", " + took(A) + ")");

// 6. Only a webhook is hurried
const app = C.acad.calls.find((x) => x.waited > 9e3);
assert(app && app.waited > 14e3 && app.waited < 19e3, "the app still gives the database its 15 seconds (" + (app && app.waited ? secs(app.waited) : "not seen") + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) console.log(errs.slice(-12).join("\n"));
process.exit(bad ? 1 : 0);
