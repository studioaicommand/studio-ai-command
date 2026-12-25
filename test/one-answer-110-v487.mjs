// v487 (SHOULD 110) One answer, one message. On Auto-send, a short answer to "how did we go, 1 to 5?" ("5!") gets the thank-you
// with the review link. Before v487, when GoHighLevel didn't confirm that link (it may well have gone; the owner gets v482's
// note), the inbox treated it as if nothing was made and sent its usual reply as well, so the customer heard twice. The same
// when GoHighLevel's own review workflow is used and it didn't confirm the review tag. Now the answer counts as handled; the
// tag is tried again by the hourly run, reading the contact first; and the same answer coming back under another id (the
// webhook's stand-in id, then the sweep's real one) isn't taken for a new message. A real new message is answered as usual.
// Client Command (Test Academy, Sydney). Everything mocked in memory. Fails on v486.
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
["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ida", "Jo", "Kit", "Lou", "Mia", "Ned", "Oli", "Pia", "Quin", "Rae"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+614000000" + (40 + i), email: f.toLowerCase() + "@cust.test", tags: [] }; });
const tg = [], sent = [], tagged = []; let tried = 0, LAST = null, sendAs = null, tagAs = null, noHist = false;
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
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return noRead ? new Response('{"message":"down"}', { status: 503 }) : Response.json({ contact: CONTACTS[mm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s110")).default;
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

// 1. With nothing wrong: the link goes, once, and nothing else (as before)
await ask("ct1"); await answer("ct1", "5!");
assert(links("ct1").length === 1 && to("ct1").length === 2 && !drafts("ct1").length && !notes().length, "with GoHighLevel well: \"5!\" gets the thank-you with the link and nothing else (" + to("ct1").length + ")");

// 2. The send isn't confirmed: dropped after GoHighLevel took it, a 503, no answer at all, and turned down
const WAYS = { "dropped after GoHighLevel took it": ["drop", 1], "answered with a 503": [[503], 0], "never answered": ["hang", 0], "turned down": [[422, "Invalid phone number"], 0] };
let i = 1;
for (const [how, [as, went]] of Object.entries(WAYS)) {
  const cid = "ct" + (++i), who = CONTACTS[cid].firstName;
  await ask(cid); sendAs = as; await answer(cid, "5!"); clear();
  const c = cardsOf(cid, "review_link"), n = notes();
  assert(c.length === 1 && c[0].status === "failed" && links(cid).length === went && !drafts(cid).length && !usual(cid).length, "the link " + how + ": no usual reply is written or sent to " + who + " (" + drafts(cid).length + " drafted, " + to(cid).length + " sent)");
  assert(n.length === 1 && btn(n[0], "pb") && !tg.some((x) => btn(x, "ap")), "...the owner gets one note, with put it back (" + n.length + ")");
  tg.length = 0; await again(cid); await hourly(); shift += 2 * HR; await again(cid); await hourly(); await team("/reviews/first", {});
  assert(cardsOf(cid, "review_link").length === 1 && links(cid).length === went && !drafts(cid).length && !notes().length, "...the same message again and the next hourly runs send nothing (" + to(cid).length + ")");
  if (!went) { await tap("pb:" + c[0].id); const b = links(cid).length; await tap("ap:" + c[0].id); await tap("ap:" + c[0].id); assert(b === 0 && links(cid).length === 1 && !drafts(cid).length, "...put back and approved by the owner: the link goes once (" + links(cid).length + ")"); }
  await answer(cid, "Can I book in for Thursday?");
  assert(usual(cid).length === 1 && drafts(cid).length === 1, "...and " + who + "'s next message gets its reply as usual (" + usual(cid).length + ")");
  shift += 21 * HR; // the same time of day, near enough
  shift += HR;
}

// 3. A low answer: the owner's alert and make-it-right card as before, the link not confirmed, no usual reply
await ask("ct6"); sendAs = "drop"; await answer("ct6", "2, the wait was long"); clear();
assert(links("ct6").length === 1 && !drafts("ct6").length && cardsOf("ct6", "make_it_right").length === 1 && cardsOf("ct6", "make_it_right")[0].status === "pending", "a low answer whose link wasn't confirmed: the make-it-right card waits, no usual reply (" + drafts("ct6").length + ")");

// 4. GoHighLevel in trouble: its history can't be read either, so the webhook only has a stand-in id. The sweep comes later with the real one
await ask("ct7"); noHist = true; sendAs = [503]; await answer("ct7", "5!"); clear();
assert(cardsOf("ct7", "review_link").length === 1 && /^p-/.test(cardsOf("ct7", "review_link")[0].params.message_id) && !drafts("ct7").length, "history unreadable and the link not confirmed: no usual reply (" + drafts("ct7").length + ")");
await hourly(); shift += HR; await hourly();
assert(to("ct7").length === 1 && !drafts("ct7").length && cardsOf("ct7", "review_link").length === 1, "...the hourly sweep finds the same \"5!\" under its real id and doesn't answer it again (" + drafts("ct7").length + ")");
await ask("ct8"); sendAs = [503]; await answer("ct8", "4 thanks"); clear(); noHist = true; await again("ct8"); clear();
assert(!drafts("ct8").length && to("ct8").length === 1, "...nor the other way round: the real id first, then the stand-in (" + drafts("ct8").length + ")");
await answer("ct8", "4 thanks");
assert(drafts("ct8").length === 1, "...but the same words sent again as a real new message are answered (" + drafts("ct8").length + ")");
await ask("ct9"); noHist = true; sendAs = [503]; await answer("ct9", "3, bit slow"); clear(); await hourly();
assert(!drafts("ct9").length && cardsOf("ct9", "make_it_right").length === 1, "...a low answer the same way: one make-it-right card, no usual reply (" + drafts("ct9").length + ")");

// 5. GoHighLevel's own review workflow, on Auto-send: the tag starts it
settings({ review_flow: "tag" });
const tags = (cid) => tagged.filter((x) => x === cid).length;
await ask("ct10"); await answer("ct10", "5!");
assert(tags("ct10") === 1 && !drafts("ct10").length, "with the workflow and nothing wrong: tagged once, no usual reply (" + tags("ct10") + ")");
await ask("ct11"); tagAs = "drop"; await answer("ct11", "5!"); clear();
assert(tags("ct11") === 1 && !drafts("ct11").length && to("ct11").length === 1, "the tag taken but not confirmed: no usual reply on top of the workflow's request (" + drafts("ct11").length + ")");
await again("ct11"); shift += 1.2 * HR; await hourly(); await team("/reviews/first", {}); shift += HR; await team("/reviews/first", {});
assert(tags("ct11") === 1 && !!state("ct11").linked && !drafts("ct11").length, "...the hourly run sees the tag is on and doesn't put it on again (" + tags("ct11") + ")");
shift += 21 * HR;
await ask("ct12"); tagAs = [503]; await answer("ct12", "4!"); clear();
assert(!tags("ct12") && !drafts("ct12").length && !state("ct12").linked, "the tag refused with a 503: no usual reply, kept for the hourly run (" + drafts("ct12").length + ")");
shift += 1.2 * HR; noRead = true; await team("/reviews/first", {}); const t0 = tags("ct12"); noRead = false; later(); await team("/reviews/first", {}); await team("/reviews/first", {});
assert(t0 === 0 && tags("ct12") === 1 && !!state("ct12").linked && !drafts("ct12").length, "...not while the contact can't be read, then once (" + t0 + ", " + tags("ct12") + ")");
await ask("ct13"); tagAs = [503]; await answer("ct13", "2, the wait was long"); clear();
assert(!drafts("ct13").length && cardsOf("ct13", "make_it_right").length === 1 && !!state("ct13").low, "a low answer whose tag failed: one make-it-right card, no usual reply (" + drafts("ct13").length + ")");
await ask("ct14"); tagAs = [404, "Contact not found"]; await answer("ct14", "5!"); clear(); shift += 1.2 * HR; await team("/reviews/first", {});
assert(!tags("ct14") && !drafts("ct14").length && state("ct14").how === "gone", "a contact deleted in GoHighLevel: nothing more is tried (" + state("ct14").how + ")");
await ask("ct15"); tagAs = [503]; await answer("ct15", "Really good thanks, can you tell me when you could come back to look at the other bathroom?"); clear();
assert(usual("ct15").length === 1 && drafts("ct15").length === 1, "a longer answer with a question still gets its usual reply (" + usual("ct15").length + ")");

const plain = tg.concat().filter((x) => x.method === "sendMessage" && RAW.test(String(x.text).replace(/https?:\S+/g, "")));
assert(!plain.length, "nothing technical in what the owner reads (" + String(plain[0]?.text || "").slice(0, 120) + ")");
console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
