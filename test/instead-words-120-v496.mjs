// v496 (SHOULD 120) On Auto-send the owner sees the exact words that go. With only "Ask how it went first" switched off, approving
// a waiting 1 to 5 question sends that customer the plain Google review request straight away (v492), and the card said so but
// never what it says. Now the words are on the question's card before the tap (the app's Approvals and the older panel), they are
// what Command chat reads back before a yes, and after the tap they're on Telegram and with the question in Past decisions. What is
// shown is what goes. With GoHighLevel's review workflow the words are the workflow's own and the card says that.
// Client Command (Test Academy, Sydney). Everything mocked in memory. Fails on v495: no words anywhere.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const LINK = "https://g.page/r/test-academy-review";
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "command", review_link: LINK } }], team_actions: [] });
const DBS = { "sb-acad.test": mkDB() };
const DB = DBS["sb-acad.test"];
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/s); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  if (m[1] === "lte") return val != null && String(val) <= m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
for (let i = 1; i <= 40; i++) CONTACTS["ct" + i] = { id: "ct" + i, firstName: "Cust" + i, lastName: "Lane", phone: "+614000000" + (10 + i), email: "c" + i + "@cust.test", tags: [] };
const tg = [], sent = [], tagged = []; let LAST = null, looks = 0, writes = 0;
// What's broken right now. links: the review link cards can't be read. state: Command's record of who was asked can't be saved. contact: GoHighLevel can't read a contact. cards: the earlier review cards can't be read. save: the card's
// save answers 503 ("down") or lands and never answers ("late"). tag: the same for GoHighLevel's review tag. db: nothing in the
// database answers. inbox: the review settings can't be read. tgDown: Telegram is down.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 }), lost = () => { throw new TypeError("network connection lost"); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (m !== "GET") writes++; if (X.db) return down();
    if (X.links && path === "team_actions" && m === "GET" && /kind=eq\.review_link&/.test(qq)) return down();
    if (X.state && path === "team_settings" && m === "POST" && [].concat(body).some((r) => r.key === "review_first")) return down();
    if (X.cards && path === "team_actions" && m === "GET" && /kind=eq\.review&/.test(qq)) return down();
    if (X.inbox && path === "team_settings" && m === "GET" && (/key=eq\.inbox&/.test(qq) || !/key=(eq|like)\./.test(qq))) return down();
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const isCard = path === "team_actions" && [].concat(body).some((r) => /^(review_link|review_tag)$/.test(r.params?.kind));
      if (isCard && X.save === "down") return down();
      const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      if (isCard && X.save === "late") lost();
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { looks++;
    const p = new URL(u).pathname; let mm;
    if (p === "/conversations/search") return Response.json({ conversations: LAST ? [{ id: "cv1", contactId: LAST.cid, lastMessageDate: Date.now() - 6e5, lastMessageDirection: "inbound" }] : [] });
    if (p === "/conversations/cv1/messages") return Response.json({ messages: { messages: LAST ? [LAST.msg] : [] } });
    if (p === "/conversations/messages" && m === "POST") { if (X.send === "down") return new Response('{"message":"Cannot send"}', { status: 400 }); sent.push(body); if (X.send === "late") lost(); return Response.json({ messageId: "out" + sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST") { if (X.tag === "down") return down(); const c = CONTACTS[mm[1]], fresh = body.tags.filter((x) => !c.tags.includes(x)); if (fresh.length) tagged.push(mm[1]); c.tags.push(...fresh); if (X.tag === "late") lost(); return Response.json({ tags: c.tags }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return X.contact ? down() : CONTACTS[mm[1]] ? Response.json({ contact: CONTACTS[mm[1]] }) : new Response('{"message":"Contact not found"}', { status: 404 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { if (X.tgDown) return new Response('{"ok":false,"description":"Bad Gateway"}', { status: 502 }); tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return X.ai ? down() : Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much for coming in today.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s120")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40", ALERT_CHAT_ID: "7" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "locacad01", PUBLIC_ORIGIN: "https://test-academy.test" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b, w = acad, e = env) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 9000;
const tap = async (data) => { waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message: { message_id: 77, chat: { id: 7 }, text: "card" } } }) }), env, ctx); await drain(); };
// the clock: every step moves it on, so Command's own short memory of trouble (a minute) is over too
let shift = 0; { const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } }; }
const H = 36e5;
const hourly = async (w = acad, e = env, after = 7e4) => { shift += after; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, e, ctx); await drain(); };
const hourAt = () => +new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(new Date());
const goTo = (h) => { do shift += H / 2; while (hourAt() !== h); };
const keyOf = (e) => crypto.createHash("sha256").update("inbox:" + e.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
const done = async (cid, w = acad, e = env) => { waits.length = 0; await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(e), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "review", contact_id: cid }) }), e, ctx); await drain(); };
const to = (cid) => sent.filter((x) => x.contactId === cid), tags = (cid) => tagged.filter((x) => x === cid).length;
const cards = (cid, db = DB) => db.team_actions.filter((a) => a.params?.contact_id === cid && ["review_link", "review_tag"].includes(a.params.kind));
const says = (re) => tg.filter((x) => x.method === "sendMessage" && re.test(String(x.text)));
const gaveUp = () => says(/couldn't be made/);
const btn = (t, k) => (t?.reply_markup?.inline_keyboard || []).flat().find((b) => b.callback_data.startsWith(k + ":"))?.callback_data;
const settings = (o) => Object.assign(DB.team_settings.find((x) => x.key === "inbox").value, o);

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const WAYS = {
  "Approve first, Command's own link": [{ reviews: "approve", review_flow: "command", review_link: LINK }, "card"],
  "Approve first, GoHighLevel's review workflow": [{ reviews: "approve", review_flow: "ghl" }, "card"],
  "Auto-send, Command's own link": [{ reviews: "auto", review_flow: "command", review_link: LINK }, "sent"],
  "Auto-send, GoHighLevel's review workflow": [{ reviews: "auto", review_flow: "ghl" }, "tag"],
};
const [ACMD, AGHL, SCMD, SGHL] = Object.values(WAYS).map((x) => x[0]);
const OFF = { review_first: "off" }, ON = { review_first: "on" };
const q1 = (cid) => DB.team_actions.find((a) => a.params?.contact_id === cid && a.params.ask_first);
// the question, made by a finished job on Approve first, still waiting; then the settings of the day
const waiting = async (cid, set) => { fix(); LAST = null; shift += 7e4; if (hourAt() < 9 || hourAt() > 16) goTo(10); settings({ ...ON, ...ACMD, review_flow: set.review_flow }); await done(cid); settings({ ...set, ...OFF }); const a = q1(cid); if (!a || a.status !== "pending" || to(cid).length) assert(false, "setup: " + cid + "'s question is waiting"); tg.length = 0; return a; };
const approve = (a) => team("/actions/" + a.id + "/approve", {});
const asked = (cid) => to(cid).filter((x) => /1 to 5/.test(x.message)).length, plain = (cid) => to(cid).filter((x) => x.message.includes(LINK) && !/1 to 5/.test(x.message)).length + tags(cid);
const said = (x) => String((x.j && (x.j.note || x.j.error)) || "");
const PLAIN = /\bGHL\b|Studio|\bTy\b|\u2014|\u2013|Supabase|\b[45]\d\d\b/;

// opening Approvals: what the owner is shown for that person's question. It only reads, and never asks GoHighLevel
const open = async (a) => { const l0 = looks, w0 = writes, r = (await team("/actions?status=pending")).j.actions.find((x) => x.id === a.id) || {}; if (looks !== l0 || writes !== w0) assert(false, "opening Approvals looked in GoHighLevel or changed something"); return r; };
const past = async (a) => (await team("/actions?status=history")).j.actions.find((x) => x.id === a.id) || {};
const WORDS = (first, sms) => (first ? "Hi " + first : "Hi there") + ", thanks again for choosing Test Academy. If you have a minute, a quick Google review would really help us:\n" + LINK + (sms ? "\n" : "\n\n") + "Tess";

// The app's own Approvals screen, as the client's Command ships it
const js = await (await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/app/app.js"), env, ctx)).text();
const from = js.indexOf("const FIELDS = { ghl_reply"), till = js.indexOf("async function decide(item");
assert(from > 0 && till > from, "the client's app ships the Approvals screen");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const screen = async (history) => {
  const box = { innerHTML: "" }, node = () => ({ dataset: {}, classList: { toggle() {} }, style: {} });
  const $ = (sel) => sel === "#aList" ? box : node(), $$ = () => [], get = async (p) => (await team(p)).j;
  await new Function("VIEWS", "$", "$$", "sk", "team", "D", "bust", "still", "BY", "esc", "ic", "ago", "cmoney", "render", "modal", "toast", "refreshBadges", "phLabel", js.slice(from, till).replace('"all", apprHistory = false', '"all", apprHistory = ' + !!history) + "\nreturn VIEWS;")({}, $, $$, () => "", get, { pending: async () => (await get("/actions?status=pending")).actions }, () => {}, () => true, {}, esc, () => "", () => "1d", String, () => {}, null, null, null, () => "").approvals({ innerHTML: "" });
  return box.innerHTML; };
const onScreen = async (a, history) => (await screen(history)).split('data-id="').find((s) => s.startsWith(a.id)) || "";

// 1. A text: the words are on the card, and exactly those words go
let a = await waiting("ct1", SCMD), v = await open(a);
assert(v.goes_instead && v.goes_instead.message === WORDS("Cust1", true) && !v.goes_instead.subject, "the question's card has the words that go instead (" + JSON.stringify(v.goes_instead) + ")");
assert(v.switched_off === "Ask how it went first is switched off, so this question won't go. Approve sends them your plain Google review request instead.", "...under the line that says so");
let html = await onScreen(a), at = html.indexOf(esc(WORDS("Cust1", true)));
assert(at > html.indexOf("data-switched-off") && html.indexOf("data-switched-off") > 0 && at < html.indexOf('data-do="approve"') && /What they\u2019ll get instead/.test(html), "...and the owner sees them on the screen, between that line and Approve");
let x = await approve(a);
assert(to("ct1").length === 1 && to("ct1")[0].message === WORDS("Cust1", true) && v.goes_instead?.message === to("ct1")[0].message && !asked("ct1"), "Approve sends those exact words, once, and not the question");
let p = await past(a);
assert(p.status === "skipped" && p.result?.words?.message === to("ct1")[0].message && p.result.error === said(x) && said(x).length <= 185, "Past decisions keeps the words that went with the question");
html = await onScreen(a, true); assert(/What went to them/.test(html) && html.includes(esc(WORDS("Cust1", true))) && !/data-switched-off/.test(html), "...and shows them");

// 2. An email: its subject too
delete CONTACTS.ct2.phone; a = await waiting("ct2", SCMD); v = await open(a);
assert(v.goes_instead?.subject === "Thank you, Cust2" && v.goes_instead.message === WORDS("Cust2"), "an email's words and subject are on the card (" + v.goes_instead?.subject + ")");
html = await onScreen(a); assert(/Subject: Thank you, Cust2/.test(html), "...and on the screen");
await approve(a); const em = to("ct2")[0] || {}, flat = String(em.html || "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");
assert(to("ct2").length === 1 && em.subject === "Thank you, Cust2" && flat.includes("Hi Cust2, thanks again for choosing Test Academy. If you have a minute, a quick Google review would really help us:") && em.html.includes(LINK), "...and that's the email that goes");

// 3. Renamed in GoHighLevel, or the question's words changed on the card, after the owner saw it: what was shown still goes
a = await waiting("ct3", SCMD); v = await open(a); CONTACTS.ct3.firstName = "Someone";
await team("/actions/" + a.id + "/approve", { params: { subject: "", message: "Hi mate, how was it? 1 to 5?" } });
assert(v.goes_instead && to("ct3").length === 1 && to("ct3")[0].message === v.goes_instead.message, "a new name or edited question words don't change what was shown (" + to("ct3")[0]?.message.slice(0, 20) + ")");
a = await waiting("ct4", SCMD); delete a.params.first; v = await open(a); // a card made before this version
assert(v.goes_instead?.message === WORDS("Cust4", true), "a card already waiting when this goes live shows them too");
CONTACTS.ct5.firstName = ""; CONTACTS.ct5.contactName = ""; a = await waiting("ct5", SCMD); v = await open(a); await approve(a);
assert(v.goes_instead?.message === WORDS("", true) && to("ct5")[0]?.message === v.goes_instead.message, "somebody with no name: the same (" + v.goes_instead?.message.slice(0, 9) + ")");

// 4. On Telegram the words are under the card after the tap, and not in the small pop-up
a = await waiting("ct6", SCMD); await tap("ap:" + a.id);
let pop = tg.filter((t) => t.method === "answerCallbackQuery" && /wasn't sent/.test(t.text || "")).pop(), ed = tg.filter((t) => t.method === "editMessageText").pop();
assert(to("ct6").length === 1 && ed?.text.includes("What went to them:\n" + to("ct6")[0].message) && ed.disable_web_page_preview === true, "Telegram shows the words that went");
assert(pop && pop.text.length <= 190 && /went to them instead\.$/.test(pop.text), "...and the pop-up stays one line (" + pop?.text + ")");
a = await waiting("ct7", SCMD); a.params.tg_msg = 555; waits.length = 0;
await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, message: { message_id: 901, chat: { id: 7 }, from: { username: "owner" }, text: "send: Hey, how did we do?", reply_to_message: { message_id: 555, text: "card" } } }) }), env, ctx); await drain();
assert(to("ct7").length === 1 && to("ct7")[0].message === WORDS("Cust7", true) && says(/What went to them:/).some((t) => t.text.includes(WORDS("Cust7", true))), "...also when the owner answered the question's card with their own words, which don't go");

// 5. Command chat reads back the words that go, not the question's, and a yes covers only those words
let turn = 0; const VS = "cc000000-0000-4000-8000-000000000120";
const chat = async (args) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/operator/tool", { method: "POST", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ name: "decide_approval", arguments: { decision: "approve", ...args }, voice: { s: VS, n: ++turn, heard: args.confirm_code ? "yes" : "what's waiting?" } }) }), env, ctx); await drain(); return (await r.json().catch(() => ({}))).result || {}; };
a = await waiting("ct8", SCMD); let c = await chat({ id: a.id });
assert(c.needs_confirmation && c.read_back?.includes(WORDS("Cust8", true)) && !/reply with a number/.test(c.read_back) && !to("ct8").length, "chat reads back the review request's words, not the question's");
settings({ review_link: LINK + "/new" }); let c2 = await chat({ id: a.id, confirm_code: c.confirm_code });
assert(!to("ct8").length && c2.needs_confirmation && c2.read_back.includes(LINK + "/new"), "...a yes to words that have changed since sends nothing: the new words are read back");
settings({ review_link: LINK }); c = await chat({ id: a.id }); c2 = await chat({ id: a.id, confirm_code: c.confirm_code });
assert(to("ct8").length === 1 && to("ct8")[0].message === WORDS("Cust8", true) && String(c2.result).includes("What went to them:\n" + WORDS("Cust8", true)), "...and the yes sends them and says what went");

// 6. GoHighLevel's review workflow: its words aren't Command's to show, and the card says whose they are
a = await waiting("ct9", SGHL); v = await open(a);
assert(!v.goes_instead && /Approve sends them your plain Google review request instead, in your GoHighLevel review workflow's own words\.$/.test(v.switched_off || ""), "with GoHighLevel's review workflow the card says the words are the workflow's own (" + v.switched_off + ")");
x = await approve(a); assert(tags("ct9") === 1 && !(await past(a)).result.words, "...the tag goes on, and no words are claimed");

// 7. Nothing to show: Approve first (its own card has them), the switch on, no link set, settings or profile that can't be read
a = await waiting("ct10", ACMD); v = await open(a); assert(v.switched_off && !v.goes_instead, "Approve first: the request comes as its own card, with its own words");
settings({ ...SCMD, ...ON }); v = await open(a); assert(!v.switched_off && !v.goes_instead, "switched back on: nothing extra on the card");
settings({ ...SCMD, ...OFF, review_link: "" }); v = await open(a); assert(/won't send until/.test(v.switched_off || "") && !v.goes_instead, "no review link set: it's held as before, with no words");
settings({ ...SCMD, ...OFF }); X.inbox = true; v = await open(a); fix(); assert(v.id === a.id && !v.switched_off && !v.goes_instead, "settings that can't be read: no guess");

// 8. Nothing went: no words are claimed as sent
for (const [cid, what, brk] of [["ct11", "opted out since", (k) => { k.dnd = true; }], ["ct12", "already asked since", (k) => { k.tags.push("ask-for-review"); }]]) {
  a = await waiting(cid, SCMD); brk(CONTACTS[cid]); x = await approve(a); p = await past(a);
  assert(!to(cid).length && p.status === "skipped" && !p.result.words && /nothing else went\.$/.test(said(x)), what + ": nothing goes and no words are shown as sent (" + said(x) + ")");
}
a = await waiting("ct13", SCMD); X.send = "down"; x = await approve(a); fix(); p = await past(a);
assert(!to("ct13").length && !p.result?.words && /didn't take or confirm/.test(said(x)), "GoHighLevel turned it down: the same (" + said(x) + ")");

// 9. The older panel shows them too, and its script still reads as a script
const src = await (await import("node:fs")).promises.readFile(WC, "utf8");
assert(src.split("data-goes-instead").length >= 3, "the older panel shows the words too");
const pg = await (await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/app/app.js"), env, ctx)).text(); let okjs = true; try { new Function(pg.replace(/^\s*(import|export)\b.*$/gm, "")); } catch (e) { okjs = e.message; }
assert(okjs === true, "the app's script is sound (" + okjs + ")");
console.log(bad ? bad + " FAILED, " + n + " passed" : n + " passed, 0 failed");
process.exit(bad ? 1 : 0);
