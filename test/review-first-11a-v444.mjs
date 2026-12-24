// v444 (PREMIUM 11a) "How did we go?" before the review ask. On a client Command (Test Academy, Sydney) the job-done
// webhook (event = review) no longer sends the Google review ask first: it makes ONE "how did we go? reply 1 to 5"
// card in the owner's name, with no link, waiting for the owner's approval (Settings › Message replies › Ask how it
// went first, on by default). The review link then follows ONCE, for everyone, whatever they answer: a short answer
// ("5!", "2, the wait was long") gets a thank-you card with the link and no other draft; a longer answer or question
// gets the usual reply draft with the link added; no answer for 2 days gets the thank-you with the link. Never a second
// question or a second link. Someone on do not disturb, or who already left a review, isn't asked. Auto-send still
// sends both on its own; switched off, the old review request comes back; with the GoHighLevel review workflow the
// link step adds the review tag instead. No Studio words. Everything mocked in memory.
// Fails on v443: the job-done webhook drafts the review request with the link straight away, no 1 to 5 question.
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
const LAST = {};
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const tg = [], sent = [], tagged = [];
let dbDown = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (dbDown && path === "team_actions" && m === "GET") return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    const tm = url.pathname.match(/^\/contacts\/(ct\d+)\/tags$/); if (tm && m === "POST") { tagged.push({ id: tm[1], tags: body.tags }); return Response.json({ tags: body.tags }); }
    const am = url.pathname.match(/^\/contacts\/(ct\d+)\/appointments$/); if (am) return Response.json({ events: [] });
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much, glad you enjoyed it. Next week works, I'll send you a time.", handoff: false, intent: "client" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?rf11a")).default;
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
const drafts = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === cid);
const approve = (a) => call("/actions/" + a.id + "/approve", {});
const toCt = (cid) => sent.filter((x) => x.contactId === cid);
const STUDIO = /Studio|\bTy\b|Brazel|Brisbane studio/;

// 0. The switch: on by default, saved off and on from Settings, shown on the client's Settings screen
r = await call("/settings");
assert(r.s === 200 && JSON.stringify(r.j).includes('"inbox"'), "settings read");
assert(readFileSync(WC, "utf8").includes("data-v444-review-first") && readFileSync(WC, "utf8").includes("Ask how it went first"), "Settings › Message replies has the \"Ask how it went first\" switch");
r = await call("/settings", { inbox: { review_first: "off" } });
assert(r.s === 200 && inbox().review_first === "off", "the owner can switch it off");
r = await call("/settings", { inbox: { review_first: "on" } });
assert(r.s === 200 && inbox().review_first === "on" && inbox().review_link === LINK, "...and back on, keeping the review link");

// 1. A job marked done: ONE 1 to 5 question, waiting for the owner, no link
const tg0 = tg.length;
await done("ct1");
const ava = asks("ct1")[0];
assert(asks("ct1").length === 1 && ava.status === "pending" && ava.params.ask_first === true && ava.params.channel === "sms", "Ava's job marked done makes ONE how-did-we-go card waiting for the owner (" + asks("ct1").length + ")");
assert(ava && /How did we go\?/.test(ava.params.message) && /1 to 5/.test(ava.params.message) && /Hi Ava/.test(ava.params.message) && /Tess from Test Academy/.test(ava.params.message), "it asks Ava how it went, 1 to 5, from Tess at Test Academy (" + (ava && ava.params.message) + ")");
assert(ava && !ava.params.message.includes(LINK) && !/review/i.test(ava.params.message), "the first message has no review link and no review ask");
assert(ava && /Ask Ava Lane how it went/.test(ava.title) && /follows once in the reply to their answer, or after 2 days/.test(ava.reason) && /Nothing is sent until you approve it/.test(ava.reason), "the card says what happens next (" + (ava && ava.title) + " / " + (ava && ava.reason) + ")");
assert(tg.slice(tg0).some((t) => String(t.chat_id) === "7"), "the owner gets it on Telegram");
assert(!sent.length, "nothing goes to Ava before the owner approves");
assert(!STUDIO.test(ava.title + " " + ava.reason + " " + ava.params.message), "no Studio words");
await done("ct1");
assert(asks("ct1").length === 1, "the same job-done webhook again asks nothing new");
// never asked twice: when earlier requests can't be read, nothing is made
dbDown = true; await done("ct2"); dbDown = false;
assert(!asks("ct2").length, "when earlier review requests can't be read, Ben isn't asked (never asked twice)");
await done("ct2"); await done("ct3");
await done("ct4"); await done("ct5");
assert(asks("ct2").length === 1 && asks("ct3").length === 1, "Ben and Cleo get their question too");
assert(!asks("ct4").length && !asks("ct5").length, "Dev (do not disturb) and Eve (already left a review) aren't asked");
for (const c of ["ct1", "ct2", "ct3"]) await approve(asks(c)[0]);
assert(sent.length === 3 && ["ct1", "ct2", "ct3"].every((c) => toCt(c).length === 1 && /1 to 5/.test(toCt(c)[0].message) && !toCt(c)[0].message.includes(LINK)) && asks().filter((a) => a.params.ask_first).every((a) => a.status === "done"), "the owner approves all three and the questions go, with no link (" + sent.length + ")");
sent.length = 0;

// 2. A short answer: the thank-you with the link, once, and no other draft
await reply("ct1", "5!");
const al = links("ct1")[0];
assert(links("ct1").length === 1 && al.status === "pending" && al.params.message.includes(LINK) && /Thanks so much for letting us know, Ava/.test(al.params.message) && /Tess/.test(al.params.message), "Ava's \"5!\" makes ONE thank-you card with the Google review link (" + (al && al.params.message) + ")");
assert(al && /Review link to Ava Lane/.test(al.title) && /answered how did we go: "5!"/.test(al.reason) && /Everyone gets the Google review link once/.test(al.reason), "the card says what she answered and that everyone gets the link once (" + (al && al.reason) + ")");
assert(!drafts("ct1").length, "no other reply is drafted for her answer");
assert(!sent.length, "nothing goes before the owner approves");
await hook("ct1");
assert(links("ct1").length === 1 && !drafts("ct1").length, "the same answer arriving again makes nothing new");
await approve(al);
assert(toCt("ct1").length === 1 && toCt("ct1")[0].message.includes(LINK), "approved: the review link goes to Ava");
await reply("ct1", "Done, left one!");
assert(links("ct1").length === 1 && !drafts("ct1").some((d) => String(d.params.message).includes(LINK)), "her next message never gets the link again");
sent.length = 0;

// 3. A longer answer with a question: the usual draft, with the link added once
await reply("ct2", "Pretty good thanks, can I book again for next week?");
const bd = drafts("ct2")[0];
assert(drafts("ct2").length === 1 && bd.status === "pending" && /Next week works/.test(bd.params.message) && bd.params.message.trim().endsWith(LINK) && bd.params.message.split(LINK).length === 2, "Ben's question gets the usual reply draft with the review link added at the end (" + (bd && bd.params.message) + ")");
assert(!links("ct2").length, "...and no separate link card");
await reply("ct2", "Great, Tuesday please");
assert(drafts("ct2").length === 2 && !drafts("ct2")[1].params.message.includes(LINK) && !links("ct2").length, "his next message's draft doesn't add the link again");

// 4. No answer: the link after 2 days, once
shift = 1 * D;
r = await call("/reviews/first", {});
assert(r.j && r.j.ok && !links("ct3").length, "a day on, Cleo (no answer yet) gets nothing (" + JSON.stringify(r.j) + ")");
shift = 2 * D + H;
r = await call("/reviews/first", {});
const cl = links("ct3")[0];
assert(links("ct3").length === 1 && cl.status === "pending" && cl.params.message.includes(LINK) && /thanks again for choosing Test Academy/.test(cl.params.message) && /didn't answer how did we go in 2 days/.test(cl.reason), "two days on with no answer, Cleo gets ONE thank-you card with the link (" + JSON.stringify(r.j) + " / " + (cl && cl.params.message) + ")");
assert(links("ct1").length === 1 && links("ct2").length === 0, "Ava and Ben (who already got the link) get nothing more");
r = await call("/reviews/first", {});
assert(links("ct3").length === 1, "the next run doesn't make a second one");
DB.team_settings.find((x) => x.key === "review_first").value = {};
r = await call("/reviews/first", {});
assert(links("ct3").length === 1 && links("ct1").length === 1, "with the memory wiped, the cards themselves still stop a second link");
await reply("ct3", "4");
assert(links("ct3").length === 1, "her late answer doesn't bring a second link");
shift = 0;

// 5. Auto-send: both go on their own
inbox().reviews = "auto";
sent.length = 0;
await done("ct7");
assert(asks("ct7").length === 1 && asks("ct7")[0].status === "done" && toCt("ct7").length === 1 && /1 to 5/.test(toCt("ct7")[0].message), "with review requests on Auto-send, Gus's question goes straight away");
await reply("ct7", "4");
assert(links("ct7").length === 1 && toCt("ct7").length === 2 && toCt("ct7")[1].message.includes(LINK), "...and his answer gets the link straight away");
inbox().reviews = "approve";

// 6. The GoHighLevel review workflow: the question first, then the review tag
inbox().review_flow = "ghl";
await done("ct8");
assert(asks("ct8").length === 1 && asks("ct8")[0].params.ask_first && !tagged.some((t) => t.id === "ct8"), "with the GoHighLevel review workflow, Hal gets the question first and isn't tagged yet");
await approve(asks("ct8")[0]);
await reply("ct8", "3");
// v476 (SHOULD 102) on Approve first the tag messages the customer, so it waits for the owner on its own card first
const ht = DB.team_actions.filter((a) => a.params && a.params.kind === "review_tag" && a.params.contact_id === "ct8");
assert(ht.length === 1 && ht[0].status === "pending" && !tagged.some((t) => t.id === "ct8"), "his answer puts ONE review request card up and tags nothing yet");
await approve(ht[0]);
assert(tagged.filter((t) => t.id === "ct8" && t.tags.includes("ask-for-review")).length === 1 && !links("ct8").length && !drafts("ct8").length, "approved: the review tag goes on (so GoHighLevel's own ask goes) once, with no Command link card");
await reply("ct8", "3");
assert(tagged.filter((t) => t.id === "ct8").length === 1 && DB.team_actions.filter((a) => a.params && a.params.kind === "review_tag" && a.params.contact_id === "ct8").length === 1, "the same answer again doesn't tag again");
inbox().review_flow = "command";

// 7. Switched off: the old review request
await call("/settings", { inbox: { review_first: "off" } });
await done("ct6");
const fay = asks("ct6")[0];
assert(asks("ct6").length === 1 && !fay.params.ask_first && fay.params.message.includes(LINK), "with Ask how it went first off, Fay gets the review request with the link, as before");
Date.now = realNow;

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
