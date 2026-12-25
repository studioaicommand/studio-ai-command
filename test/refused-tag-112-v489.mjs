// v489 (SHOULD 112) The owner is told when GoHighLevel keeps refusing a review request. On Auto-send with GoHighLevel's own review
// workflow, the request after "how did we go?" is the ask-for-review tag. Before v489, when GoHighLevel kept refusing that tag, the
// hourly run tried until the question was 14 days old, then stopped, and nobody was told. Now it tries for 2 days, then the owner
// gets one plain note with a link to each person, and nothing more is tried, also when Command's own record couldn't be saved.
// Client Command (Test Academy, Sydney). Everything mocked in memory. Fails on v488.
// v494 (SHOULD 116) the 2 days end at 5pm there, so the clock in 1 and 4 now reaches 5pm before it looks; every check is unchanged.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const LINK = "https://g.page/r/test-academy-review";
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "ghl", review_first: "on", review_link: LINK } }], team_actions: [] });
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
const tg = [], sent = [], tagged = [], tries = []; let LAST = null;
// What's broken right now. contact: GoHighLevel can't read a contact. tag: GoHighLevel answers the review tag with this status
// ("late": it takes it and never answers). only: just for these contacts. state: Command's record of who was asked can't be saved.
// told: the rf_told rows can't be read. tgDown: Telegram is down.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 }), lost = () => { throw new TypeError("network connection lost"); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (X.db) return down();
    if (X.told && path === "team_settings" && m === "GET" && /key=eq\.rf_told:/.test(qq)) return down();
    if (X.state && path === "team_settings" && m === "POST" && [].concat(body).some((r) => r.key === "review_first")) return down();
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
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST") { if (body.tags.includes("ask-for-review")) tries.push(mm[1]); const on = X.tag && (!X.only || X.only.includes(mm[1])); if (on && X.tag !== "late") return new Response('{"message":"The token does not have access to this resource"}', { status: X.tag }); const c = CONTACTS[mm[1]], fresh = body.tags.filter((x) => !c.tags.includes(x)); if (fresh.length) tagged.push(mm[1]); c.tags.push(...fresh); if (on && X.tag === "late") lost(); return Response.json({ tags: c.tags }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return X.contact ? down() : CONTACTS[mm[1]] ? Response.json({ contact: CONTACTS[mm[1]] }) : new Response('{"message":"Contact not found"}', { status: 404 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { if (X.tgDown) return new Response('{"ok":false,"description":"Bad Gateway"}', { status: 502 }); tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return X.ai ? down() : Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much for coming in today.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s112")).default;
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
const triesOf = (cid) => tries.filter((x) => x === cid).length;
const says = (re) => tg.filter((x) => x.method === "sendMessage" && re.test(String(x.text)));
const gaveUp = () => says(/couldn't be made/);
const settings = (o) => Object.assign(DB.team_settings.find((x) => x.key === "inbox").value, o);

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

let mid = 0;
const state = (cid) => DB.team_settings.find((x) => x.key === "review_first")?.value.people[cid] || {};
const ask = async (cid) => { fix(); LAST = null; shift += 7e4; await post({ event: "review", contact_id: cid }); if (to(cid).length !== 1 || !/1 to 5/.test(to(cid)[0].message)) assert(false, "setup: " + cid + " was asked how it went (" + to(cid).length + ")"); };
const answer = async (cid, text) => { LAST = { cid, msg: { id: "m-" + cid + "-" + (++mid), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() } }; await post({ type: "InboundMessage", contactId: cid, messageType: "SMS", message_type: "SMS", body: text }); LAST = null; };
// k hours pass; the hourly run is run from 8am to 6pm there and at 2am (other night hours are only skipped to keep this quick)
const hours = async (k) => { for (let i = 0; i < k; i++) { shift += H; const h = hourAt(); if ((h >= 8 && h <= 18) || h === 2) await hourly(acad, env, 0); } };
const PLAIN = /Supabase|GHL |PATCH|POST|token|\{|\b[45]\d\d\b/;
const text = (x) => String(x?.text || "").replace(/https?:\S+/g, "");

// 1. Refused for days after an answer: 2 days of tries, one note, then nothing, whatever happens later
goTo(15); await ask("ct1"); X.tag = 403; await answer("ct1", "5!"); const first = triesOf("ct1");
await hours(24); X.tag = 403; const day1 = gaveUp().length, t1 = triesOf("ct1"); await hours(22); const day2 = gaveUp().length; await hours(4);
let q = gaveUp(); const t2 = triesOf("ct1");
assert(first === 1 && t1 > 5 && !day1 && !day2, "refused after \"5!\": tried again in working hours, and no note in the first 2 days (" + [t1, day1, day2].join(", ") + ")");
assert(q.length === 1 && /A review request couldn't be made/.test(q[0].text) && /Cust1 Lane/.test(q[0].text) && /contacts\/detail\/ct1/.test(q[0].text) && /tried for 2 days and has stopped/.test(q[0].text) && /look in Conversations before you ask/.test(q[0].text), "after 2 days the owner is told once, by name, with a link (" + q.length + ": " + text(q[0]).replace(/\s+/g, " ").slice(0, 330) + ")");
assert(q[0] && !PLAIN.test(text(q[0])), "...in plain words");
await hours(24); const t3 = triesOf("ct1"); fix(); await hours(24 * 5); await team("/reviews/first", {});
assert(t3 === t2 && triesOf("ct1") === t2 && !tags("ct1") && gaveUp().length === 1 && to("ct1").length === 1, "...then no more tries and no second note, also once GoHighLevel takes tags again (" + [t2, triesOf("ct1"), tags("ct1"), gaveUp().length].join(", ") + ")");
await answer("ct1", "Can I book in for Thursday?");
assert(to("ct1").length === 2 && !tags("ct1"), "...and their next message gets its reply as usual (" + to("ct1").length + ")");

// 2. Taken on day 1: tagged once, no note
goTo(10); tg.length = 0; await ask("ct2"); X.tag = 503; await answer("ct2", "4 thanks"); await hours(24); fix(); await hours(72);
assert(tags("ct2") === 1 && !gaveUp().length, "refused, then taken a day later: tagged once and no note (" + tags("ct2") + ", " + gaveUp().length + ")");
// ...and taken on the last try, 2 days on
goTo(10); tg.length = 0; await ask("ct3"); X.tag = 503; await answer("ct3", "4 thanks"); await hours(6); fix(); shift += 44 * H; await hours(4);
assert(tags("ct3") === 1 && !gaveUp().length, "taken on the last try after 2 days: tagged once and no note (" + tags("ct3") + ", " + gaveUp().length + ")");
// ...or taken without saying so
goTo(10); tg.length = 0; await ask("ct4"); X.tag = 503; await answer("ct4", "5"); await hours(6); X.tag = "late"; shift += 44 * H; await hours(4); fix(); await hours(24);
assert(tags("ct4") === 1 && !gaveUp().length, "the last try taken without saying so: tagged once and no note (" + tags("ct4") + ", " + gaveUp().length + ")");

// 3. Nobody answered: 2 days' wait, 2 days of tries, one note for both people
goTo(10); tg.length = 0; await ask("ct5"); await ask("ct6"); X.tag = 403; await hours(72); const wait = gaveUp().length; await hours(48);
q = gaveUp();
assert(!wait && q.length === 1 && /2 review requests couldn't be made/.test(q[0].text) && /detail\/ct5/.test(q[0].text) && /detail\/ct6/.test(q[0].text) && !tags("ct5") && !tags("ct6"), "no answer from two people: one note names both (" + wait + ", " + q.length + ")");

// 4. Said once, also when Telegram is down, or when Command's record of it can't be saved
goTo(10); tg.length = 0; await ask("ct7"); X.tag = 403; await answer("ct7", "5!"); await hours(24); X.tgDown = true; await hours(32); const t7 = triesOf("ct7"); X.tgDown = false; fix(); await hours(26);
assert(gaveUp().length === 1 && !tags("ct7") && triesOf("ct7") === t7, "Telegram down when it was due: told once later, and the tag isn't tried meanwhile (" + gaveUp().length + ", " + tags("ct7") + ")");
goTo(16); tg.length = 0; await ask("ct8"); X.tag = 403; await answer("ct8", "5!"); await hours(6); shift += 42 * H; X.state = true; await hours(1); const said = gaveUp().length; await hours(18); fix(); X.told = true; await hours(1); const blind = tags("ct8"); fix(); await hours(26);
assert(said === 1 && gaveUp().length === 1 && !blind && !tags("ct8"), "told, but Command's record couldn't be saved: not told twice, and never tagged after that (" + [said, gaveUp().length, tags("ct8")].join(", ") + ")");

// 5. What changed meanwhile counts: opted out, already reviewed, deleted, switched off
goTo(10); tg.length = 0; for (const c of ["ct9", "ct10", "ct11"]) { await ask(c); X.tag = 403; await answer(c, "5!"); }
X.tag = 403; await hours(30); CONTACTS.ct9.dnd = true; CONTACTS.ct10.tags.push("review-left"); delete CONTACTS.ct11; await hours(30);
assert(!gaveUp().length && !["ct9", "ct10", "ct11"].some(tags), "opted out, already reviewed or deleted meanwhile: no note about them (" + gaveUp().length + ")");
goTo(10); await ask("ct12"); X.tag = 403; await answer("ct12", "5!"); await hours(6); settings({ reviews: "off" }); const t12 = triesOf("ct12"); await hours(72);
assert(!gaveUp().length && triesOf("ct12") === t12, "review requests switched off meanwhile: no tries and no note (" + gaveUp().length + ")");
settings({ reviews: "auto" }); fix(); await hours(24);
assert(tags("ct12") === 1 && !gaveUp().length, "...switched back on: one last try goes first, and it's taken (" + tags("ct12") + ")");

// 6. An answer on the last day the question counts: still followed to its end
goTo(10); tg.length = 0; await ask("ct13"); const at13 = Date.now(); X.tag = 403; X.contact = true; // the 2-day link step hasn't run: move straight to day 14
shift += 13.9 * 24 * H; fix(); X.tag = 403; await answer("ct13", "5!"); goTo(10); await hours(72);
assert(Date.now() - at13 > 15 * 24 * H && gaveUp().length === 1 && /ct13/.test(gaveUp()[0].text) && !tags("ct13"), "answered on day 14 and refused: the owner is told too (" + gaveUp().length + ")");

// 7. A low answer: the alert and the make-it-right card as before, and the note about the review request
goTo(10); tg.length = 0; await ask("ct14"); X.tag = 403; await answer("ct14", "2, the wait was long"); const low = says(/scored their visit 2 out of 5/).length; await hours(56);
assert(low === 1 && says(/scored their visit/).length === 1 && gaveUp().length === 1 && DB.team_actions.filter((a) => a.params?.kind === "make_it_right" && a.params.contact_id === "ct14").length === 1, "a low answer: one alert, one make-it-right card, and one note later (" + [low, gaveUp().length].join(", ") + ")");

// 8. People GoHighLevel refuses never hold up the others
goTo(10); tg.length = 0; const bad12 = Array.from({ length: 12 }, (_, k) => "ct" + (15 + k)), good = ["ct30", "ct31"];
for (const c of good) await ask(c); for (const c of bad12) await ask(c);
X.tag = 403; X.only = bad12; shift += 46 * H; goTo(9); await hours(8);
assert(good.every((c) => tags(c) === 1) && !bad12.some(tags), "12 refused people, asked later, and 2 the tag works for: both of those get theirs the same day (" + good.map(tags).join(", ") + ")");
await hours(72); q = gaveUp(); const named = q.map((x) => x.text).join("\n"), more = [...named.matchAll(/and (\d+) more/g)].reduce((a, m) => a + +m[1], 0);
assert(q.length && bad12.filter((c) => new RegExp("detail/" + c + "\\b").test(named)).length + more === 12 && bad12.every((c) => state(c).how === "told"), "...and the owner hears about all 12, each once (" + q.length + " notes, " + more + " more)");

// 9. Switched to Command's own link meanwhile: they get the link, and no note
goTo(10); tg.length = 0; await ask("ct32"); X.tag = 403; await answer("ct32", "5!"); await hours(6); settings({ review_flow: "command" }); await hours(60);
assert(to("ct32").filter((x) => x.message.includes(LINK)).length === 1 && !gaveUp().length && !tags("ct32"), "switched to Command's own link meanwhile: the link goes once and there's no note (" + to("ct32").length + ", " + gaveUp().length + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(-12).join("\n")); process.exit(1); }
