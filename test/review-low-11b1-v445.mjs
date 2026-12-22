// v445 (PREMIUM 11b1) A low answer to "how did we go?" reaches the owner straight away. On a client Command (Test
// Academy, Sydney), someone whose 1 to 5 question went answers with a 1 to 3 ("2, the wait was long"), or with unhappy
// words and no score ("honestly pretty disappointed"): the owner gets ONE urgent alert (Telegram any hour) with who,
// the score, what they wrote (links made harmless) and the number to ring, and ONE make-it-right message in the
// owner's name as an approval card (sorry, thanks for telling us, a quick chat; no offer, no link). It is never sent on
// its own, not even with review requests on Auto-send, and never in Approve all or Autopilot. No other reply is
// drafted for the answer. The Google review link still goes once, like everyone's (no gating). A 4 or 5 is never low,
// "not bad" isn't unhappy. Once per person; an earlier make-it-right card stops a second; an alert that couldn't reach
// the owner is tried again by the hourly job. No Studio words. Everything mocked in memory.
// Fails on v444: "2, the wait was long" only gets the thank-you card with the link; no alert, no make-it-right card.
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
const tg = [], sent = [], tagged = [], mails = [];
let tgDown = false;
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
const acad = (await import(WC + "?rf11b1")).default;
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

// everyone gets the question first, approved by the owner
for (const c of ["ct1", "ct2", "ct3", "ct6", "ct7", "ct8"]) await done(c);
for (const c of ["ct1", "ct2", "ct3", "ct6", "ct7", "ct8"]) await approve(asks(c)[0]);
assert(["ct1", "ct2", "ct3", "ct6", "ct7", "ct8"].every((c) => asks(c).length === 1 && asks(c)[0].status === "done" && toCt(c).length === 1), "six customers got their how-did-we-go question");
sent.length = 0;

// 1. "2, the wait was long": ONE urgent alert, ONE make-it-right card, the link once, nothing sent, no other draft
let t0 = tg.length;
await reply("ct1", "2, the wait was long. See https://evil.example/x");
const f1 = fixes("ct1")[0];
assert(fixes("ct1").length === 1 && f1.status === "pending", "Ava's 2 makes ONE make-it-right card waiting for the owner (" + fixes("ct1").length + ")");
assert(f1 && /Hi Ava/.test(f1.params.message) && /Tess from Test Academy/.test(f1.params.message) && /sorry/i.test(f1.params.message) && /make it right/.test(f1.params.message) && f1.params.channel === "sms", "it says sorry in Tess's name and offers a quick chat to make it right (" + (f1 && f1.params.message) + ")");
assert(f1 && !/https?:|review|refund|discount|free/i.test(f1.params.message), "the make-it-right message has no link, no review ask and no offer");
assert(f1 && /Make it right with Ava Lane \(scored 2 of 5\)/.test(f1.title) && /never sent on its own/.test(f1.reason) && f1.params.score === 2, "the card says who, the score and that it never goes on its own (" + (f1 && f1.title) + ")");
const a1 = alerts(t0);
assert(a1.length === 1 && /Ava Lane scored their visit 2 out of 5/.test(a1[0].text) && /the wait was long/.test(a1[0].text) && /Ring them: \+6140000001 ?00/.test(a1[0].text) && /next card/.test(a1[0].text), "the owner gets ONE urgent alert with who, the score, her words and her number (" + (a1[0] && a1[0].text) + ")");
assert(a1[0] && !/https:\/\/evil/.test(a1[0].text) && /hxxp/.test(a1[0].text), "links in her words are made harmless in the alert");
assert(tg.slice(t0).some((t) => /Make it right with Ava Lane/.test(String(t.text || ""))), "the make-it-right card reaches the owner on Telegram too");
assert(links("ct1").length === 1 && links("ct1")[0].params.message.includes(LINK), "the Google review link still goes once, like everyone's (no gating)");
assert(!drafts("ct1").length, "no other reply is drafted for her answer");
assert(!sent.length, "nothing goes to Ava before the owner approves");
assert(!STUDIO.test(f1.title + " " + f1.reason + " " + f1.params.message + " " + a1[0].text), "no Studio words");

// the same answer again, and her next message: no second alert or card
t0 = tg.length;
await hook("ct1");
await reply("ct1", "Still annoyed honestly, 1");
assert(fixes("ct1").length === 1 && !alerts(t0).length && links("ct1").length === 1, "the same answer again and her next message bring no second alert, card or link");

// approving sends exactly the make-it-right words
await approve(f1);
assert(toCt("ct1").length === 1 && toCt("ct1")[0].message === f1.params.message, "approved: the make-it-right message goes to Ava as written");
sent.length = 0;

// 2. Unhappy words with no score: the same; "not bad" and a 4 or 5 are not low
t0 = tg.length;
await reply("ct2", "Honestly pretty disappointed, nobody said sorry for the mess and we waited ages for anyone to turn up at all");
assert(fixes("ct2").length === 1 && /unhappy with their visit/.test(fixes("ct2")[0].title) && alerts(t0).length === 1 && /Ben Lane wasn't happy with their visit/.test(alerts(t0)[0].text), "Ben's long unhappy answer (no score) alerts the owner once with a make-it-right card");
assert(!drafts("ct2").length && links("ct2").length === 1, "...no usual reply draft for it, and his link goes once as a card");
t0 = tg.length;
await reply("ct3", "Not bad at all, 5 out of 5");
await reply("ct6", "4/5 would come again");
assert(!fixes("ct3").length && !fixes("ct6").length && !alerts(t0).length, "\"Not bad at all, 5 out of 5\" and \"4/5\" are not low: no alert, no make-it-right card");
assert(links("ct3").length === 1 && links("ct6").length === 1, "...and they get the link as before");

// 3. Auto-send: the link goes straight away, the make-it-right message still waits for the owner
inbox().reviews = "auto";
t0 = tg.length;
await reply("ct7", "3");
assert(fixes("ct7").length === 1 && fixes("ct7")[0].status === "pending" && !toCt("ct7").some((m) => /make it right/.test(m.message)), "with Auto-send on, Gus's 3 still gets a make-it-right card that waits for the owner");
assert(toCt("ct7").length === 1 && toCt("ct7")[0].message.includes(LINK) && alerts(t0).length === 1, "...his link goes on its own as before, and the owner is alerted");
inbox().reviews = "approve";
r = await call("/actions/bulk-approve", { ids: [fixes("ct7")[0].id] });
assert(r.j && r.j.approved === 0 && fixes("ct7")[0].status === "pending", "a bulk approve never sends a make-it-right message (" + JSON.stringify(r.j) + ")");

// 4. Telegram down: no alert reached the owner, so the hourly job tries again once Telegram is back
DB.team_settings.push({ key: "alert_email", value: { email: "" } });
tgDown = true;
await reply("ct8", "1");
tgDown = false;
assert(fixes("ct8").length === 1, "Hal's 1 makes the make-it-right card even when Telegram is down");
const st = DB.team_settings.find((x) => x.key === "review_first").value.people.ct8;
assert(st && st.low && !st.low.alerted, "the alert is remembered as not reached (" + JSON.stringify(st && st.low) + ")");
t0 = tg.length;
r = await call("/reviews/first", {});
assert(alerts(t0).length === 1 && /Hal Lane scored their visit 1 out of 5/.test(alerts(t0)[0].text) && fixes("ct8").length === 1, "the hourly job tells the owner then, with no second card (" + JSON.stringify(r.j) + ")");
t0 = tg.length;
r = await call("/reviews/first", {});
assert(!alerts(t0).length, "...and only once");

// 5. never offered to Autopilot
assert(readFileSync(W, "utf8").includes('p.kind !== "make_it_right"') && readFileSync(W, "utf8").includes('a.params.kind === "make_it_right"'), "make-it-right cards are left out of Autopilot and one-tap approvals");
Date.now = realNow;

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
