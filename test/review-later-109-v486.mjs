// v486 (SHOULD 109) A job marked done while GoHighLevel or the database can't answer keeps its review ask. Before v486, when the
// contact couldn't be read, the earlier review cards couldn't be read, the card couldn't be saved or GoHighLevel didn't take the
// review tag, no ask was made, nobody was told, and it never came back (the webhook comes once). Now the contact is noted and the
// hourly run asks again (9am to 6pm there) for 2 days: one ask a person at most, also when the webhook comes again meanwhile or a
// save landed without answering; opted out, already asked, gone or switched off still count; after 2 days the owner is told once.
// Client Command (Test Academy, Sydney) and Studio's own. Everything mocked in memory. Fails on v485.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const LINK = "https://g.page/r/test-academy-review";
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "command", review_link: LINK } }], team_actions: [] });
const DBS = { "sb-acad.test": mkDB(), "sb-studio.test": mkDB() };
const DB = DBS["sb-acad.test"], SDB = DBS["sb-studio.test"];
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
const tg = [], sent = [], tagged = [];
// What's broken right now. contact: GoHighLevel can't read a contact. cards: the earlier review cards can't be read. save: the card's
// save answers 503 ("down") or lands and never answers ("late"). tag: the same for GoHighLevel's review tag. db: nothing in the
// database answers. inbox: the review settings can't be read. tgDown: Telegram is down.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 }), lost = () => { throw new TypeError("network connection lost"); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (X.db) return down();
    if (X.cards && path === "team_actions" && m === "GET" && /kind=eq\.review&/.test(qq)) return down();
    if (X.inbox && path === "team_settings" && m === "GET" && (/key=eq\.inbox&/.test(qq) || !/key=(eq|like)\./.test(qq))) return down();
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const isCard = path === "team_actions" && [].concat(body).some((r) => /^(review|review_tag)$/.test(r.params?.kind));
      if (isCard && X.save === "down") return down();
      const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      if (isCard && X.save === "late") lost();
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = new URL(u).pathname; let mm;
    if (p === "/conversations/search") return Response.json({ conversations: [] });
    if (p === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST") { if (X.tag === "down") return down(); const c = CONTACTS[mm[1]], fresh = body.tags.filter((x) => !c.tags.includes(x)); if (fresh.length) tagged.push(mm[1]); c.tags.push(...fresh); if (X.tag === "late") lost(); return Response.json({ tags: c.tags }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return X.contact ? down() : CONTACTS[mm[1]] ? Response.json({ contact: CONTACTS[mm[1]] }) : new Response('{"message":"Contact not found"}', { status: 404 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { if (X.tgDown) return new Response('{"ok":false,"description":"Bad Gateway"}', { status: 502 }); tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return X.ai ? down() : Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much for coming in today.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s109")).default, studio = (await import(W + "?s109")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40", ALERT_CHAT_ID: "7" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "locacad01", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", GHL_LOCATION_ID: "locstudio1", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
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
const cards = (cid, db = DB) => db.team_actions.filter((a) => a.params?.contact_id === cid && ["review", "review_tag"].includes(a.params.kind));
const notes = (cid, db = DB) => db.team_settings.filter((r) => r.key === "review_later:" + cid);
const says = (re) => tg.filter((x) => x.method === "sendMessage" && re.test(String(x.text)));
const gaveUp = () => says(/couldn't be made/);
const btn = (t, k) => (t?.reply_markup?.inline_keyboard || []).flat().find((b) => b.callback_data.startsWith(k + ":"))?.callback_data;
const settings = (o) => Object.assign(DB.team_settings.find((x) => x.key === "inbox").value, o);

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. Each way it can fail, in each way the ask is made: nothing at the time, one ask in the hourly run once it's back, never two
let i = 0;
const WAYS = {
  "Auto-send, how did we go": [{ reviews: "auto", review_flow: "command", review_first: "on" }, (cid) => to(cid).length, (cid) => /1 to 5/.test(to(cid)[0]?.message)],
  "Approve first, how did we go": [{ reviews: "approve", review_flow: "command", review_first: "on" }, (cid) => cards(cid).length, (cid) => cards(cid)[0].status === "pending" && !to(cid).length && says(new RegExp(CONTACTS[cid].firstName + "\\b")).length === 1],
  "Auto-send, the review request": [{ reviews: "auto", review_flow: "command", review_first: "off" }, (cid) => to(cid).length, (cid) => to(cid)[0]?.message.includes(LINK)],
  "Auto-send, GoHighLevel's review workflow": [{ reviews: "auto", review_flow: "ghl", review_first: "off" }, (cid) => tags(cid), (cid) => !cards(cid).length && !to(cid).length],
};
const BREAKS = { contact: ["the contact can't be read", true], cards: ["the earlier cards can't be read", true], save: ["the card can't be saved", "down"], tag: ["GoHighLevel refuses the tag", "down"], ai: ["the message can't be written", true] };
for (const [way, [set, count, right]] of Object.entries(WAYS)) for (const [k, [what, v]] of Object.entries(BREAKS)) {
  const flow = set.review_flow === "ghl"; if (flow ? k !== "tag" : k === "tag" || (k === "ai" && set.review_first === "on")) continue;
  const cid = "ct" + (++i); settings(set); tg.length = 0;
  X[k] = v; await done(cid); await done(cid); const first = count(cid), noted = notes(cid).length; await hourly(); const still = count(cid); fix();
  await hourly(); const later = count(cid), ok = later === 1 && right(cid);
  await hourly(); await done(cid); await hourly();
  assert(!first && !still && noted === 1 && ok && count(cid) === 1 && cards(cid).length <= 1 && !notes(cid).length && !gaveUp().length, way + ", " + what + ": nothing then, one ask in the hourly run, never a second (" + [first, still, later, count(cid)].join(", ") + ")");
}

// 2. The save (or the tag) landed but never answered: still one
settings(WAYS["Auto-send, how did we go"][0]); tg.length = 0;
X.save = "late"; await done("ct21"); fix(); const lateSent = to("ct21").length; await done("ct21"); await hourly(acad, env, 2e5);
let q = says(/This was on Auto-send but has not gone/);
assert(!lateSent && !to("ct21").length && cards("ct21").length === 1 && q.length === 1 && btn(q[0], "ap"), "a card whose save landed unseen: not a second card, the owner is shown the one there is (" + cards("ct21").length + ", " + q.length + ")");
tg.length = 0; await hourly(); await tap(btn(q[0], "ap") || "ap:none"); await tap(btn(q[0], "ap") || "ap:none"); await hourly();
assert(to("ct21").length === 1 && !says(/has not gone/).length, "...and it goes once, on their tap (" + to("ct21").length + ")");
settings(WAYS["Auto-send, GoHighLevel's review workflow"][0]);
X.tag = "late"; await done("ct22"); fix(); await hourly(); await hourly();
assert(tags("ct22") === 1 && !notes("ct22").length, "a tag GoHighLevel took without saying so isn't put on again (" + tags("ct22") + ")");
settings({ reviews: "approve", review_flow: "ghl", review_first: "off" }); tg.length = 0;
X.save = "down"; await done("ct23"); fix(); await hourly(); await hourly();
assert(cards("ct23").length === 1 && says(/Google review request to/).length === 1 && !tags("ct23"), "Approve first with GoHighLevel's workflow, the card can't be saved: one card later, and no tag until they approve (" + cards("ct23").length + ")");

// 3. The webhook comes again once it's back, before the hourly run: that's the one ask
settings(WAYS["Auto-send, how did we go"][0]);
X.contact = true; await done("ct24"); fix(); shift += 7e4; await done("ct24"); const one = to("ct24").length; await hourly();
assert(one === 1 && to("ct24").length === 1 && !notes("ct24").length, "the job marked done again meanwhile: asked then, and the hourly run adds nothing (" + to("ct24").length + ")");
X.contact = true; await done("ct25"); fix(); shift += 7e4; await Promise.all([done("ct25"), done("ct25"), hourly()]); await hourly();
assert(to("ct25").length === 1 && cards("ct25").length === 1, "two webhooks and the hourly run at once make one ask between them (" + to("ct25").length + ", " + cards("ct25").length + ")");

// 4. Only 9am to 6pm there
X.contact = true; await done("ct26"); fix(); goTo(18); await hourly(); goTo(3); await hourly(); goTo(8); await hourly(); const night = to("ct26").length; goTo(9); await hourly();
assert(!night && to("ct26").length === 1, "nothing goes in the evening or at night; it goes at 9am (" + night + ", " + to("ct26").length + ")");

// 5. What changed meanwhile counts
X.contact = true; for (const c of ["ct27", "ct28", "ct29", "ct30"]) await done(c); fix();
CONTACTS.ct27.dnd = true; CONTACTS.ct28.tags.push("review-left"); const gone = CONTACTS.ct29; delete CONTACTS.ct29; tg.length = 0; await hourly();
assert(!to("ct27").length && !to("ct28").length && !to("ct29").length && to("ct30").length === 1 && !["ct27", "ct28", "ct29", "ct30"].some((c) => notes(c).length) && !says(/review|how it went|1 to 5/i).length, "opted out, already reviewed or deleted since: not asked; the other one is");
CONTACTS.ct29 = gone;
X.contact = true; await done("ct31"); fix(); settings({ reviews: "off" });
X.inbox = true; await hourly(); fix(); const unread = to("ct31").length + cards("ct31").length, kept = notes("ct31").length; await hourly(); settings({ reviews: "auto" }); await hourly();
assert(!unread && kept === 1 && !to("ct31").length && !cards("ct31").length && !notes("ct31").length, "review requests switched off since: never asked, also when the settings can't be read (" + unread + ", " + kept + ")");

// 6. Still down after 2 days: the owner is told once, and nothing goes later
goTo(16); tg.length = 0; X.contact = true; await done("ct32"); /* v494 the 2 days end at 5pm there */ await done("ct33"); await hourly(acad, env, 24 * H); const early = gaveUp().length;
X.contact = true; X.tgDown = true; await hourly(acad, env, 25 * H); X.tgDown = false; await hourly(); fix(); await hourly(); await done("ct40"); await hourly(acad, env, 24 * H);
q = gaveUp();
assert(!early && q.length === 1 && /2 review requests couldn't be made/.test(q[0].text) && /contacts\/detail\/ct32/.test(q[0].text) && /contacts\/detail\/ct33/.test(q[0].text) && /Nothing was sent/.test(q[0].text) && !/Supabase|GHL |\b50\d\b/.test(q[0].text), "after 2 days the owner is told once, with a link to each person, also when Telegram was down the first time (" + early + ", " + q.length + ": " + String(q[0]?.text || "").replace(/\s+/g, " ").slice(0, 260) + ")");
assert(!to("ct32").length && !to("ct33").length && !notes("ct32").length && !notes("ct33").length && to("ct40").length === 1, "...and nothing goes to them once it's back; the next job is asked as usual");
goTo(16); settings(WAYS["Auto-send, GoHighLevel's review workflow"][0]); tg.length = 0; X.tag = "down"; await done("ct34"); await hourly(acad, env, 24 * H); X.contact = true; await hourly(acad, env, 25 * H); fix();
assert(gaveUp().length === 1 && /look in Conversations before you ask/.test(gaveUp()[0].text) && !/Nothing was sent/.test(gaveUp()[0].text), "a tag that may have been taken: the owner is told to look first");

// 7. The database not answering at all: it can't be noted, so the owner hears straight away
settings(WAYS["Auto-send, how did we go"][0]); tg.length = 0; X.db = true; await done("ct35"); fix(); await hourly();
assert(gaveUp().length === 1 && /isn't answering/.test(gaveUp()[0].text) && /ct35/.test(gaveUp()[0].text) && !to("ct35").length, "the whole database down: the owner is told at once (" + gaveUp().length + ")");

// 8. A long outage never costs the others: at most a few tries an hour, and everyone is asked in the end
X.contact = true; const many = ["ct36", "ct37", "ct38", "ct39"]; for (const c of many) await done(c); await hourly(); fix(); await hourly();
assert(many.every((c) => to(c).length === 1 && !notes(c).length), "four people from one outage are each asked once (" + many.map((c) => to(c).length).join(", ") + ")");

// 9. Studio's own Command: the same
const sq = () => to("ct1").length, was = sq();
X.contact = true; await done("ct1", studio, envS); fix(); const s0 = cards("ct1", SDB).length; await hourly(studio, envS); await hourly(studio, envS);
assert(!s0 && cards("ct1", SDB).length === 1 && sq() === was + 1 && !notes("ct1", SDB).length, "Studio's own review request is asked later, once (" + (sq() - was) + ")");
const again = cards("ct1", SDB)[0]; assert(again && again.params.message.includes(LINK), "...with the review link");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(-12).join("\n")); process.exit(1); }
