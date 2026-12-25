// v492 (SHOULD 114) The plain review request in place of a question that's switched off. A "how did we go, 1 to 5?" waits in
// Approvals, the owner switches off only "Ask how it went first", then taps Approve. v488 rightly sent nothing, but that waiting
// question was the customer's one ask, so they never got a review request at all. Now the question isn't sent and the plain
// request takes its place, by the owner's own setting: Approve first makes one card, Auto-send sends it. One a person, ever,
// also when a save or a tag lands without answering, the owner taps twice or switches the question back on.
// Client Command (Test Academy, Sydney). Everything mocked in memory. Fails on v491.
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
const tg = [], sent = [], tagged = []; let LAST = null;
// What's broken right now. links: the review link cards can't be read. state: Command's record of who was asked can't be saved. contact: GoHighLevel can't read a contact. cards: the earlier review cards can't be read. save: the card's
// save answers 503 ("down") or lands and never answers ("late"). tag: the same for GoHighLevel's review tag. db: nothing in the
// database answers. inbox: the review settings can't be read. tgDown: Telegram is down.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 }), lost = () => { throw new TypeError("network connection lost"); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (X.db) return down();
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
  if (u.includes("services.leadconnectorhq.com")) {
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
const acad = (await import(WC + "?s114")).default;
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

// 1. The question isn't sent, and one plain request is made, by the owner's own setting
let i = 0;
for (const [way, [set, how]] of Object.entries(WAYS)) {
  const cid = "ct" + (++i), a = await waiting(cid, set);
  const x = await approve(a);
  assert(!asked(cid) && a.status === "skipped" && x.s === 200 && x.j.not_sent === true, way + ": Approve doesn't send the question, and its card is over (" + a.status + ")");
  assert(said(x).startsWith("Ask how it went first is switched off, so that question wasn't sent. ") && said(x).length <= 185 && !PLAIN.test(said(x)) && (how === "card" ? /in Approvals instead\.$/ : /went to them instead\.$/).test(said(x)), "...the owner is told, in plain words (" + said(x) + ")");
  const c = cards(cid);
  if (how === "card") {
    assert(c.length === 1 && c[0].status === "pending" && !plain(cid) && says(new RegExp("Cust" + i + "\\b")).length === 1, "...one plain request waits, shown once on Telegram, and nothing has gone (" + c.length + ")");
    assert(/in place of the 1 to 5 question/.test(c[0].reason) && !/didn't answer|answered/.test(c[0].reason) && !PLAIN.test(c[0].reason), "...the card says why it's there");
    await approve(c[0]); await approve(c[0]);
  }
  assert(plain(cid) === 1, "...the customer gets one review request" + (how === "card" ? " once the owner approves it" : "") + " (" + plain(cid) + ")");
  await approve(a); settings(ON); await approve(a); await done(cid); for (let k = 0; k < 4; k++) await hourly(acad, env, 13 * H);
  assert(!asked(cid) && plain(cid) === 1 && cards(cid).length <= 1, "...and never a second one: not on another tap, with the question back on, from the next finished job or in the hourly run (" + [asked(cid), plain(cid), cards(cid).length].join(", ") + ")");
  const past = (await team("/actions?status=history")).j.actions.find((y) => y.id === a.id);
  assert(past && past.status === "skipped" && past.result.error === said(x), "...Past decisions shows the question with the same words");
}

// 2. What they write next is an ordinary message, not a score
await hourly(); { const m = "5! thanks"; LAST = { cid: "ct1", msg: { id: "m1", direction: "inbound", messageType: "TYPE_SMS", body: m, dateAdded: new Date(Date.now() - 6e4).toISOString() } }; const n0 = to("ct1").length; waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(env), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: "ct1", messageType: "SMS", message_type: "SMS", body: m }) }), env, ctx); await drain(); LAST = null;
  assert(plain("ct1") === 1 && to("ct1").length === n0 + 1, "their reply gets the usual reply and no second link (" + (to("ct1").length - n0) + ")"); }

// 3. On Telegram
let a = await waiting("ct5", ACMD), x; await tap("ap:" + a.id);
const an = tg.filter((t) => t.method === "answerCallbackQuery" && t.text).pop(), ed = tg.filter((t) => t.method === "editMessageText" && t.text).pop(), card5 = says(/Cust5/)[0];
assert(!asked("ct5") && /that question wasn't sent\. A Google review request for them is in Approvals instead\.$/.test(an?.text || "") && !/Approved/.test(ed?.text || "Approved"), "Telegram says the question wasn't sent, never \"Approved\" (" + an?.text + ")");
assert(card5 && btn(card5, "ap") === "ap:" + cards("ct5")[0].id, "...and the plain request comes as its own card with its own buttons");
await tap(btn(card5, "ap")); await tap(btn(card5, "ap")); assert(plain("ct5") === 1 && !asked("ct5"), "...which sends it once (" + plain("ct5") + ")");

// 4. Something can't be read or saved: nothing goes, the question stays, and the next tap makes the one request
const BREAKS = { inbox: "the settings can't be read", links: "the earlier link cards can't be read", contact: "the contact can't be read", save: "the new card can't be saved" };
i = 5;
for (const [way, set] of [["Command's own link", ACMD], ["GoHighLevel's workflow", AGHL]]) for (const [k, what] of Object.entries(BREAKS)) {
  if (set === AGHL && k !== "save" && k !== "contact") continue;
  const cid = "ct" + (++i); a = await waiting(cid, set); X[k] = "down"; if (k !== "save") X[k] = true;
  x = await approve(a); fix();
  const quiet = !to(cid).length && !tags(cid) && a.status === "pending" && !cards(cid).length;
  shift += 7e4; await approve(a); const made = cards(cid).length;
  assert(x.s === 400 && quiet && /nothing was sent/.test(said(x)) && /Try approving again in a minute\.$/.test(said(x)) && said(x).length <= 185 && !PLAIN.test(said(x)) && made === 1 && a.status === "skipped" && !asked(cid), way + ", " + what + ": nothing goes and the card stays (" + said(x) + "), then one request (" + made + ")");
}

// 5. The new card's save landed but never answered: still one, the owner sees it, and the question can't go beside it
for (const [cid, set] of [["ct12", ACMD], ["ct13", AGHL]]) {
  a = await waiting(cid, set); X.save = "late"; x = await approve(a); fix();
  assert(x.s === 400 && a.status === "pending" && cards(cid).length === 1 && !to(cid).length && !says(/Cust1[23]/).length, cid + ": saved without answering: nothing goes and the question stays");
  settings(ON); X.contact = true; const y = await approve(a); fix(); const blind = asked(cid), stays = a.status; shift += 7e4; const z = await approve(a);
  assert(y.s === 400 && !blind && stays === "pending" && !asked(cid) && a.status === "skipped" && /already have a Google review request, so this question wasn't sent/.test(said(z)), "...with the question back on, it isn't sent on top of the request, nor when that can't be checked (" + said(z) + ")");
  await approve(cards(cid)[0]); assert(plain(cid) === 1 && !asked(cid), "...and the request goes once (" + plain(cid) + ")");
}
a = await waiting("ct14", ACMD); X.save = "late"; await approve(a); fix(); shift += 2e5; x = await approve(a);
assert(a.status === "skipped" && cards("ct14").length === 1 && says(/Cust14/).length === 1 && /in Approvals instead/.test(said(x)), "tapped again later: the owner is shown the card there is, not a second one (" + cards("ct14").length + ")");
// ...and when no request was made after all, the question goes as usual with the switch back on
a = await waiting("ct15", ACMD); X.save = "down"; await approve(a); fix(); settings(ON); shift += 7e4; await approve(a);
assert(asked("ct15") === 1 && a.status === "done" && !cards("ct15").length, "no request was made and the question is back on: the question goes, once (" + asked("ct15") + ")");

// 6. Auto-send with GoHighLevel's workflow: a refused tag is tried by the hourly run, straight away, and the owner is told if it never works
goTo(10); a = await waiting("ct16", SGHL); X.tag = "down"; x = await approve(a); const s16 = said(x); await hourly(); fix(); const no16 = tags("ct16"); await hourly(); await hourly(acad, env, 24 * H);
assert(!no16 && tags("ct16") === 1 && !asked("ct16") && a.status === "skipped" && /didn't take the Google review request either: Command keeps trying for 2 days\.$/.test(s16) && s16.length <= 185, "a refused tag goes on in the hourly run, once (" + s16 + ")");
goTo(10); a = await waiting("ct17", SGHL); X.tag = "late"; await approve(a); fix(); await hourly(); await hourly(acad, env, 24 * H);
assert(tags("ct17") === 1 && !gaveUp().length, "a tag taken without saying so isn't put on again (" + tags("ct17") + ")");
goTo(10); a = await waiting("ct18", SGHL); X.tag = "down"; await approve(a); for (let k = 0; k < 52; k++) await hourly(acad, env, H); const g = gaveUp(); fix(); await hourly(acad, env, 24 * H);
assert(g.length === 1 && /Cust18/.test(g[0].text) && /was due a Google review request/.test(g[0].text) && !/asked how it went/.test(g[0].text) && gaveUp().length === 1 && !tags("ct18"), "refused for 2 days: the owner is told once, and it doesn't say they were asked how it went (" + g.length + ")");
goTo(10); a = await waiting("ct19", SGHL); X.tag = "down"; X.state = true; x = await approve(a); fix(); const kept19 = a.status; settings(ON); X.tag = "late"; settings(OFF); shift += 7e4; await approve(a); fix(); await hourly();
assert(x.s === 400 && kept19 === "pending" && tags("ct19") === 1 && !asked("ct19"), "refused, and Command can't note it either: the card stays for another go (" + kept19 + ", " + tags("ct19") + ")");
goTo(10); a = await waiting("ct20", SGHL); X.state = true; X.tag = "late"; await approve(a); fix(); settings(ON); shift += 7e4; x = await approve(a);
assert(tags("ct20") === 1 && !asked("ct20") && /already have a Google review request/.test(said(x)), "...a tag that did land then keeps the question from going too (" + said(x) + ")");

// 7. What changed while it waited counts
for (const [cid, set] of [["ct21", ACMD], ["ct22", AGHL], ["ct23", SCMD], ["ct24", SGHL]]) {
  a = await waiting(cid, set); CONTACTS[cid].dnd = true; x = await approve(a); await hourly();
  assert(!to(cid).length && !tags(cid) && !cards(cid).length && a.status === "skipped" && /can't be messaged any more, so nothing else went\.$/.test(said(x)), cid + ": opted out since: nothing goes and no card is made (" + said(x) + ")");
}
for (const [cid, set] of [["ct25", ACMD], ["ct26", AGHL], ["ct27", SCMD], ["ct28", SGHL]]) {
  a = await waiting(cid, set); CONTACTS[cid].tags.push("review-left"); x = await approve(a); await hourly();
  assert(!to(cid).length && !tags(cid) && !cards(cid).length && a.status === "skipped" && /have left a review, so nothing else went\.$/.test(said(x)), cid + ": already left a review: nothing goes and no card is made");
}
// 8. Nothing can take its place: held exactly as before
a = await waiting("ct29", ACMD); settings({ review_link: "" }); x = await approve(a);
assert(x.s === 400 && a.status === "pending" && !cards("ct29").length && /^Ask how it went first is switched off, so nothing was sent\. .*approve again, or tap Reject\.$/.test(said(x)), "no review link set: the card stays and says how to send it (" + said(x) + ")");
a = await waiting("ct30", ACMD); settings({ reviews: "off" }); x = await approve(a);
assert(x.s === 400 && a.status === "pending" && !cards("ct30").length && /^Google review requests are switched off/.test(said(x)), "review requests off too: nothing is made");
settings({ ...ACMD, ...ON }); await approve(a); assert(asked("ct30") === 1 && !cards("ct30").length, "...all back on: the question goes, once");
// ...and Auto-send's own message that GoHighLevel turned down, or took without saying so: said plainly, and nothing goes twice
for (const [cid, how, want] of [["ct33", "down", 0], ["ct34", "late", 1]]) {
  a = await waiting(cid, SCMD); X.send = how; x = await approve(a); fix(); await approve(a); settings(ON); await approve(a); await hourly(); await hourly(acad, env, 49 * H); goTo(10); await hourly();
  assert(plain(cid) === want && !asked(cid) && a.status === "skipped" && /GoHighLevel didn't take or confirm the Google review request either: look in Past decisions\.$/.test(said(x)) && said(x).length <= 185, "the request on Auto-send " + (want ? "went without GoHighLevel saying so" : "was turned down") + ": the owner is told where to look, and nothing goes twice (" + plain(cid) + ", " + said(x) + ")");
}
// 9. Two taps at once, and an unanswered question that did go: as before
a = await waiting("ct31", SCMD); await Promise.all([approve(a), approve(a)]); assert(plain("ct31") === 1 && !asked("ct31"), "two taps at once: one request (" + plain("ct31") + ")");
a = await waiting("ct32", ACMD); settings(ON); await approve(a); settings(OFF); goTo(10); await hourly(acad, env, 49 * H); goTo(10); await hourly();
assert(asked("ct32") === 1 && cards("ct32").length === 1 && /didn't answer how did we go in 2 days/.test(cards("ct32")[0].reason), "a question that had already gone still gets its link card after 2 days, in the usual words");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(-12).join("\n")); process.exit(1); }
process.exit(0);
