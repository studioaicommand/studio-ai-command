// v503 (SHOULD 129) GoHighLevel takes calls and never answers as jobs are marked done. Reading the contact waited 20 seconds,
// twice, before the job was noted to try again, while Cloudflare ends the work 30 seconds after the webhook's answer: the job
// was lost and nobody was told. Now a job marked done gives up on GoHighLevel sooner (8 seconds, then 2), so it's noted in time
// and the hourly run asks, once. Messages to customers, and everything else in Command, keep the full time.
// Runs at the normal limits with real waits, every Command side by side. Everything mocked in memory. Fails on v502.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), clock = () => performance.now();
globalThis.caches = undefined;

// Seven clients and Studio's own Command, each with its own database, GoHighLevel location, Telegram chat and running copy
const TOK = { ghl: (id) => "pit-" + id.repeat(8), tg: (id) => "12345678" + (id.charCodeAt(0) % 10) + ":" + id.repeat(9).slice(0, 35) };
const ASK = { review_flow: "command", review_first: "on" }, FLOW = { review_flow: "ghl", review_first: "off" };
const C = {};
for (const [id, chat, reviews, how] of [["acad", 71, "auto", ASK], ["tagg", 72, "auto", FLOW], ["card", 73, "approve", FLOW], ["blip", 74, "auto", ASK], ["slow", 75, "auto", ASK], ["fine", 76, "auto", ASK], ["talk", 77, "auto", ASK], ["stud", 78, "auto", FLOW]]) C[id] = {
  id, chat, db: { team_settings: [{ key: "telegram", value: { chat_id: chat } }, { key: "inbox", value: { sms_live: true, sms: "approve", reviews, ...how, review_link: "https://g.page/r/" + id + "-review" } }], team_actions: [] },
  hang: () => false, ghang: () => false, calls: [], ghl: [], pings: [], notes: new Map(), sent: [], tags: {}, jobs: [], sendMs: 0 };
let seq = 0, ids = 100;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/s); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  if (m[1] === "lte") return val != null && String(val) <= m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
// takes the call and never answers: it ends only when Command gives up on it
const never = (call, init) => new Promise((_, no) => { const end = () => { call.waited = clock() - call.at; no(init.signal.reason || new DOMException("aborted", "AbortError")); }; if (init.signal) { if (init.signal.aborted) end(); else init.signal.addEventListener("abort", end); } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const url = new URL(u), c = C[(url.hostname.match(/^sb-([a-z]+)\.test$/) || [])[1]];
  if (c) { const db = c.db, ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})), [path, qs = ""] = u.split("/rest/v1/")[1].split("?"), t = db[path] || (db[path] = []), qq = decodeURIComponent(qs);
    const call = { path, m, at: clock(), hung: !!c.hang() }; c.calls.push(call);
    if (call.hung) return never(call, init);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })), out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null, i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (url.hostname === "services.leadconnectorhq.com") {
    const auth = String(init.headers?.Authorization || ""), g = Object.values(C).find((x) => auth === "Bearer " + TOK.ghl(x.id)), p = url.pathname; let mm;
    if (!g) return new Response('{"message":"Invalid token"}', { status: 401 });
    const call = { p, m, at: clock(), hung: !!g.ghang(p, m) }; g.ghl.push(call);
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST" && !(call.hung && mm[1] === "ct2")) (g.tags[mm[1]] ||= []).push(...body.tags); // ct2's never lands; the others do, answered or not
    if (call.hung) return never(call, init);
    if (p === "/contacts/" || p === "/conversations/search") return Response.json({ contacts: [], conversations: [] });
    if (p === "/conversations/messages" && m === "POST") { g.sent.push(body); if (g.sendMs) await sleep(g.sendMs); return Response.json({ messageId: "out" + g.sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return Response.json({ contact: { id: mm[1], firstName: "Cust" + mm[1].slice(2), lastName: "Lane", phone: "+6140000010" + mm[1].slice(2), email: mm[1] + "@cust.test", tags: g.tags[mm[1]] || [] } });
    return Response.json({}); }
  if (url.hostname === "api.telegram.org") {
    const g = Object.values(C).find((x) => u.includes("/bot" + TOK.tg(x.id) + "/")), how = u.split("/").pop();
    if (!g) return new Response('{"ok":false,"description":"Unauthorized"}', { status: 401 });
    if (how === "sendMessage") { const id = ++ids; g.notes.set(id, body.text); g.pings.push({ at: clock(), chat: body.chat_id, text: body.text }); return Response.json({ ok: true, result: { message_id: id } }); }
    if (how === "editMessageText") g.notes.set(body.message_id, body.text);
    return Response.json({ ok: true, result: how === "getMe" ? { username: g.id + "_bot" } : { message_id: body?.message_id || 1 } }); }
  if (url.hostname === "api.anthropic.com") return Response.json({ content: [{ type: "text", text: "Thanks so much. Would you leave us a quick review?" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };

for (const c of Object.values(C)) {
  const studio = c.id === "stud", keys = { GHL_TOKEN: TOK.ghl(c.id), GHL_LOCATION_ID: "loc" + c.id + "0001", TELEGRAM_BOT_TOKEN: TOK.tg(c.id) };
  // No GHL_TIMEOUT_MS or SUPABASE_TIMEOUT_MS: the normal 20 and 15 seconds.
  c.env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", BRAIN_QA: "off", PHONE_NO_RETRY: "1", ALERT_CHAT_ID: String(c.chat), STUDIO_TEST_KEY: c.id + "-key", SUPABASE_URL: "https://sb-" + c.id + ".test", PUBLIC_ORIGIN: studio ? "https://studioflowandsystems.app" : "https://" + c.id + ".test",
    ...(studio ? {} : { FLEET_TOKEN: "ab".repeat(24) }), ...keys };
  c.w = (await import((studio ? W : WC) + "?" + c.id)).default;
}
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const team = async (c, p, b) => { const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + c.env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), c.env, ctx); await Promise.all(waits.splice(0)); return r.status; };
for (const c of Object.values(C)) if (c.id !== "stud") { globalThis.__SF_CLIENT_KEYS = null; await team(c, "/instance", { business_name: c.id + " Pottery", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes in Sydney.", modules: {} }); await setPlan(c.w, c.env, c.env.PUBLIC_ORIGIN, "growth"); }
// a card the owner approves in the app while GoHighLevel hangs, on the first client
C.acad.db.team_actions.push({ id: "00000000-0000-4000-8000-000000000001", department: "head_of_sales", type: "ghl_tags", status: "pending", title: "Google review request to Cust9 Lane", reason: "", params: { kind: "review_tag", add: ["ask-for-review"], contact_id: "ct9", contact_name: "Cust9 Lane" }, created_at: new Date().toISOString() });

// Two minutes later, so nothing Command remembers for a few seconds helps
let shift = 12e4; { const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } }; }
for (const c of Object.values(C)) { c.calls.length = c.ghl.length = c.pings.length = c.sent.length = 0; c.notes.clear(); }
const keyOf = (c) => crypto.createHash("sha256").update("inbox:" + c.env.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
// A job marked done, with when it came in, when it was answered and when its last bit of work ended
const job = async (c, cid, what = { event: "review" }) => { const j = { cid, at: clock() }, own = []; c.jobs.push(j);
  const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(c), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...what, contact_id: cid }) }), c.env, { waitUntil(p) { own.push(p); }, passThroughOnException() {} });
  j.status = r.status; j.answered = clock(); for (let i = 0; i < 20 && own.length; i++) await Promise.all(own.splice(0)); j.done = clock(); };
const secs = (ms) => (ms / 1000).toFixed(1) + "s";
C.acad.ghang = C.tagg.ghang = C.card.ghang = C.stud.ghang = C.talk.ghang = () => true; C.stud.hang = () => true;
let b = 0; C.blip.ghang = (p, m) => m === "GET" && p === "/contacts/ct1" && b++ === 0; // one read goes unanswered, then all is well
C.slow.sendMs = 12e3; // the message is taken after 12 seconds
// when each job was noted to try again
for (const c of Object.values(C)) { const push = c.db.team_settings.push.bind(c.db.team_settings); c.noted = {}; c.db.team_settings.push = (...rows) => { for (const r of rows) if (String(r.key).startsWith("review_later:")) c.noted[r.key.slice(13)] ??= clock(); return push(...rows); }; }
const all = (async () => { const ps = [];
  for (const id of ["acad", "tagg", "card", "blip", "slow", "fine", "stud"]) ps.push(job(C[id], "ct1"));
  ps.push(job(C.talk, "ct1", { type: "SMS", message: { body: "Do you have Saturday classes?", type: "SMS" } })); // a customer's own message
  ps.push(C.acad.w.fetch(new Request(C.acad.env.PUBLIC_ORIGIN + "/api/v1/team/actions/00000000-0000-4000-8000-000000000001/approve", { method: "POST", headers: { Authorization: "Bearer acad-key", "Content-Type": "application/json" }, body: "{}" }), C.acad.env, ctx).catch(() => {}));
  await sleep(1000); ps.push(job(C.acad, "ct2"), job(C.tagg, "ct2")); await sleep(1000); ps.push(job(C.acad, "ct3"));
  await Promise.all(ps); })();
await Promise.race([all, sleep(34e3)]);

const NOTE = /couldn't be made/, has = (t, cid) => new RegExp("detail/" + cid + "\\b").test(t || "");
const within = (c, s) => c.jobs.every((j) => j.done && j.done - j.answered < s * 1000), took = (c) => c.jobs.map((j) => (j.done ? secs(j.done - j.answered) : "not finished")).join(", ");
const notedIn = (c, cids, s) => cids.every((cid) => c.noted[cid] && c.noted[cid] - c.jobs.find((j) => j.cid === cid).at < s * 1000), notedAt = (c) => c.jobs.map((j) => (c.noted[j.cid] ? secs(c.noted[j.cid] - j.at) : "never")).join(", ");
const waitedOn = (c, p, m) => c.ghl.find((x) => x.p === p && x.m === m) || {};

// 1. GoHighLevel never answers: every job is noted in time, nothing goes yet
let A = C.acad;
assert(notedIn(A, ["ct1", "ct2", "ct3"], 25), "GoHighLevel never answers: all three jobs are noted to try again within 25 seconds (" + notedAt(A) + ")");
assert(within(A, 25), "...and each webhook's work is over well before Cloudflare ends it (" + took(A) + ")");
assert(A.jobs.every((j) => j.status === 200) && !A.sent.length && !A.pings.some((p) => NOTE.test(p.text)), "...with nothing sent, and no note to the owner while it can still be tried");

// 2. GoHighLevel's own review workflow: the tag that starts it goes unanswered
A = C.tagg;
assert(notedIn(A, ["ct1", "ct2"], 20) && within(A, 25), "the review tag goes unanswered: both jobs are noted in time (" + notedAt(A) + ")");
assert(["ct1", "ct2"].every((c) => A.db.team_settings.find((r) => r.key === "review_later:" + c)?.value.tag === true), "...each as one whose tag may have been taken");

// 3. Approve first with that workflow: the owner gets the card anyway
A = C.card; const waiting = A.db.team_actions.filter((a) => a.params?.kind === "review_tag" && a.status === "pending");
assert(waiting.length === 1 && A.pings.length === 1 && within(A, 25), "on Approve first the owner still gets the card to approve, in time (" + waiting.length + ", " + took(A) + ")");

// 4. Studio's own Command with its database hanging as well: told in time
A = C.stud; const buzz = A.pings.filter((p) => NOTE.test(p.text));
assert(buzz.length === 1 && has(buzz[0].text, "ct1") && /look in Conversations/.test(buzz[0].text) && buzz[0].at - A.jobs[0].answered < 28e3, "the database hangs as well: the owner is told once, in time, and to look in Conversations first (" + (buzz[0] ? secs(buzz[0].at - A.jobs[0].answered) : "never") + ")");
assert(within(A, 30), "...with the work over in time (" + took(A) + ")");

// 5. One read unanswered, then all is well
A = C.blip;
assert(A.sent.length === 1 && A.sent[0].contactId === "ct1" && !A.noted.ct1 && within(A, 25), "one read goes unanswered and the next is fine: the customer is asked straight away, once (" + A.sent.length + ", " + took(A) + ")");

// 6. A message GoHighLevel takes 12 seconds over isn't given up on
A = C.slow; const slowCard = A.db.team_actions.find((a) => a.params?.contact_id === "ct1");
assert(A.sent.length === 1 && slowCard?.status === "done" && !A.pings.length, "a message GoHighLevel takes 12 seconds over still counts as sent, once (" + A.sent.length + ", " + (slowCard && slowCard.status) + ")");

// 7. Anyone else is untouched
A = C.fine;
assert(A.sent.length === 1 && A.jobs[0].done - A.jobs[0].at < 6e3 && !A.pings.length, "another client at the same moment: asked straight away (" + A.sent.length + ", " + took(A) + ")");
let w = waitedOn(C.acad, "/contacts/ct9", "GET");
assert(w.waited > 19e3 && w.waited < 24e3, "a card approved in the app still gives GoHighLevel its 20 seconds (" + (w.waited ? secs(w.waited) : "not seen") + ")");
w = C.talk.ghl[0] || {};
assert(w.m === "GET" && w.waited > 19e3 && w.waited < 24e3, "so does reading the conversation when a customer writes in (" + (w.waited ? secs(w.waited) : "not seen") + ")");

// 8. GoHighLevel is back: the hourly run asks each of them, once
for (const c of Object.values(C)) c.hang = c.ghang = () => false;
await Promise.race([all, sleep(45e3)]);
const hourly = async (c) => { shift += 9e4; const own = []; await c.w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, c.env, { waitUntil(p) { own.push(p); }, passThroughOnException() {} }); for (let i = 0; i < 30 && own.length; i++) await Promise.all(own.splice(0)); };
for (const c of [C.acad, C.tagg]) { c.sent.length = 0; await hourly(c); await hourly(c); }
const asked = (cid) => C.acad.sent.filter((x) => x.contactId === cid).length, left = (c) => c.db.team_settings.filter((r) => /^review_later:/.test(r.key)).length;
assert(["ct1", "ct2", "ct3"].every((c) => asked(c) === 1) && !left(C.acad), "GoHighLevel is back: the hourly run asks all three, once each, over two runs (" + ["ct1", "ct2", "ct3"].map(asked).join(", ") + ")");
const tagsOn = (cid) => (C.tagg.tags[cid] || []).filter((x) => x === "ask-for-review").length;
assert(tagsOn("ct1") === 1 && tagsOn("ct2") === 1 && !left(C.tagg), "...and the tag that was taken isn't put on again, while the one that wasn't is (" + tagsOn("ct1") + ", " + tagsOn("ct2") + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) console.log(errs.slice(-12).join("\n"));
process.exit(bad ? 1 : 0);
