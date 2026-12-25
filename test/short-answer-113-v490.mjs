// v490 (SHOULD 113) One short answer, one message, in an outage too. On Auto-send, when a customer answered "how did we go, 1 to
// 5?" with "5!" at a moment when GoHighLevel couldn't be read, or Command's database couldn't be read or didn't save, no
// review link could be made, so the inbox sent its usual reply and the hourly run sent the thank-you with the link later:
// two messages for one short answer. Now a short answer whose link can only be made later counts as answered (the link goes
// in the hourly run), and when the database can't even say whether they were asked, or can't take the answer, the message is
// kept and the next sweep finishes it. A long answer or a question still gets its reply.
// Client Command (Test Academy, Sydney). Everything mocked in memory. Fails on v489.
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
const DBS = { "sb-acad.test": mkDB() };
const DB = DBS["sb-acad.test"];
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
["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ida", "Jo", "Kit", "Lou", "Mia", "Ned", "Oli", "Pia", "Quin", "Rae", "Sam", "Tia", "Uma", "Val", "Wes", "Xan", "Yve", "Zoe"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+614000000" + (40 + i), email: f.toLowerCase() + "@cust.test", tags: [] }; });
let fault = null, hits = 0; const tg = [], sent = [], tagged = []; let tried = 0, LAST = null, sendAs = null, tagAs = null, noHist = false;
// the database: what happens to the next saves of a yes or a no (status running or rejected), in order. "down" answers 503 and
// "drop" loses the connection, saving nothing; "late" saves it and never answers; "ok" works. `all`: that, for every one of them.
// `blind`: reads of that card by its id fail as well. onSave runs just after a decision was tried.
let plan = [], all = null, blind = false, tries = 0, onSave = null; const statuses = {};
const DECIDE = (b) => b && ["running", "rejected"].includes(b.status);
const ok1 = () => { plan = []; all = null; blind = false; onSave = null; };
// `blip`: GoHighLevel can't read any contact from the moment the next card is made, until it is cleared.
let gone = false, blip = false, noRead = false, onCard = null; const ok2 = () => { blip = noRead = false; };
// how GoHighLevel answers a send: null takes it; a [status, message]; "hang" never answers; "drop" breaks the connection AFTER taking it
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    const dec = path === "team_actions" && m === "PATCH" && DECIDE(body); let how = "ok"; if (dec) { tries++; how = all || plan.shift() || "ok"; }
    const hook = () => { const f = onSave; onSave = null; f && f(); };
    if (fault && fault.times > 0 && fault.on(path, m, qq, body)) { fault.times--; hits++; if (fault.how !== "late") return new Response('{"message":"upstream database unavailable"}', { status: 503 }); how = "late"; }
    if (how === "down") { hook(); return new Response('{"message":"upstream database unavailable"}', { status: 503 }); }
    if (how === "drop") { hook(); throw new TypeError("network connection lost"); }
    if (blind && path === "team_actions" && m === "GET" && /(^|&)id=eq\./.test(qq)) return new Response('{"message":"upstream database unavailable"}', { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map(out1));
    if (m === "POST") { if (path === "team_actions") { if (blip) noRead = true; if (onCard) onCard(); } const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } if (how === "late") throw new TypeError("network connection lost"); return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => { Object.assign(r, body); if (path === "team_actions" && body.status) (statuses[r.id] = statuses[r.id] || []).push(body.status); }); if (how === "late") throw new TypeError("network connection lost"); return Response.json(rows.map(out1)); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = new URL(u).pathname; let mm;
    if (noHist && /^\/conversations\/(search|cv1)/.test(p) && m === "GET") return new Response('{"message":"down"}', { status: 503 });
    if (p === "/conversations/search") return Response.json({ conversations: LAST ? [{ id: "cv1", contactId: LAST.cid, lastMessageDate: Date.now() - 6e5, lastMessageDirection: "inbound" }] : [] });
    if (p === "/conversations/cv1/messages") return Response.json({ messages: { messages: LAST ? [LAST.msg] : [] } });
    if (p === "/conversations/messages" && m === "POST") { tried++;
      if (sendAs === "hang") return new Promise((ok, no) => init.signal.addEventListener("abort", () => no(new Error("aborted"))));
      if (sendAs === "drop") { sent.push(body); throw new TypeError("network connection lost"); }
      if (sendAs) return new Response(JSON.stringify({ statusCode: sendAs[0], message: sendAs[1] || "no", traceId: "8c1f-aa" }), { status: sendAs[0] });
      sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST" && body.tags.includes("ask-for-review")) {
      if (Array.isArray(tagAs)) return new Response(JSON.stringify({ message: tagAs[1] || "no" }), { status: tagAs[0] });
      tagged.push(mm[1]); CONTACTS[mm[1]].tags.push(...body.tags); if (tagAs === "drop") throw new TypeError("network connection lost"); return Response.json({ tags: body.tags }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return gone ? new Response('{"message":"Contact not found"}', { status: 404 }) : noRead ? new Response('{"message":"down"}', { status: 503 }) : Response.json({ contact: CONTACTS[mm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s113")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test" };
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
const answer = async (cid, body) => { LAST = { cid, msg: { id: "m-" + cid + "-" + (++mid), direction: "inbound", messageType: "TYPE_SMS", body, dateAdded: new Date(Date.now() - 6e4).toISOString() } }; await post({ type: "InboundMessage", contactId: cid, messageType: "SMS", message_type: "SMS", body }); };
const again = async (cid) => post({ type: "InboundMessage", contactId: cid, messageType: "SMS", message_type: "SMS", body: LAST.msg.body });
const settings = (o) => Object.assign(DB.team_settings.find((x) => x.key === "inbox").value, o);
// Command remembers for a minute that GoHighLevel was in trouble and doesn't try again; move past it
let shift = 0; { const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } }; }
const later = () => { shift += 65e3; };
const HR = 36e5;
const notes = () => tg.filter((x) => x.method === "sendMessage" && /didn't confirm this went|turned this down/.test(String(x.text)));
const ask = async (cid) => { sendAs = null; tagAs = null; later(); LAST = null; await done(cid); const c = cardsOf(cid, "review")[0]; if (!c || c.status !== "done" || to(cid).length !== 1) assert(false, "setup: " + cid + " was asked how it went (" + c?.status + ", " + to(cid).length + ")"); tg.length = 0; };
const usual = (cid) => to(cid).filter((x) => /Thursday works/.test(String(x.message || x.html)));
const links = (cid) => to(cid).filter((x) => String(x.message || x.html).includes(LINK));
const state = (cid) => DB.team_settings.find((x) => x.key === "review_first")?.value.people[cid] || {};
const clear = () => { sendAs = null; tagAs = null; noHist = false; later(); };

const all2 = (cid) => to(cid).length, H = 1.2 * HR;
const heal = () => { clear(); noRead = gone = false; fault = null; };
// the reads and saves that can fail, by what they're for
const F = {
  asks: (p, m, q) => p === "team_actions" && m === "GET" && /kind=eq\.review&/.test(q),
  links: (p, m, q) => p === "team_actions" && m === "GET" && /kind=eq\.review_link&/.test(q),
  card: (p, m, q, b) => p === "team_actions" && m === "POST" && [].concat(b)[0].params?.kind === "review_link",
  settings: (p, m, q) => p === "team_settings" && m === "GET" && /(^|&)key=eq\.inbox&/.test(q),
  record: (p, m, q) => p === "team_settings" && m === "GET" && /key=eq\.review_first&/.test(q),
  save: (p, m, q, b) => p === "team_settings" && m === "POST" && [].concat(b)[0].key === "review_first",
  claim: (p, m, q, b) => p === "team_settings" && m === "POST" && /^rf_answer:/.test([].concat(b)[0].key),
  claimRead: (p, m, q) => p === "team_settings" && m === "GET" && /key=eq\.rf_answer:/.test(q),
};
const fail = (what, how = "down", times = how === "down" ? 6 : 1) => { fault = { on: F[what], how, times }; hits = 0; };
const midday = () => { const d = new Date(Date.now()), h = +new Intl.DateTimeFormat("en-AU", { hour: "numeric", hour12: false, timeZone: "Australia/Sydney" }).format(d) % 24; if (h < 9 || h > 11) shift += ((34 - h) % 24) * HR; };
let ci = 0; const next = () => { midday(); return "ct" + (++ci); };
const nm = (cid) => CONTACTS[cid].firstName;
const settle = async (cid) => { for (let i = 0; i < 3; i++) { shift += H; later(); await hourly(); } await again(cid); };

// 1. The one in the item: the contact read fails once as "5!" arrives
{ const cid = next(); await ask(cid); noRead = true; await answer(cid, "5!"); heal();
  assert(all2(cid) === 1 && !drafts(cid).length && !cardsOf(cid, "review_link").length, "GoHighLevel can't be read as " + nm(cid) + " answers \"5!\": no usual reply is written or sent (" + drafts(cid).length + " drafted)");
  await hourly(); await again(cid);
  assert(!drafts(cid).length && all2(cid) === 1, "...nor when the same message comes round again (" + drafts(cid).length + ")");
  await settle(cid);
  assert(links(cid).length === 1 && all2(cid) === 2 && !drafts(cid).length && /Thanks so much for letting us know/.test(links(cid)[0].message), "...the hourly run sends the thank-you with the link, once: one message in all (" + (all2(cid) - 1) + ")");
  await answer(cid, "Can I book in for Thursday?");
  assert(usual(cid).length === 1, "...and their next message gets its reply as usual (" + usual(cid).length + ")"); }

// 2. The contact still can't be read in the first hourly run
{ const cid = next(); await ask(cid); noRead = true; await answer(cid, "4 thanks"); shift += H; later(); await hourly(); const n0 = all2(cid); heal(); await settle(cid);
  assert(n0 === 1 && links(cid).length === 1 && all2(cid) === 2 && !drafts(cid).length, "still unreadable an hour later: tried again the hour after, once (" + (all2(cid) - 1) + ")"); }

// 3. The database: the link cards can't be read, or the card can't be saved
for (const [what, say] of [["links", "the earlier link cards can't be read"], ["card", "the link's card can't be saved"]]) {
  const cid = next(); await ask(cid); fail(what); await answer(cid, "5!"); const h = hits; heal();
  assert(h >= 1 && all2(cid) === 1 && !drafts(cid).length, say + ": no usual reply (" + drafts(cid).length + ")");
  await settle(cid);
  assert(links(cid).length === 1 && all2(cid) === 2 && !drafts(cid).length, "...the link goes in the hourly run, once (" + (all2(cid) - 1) + ")"); }

// 4. The card's save landed without answering: it waits, the owner is shown it, and it goes once when they approve
{ const cid = next(); await ask(cid); fail("card", "late"); await answer(cid, "5!"); const h = hits; heal();
  const c = cardsOf(cid, "review_link");
  assert(h >= 1 && c.length === 1 && c[0].status === "pending" && all2(cid) === 1 && !drafts(cid).length, "the card was saved but the database never answered: no usual reply (" + drafts(cid).length + ")");
  tg.length = 0; shift += H; later(); await hourly(); const t = tg.find((x) => btn(x, "ap") === "ap:" + c[0].id); shift += H; await hourly();
  assert(!!t && tg.filter((x) => btn(x, "ap") === "ap:" + c[0].id).length === 1 && cardsOf(cid, "review_link").length === 1 && all2(cid) === 1, "...the hourly run shows the owner that card once and makes no second one (" + cardsOf(cid, "review_link").length + ")");
  await tap("ap:" + c[0].id); await tap("ap:" + c[0].id); await settle(cid);
  assert(links(cid).length === 1 && all2(cid) === 2 && !drafts(cid).length, "...approved: the link goes once (" + links(cid).length + ")"); }

// 5. The database can't say whether they were asked, or can't take the answer: kept, and the next sweep finishes it
for (const [what, how, say] of [["asks", "down", "the question card can't be read"], ["settings", "down", "the review settings can't be read"], ["record", "down", "who was asked can't be read"], ["claim", "down", "the answer can't be claimed"], ["claim", "late", "the answer is claimed but the database never says so"]]) {
  const cid = next(); await ask(cid); fail(what, how); await answer(cid, "5!"); const h = hits; heal();
  assert(h >= 1 && all2(cid) === 1 && !drafts(cid).length, say + ": no usual reply (" + drafts(cid).length + ")");
  shift += 10 * 6e4; await hourly();
  assert(links(cid).length === 1 && all2(cid) === 2 && !drafts(cid).length, "...the next sweep sends the thank-you with the link (" + links(cid).length + ")");
  await settle(cid);
  assert(all2(cid) === 2 && !drafts(cid).length && cardsOf(cid, "review_link").length === 1, "...once: one message in all (" + (all2(cid) - 1) + ")"); }

// 6. The link went but the record of it couldn't be saved
{ const cid = next(); await ask(cid); fail("save", "down", 6); await answer(cid, "5!"); const h = hits; heal(); await settle(cid);
  assert(h >= 1 && links(cid).length === 1 && all2(cid) === 2 && !drafts(cid).length, "the link went but the record couldn't be saved: nothing twice (" + (all2(cid) - 1) + ")"); }

// 7. A low answer claimed without the database saying so: the owner still hears about it, once
{ const cid = next(); await ask(cid); fail("claim", "late"); await answer(cid, "2, the wait was long"); const h = hits; heal();
  const urgent = () => tg.filter((x) => x.method === "sendMessage" && /scored their visit 2 out of 5/.test(String(x.text)) && String(x.text).includes(nm(cid))).length;
  assert(h >= 1 && !drafts(cid).length, "a low answer the database couldn't confirm: no usual reply (" + drafts(cid).length + ")");
  let told = urgent(); tg.length = 0; shift += 10 * 6e4; await hourly(); told += urgent(); tg.length = 0; await settle(cid); told += urgent();
  assert(told === 1 && cardsOf(cid, "make_it_right").length === 1 && links(cid).length === 1 && all2(cid) === 2 && !drafts(cid).length, "...the next sweep tells the owner once, with one make-it-right card, and the link goes once (" + [told, cardsOf(cid, "make_it_right").length, links(cid).length] + ")"); }

// 8. A long answer or a question still gets its reply, straight away
{ const cid = next(); await ask(cid); noRead = true; await answer(cid, "Really good thanks, everyone was lovely and the bathroom looks great, my husband is so pleased"); heal();
  assert(drafts(cid).length === 1 && /Thursday works/.test(drafts(cid)[0].params.message), "a long answer while GoHighLevel can't be read still gets its reply written (" + drafts(cid).length + ")"); }
{ const cid = next(); await ask(cid); fail("asks"); await answer(cid, "Can I book in Thursday?"); const h = hits; heal();
  assert(h >= 1 && usual(cid).length === 1, "a question while the database blips still gets its reply (" + usual(cid).length + ")"); }

// 9. Someone who was never asked, with a short message in the same blip: answered at the next sweep, once
{ const cid = next(); later(); fail("asks"); await answer(cid, "Thursday please"); heal(); shift += 10 * 6e4; await hourly(); shift += 10 * 6e4; await hourly();
  assert(usual(cid).length === 1 && all2(cid) === 1, "a short message from someone who wasn't asked is still answered, once (" + usual(cid).length + ")"); }

// 10. The contact was deleted in GoHighLevel: nothing more is tried
{ const cid = next(); await ask(cid); gone = true; await answer(cid, "5!"); heal(); await settle(cid);
  assert(state(cid).how === "gone" && all2(cid) === 1 && !cardsOf(cid, "review_link").length, "a contact deleted in GoHighLevel: nothing more is tried (" + state(cid).how + ")"); }

// 11. The hourly run never goes by default settings when the owner's can't be read
{ const cid = next(); await ask(cid); noRead = true; await answer(cid, "5!"); heal(); shift += H; later(); LAST = null; const before = DB.team_actions.length; fail("settings", "down", 9); await team("/reviews/first", {}); const h = hits, made = DB.team_actions.length - before; heal(); await team("/reviews/first", {}); await team("/reviews/first", {});
  assert(h >= 1 && made === 0 && links(cid).length === 1 && all2(cid) === 2, "the review settings can't be read in the hourly run: it does nothing, then sends the link once (" + made + ", " + links(cid).length + ")"); }

// 12. Approve first: the owner gets one card, not two
settings({ reviews: "approve" });
{ const cid = next(); clear(); LAST = null; await done(cid); const q = cardsOf(cid, "review")[0]; await tap("ap:" + q.id); noRead = true; await answer(cid, "5!"); heal();
  assert(to(cid).length === 1 && !drafts(cid).length, "on Approve first: no usual reply is drafted (" + drafts(cid).length + ")");
  await settle(cid);
  assert(cardsOf(cid, "review_link").length === 1 && cardsOf(cid, "review_link")[0].status === "pending" && !drafts(cid).length && to(cid).length === 1, "...the link's card waits for the owner from the hourly run, and nothing goes by itself (" + cardsOf(cid, "review_link").length + ")"); }

// 13. GoHighLevel's own review workflow
settings({ reviews: "auto", review_flow: "tag" });
const tags = (cid) => tagged.filter((x) => x === cid).length;
{ const cid = next(); await ask(cid); fail("claim", "late"); await answer(cid, "5!"); heal(); shift += 10 * 6e4; await hourly(); await settle(cid);
  assert(tags(cid) === 1 && all2(cid) === 1 && !drafts(cid).length, "with the review workflow: tagged once by the next sweep, no usual reply (" + tags(cid) + ")"); }
{ const cid = next(); await ask(cid); fail("save", "down", 6); await answer(cid, "5!"); heal(); await settle(cid);
  assert(tags(cid) === 1 && all2(cid) === 1 && !drafts(cid).length, "...tagged, but the record couldn't be saved: the tag isn't put on again (" + tags(cid) + ")"); }
settings({ reviews: "approve" });
{ const cid = next(); clear(); LAST = null; await done(cid); await tap("ap:" + cardsOf(cid, "review")[0].id); noRead = true; await answer(cid, "5!"); heal(); const d0 = drafts(cid).length; await settle(cid);
  const c = DB.team_actions.filter((a) => a.type === "ghl_tags" && a.params?.contact_id === cid);
  assert(!d0 && !drafts(cid).length && c.length === 1 && c[0].status === "pending" && !tags(cid), "...on Approve first: one card for the review request from the hourly run, no usual reply (" + c.length + ")"); }

const plain = tg.concat().filter((x) => x.method === "sendMessage" && RAW.test(String(x.text).replace(/https?:\S+/g, "")));
assert(!plain.length, "nothing technical in what the owner reads (" + String(plain[0]?.text || "").slice(0, 120) + ")");
console.log(`\n${n} passed, ${bad} failed`);
if (bad) { if (process.env.SHOW) console.log(errs.slice(0, 30).join("\n")); process.exit(1); }
