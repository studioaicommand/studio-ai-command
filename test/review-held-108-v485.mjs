// v485 (SHOULD 108) Review messages on Auto-send that a blip held back. "How did we go, 1 to 5?", the review link and the review
// request go by themselves when the owner chose Auto-send. Before v485, when GoHighLevel couldn't be asked at that moment or
// the database couldn't save it, nothing went, the card sat in Approvals and nobody was told; a short answer ("5!") also got
// the inbox's usual reply on top. Now the owner is asked once on Telegram, with buttons that work, and it goes once, only on
// their tap: never by itself, never twice, never one they rejected. Also here: an autopilot message held this way comes off
// its timer (v484 had no test of that). Client Command (Test Academy, Sydney) and Studio's own. Everything mocked in memory.
// Fails on v484.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
// Postgres keeps microseconds, drops trailing zeros and says +00:00
const pg = (t) => { const f = (String(t).match(/\.(\d+)/) || [, ""])[1].slice(0, 6).replace(/0+$/, ""); return String(t).replace(/(\.\d+)?(Z|\+00:00)$/, "") + (f ? "." + f : "") + "+00:00"; };
const out1 = (r) => { const c = structuredClone(r); if (c.decided_at) c.decided_at = pg(c.decided_at); return c; };
const LINK = "https://g.page/r/test-academy-review";
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "command", review_link: LINK } }], team_actions: [] });
const DBS = { "sb-acad.test": mkDB(), "sb-studio.test": mkDB() };
const DB = DBS["sb-acad.test"], SDB = DBS["sb-studio.test"];
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  if (m[1] === "lte") return val != null && String(val) <= m[2];
  if (k === "decided_at" && m[1] === "eq") return !!r[k] && pg(r[k]) === pg(m[2]);
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ida", "Jo", "Kit", "Lou"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+614000000" + (40 + i), email: f.toLowerCase() + "@cust.test", tags: [] }; });
const tg = [], sent = []; let tried = 0, LAST = null, sendAs = null;
// the database: what happens to the next saves of a yes or a no (status running or rejected), in order. "down" answers 503 and
// "drop" loses the connection, saving nothing; "late" saves it and never answers; "ok" works. `all`: that, for every one of them.
// `blind`: reads of that card by its id fail as well. onSave runs just after a decision was tried.
let plan = [], all = null, blind = false, tries = 0, onSave = null; const statuses = {};
const DECIDE = (b) => b && ["running", "rejected"].includes(b.status);
const ok1 = () => { plan = []; all = null; blind = false; onSave = null; };
// `blip`: GoHighLevel can't read any contact from the moment the next card is made, until it is cleared.
let blip = false, noRead = false, onCard = null; const ok2 = () => { blip = noRead = false; };
// how GoHighLevel answers a send: null takes it; a [status, message]; "hang" never answers; "drop" breaks the connection AFTER taking it
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    const dec = path === "team_actions" && m === "PATCH" && DECIDE(body); let how = "ok"; if (dec) { tries++; how = all || plan.shift() || "ok"; }
    const hook = () => { const f = onSave; onSave = null; f && f(); };
    if (how === "down") { hook(); return new Response('{"message":"upstream database unavailable"}', { status: 503 }); }
    if (how === "drop") { hook(); throw new TypeError("network connection lost"); }
    if (blind && path === "team_actions" && m === "GET" && /(^|&)id=eq\./.test(qq)) return new Response('{"message":"upstream database unavailable"}', { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map(out1));
    if (m === "POST") { if (path === "team_actions") { if (blip) noRead = true; if (onCard) onCard(); } const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => { Object.assign(r, body); if (path === "team_actions" && body.status) (statuses[r.id] = statuses[r.id] || []).push(body.status); }); if (how === "late") throw new TypeError("network connection lost"); return Response.json(rows.map(out1)); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = new URL(u).pathname; let mm;
    if (p === "/conversations/search") return Response.json({ conversations: LAST ? [{ id: "cv1", contactId: LAST.cid, lastMessageDate: Date.now() - 6e5, lastMessageDirection: "inbound" }] : [] });
    if (p === "/conversations/cv1/messages") return Response.json({ messages: { messages: LAST ? [LAST.msg] : [] } });
    if (p === "/conversations/messages" && m === "POST") { tried++;
      if (sendAs === "hang") return new Promise((ok, no) => init.signal.addEventListener("abort", () => no(new Error("aborted"))));
      if (sendAs === "drop") { sent.push(body); throw new TypeError("network connection lost"); }
      if (sendAs) return new Response(JSON.stringify({ statusCode: sendAs[0], message: sendAs[1] || "no", traceId: "8c1f-aa" }), { status: sendAs[0] });
      sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return noRead ? new Response('{"message":"down"}', { status: 503 }) : Response.json({ contact: CONTACTS[mm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s108")).default, studio = (await import(W + "?s108")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b, auth) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: auth || "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const team = (p, b, auth) => call(acad, env, p, b, auth);
const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 9000;
const hook = async (u) => { tg.length = 0; waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, ...u }) }), env, ctx); await drain(); return r.status; };
const tap = (data) => hook({ callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message: { message_id: 77, chat: { id: 7 }, text: "Text to Fay" } } });
const hourly = async () => { waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, ctx); await drain(); };
const card = (id) => DB.team_actions.find((a) => a.id === id);
const mk = (type, params, title = "Card", db = DB, more = {}) => { const id = crypto.randomUUID(); db.team_actions.push({ id, type, status: "pending", department: "head_of_sales", title, params, created_at: new Date().toISOString(), ...more }); return id; };
const to = (cid) => sent.filter((x) => x.contactId === cid);
const RAW = /Supabase|PATCH|upstream|GHL |POST|\/conversations|\{|traceId|\b50\d\b|\b4\d\d\b/;

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

const cardsOf = (cid, kind, db = DB) => db.team_actions.filter((a) => a.type === "ghl_followup" && a.params?.contact_id === cid && a.params.kind === kind);
const drafts = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params?.contact_id === cid);
const btns = (t) => (t?.reply_markup?.inline_keyboard || []).flat(), btn = (t, k) => btns(t).find((b) => b.callback_data.startsWith(k + ":"))?.callback_data;
const asked = () => tg.filter((x) => x.method === "sendMessage" && /This was on Auto-send but has not gone/.test(String(x.text)));
const keyOf = (e) => crypto.createHash("sha256").update("inbox:" + e.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
const post = async (b, w = acad, e = env) => { waits.length = 0; await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(e), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), e, ctx); await drain(); };
const done = (cid) => post({ event: "review", contact_id: cid });
let mid = 0;
const answer = async (cid, body) => { LAST = { cid, msg: { id: "m-" + cid + "-" + (++mid), direction: "inbound", messageType: "TYPE_SMS", body, dateAdded: new Date(Date.now() - 6e4).toISOString() } }; await post({ type: "InboundMessage", contactId: cid, messageType: "SMS", body }); };
const again = async (cid) => post({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: LAST.msg.body });
const settings = (o) => Object.assign(DB.team_settings.find((x) => x.key === "inbox").value, o);
// Command remembers for a minute that GoHighLevel was in trouble and doesn't try again; move past it
let shift = 0; { const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } }; }
const later = () => { shift += 65e3; };
const BLIPS = {
  "GoHighLevel can't be asked": { on() { blip = true; }, off() { ok2(); later(); }, says: /couldn't read this contact in GoHighLevel/ },
  "the database can't save it": { on() { all = "down"; }, off() { ok1(); }, says: /Command couldn't save it just now, so nothing was sent/ },
  "the save lands with no answer": { on() { plan = ["late", "down", "down"]; }, off() { ok1(); }, says: /Command couldn't save it just now, so nothing was sent/ },
};
// One held message: not sent, asked once in plain words with buttons; nothing sends or asks again by itself; the owner's Approve sends it once
async function heldThenSent(what, cid, kind, b, start, repeat) {
  const had = to(cid).length; tg.length = 0;
  b.on(); await start(); b.off();
  const c = cardsOf(cid, kind)[0], q = asked();
  assert(c && cardsOf(cid, kind).length === 1 && to(cid).length === had && q.length === 1 && b.says.test(q[0].text) && !RAW.test(q[0].text) && q[0].text.includes(c.title) && btn(q[0], "ap") && btn(q[0], "rj") && btns(q[0]).every((x) => Buffer.byteLength(x.callback_data) <= 64), what + ": nothing sent, the owner asked once (sent " + (to(cid).length - had) + ", asked " + q.length + ", " + (c && c.status) + ": " + String(q[0]?.text || "").replace(/\s+/g, " ").slice(0, 170) + ")");
  tg.length = 0; await repeat(); await hourly(); await team("/reviews/first", {});
  assert(cardsOf(cid, kind).length === 1 && to(cid).length === had && !asked().length, "...the same thing arriving again and the hourly run send nothing and ask nothing");
  const go = btn(q[0], "ap") || "ap:none"; await tap(go); await tap(go); await hourly();
  assert(to(cid).length === had + 1 && to(cid).at(-1).message === c?.params.message && c.status === "done", "...the owner taps Approve twice: it goes once (" + (to(cid).length - had) + ", " + c?.status + ")");
  return c || { params: { message: "" } };
}

// 1 and 2. "How did we go?" and then the review link after a short answer, each held by each kind of blip
let i = 0;
for (const [why, b] of Object.entries(BLIPS)) {
  const cid = "ct" + (++i), first = CONTACTS[cid].firstName;
  const q1 = await heldThenSent("How did we go, " + why, cid, "review", b, () => done(cid), () => done(cid));
  assert(q1.params.ask_first && /1 to 5/.test(q1.params.message) && !q1.params.message.includes(LINK), "...it's the 1 to 5 question to " + first);
  const l = await heldThenSent("the review link, " + why, cid, "review_link", b, () => answer(cid, "5!"), () => again(cid));
  assert(l.params.message.includes(LINK) && !drafts(cid).length && to(cid).filter((x) => x.message.includes(LINK)).length === 1, "..." + first + "'s \"5!\" gets the thank-you with the link and no other reply (" + drafts(cid).length + ")");
  shift += 3 * 864e5; await team("/reviews/first", {}); await hourly();
  assert(to(cid).length === 2 && cardsOf(cid, "review_link").length === 1, "...and three days on, no second link (" + to(cid).length + ")");
}

// 3. The review request (Ask how it went first switched off), held by each kind of blip
settings({ review_first: "off" });
for (const [why, b] of Object.entries(BLIPS)) {
  const cid = "ct" + (++i);
  const c = await heldThenSent("the review request, " + why, cid, "review", b, () => done(cid), () => done(cid));
  assert(!c.params.ask_first && c.params.message.includes(LINK), "...it's the review request to " + CONTACTS[cid].firstName + ", with the link");
}
settings({ review_first: "on" });

// 4. Rejected: never sent. The question held, then answered no by the owner; the link 2 days later never follows it
for (const why of Object.keys(BLIPS)) {
  const cid = "ct7"; DB.team_actions = DB.team_actions.filter((a) => a.params?.contact_id !== cid);
  tg.length = 0; BLIPS[why].on(); await done(cid); BLIPS[why].off();
  const q = asked(); await tap(btn(q[0], "rj") || "rj:none"); const s = cardsOf(cid, "review")[0]?.status; await tap(btn(q[0], "ap") || "ap:none");
  shift += 3 * 864e5; await team("/reviews/first", {}); await hourly();
  assert(q.length === 1 && s === "rejected" && cardsOf(cid, "review")[0]?.status === "rejected" && !to(cid).length && !cardsOf(cid, "review_link").length, "rejected after " + why + ": nothing ever goes (" + s + ", sent " + to(cid).length + ")");
}

// 5. The link for someone who never answered, held on the hourly run: asked once, and only once over the next runs
await done("ct8"); assert(to("ct8").length === 1 && cardsOf("ct8", "review")[0].status === "done", "with no blip the question goes by itself, as before (" + to("ct8").length + ")");
shift += 2 * 864e5 + 36e5;
await heldThenSent("no answer in 2 days, GoHighLevel can't be asked", "ct8", "review_link", BLIPS["GoHighLevel can't be asked"], () => team("/reviews/first", {}), () => team("/reviews/first", {}));

// 6. Not a blip: opted out by the time it goes. Nothing is sent and the owner isn't asked to approve something that can't go
tg.length = 0; onCard = () => { CONTACTS.ct9.dnd = true; }; await done("ct9"); onCard = null;
assert(!to("ct9").length && !asked().length && cardsOf("ct9", "review")[0].status === "failed", "opted out just before it went: not sent, not asked (" + cardsOf("ct9", "review")[0].status + ")");

// 7. GoHighLevel didn't confirm the send: it may have gone, so there's the one "look in Conversations" note (v482) and no Approve button
tg.length = 0; sendAs = "drop"; await done("ct10"); sendAs = null; later(); await done("ct10"); await hourly();
const note = tg.filter((x) => x.method === "sendMessage" && /didn't confirm this went/.test(String(x.text)));
assert(to("ct10").length === 1 && note.length === 1 && !asked().length && !tg.some((x) => btn(x, "ap")) && btn(note[0], "pb"), "a send GoHighLevel didn't confirm: one note, never sent again, no Approve button (" + to("ct10").length + ", " + note.length + ")");

// 8. An autopilot message the database couldn't save comes off its timer once the owner has been asked
LAST = null; await team("/autopilot", { on: true, kind: "ghl_sms:general", level: "auto" });
const timed = (cid, title) => mk("ghl_sms", { contact_id: cid, message: "Hi " + CONTACTS[cid].firstName + ", see you Friday at 9." }, title, DB, { result: { auto_at: new Date(Date.now() - 6e4).toISOString(), autopilot: "ghl_sms:general" } });
let id = timed("ct11", "Text to Kit"); await hourly();
assert(to("ct11").length === 1 && card(id).status === "done", "an autopilot text that is due goes by itself (" + to("ct11").length + ")");
id = timed("ct12", "Text to Lou"); tg.length = 0; all = "down"; await hourly(); ok1();
const q8 = asked();
assert(!to("ct12").length && q8.length === 1 && card(id).status === "pending" && card(id).auto === false && !card(id).result.auto_at, "one the database couldn't save: not sent, asked once, off its timer (" + JSON.stringify(card(id).result) + ")");
tg.length = 0; await hourly(); shift += 36e5; await hourly();
assert(!to("ct12").length && !asked().length && card(id).status === "pending", "...the next hourly runs leave it to the owner (" + to("ct12").length + ")");
await tap(btn(q8[0], "ap") || "ap:none"); await hourly();
assert(to("ct12").length === 1 && card(id).status === "done", "...and the owner's Approve sends it once (" + to("ct12").length + ")");

// 9. Studio's own Command: its review request held by a blip asks Ty once too
tg.length = 0; all = "down"; await post({ event: "review", contact_id: "ct11" }, studio, envS); ok1();
const sc = cardsOf("ct11", "review", SDB);
assert(sc.length === 1 && sc[0].status === "pending" && to("ct11").length === 1 && asked().length === 1 && btn(asked()[0], "ap"), "Studio's own review request, held: not sent, asked once (" + sc.length + ", " + asked().length + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
