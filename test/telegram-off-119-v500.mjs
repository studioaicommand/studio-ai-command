// v500 (NICE 119) A waiting card whose feature is switched off says so on Telegram's list (/approvals), right above its buttons, and
// in Command chat's lists, like in Approvals since v493; with "Ask how it went first" off on Auto-send, the words that go in the
// question's place too (v496). Once the card is decided the line is gone from the Telegram message. Still waiting after a tap: it is
// worked out again, and said once. Nothing about what Approve and Reject do changed.
// Client Command (Test Academy, Sydney) and Studio's own. Everything mocked in memory. Fails on v499: neither said anything.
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
const tg = [], sent = [], tagged = [], MSGS = {}; let msgId = 100; let LAST = null, looks = 0, writes = 0;
// What's broken right now. links: the review link cards can't be read. state: Command's record of who was asked can't be saved. contact: GoHighLevel can't read a contact. cards: the earlier review cards can't be read. save: the card's
// save answers 503 ("down") or lands and never answers ("late"). tag: the same for GoHighLevel's review tag. db: nothing in the
// database answers. inbox: the message-reply switches can't be read. tgDown: Telegram is down.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 }), lost = () => { throw new TypeError("network connection lost"); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (m !== "GET") writes++; if (X.db) return down();
    if (X.links && path === "team_actions" && m === "GET" && /kind=eq\.review_link&/.test(qq)) return down();
    if (X.state && path === "team_settings" && m === "POST" && [].concat(body).some((r) => r.key === "review_first")) return down();
    if (X.cards && path === "team_actions" && m === "GET" && /kind=eq\.review&/.test(qq)) return down();
    if (X.inbox && path === "team_settings" && m === "GET" && /key=eq\.inbox/.test(qq)) return down();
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
  if (u.includes("api.telegram.org")) { if (X.tgDown) return new Response('{"ok":false,"description":"Bad Gateway"}', { status: 502 }); const method = u.split("/").pop(), id = body?.message_id || ++msgId; tg.push({ method, ...(body || {}), message_id: id });
    if (/^(sendMessage|editMessageText)$/.test(method)) { if (String(body.text).length > 4096) return new Response('{"ok":false,"description":"Bad Request: message is too long"}', { status: 400 }); MSGS[id] = { message_id: id, chat: { id: 7 }, text: String(body.text).trim(), keys: body.reply_markup?.inline_keyboard || [] }; }
    return Response.json({ ok: true, result: { message_id: id } }); }
  if (u.includes("api.anthropic.com")) return X.ai ? down() : Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much for coming in today.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s119")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40", ALERT_CHAT_ID: "7" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "locacad01", PUBLIC_ORIGIN: "https://test-academy.test" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b, w = acad, e = env) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 9000;
const hook = async (o, w = acad, e = env) => { waits.length = 0; const secret = crypto.createHash("sha256").update(e.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48); await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify({ update_id: ++upd, ...o }) }), e, ctx); await drain(); };
// the owner types /approvals; what comes back, by card. Then a tap on one of a message's own buttons, sent with the text Telegram has
const ask = async (w, e) => { const from = msgId; await hook({ message: { message_id: 5000 + upd, chat: { id: 7 }, from: { username: "owner" }, text: "/approvals" } }, w, e); return Object.values(MSGS).filter((m) => m.message_id > from); };
const cardMsg = (ms, a) => ms.find((m) => m.keys.flat().some((k) => k.callback_data === "ap:" + a.id)) || { text: "", keys: [] };
const tap = async (m, k, w, e) => { const data = m.keys.flat().map((x) => x.callback_data).find((x) => x.startsWith(k + ":")); if (!data) { assert(false, "setup: no " + k + " button"); return m; } const { keys, ...message } = m; await hook({ callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message } }, w, e); return MSGS[m.message_id]; };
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


const H24 = 864e5, iso = (t) => new Date(t).toISOString(), AP = "Settings \u203A Autopilot", BR = "Settings \u203A Brand & features";
const put = (id, i, type, params, db = DB) => { const a = { id: "card" + id, department: "head_of_sales", type, title: "Text to Cust" + i, reason: "why " + id, status: "pending", created_at: iso(Date.now() - H24 + i * 1e3), params: { contact_id: "ct" + i, contact_name: "Cust" + i + " Lane", channel: "sms", send_type: "SMS", subject: "", message: "Hi Cust" + i + ", a message.", drafted_at: iso(Date.now() - H24), ...params } }; db.team_actions.push(a); return a; };
const chatTool = async (name, args = {}, w = acad, e = env) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/operator/tool", { method: "POST", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ name, arguments: args }) }), e, ctx); await drain(); return (await r.json().catch(() => ({}))).result || {}; };
const inChat = async (a, ...x) => ((await chatTool("list_approvals", {}, ...x)).items || []).find((y) => y.id === a.id) || {};
const inStatus = async (a, ...x) => ((await chatTool("command_status", {}, ...x)).approvals_waiting || []).find((y) => y.id === a.id) || {};
const count = (t, s) => String(t).split(s).length - 1;
const base119 = { sms_live: true, sms: "approve", reviews: "approve", followup: "approve", review_flow: "command", review_link: LINK, review_first: "on", rebook: "on", spots: "on", due: "on", quotes: "on", invoices: "on" };

// 1. Every switch: said on Telegram and in the chat while it's off, not a word while it's on
const KINDS = [
  ["review", { kind: "review" }, { reviews: "off" }, "Google review requests are"],
  ["askr", { kind: "review", ask_first: true }, { reviews: "off" }, "Google review requests are"],
  ["link", { kind: "review_link", answered: true }, { reviews: "off" }, "Google review requests are"],
  ["spot", { kind: "spot", source: "spot_fill" }, { spots: "off" }, "Fill freed spots is"],
  ["due", { kind: "due", source: "due_visits" }, { due: "off" }, "Next-visit nudges are"],
  ["rebook", { kind: "rebook", source: "rebook" }, { rebook: "off" }, "Rebook missed appointments is"],
  ["quote", { kind: "quote", source: "quote_followups" }, { quotes: "off" }, "Quote follow-ups are"],
  ["invoice", { kind: "invoice", source: "invoice_reminders" }, { invoices: "off" }, "Invoice reminders are"],
  ["fu", { kind: "followup", step: 1 }, { followup: "off" }, "Follow-ups are"]
];
if (hourAt() < 9 || hourAt() > 16) goTo(10);
for (const [id, params, off, words] of KINDS) {
  DB.team_actions = []; settings(base119); const a = put(id, 1, "ghl_followup", params), other = put("rep" + id, 2, "ghl_reply", { inbound: "Are you open Friday?" });
  let ms = await ask(), on = cardMsg(ms, a).text;
  assert(ms.length === 2 && /a message\.$/.test(on) && !(await inChat(a)).switched_off && !(await inStatus(a)).switched_off, id + ": switched on, Telegram and the chat say nothing about it");
  settings(off); const line = words + " switched off: this won't send until " + (/ are$/.test(words) ? "they're" : "it's") + " back on (" + AP + ").", before = JSON.stringify(DB.team_actions);
  ms = await ask(); const m = cardMsg(ms, a);
  assert(m.text === on + "\n\n\u23F8\uFE0F " + line && m.keys.flat().some((k) => k.callback_data === "rj:" + a.id), "...switched off, the line is last, right above Approve and Reject (" + m.text.split("\n").pop() + ")");
  assert(cardMsg(ms, other).text && !/switched off/.test(cardMsg(ms, other).text), "...and not on the reply beside it");
  const c = await inChat(a), s = await inStatus(a);
  assert(c.switched_off === line && s.switched_off === line && c.would_do && !c.goes_instead && !(await inChat(other)).switched_off, "...the chat's list and its status say the same");
  assert(JSON.stringify(DB.team_actions) === before && !to("ct1").length, "...looking changes nothing and sends nothing");
}
DB.team_actions = [{ id: "cardwb", department: "head_of_sales", type: "winback_campaign", title: "Win back 1 past customer", status: "pending", created_at: iso(Date.now() - H24), params: { campaign_id: "wb1", subject: "Hi", message: "Hi {first_name}", people: [] } }];
DB.team_settings.push({ key: "winback", value: { sent: {}, campaigns: [] } }); await team("/winback/settings", { on: false });
const WB = "Win back past customers is switched off: this won't send until it's back on (" + BR + ").";
assert(cardMsg(await ask(), DB.team_actions[0]).text.endsWith("\n\n\u23F8\uFE0F " + WB) && (await inChat(DB.team_actions[0])).switched_off === WB, "a win-back list says win-back is switched off");
await team("/winback/settings", { on: true }); assert(!/switched off/.test(cardMsg(await ask(), DB.team_actions[0]).text), "...and nothing once it's on");

// 2. Decided: the line goes from the Telegram message, the rest of it stays
const one = (params = { kind: "followup", step: 1 }, i = 3) => { fix(); DB.team_actions = []; sent.length = 0; tg.length = 0; settings(base119); return put("x", i, "ghl_followup", params); };
let a = one(); settings({ followup: "off" }); let m = cardMsg(await ask(), a), e1 = await tap(m, "rj");
assert(a.status === "rejected" && e1.text === "Text to Cust3\n\nwhy x\n\nHi Cust3, a message.\n\n\u2716 Rejected: Text to Cust3" && !e1.keys.length, "Reject: the line is gone, the card's own words stay");
a = one(); settings({ followup: "off" }); m = cardMsg(await ask(), a); settings({ followup: "approve" }); e1 = await tap(m, "ap");
assert(a.status === "done" && to("ct3").length === 1 && !/\u23F8|won't send until/.test(e1.text) && /Hi Cust3, a message\.\n\n\u2705 Approved/.test(e1.text), "switched back on and approved from the older message: it goes, and the line that's no longer true is gone");
a = one(); settings({ followup: "off" }); m = cardMsg(await ask(), a); await team("/actions/" + a.id + "/reject", {}); e1 = await tap(m, "ap");
assert(!/won't send until/.test(e1.text) && /isn't pending any more/.test(e1.text), "decided somewhere else first: the line goes too");

// 3. Still waiting after a tap: said once, with the buttons, and it goes when the card is decided
a = one(); settings({ followup: "off" }); m = cardMsg(await ask(), a); e1 = await tap(m, "ap");
assert(a.status === "pending" && !sent.length && count(e1.text, "switched off") === 1 && /so nothing was sent\. Switch them back on/.test(e1.text) && e1.keys.length, "Approve while it's off still sends nothing, says why once, and the buttons come back");
let e2 = await tap(e1, "ap"); assert(a.status === "pending" && !sent.length && count(e2.text, "\u23F8") === 0 && e2.keys.length, "...the same on a second tap");
settings({ followup: "approve" }); e2 = await tap(e2, "ap"); assert(a.status === "done" && to("ct3").length === 1 && /\u2705 Approved: Text to Cust3$/.test(e2.text) && !/\u23F8/.test(e2.text), "...switched back on, Approve sends it, once");
a = one(); m = cardMsg(await ask(), a); assert(!/\u23F8/.test(m.text), "sent while it's on: no line"); settings({ followup: "off" });
a.params.contact_id = "ct3"; e1 = await tap(m, "ap"); assert(a.status === "pending" && count(e1.text, "switched off") === 1, "...switched off since: the tap says it, once");

// 4. A 1 to 5 question on Auto-send with "Ask how it went first" off: the words that go are there before the tap
const SAYS = (i) => "Hi Cust" + i + ", thanks again for choosing Test Academy. If you have a minute, a quick Google review would really help us:\n" + LINK + "\nTess";
const barred = (t) => t.split("\n").map((l) => ("\u2503 " + l).trim()).join("\n");
const question = async (i, set) => { sent.length = 0; DB.team_actions = []; return waiting("ct" + i, set); };
const QL = "Ask how it went first is switched off, so this question won't go. Approve sends them your plain Google review request instead";
a = await question(10, SCMD); m = cardMsg(await ask(), a);
assert(m.text.endsWith("\n\n\u23F8\uFE0F " + QL + ".\nWhat they'll get instead:\n" + barred(SAYS(10))) && /1 to 5/.test(m.text), "Telegram shows the words that go instead, before the tap, marked off from the question's");
let c = await inChat(a); assert(c.goes_instead === SAYS(10) && c.switched_off === QL + "." && (await inStatus(a)).goes_instead === SAYS(10), "...and the chat's lists have them");
e1 = await tap(m, "ap");
assert(to("ct10").length === 1 && to("ct10")[0].message === SAYS(10), "...those exact words go, once");
assert(!/\u23F8|\u2503|What they'll get instead/.test(e1.text) && /What went to them:\n/.test(e1.text) && count(e1.text, LINK) === 1 && /1 to 5/.test(e1.text), "...and after the tap the message says what went, with nothing left of what would have");
delete CONTACTS.ct11.phone; a = await question(11, SCMD); m = cardMsg(await ask(), a);
assert(/What they'll get instead:\n\u2503 Subject: Thank you, Cust11\n\u2503 Hi Cust11, [\s\S]*\n\u2503\n\u2503 Tess$/.test(m.text), "an email: its subject and its empty lines are inside the same block");
e1 = await tap(m, "rj"); assert(a.status === "rejected" && !/\u23F8|\u2503|get instead/.test(e1.text) && !to("ct11").length, "...and all of it goes on Reject");
a = await question(12, SCMD); m = cardMsg(await ask(), a); X.links = true; X.cards = true; X.state = true; e1 = await tap(m, "ap"); fix();
assert(a.status === "pending" && !to("ct12").length && e1.keys.length && count(e1.text, "What they'll get instead:") === 1 && e1.text.endsWith(barred(SAYS(12))), "couldn't be done just now: the words are still there, once, right above the buttons (" + e1.text.split("\n\n").find((x) => /Try/.test(x)) + ")");
e1 = await tap(e1, "ap"); assert(a.status !== "pending" && to("ct12").length === 1 && !/\u23F8|\u2503/.test(e1.text), "...and the next tap sends them and clears it");
a = await question(13, SGHL); m = cardMsg(await ask(), a); assert(m.text.endsWith(QL + ", in your GoHighLevel review workflow's own words.") && !(await inChat(a)).goes_instead, "with GoHighLevel's review workflow it says whose words they are");
e1 = await tap(m, "ap"); assert(tags("ct13") === 1 && !/\u23F8/.test(e1.text), "...and that goes after the tap as well");
a = await question(14, ACMD); m = cardMsg(await ask(), a); assert(/puts your plain Google review request here instead, for your OK\.$/.test(m.text), "on Approve first it says the request comes here for their OK");

// 5. A long card never pushes the line out, and nothing is longer than Telegram takes
a = one({ kind: "followup", step: 1, subject: "S".repeat(200), message: "word ".repeat(900) }); a.title = "T".repeat(300); a.reason = "r".repeat(900); settings({ followup: "off" });
m = cardMsg(await ask(), a); assert(/Follow-ups are switched off: this won't send until they're back on \(.*\)\.$/.test(m.text) && m.text.length <= 4096, "a long card keeps its line (" + m.text.length + " characters)");
a = one({ kind: "followup", step: 1, message: "We were \u23F8 closed.\n\nThe tap is switched off now." }); m = cardMsg(await ask(), a); e1 = await tap(m, "rj");
assert(e1.text.includes("We were \u23F8 closed.\n\nThe tap is switched off now."), "a message that happens to use those words keeps them");

// 6. Settings that can't be read: every card is still listed, with no guess
a = one(); settings({ followup: "off" }); X.inbox = true; m = cardMsg(await ask(), a); c = await inChat(a); fix();
assert(m.text && !/switched off/.test(m.text) && c.id === a.id && !c.switched_off, "settings that can't be read: the card is listed, and nothing is made up");

// 7. Studio's own Command: the same
const stu = (await import(W + "?s119s")).default; DBS["sb-stu.test"] = mkDB(); const SD = DBS["sb-stu.test"], senv = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-stu.test", GHL_LOCATION_ID: "locstudio1", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
a = put("stu", 20, "ghl_followup", { kind: "followup", step: 1 }, SD); SD.team_settings.find((x) => x.key === "inbox").value = { ...base119, followup: "off" };
m = cardMsg(await ask(stu, senv), a); assert(/\u23F8\uFE0F Follow-ups are switched off/.test(m.text) && /^Follow-ups are switched off/.test((await inChat(a, stu, senv)).switched_off || ""), "Studio's own Telegram and chat say it too");
console.log(bad ? bad + " FAILED, " + n + " passed" : n + " passed, 0 failed");
process.exit(bad ? 1 : 0);
