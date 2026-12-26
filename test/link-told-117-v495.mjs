// v495 (SHOULD 117) Told when a review link can't be made. With Command sending the review link itself, a link that couldn't be made
// because GoHighLevel couldn't read that customer was tried every hour until the question was 14 days old, then dropped with nobody
// told; the same for the review tag's card on Approve first. Now it's tried for 2 days, like a refused review tag, and the customer is
// in the owner's one note a day (5pm there) with GoHighLevel's reason; nothing more is tried after that.
// Client Command (Test Academy, Sydney). Everything mocked in memory. Fails on v494.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const LINK = "https://g.page/r/test-academy-review";
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "command", review_first: "on", review_link: LINK } }], team_actions: [] });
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
for (let i = 1; i <= 90; i++) CONTACTS["ct" + i] = { id: "ct" + i, firstName: "Cust" + i, lastName: "Lane", phone: "+614000000" + (10 + i), email: "c" + i + "@cust.test", tags: [] };
const tg = [], sent = [], tagged = [], tries = [], reads = []; let LAST = null;
// What's broken right now. contact: GoHighLevel can't read a contact (true, or [status, what it says]); gone: a contact deleted there.
// card: a review link's card can't be saved ("late": it was, but the database never answers); links: the earlier link cards can't be read. no: { contact: [status, what GoHighLevel says] } when it's given
// the review tag. note: the record of the last note's day can't be read. tgDown: Telegram is down.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (X.db) return down();
    if (X.note && path === "team_settings" && m === "GET" && /key=eq\.rv_note/.test(qq)) return down();
    if (X.links && path === "team_actions" && m === "GET" && /kind=eq\.review_link/.test(qq)) return down();
    if (X.card && path === "team_actions" && m === "POST" && [].concat(body)[0].params?.kind === "review_link") { if (X.card === "late") { X.card = "landed"; t.push({ created_at: new Date().toISOString(), ...[].concat(body)[0] }); } return down(); }
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = new URL(u).pathname; let mm;
    if (p === "/conversations/search") return Response.json({ conversations: LAST ? [{ id: "cv1", contactId: LAST.cid, lastMessageDate: Date.now() - 6e5, lastMessageDirection: "inbound" }] : [] });
    if (p === "/conversations/cv1/messages") return Response.json({ messages: { messages: LAST ? [LAST.msg] : [] } });
    if (p === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST") { if (body.tags.includes("ask-for-review")) tries.push(mm[1]); const no = (X.no || {})[mm[1]]; if (no) return new Response(JSON.stringify({ message: no[1] }), { status: no[0] }); const c = CONTACTS[mm[1]], fresh = body.tags.filter((x) => !c.tags.includes(x)); if (fresh.length) tagged.push(mm[1]); c.tags.push(...fresh); return Response.json({ tags: c.tags }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") { reads.push(mm[1]); if (X.gone === mm[1]) return new Response('{"message":"Contact not found"}', { status: 404 }); if (X.contact) return X.contact === true ? down() : new Response(JSON.stringify({ message: X.contact[1] }), { status: X.contact[0] }); return CONTACTS[mm[1]] ? Response.json({ contact: CONTACTS[mm[1]] }) : new Response('{"message":"Contact not found"}', { status: 404 }); }
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { if (X.tgDown) return new Response('{"ok":false,"description":"Bad Gateway"}', { status: 502 }); tg.push({ method: u.split("/").pop(), at: Date.now(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return X.ai ? down() : Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much for coming in today.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s117")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40", ALERT_CHAT_ID: "7" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "locacad01", PUBLIC_ORIGIN: "https://test-academy.test" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b, w = acad, e = env) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
// the clock: every step moves it on, so Command's own short memory of trouble (a minute) is over too
let shift = 0; { const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } }; }
const H = 36e5;
const hourly = async (w = acad, e = env, after = 7e4) => { shift += after; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, e, ctx); await drain(); };
const hourAt = () => +new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(new Date());
const goTo = (h) => { do shift += H / 2; while (hourAt() !== h); };
const keyOf = (e) => crypto.createHash("sha256").update("inbox:" + e.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
const post = async (b, w = acad, e = env) => { waits.length = 0; await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(e), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), e, ctx); await drain(); };
const to = (cid) => sent.filter((x) => x.contactId === cid), tags = (cid) => tagged.filter((x) => x === cid).length;
const job = async (cid, w = acad, e = env) => { shift += 7e4; await post({ event: "review", contact_id: cid }, w, e); };
const triesOf = (cid) => tries.filter((x) => x === cid).length;
const says = (re) => tg.filter((x) => x.method === "sendMessage" && re.test(String(x.text)));
const gaveUp = () => says(/couldn't be made/);
const settings = (o) => Object.assign(DB.team_settings.find((x) => x.key === "inbox").value, o);

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

let mid = 0;
const ask = async (cid) => { LAST = null; shift += 7e4; await post({ event: "review", contact_id: cid }); if (to(cid).length !== 1 || !/1 to 5/.test(to(cid)[0].message)) assert(false, "setup: " + cid + " was asked how it went (" + to(cid).length + ")"); };
const answer = async (cid, text) => { LAST = { cid, msg: { id: "m-" + cid + "-" + (++mid), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() } }; await post({ type: "InboundMessage", contactId: cid, messageType: "SMS", message_type: "SMS", body: text }); LAST = null; };
// k hours pass; the hourly run is run at these hours there (the rest are only skipped to keep this quick)
const hours = async (k, w = acad, e = env) => { for (let i = 0; i < k; i++) { shift += H; const h = hourAt(); if ([2, 9, 12, 15, 17, 18].includes(h)) await hourly(w, e, 0); } };
const PLAIN = /Supabase|GHL |PATCH|POST|token|scope|\{|\b[45]\d\d\b/;
const text = (x) => String(x?.text || "").replace(/https?:\S+/g, "");

const noteDay = (x) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(x.at));
const noteHour = (x) => +new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(new Date(x.at));
const names = (x, cids) => cids.filter((c) => new RegExp("\\b" + CONTACTS[c].firstName + " Lane\\b").test(text(x)) && new RegExp("detail/" + c + "\\b").test(x?.text || ""));
const flat = (x) => text(x).replace(/\s+/g, " ").slice(0, 700);
const once = (x, re) => (String(x?.text || "").match(re) || []).length === 1;
const NOPERM = [401, "The token is not authorized for this scope."];
const PERM_SAYS = /isn't allowed to/g, DOWN_SAYS = /GoHighLevel wasn't answering/g;
const links = (cid) => to(cid).filter((x) => String(x.message || x.html).includes(LINK)).length, readsOf = (cid) => reads.filter((x) => x === cid).length;
const cards = (cid, kind) => DB.team_actions.filter((a) => a.params?.contact_id === cid && a.params.kind === kind);
const btns = (t) => (t?.reply_markup?.inline_keyboard || []).flat(), shown = (id) => tg.filter((x) => btns(x).some((b) => b.callback_data === "ap:" + id)).length;
const until = async (h) => { do await hours(1); while (hourAt() !== h); };

// 1. The one in the item: Command sends the link itself, and GoHighLevel can't read them for 2 days
goTo(10); await ask("ct1"); X.contact = true; await answer("ct1", "5!"); await hours(48); const early = gaveUp().length; await until(17);
let q = gaveUp(); const n1 = readsOf("ct1");
assert(!early && q.length === 1 && noteHour(q[0]) === 17, "GoHighLevel can't read them for 2 days: nothing until 5pm that day, then one note (" + [early, q.length].join(", ") + ")");
assert(q[0] && names(q[0], ["ct1"]).length === 1 && /<b>A review request couldn't be made/.test(q[0].text) && /asked how it went, but the Google review request that follows couldn't be made/.test(q[0].text) && once(q[0], DOWN_SAYS), "...that names them, says what didn't happen and why (" + flat(q[0]) + ")");
assert(q[0] && /No review request was sent/.test(q[0].text) && !/look in Conversations/.test(q[0].text) && !PLAIN.test(text(q[0])), "...says nothing went, in plain words");
await hours(72); const n2 = readsOf("ct1"); fix(); await hours(24 * 13);
assert(gaveUp().length === 1 && n2 === n1 && links("ct1") === 0 && !cards("ct1", "review_link").length, "...then nothing more is tried, also once GoHighLevel is back, and it's never said again (" + [gaveUp().length, n2 - n1, links("ct1")].join(", ") + ")");
await answer("ct1", "Can I book in for Thursday?"); assert(to("ct1").length === 2, "...and their next message still gets its reply");

// 2. Readable again within the 2 days: the link goes once, and there's no note
goTo(10); tg.length = 0; await ask("ct2"); X.contact = true; await answer("ct2", "5!"); await hours(51); fix(); await hours(72);
assert(links("ct2") === 1 && to("ct2").length === 2 && !gaveUp().length, "readable again on the last afternoon: the link goes once, no note (" + [links("ct2"), gaveUp().length].join(", ") + ")");

// 3. They never answered: the 2 days begin at the first try, 2 days after the question; and the key isn't allowed to read contacts
goTo(10); tg.length = 0; await ask("ct3"); X.contact = NOPERM; await hours(72); const mid3 = gaveUp().length; await hours(48); q = gaveUp(); fix(); await hours(72);
assert(!mid3 && q.length === 1 && gaveUp().length === 1 && names(q[0], ["ct3"]).length === 1 && once(q[0], PERM_SAYS) && links("ct3") === 0, "no answer and a key that can't read contacts: tried for 2 days from the first try, then one note with what to tick (" + [mid3, q.length].join(", ") + ")");

// 4. Asked nearly 14 days ago when they answer: still followed to the end, not dropped
goTo(10); tg.length = 0; await ask("ct4"); shift += 24 * H; { const a = cards("ct4", "review")[0]; a.decided_at = a.created_at = new Date(Date.now() - 13.5 * 24 * H).toISOString(); } X.contact = true; await answer("ct4", "4 thanks"); await hours(58); q = gaveUp(); fix(); await hours(48);
assert(q.length === 1 && gaveUp().length === 1 && /detail\/ct4\b/.test(q[0].text) && links("ct4") === 0, "answered on day 13: the owner is still told, once (" + q.length + ")");

// 5. A job that couldn't be asked about ends the same day: one note for both
goTo(10); tg.length = 0; await ask("ct5"); X.contact = true; await answer("ct5", "5!"); await job("ct6"); await hours(58); q = gaveUp(); fix(); await hours(48);
assert(q.length === 1 && gaveUp().length === 1 && /2 review requests/.test(q[0].text) && /detail\/ct5\b/.test(q[0].text) && /detail\/ct6\b/.test(q[0].text) && !links("ct5") && !to("ct6").length, "a link and a job marked done the same day: one note for both (" + q.length + ")");

// 6. Deleted in GoHighLevel meanwhile, or opted out: not in a note
goTo(10); tg.length = 0; await ask("ct7"); X.contact = true; await answer("ct7", "5!"); await hours(30); X.contact = false; X.gone = "ct7"; await hours(72); fix();
assert(!gaveUp().length && !links("ct7"), "deleted in GoHighLevel meanwhile: no note, nothing sent");

// 7. Telegram was down at 5pm and GoHighLevel is back before the owner could be told: the link goes instead of the note
goTo(10); tg.length = 0; await ask("ct8"); X.contact = true; await answer("ct8", "5!"); await hours(30); X.tgDown = true; await until(17); if (!DB.team_settings.find((x) => x.key === "review_first").value.people.ct8.tag_over) await until(17); fix(); await hours(72);
assert(links("ct8") === 1 && !gaveUp().length, "the note couldn't reach the owner and GoHighLevel is back by morning: the link goes, once, and no note says it didn't (" + [links("ct8"), gaveUp().length].join(", ") + ")");
// ...still unreadable the next morning: the note goes at 9am, once
goTo(10); tg.length = 0; await ask("ct9"); X.contact = true; await answer("ct9", "5!"); await hours(48); X.tgDown = true; await until(17); X.tgDown = false; await hours(30); q = gaveUp(); fix(); await hours(48);
assert(q.length === 1 && noteHour(q[0]) === 9 && gaveUp().length === 1 && !links("ct9"), "...still unreadable by morning: the note goes at 9am, once (" + q.length + ")");

// 8. Command's own database: the link's card can't be saved for 2 days; and one whose save landed without answering
goTo(10); tg.length = 0; await ask("ct10"); X.card = true; await answer("ct10", "5!"); await hours(56); q = gaveUp();
const back8 = !q.length; fix(); await hours(24);
assert(back8 && links("ct10") === 1 && !gaveUp().length, "the link's card can't be saved, but GoHighLevel can read them: one more go before the owner is told, and it goes (" + [q.length, links("ct10")].join(", ") + ")");
goTo(10); tg.length = 0; await ask("ct11"); X.card = true; await answer("ct11", "5!"); await hours(100); q = gaveUp(); fix(); await hours(48);
assert(q.length === 1 && gaveUp().length === 1 && /Command's own database wasn't answering/.test(q[0].text) && !links("ct11"), "...still not saved a day later: one note that says it's Command's database (" + q.length + ")");
goTo(10); tg.length = 0; await ask("ct12"); X.card = "late"; await answer("ct12", "5!"); X.links = true; await hours(48); await until(17); fix(); await hours(24); const c12 = cards("ct12", "review_link");
assert(c12.length === 1 && shown(c12[0].id) === 1 && !gaveUp().length && !links("ct12"), "a card that was saved after all: the owner is shown it once, never told it couldn't be made (" + [c12.length, shown(c12[0]?.id), gaveUp().length].join(", ") + ")");

// 9. More people than one hour's tries: everyone is in the one note, once
goTo(9); tg.length = 0; const many = Array.from({ length: 23 }, (_, k) => "ct" + (20 + k)); for (const c of many) await ask(c); X.contact = true; for (const c of many) await answer(c, "5!"); await hours(48); await until(17); await hours(1); q = gaveUp(); fix(); await hours(72);
assert(q.length === 1 && gaveUp().length === 1 && /23 review requests/.test(q[0].text) && many.every((c) => new RegExp("\\b" + CONTACTS[c].firstName + " Lane\\b").test(q[0].text)) && !many.some(links), "23 people at once: one note with every name, nothing sent after it (" + q.length + ")");

// 10. Approve first: the link's card, and the review tag's card with GoHighLevel's own workflow
for (const [flow, kind, ids] of [["command", "review_link", ["ct50", "ct51"]], ["ghl", "review_tag", ["ct52", "ct53"]]]) {
  settings({ reviews: "approve", review_flow: flow }); goTo(10); tg.length = 0;
  for (const c of ids) { LAST = null; shift += 7e4; await post({ event: "review", contact_id: c }); const a = cards(c, "review")[0]; const d = await team("/actions/" + a?.id + "/approve", {}); if (to(c).length !== 1) assert(false, "setup: " + c + " was asked (" + d.s + ", " + to(c).length + ")"); }
  X.contact = true; await answer(ids[0], "5!"); await answer(ids[1], "5!"); await hours(56); q = gaveUp(); X.contact = false; await hours(72);
  assert(q.length === 1 && gaveUp().length === 1 && names(q[0], ids).length === 2 && once(q[0], DOWN_SAYS) && !ids.some((c) => cards(c, kind).length || tags(c)) && ids.every((c) => to(c).length === 1), "Approve first, " + (flow === "command" ? "Command's link" : "GoHighLevel's workflow") + ": one note for both, and no card after it (" + q.length + ")");
}

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { if (process.env.SHOW) console.log(errs.slice(-12).join("\n")); process.exit(1); }
