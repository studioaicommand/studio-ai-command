// v494 (SHOULD 116) One note a day, with the reason, when GoHighLevel refuses review requests. Before v494 each person's 2 days ended
// at their own hour, so a business whose GoHighLevel refused everyone got a "couldn't be made" note an hour, and none said why. Now
// the 2 days end at 5pm there for everyone, both kinds (a job marked done that couldn't be asked about, and the review tag after
// "how did we go?") are in one note, everyone is named, and GoHighLevel's reason is in plain words.
// Client Command (Test Academy, Sydney) and Studio's own. Everything mocked in memory. Fails on v493.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const LINK = "https://g.page/r/test-academy-review";
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "ghl", review_first: "on", review_link: LINK } }], team_actions: [] });
const DBS = { "sb-acad.test": mkDB(), "sb-studio.test": mkDB() };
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
const tg = [], sent = [], tagged = [], tries = []; let LAST = null;
// What's broken right now. contact: GoHighLevel can't read a contact. no: { contact: [status, what GoHighLevel says] } when it's given
// the review tag. note: the record of the last note's day can't be read. tgDown: Telegram is down.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (X.db) return down();
    if (X.note && path === "team_settings" && m === "GET" && /key=eq\.rv_note/.test(qq)) return down();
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
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return X.contact ? down() : CONTACTS[mm[1]] ? Response.json({ contact: CONTACTS[mm[1]] }) : new Response('{"message":"Contact not found"}', { status: 404 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { if (X.tgDown) return new Response('{"ok":false,"description":"Bad Gateway"}', { status: 502 }); tg.push({ method: u.split("/").pop(), at: Date.now(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return X.ai ? down() : Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much for coming in today.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s116")).default, studio = (await import(W + "?s116")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40", ALERT_CHAT_ID: "7" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "locacad01", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", GHL_LOCATION_ID: "locstudio1", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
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
// k hours pass; the hourly run is run from 8am to 6pm there and at 2am (other night hours are only skipped to keep this quick)
const hours = async (k, w = acad, e = env) => { for (let i = 0; i < k; i++) { shift += H; const h = hourAt(); if ((h >= 8 && h <= 18) || h === 2) await hourly(w, e, 0); } };
const PLAIN = /Supabase|GHL |PATCH|POST|token|scope|\{|\b[45]\d\d\b/;
const text = (x) => String(x?.text || "").replace(/https?:\S+/g, "");

const noteDay = (x) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(x.at));
const noteHour = (x) => +new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(new Date(x.at));
const names = (x, cids) => cids.filter((c) => new RegExp("\\b" + CONTACTS[c].firstName + " Lane\\b").test(text(x)) && new RegExp("detail/" + c + "\\b").test(x?.text || ""));
const flat = (x) => text(x).replace(/\s+/g, " ").slice(0, 700);
const once = (x, re) => (String(x?.text || "").match(re) || []).length === 1;
const NOPERM = [401, "The token is not authorized for this scope."], BADKEY = [401, "Invalid JWT"], DND = [422, "Cannot message this contact: DND is active"], DOWN = [503, "upstream unavailable"], ODD = [400, "Bad Request"];
const refuse = (o) => { X.no = { ...(X.no || {}), ...o }; };
const PERM_SAYS = /isn't allowed to/g, KEY_SAYS = /doesn't accept the key/g, DND_SAYS = /they can't be messaged/g, DOWN_SAYS = /wasn't answering/g;

// 1. Five people refused at different hours of one day: one note, at 5pm on the day their 2 days are up, all five in it, and why
goTo(9); let five = ["ct1", "ct2", "ct3", "ct4", "ct5"]; for (const c of five) await ask(c);
for (const c of five) { refuse({ [c]: NOPERM }); await answer(c, "5!"); await hours(c === "ct2" ? 2 : 1); }
await hours(36); const before = gaveUp().length; while (hourAt() !== 16) await hours(1); const by4 = gaveUp().length; await hours(1);
let q = gaveUp(); const t5 = tries.length;
assert(!before && !by4 && q.length === 1 && noteHour(q[0]) === 17, "five refused at different hours of one day: nothing until 5pm that day, then one note (" + [before, by4, q.length].join(", ") + ")");
assert(q[0] && /5 review requests couldn't be made/.test(q[0].text) && names(q[0], five).length === 5, "...that names all five, with a link to each (" + names(q[0], five).length + ")");
assert(q[0] && once(q[0], PERM_SAYS) && /Private Integrations/.test(q[0].text) && /tick Contacts \(view and edit\)/.test(q[0].text), "...and says why once, with what to do (" + flat(q[0]) + ")");
assert(q[0] && !PLAIN.test(text(q[0])), "...in plain words");
await hours(72); fix(); await hours(24);
assert(gaveUp().length === 1 && tries.length === t5 && !five.some(tags), "...and never again, with nothing more tried (" + gaveUp().length + ")");

// 2. Taken on the last afternoon: tagged, and not in the note
goTo(10); tg.length = 0; await ask("ct6"); await ask("ct7"); refuse({ ct6: DOWN, ct7: DOWN }); await answer("ct6", "4"); await answer("ct7", "4"); await hours(51); refuse({ ct6: null }); await hours(1); refuse({ ct6: DOWN }); await hours(6); fix();
q = gaveUp();
assert(tags("ct6") === 1 && q.length === 1 && names(q[0], ["ct7"]).length === 1 && !/ct6\b|Cust6\b/.test(q[0].text) && once(q[0], DOWN_SAYS), "one taken that afternoon: tagged once, and only the other is in the note, with GoHighLevel not answering as why (" + tags("ct6") + ", " + flat(q[0]) + ")");

// 3. Each reason in its own words, and different reasons in one note
const why = async (cid, no) => { goTo(10); tg.length = 0; await ask(cid); refuse({ [cid]: no }); await answer(cid, "5!"); await hours(56); fix(); return gaveUp(); };
q = await why("ct8", BADKEY); assert(q.length === 1 && once(q[0], KEY_SAYS) && /Get set up/.test(q[0].text) && !PLAIN.test(text(q[0])), "the key itself isn't accepted: it says so and where to put a new one (" + flat(q[0]) + ")");
q = await why("ct9", DND); assert(q.length === 1 && once(q[0], DND_SAYS) && !/Private Integrations/.test(q[0].text), "GoHighLevel says they can't be messaged: it says that");
q = await why("ct10", [429, "Too Many Requests"]); assert(q.length === 1 && /too busy/.test(q[0].text), "GoHighLevel was too busy: it says that");
q = await why("ct11", ODD); assert(q.length === 1 && !/Why:|No reason given/.test(q[0].text) && names(q[0], ["ct11"]).length === 1 && !/Bad Request/.test(q[0].text), "no reason Command knows: the note goes without one, never GoHighLevel's raw words (" + flat(q[0]) + ")");
goTo(10); tg.length = 0; for (const c of ["ct12", "ct13", "ct14", "ct15"]) await ask(c); refuse({ ct12: NOPERM, ct13: DND, ct14: ODD, ct15: DND }); for (const c of ["ct12", "ct13", "ct14", "ct15"]) await answer(c, "5!"); await hours(56); fix(); q = gaveUp();
const part = (re) => String(q[0]?.text || "").split("\n\n").find((x) => re.test(x)) || "";
assert(q.length === 1 && /4 review requests/.test(q[0].text) && /ct13\b/.test(part(DND_SAYS)) && /ct15\b/.test(part(DND_SAYS)) && !/ct12\b|ct14\b/.test(part(DND_SAYS)) && /ct12\b/.test(part(PERM_SAYS)) && /ct14\b/.test(part(/No reason given/)), "different reasons: one note, each person under their own (" + q.length + ")");
// ...a clear no isn't covered up by GoHighLevel being down for the last tries
goTo(10); tg.length = 0; await ask("ct16"); refuse({ ct16: NOPERM }); await answer("ct16", "5!"); await hours(30); refuse({ ct16: DOWN }); await hours(26); fix(); q = gaveUp();
assert(q.length === 1 && once(q[0], PERM_SAYS), "refused for days, then GoHighLevel down for the last tries: the refusal is what the note says");

// 4. Both kinds the same day: one note
goTo(10); tg.length = 0; await ask("ct17"); refuse({ ct17: NOPERM }); await answer("ct17", "5!"); X.contact = true; await job("ct18"); X.contact = false; refuse({ ct17: NOPERM });
const jobRow = DB.team_settings.filter((x) => x.key === "review_later:ct18").length; X.contact = true; await hours(56); fix(); q = gaveUp();
assert(jobRow === 1 && q.length === 1 && /2 review requests/.test(q[0].text) && /detail\/ct17/.test(q[0].text) && /detail\/ct18/.test(q[0].text) && /look in Conversations before you ask/.test(q[0].text), "a refused tag and a job that couldn't be asked about: one note for both (" + q.length + ": " + flat(q[0]) + ")");
await hours(48); assert(gaveUp().length === 1 && !DB.team_settings.some((x) => x.key === "review_later:ct18") && to("ct18").length === 0, "...and nothing more for either");
// ...jobs marked done at different hours while GoHighLevel can't read anyone
goTo(10); tg.length = 0; X.contact = true; for (const c of ["ct19", "ct20", "ct21"]) { await job(c); await hours(2); } await hours(56); fix(); q = gaveUp();
assert(q.length === 1 && ["ct19", "ct20", "ct21"].every((c) => new RegExp("detail/" + c + "\\b").test(q[0].text)) && /Nothing was sent/.test(q[0].text) && once(q[0], DOWN_SAYS), "jobs marked done at three hours of one day: one note with all three (" + q.length + ")");

// 5. Never two in a day: Telegram was down at 5pm, so the note goes the next morning; whoever ends that day waits for the next day's
goTo(10); tg.length = 0; await ask("ct22"); await ask("ct23"); refuse({ ct22: NOPERM, ct23: NOPERM }); await answer("ct22", "5!"); await hours(24); await answer("ct23", "5!"); await hours(30); X.tgDown = true; await hours(2); X.tgDown = false;
await hours(16); q = gaveUp(); const morning = q.length === 1 && noteHour(q[0]) === 9 && /ct22/.test(q[0].text) && !/ct23/.test(q[0].text), tA = triesOf("ct23"); await hours(8); const sameDay = gaveUp().length, tB = triesOf("ct23"); await hours(26); q = gaveUp();
assert(morning && sameDay === 1, "a note that couldn't go at 5pm goes at 9am, and there's no second that day (" + [morning, sameDay].join(", ") + ")");
assert(tB > tA && q.length === 2 && /ct23/.test(q[1].text) && !/ct22/.test(q[1].text) && noteDay(q[0]) !== noteDay(q[1]), "...the other person is still tried, and is in the next day's (" + q.length + ")");
// ...the day of the last note can't be read: nobody is given up on, and it's said once it can
goTo(10); tg.length = 0; fix(); await ask("ct24"); refuse({ ct24: NOPERM }); await answer("ct24", "5!"); await hours(30); X.note = true; await hours(26); const blind = gaveUp().length; X.note = false; await hours(48);
assert(!blind && gaveUp().length === 1, "the day of the last note can't be read: no note until it can, then one (" + [blind, gaveUp().length].join(", ") + ")");

// 6. A week of refusals, a few people a day: at most one note a day, everyone in exactly one
goTo(9); fix(); tg.length = 0; const week = Array.from({ length: 12 }, (_, k) => "ct" + (25 + k)); refuse(Object.fromEntries(week.map((c) => [c, NOPERM])));
for (let d = 0; d < 4; d++) { for (const c of week.slice(d * 3, d * 3 + 3)) { await ask(c); await answer(c, "5!"); await hours(3); } await hours(24 - 9); }
await hours(96); q = gaveUp(); const days = q.map(noteDay);
assert(q.length === 4 && new Set(days).size === 4 && week.every((c) => q.filter((x) => new RegExp("detail/" + c + "\\b").test(x.text)).length === 1), "three people a day for four days: one note a day, everyone in one of them, once (" + q.length + ", " + new Set(days).size + ")");

// 7. A busy day: 25 people, everyone named, and the note fits in one message
goTo(9); fix(); tg.length = 0; const many = Array.from({ length: 25 }, (_, k) => "ct" + (40 + k)); refuse(Object.fromEntries(many.map((c) => [c, NOPERM])));
for (const c of many) await ask(c); for (const c of many) await answer(c, "5!"); while (hourAt() !== 11) shift += H / 2; await hours(24); await hours(24); await hours(8); q = gaveUp();
assert(q.length === 1 && /25 review requests/.test(q[0].text) && many.every((c) => new RegExp("\\b" + CONTACTS[c].firstName + " Lane\\b").test(q[0].text)) && q[0].text.length < 3900 && /before you ask them yourself/.test(q[0].text), "25 people in one day: one note with every name, whole (" + q.length + ", " + String(q[0]?.text || "").length + ")");
const tm = tries.length; await hours(48); assert(gaveUp().length === 1 && tries.length === tm, "...and none of them is tried or named again (" + gaveUp().length + ")");

// 8. Studio's own Command: jobs marked done at different hours, one note
fix(); await hours(24, studio, envS); goTo(10); tg.length = 0; refuse({ ct70: NOPERM, ct71: NOPERM, ct72: NOPERM }); for (const c of ["ct70", "ct71", "ct72"]) { await job(c, studio, envS); await hours(2, studio, envS); }
await hours(56, studio, envS); fix(); q = gaveUp();
assert(q.length === 1 && ["ct70", "ct71", "ct72"].every((c) => new RegExp("detail/" + c + "\\b").test(q[0].text)) && once(q[0], PERM_SAYS), "Studio's own Command: one note with all three, and why (" + q.length + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(-12).join("\n")); process.exit(1); }
