// v458 (red team R42) Two quick low answers to "how did we go?" give the owner ONE urgent alert, naming the card.
// Client build (Test Academy, Core), everything mocked in memory with a database that answers in 15 ms. Ava had her
// 1 to 5 question; two InboundMessage webhooks for her arrive together ("2, the wait was long" and "and nobody said
// sorry", message ids m-a and m-b). Before v458 both ran the whole low-answer path off the same review_first record:
// one make-it-right card, but TWO urgent alerts, one saying "It's the next card" and one saying "I couldn't draft a
// private message this time (one was already drafted for them this month)", and the saved record kept the second.
// Now the first answer claims the alert for that person and that question with one insert that does nothing if it's
// already there; only the claimer drafts and alerts, the alert is built from the card it saved, and the claim row is
// what the hourly retry reads, so a later save of the record can't make it alert again.
// Fails on v457 (two alerts, the second saying none was drafted).
import { readFileSync } from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H;
const LINK = "https://g.page/r/test-academy-review";
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve", reviews: "approve", review_flow: "command", review_link: LINK } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const NAMES = ["Ava", "Ben", "Cleo", "Dev", "Eve", "Fay", "Gus", "Hal"];
const CONTACTS = {};
NAMES.forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000001" + String(i).padStart(2, "0"), email: f.toLowerCase() + "@example.com", tags: [] }; });
CONTACTS.ct4.dnd = true; // Dev: do not disturb
CONTACTS.ct5.tags = ["review-left"]; // Eve already left a review
const LAST = {}, QUEUE = {};
let LAG = 0;
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const tg = [], sent = [], tagged = [], mails = [];
let tgDown = false;
let dbDown = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { await new Promise((ok) => setTimeout(ok, LAG)); const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (dbDown && path === "team_actions" && m === "GET") return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) { if (ignore) continue; t[i] = r; } else t.push(r); } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    const tm = url.pathname.match(/^\/contacts\/(ct\d+)\/tags$/); if (tm && m === "POST") { tagged.push({ id: tm[1], tags: body.tags }); return Response.json({ tags: body.tags }); }
    const am = url.pathname.match(/^\/contacts\/(ct\d+)\/appointments$/); if (am) return Response.json({ events: [] });
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) { const q = QUEUE[cvm[1]]; if (q && q.length) return Response.json({ messages: { messages: [q.shift()] } }); return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } }); }
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { if (tgDown && /sendMessage/.test(u)) return new Response(JSON.stringify({ ok: false, description: "Bad Gateway" }), { status: 502 }); tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much, glad you enjoyed it. Next week works, I'll send you a time.", handoff: false, intent: "client" }) }], stop_reason: "end_turn", usage });
  }
  if (u.includes("api.resend.com") || u.includes("mailchannels") || u.includes("sendgrid")) { mails.push(body); return Response.json({ id: "mail" + mails.length }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r42")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + env.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const post = async (b) => { waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), env, ctx); await drain(); };
const done = (cid) => post({ event: "review", contact_id: cid });
const hook = (cid) => post({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: LAST[cid].body });
const reply = async (cid, text) => { say(cid, text); await hook(cid); };
const realNow = Date.now; let shift = 0; Date.now = () => realNow() + shift;
const inbox = () => DB.team_settings.find((x) => x.key === "inbox").value;

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Bathroom and shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
const asks = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "review" && (!cid || a.params.contact_id === cid));
const links = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "review_link" && (!cid || a.params.contact_id === cid));
const fixes = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "make_it_right" && (!cid || a.params.contact_id === cid));
const drafts = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === cid);
const approve = (a) => call("/actions/" + a.id + "/approve", {});
const toCt = (cid) => sent.filter((x) => x.contactId === cid);
const STUDIO = /Studio|\bTy\b|Brazel|Brisbane studio/;
const alerts = (from) => tg.slice(from).filter((t) => /scored their visit|wasn't happy with their visit/.test(String(t.text || "")));


// Two answers from the same person arriving together (two webhooks, two message ids): the history read of each
// webhook gets its own message, the way GoHighLevel's two InboundMessage calls each see their own text.
const together = async (cid, a, b) => {
  const mk = (id, text) => ({ id, direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() });
  QUEUE[cid] = [mk(a.id, a.text), mk(b.id, b.text)];
  LAST[cid] = mk(b.id, b.text);
  waits.length = 0;
  const go = (text) => acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: text }) }), env, ctx);
  await Promise.all([go(a.text), go(b.text)]);
  await drain();
};
const rfRec = () => (DB.team_settings.find((x) => x.key === "review_first") || {}).value || { people: {} };

for (const c of ["ct1", "ct2", "ct3", "ct6"]) await done(c);
for (const c of ["ct1", "ct2", "ct3", "ct6"]) await approve(asks(c)[0]);
assert(["ct1", "ct2", "ct3", "ct6"].every((c) => asks(c).length === 1 && asks(c)[0].status === "done"), "four customers got their how-did-we-go question");
sent.length = 0;
LAG = 15; // a real database answers in milliseconds, so two webhooks overlap

// 1. The red team's case: "2, the wait was long" and a second line a moment later
let t0 = tg.length;
await together("ct1", { id: "m-a", text: "2, the wait was long" }, { id: "m-b", text: "2 out of 5, sorry" });
let a1 = alerts(t0);
assert(fixes("ct1").length === 1 && fixes("ct1")[0].status === "pending", "two quick low answers make ONE make-it-right card (" + fixes("ct1").length + ")");
assert(a1.length === 1, "...and ONE urgent alert, not two (" + a1.length + ": " + a1.map((x) => x.text.split("\n").slice(-4, -3).join("")).join(" | ") + ")");
assert(a1.length && /next card/.test(a1[0].text) && !/couldn't draft/.test(a1.map((x) => x.text).join(" ")), "the one alert says the make-it-right message is the next card; no alert says none was drafted");
assert(a1.length && /Ava Lane scored their visit 2 out of 5/.test(a1[0].text) && /Ring them/.test(a1[0].text), "it names Ava, her score and her number (" + (a1[0] && a1[0].text.split("\n")[0]) + ")");
const p1 = rfRec().people.ct1 || {};
assert(p1.low && p1.low.card === fixes("ct1")[0].id && !p1.low.none, "the saved record keeps the card that was made, not \"none drafted\" (" + JSON.stringify(p1.low) + ")");
assert(links("ct1").length === 1, "her review link still goes once (" + links("ct1").length + ")");
assert(tg.slice(t0).filter((t) => /Make it right with Ava Lane/.test(String(t.text || ""))).length === 1, "the make-it-right card reaches Telegram once");
// the hourly job doesn't alert her again
t0 = tg.length;
let r2 = await call("/reviews/first", {});
assert(!alerts(t0).length && fixes("ct1").length === 1, "the hourly job sends no second alert for Ava (" + JSON.stringify(r2.j) + ")");

// 2. Five at once, all low
t0 = tg.length;
QUEUE.ct2 = [];
const mk = (id, text) => ({ id, direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() });
for (let i = 0; i < 5; i++) QUEUE.ct2.push(mk("m2-" + i, i + 1 > 3 ? "1" : String(i + 1)));
LAST.ct2 = mk("m2-4", "1");
waits.length = 0;
await Promise.all([0, 1, 2, 3, 4].map(() => acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: "ct2", messageType: "SMS", body: "1" }) }), env, ctx)));
await drain();
assert(fixes("ct2").length === 1 && alerts(t0).length === 1 && /next card/.test((alerts(t0)[0] || {}).text || ""), "five low answers at once: one card and one alert that names it (" + fixes("ct2").length + " cards, " + alerts(t0).length + " alerts)");

// 3. Telegram down while two arrive together: no alert yet, and the hourly job sends exactly one
DB.team_settings.push({ key: "alert_email", value: { email: "" } });
tgDown = true;
await together("ct3", { id: "m3-a", text: "3" }, { id: "m3-b", text: "3, it was slow" });
tgDown = false;
assert(fixes("ct3").length === 1, "Cleo's two answers with Telegram down still make one card");
t0 = tg.length;
r2 = await call("/reviews/first", {});
assert(alerts(t0).length === 1 && /next card/.test((alerts(t0)[0] || {}).text || ""), "the hourly job then tells the owner once, naming the card (" + JSON.stringify(r2.j) + ")");
t0 = tg.length;
await call("/reviews/first", {});
assert(!alerts(t0).length, "...and not again");

// 4. A happy pair at once is untouched: no alert, the link once
t0 = tg.length;
await together("ct6", { id: "m6-a", text: "5!" }, { id: "m6-b", text: "loved it" });
assert(!fixes("ct6").length && !alerts(t0).length, "a 5 and a happy line at once: no alert, no make-it-right card");
LAG = 0;
Date.now = realNow;

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
