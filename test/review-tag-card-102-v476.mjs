// v476 (SHOULD 102) "Google review requests: Approve first" holds the request itself, also when GoHighLevel's own review
// workflow sends it (the default). Adding the ask-for-review tag starts that workflow, so it messages the customer: on a
// client Command (Test Academy, Sydney) the tag now waits on ONE approval card, both after "how did we go?" (an answer,
// or 2 days with none) and with that question switched off. Only the owner's yes adds the tag; a no never does. One card
// a person, even when two webhooks arrive together. Approving checks again: opted out or already left a review, no tag;
// GoHighLevel down, the card stays waiting. Never in Approve all, never on Autopilot. Auto-send still tags straight away.
// Everything mocked in memory. Fails on v475: the tag goes on with no card.
import { readFileSync } from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H;
const LINK = "https://g.page/r/test-academy-review";
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve", reviews: "approve",  } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const NAMES = ["Ava", "Ben", "Cleo", "Dev", "Eve", "Fay", "Gus", "Hal", "Ivy", "Jo", "Kit", "Lou"];
const CONTACTS = {};
NAMES.forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000001" + String(i).padStart(2, "0"), email: f.toLowerCase() + "@example.com", tags: [] }; });
CONTACTS.ct4.dnd = true; // Dev: do not disturb
CONTACTS.ct5.tags = ["review-left"]; // Eve already left a review
const LAST = {};
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const tg = [], sent = [], tagged = [];
let dbDown = false, ghlDown = false, tagDown = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (dbDown && path === "team_actions" && m === "GET") return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); if (qq.includes("on_conflict=id") && String((init.headers && (init.headers.Prefer || init.headers.prefer)) || "").includes("ignore-duplicates")) { const fresh = rows.filter((r) => !t.some((x) => x.id === r.id)); t.push(...fresh); return Response.json(fresh); }
      for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u); if (ghlDown) return new Response("down", { status: 503 });
    const tm = url.pathname.match(/^\/contacts\/(ct\d+)\/tags$/); if (tm && m === "POST") { if (tagDown) return new Response("down", { status: 503 }); tagged.push({ id: tm[1], tags: body.tags }); CONTACTS[tm[1]].tags.push(...body.tags); return Response.json({ tags: body.tags }); }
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
const acad = (await import(WC + "?rt102")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TIMEOUT_MS: "500", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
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
const cards = (cid) => DB.team_actions.filter((a) => a.params && (a.params.add || []).includes("ask-for-review") && (!cid || a.params.contact_id === cid));
const reqs = (cid) => tagged.filter((t) => t.id === cid && t.tags.includes("ask-for-review")).length;
const reject = (a) => call("/actions/" + a.id + "/reject", {});
const STUDIO = /Studio|\bTy\b|Brazel|Brisbane/;

// 1. The question off, the GoHighLevel review workflow (the default), Approve first: one card, no tag
inbox().review_first = "off";
let tg0 = tg.length;
await done("ct1");
const c1 = cards("ct1")[0];
assert(!reqs("ct1"), "Ava's visit is marked done: the review tag isn't added, so GoHighLevel sends her nothing yet");
assert(cards("ct1").length === 1 && c1.status === "pending" && c1.type === "ghl_tags", "...ONE approval card waits instead (" + cards("ct1").length + ")");
assert(c1 && c1.title === "Google review request to Ava Lane" && /GoHighLevel review workflow then sends them the request in its own words/.test(c1.reason) && /Nothing is sent until you approve it/.test(c1.reason) && !STUDIO.test(c1.title + c1.reason), "the card says who, what approving does, and that nothing goes until then (" + (c1 && c1.reason) + ")");
const t1 = tg.slice(tg0).find((t) => /Google review request to Ava/.test(String(t.text)));
assert(t1 && String(t1.chat_id) === "7" && /ap:/.test(JSON.stringify(t1.reply_markup)) && /rj:/.test(JSON.stringify(t1.reply_markup)) && !/rn:|rw:/.test(JSON.stringify(t1.reply_markup)), "the owner gets it on Telegram with Approve and Reject (the words are GoHighLevel's, so nothing to change)");
await done("ct1");
assert(cards("ct1").length === 1 && !reqs("ct1"), "the same visit's webhook again makes no second card");
let ap = c1 ? await approve(c1) : { s: 0 };
assert(ap.s === 200 && reqs("ct1") === 1 && cards("ct1")[0].status === "done", "approved: the tag goes on once, so GoHighLevel's review request goes");
await done("ct1");
assert(cards("ct1").length === 1 && reqs("ct1") === 1, "her next visit never asks again");

// 2. A no is a no
await done("ct2");
if (cards("ct2")[0]) await reject(cards("ct2")[0]);
await done("ct2");
assert(cards("ct2").length === 1 && cards("ct2")[0].status === "rejected" && !reqs("ct2"), "rejected: Ben is never tagged, and isn't put up again");

// 3. Two webhooks at once make one card
waits.length = 0;
await Promise.all([1, 2].map(() => acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "review", contact_id: "ct3" }) }), env, ctx))); await drain();
assert(cards("ct3").length === 1 && !reqs("ct3"), "two webhooks for Cleo at the same moment make ONE card (" + cards("ct3").length + ")");

// 4. People who shouldn't be asked, at the start and while the card waits
await done("ct4"); await done("ct5");
assert(!cards("ct4").length && !cards("ct5").length && !reqs("ct4") && !reqs("ct5"), "Dev (do not disturb) and Eve (already left a review) get no card and no tag");
CONTACTS.ct3.dnd = true;
ap = cards("ct3")[0] ? await approve(cards("ct3")[0]) : { s: 0 };
assert(ap.s !== 200 && !reqs("ct3") && /opted out/.test(JSON.stringify(cards("ct3")[0] || {})), "Cleo opted out while her card waited: approving sends nothing and says why");
await done("ct6"); CONTACTS.ct6.tags.push("review-left");
ap = cards("ct6")[0] ? await approve(cards("ct6")[0]) : { s: 0 };
assert(ap.s !== 200 && !reqs("ct6") && /already left a Google review/.test(JSON.stringify(cards("ct6")[0] || {})), "Fay left a review while hers waited: she isn't asked again");

// 5. GoHighLevel down when approving: nothing lost, nothing half done
await done("ct7");
for (const [set, what] of [[(v) => { ghlDown = v; }, "GoHighLevel can't be read"], [(v) => { tagDown = v; }, "GoHighLevel won't take the tag"]]) {
  set(true); if (cards("ct7")[0]) await approve(cards("ct7")[0]); set(false);
  assert(cards("ct7").length === 1 && cards("ct7")[0].status === "pending" && /Approve it again/.test(JSON.stringify(cards("ct7")[0].result)) && !reqs("ct7"), what + " when the owner approves: the card stays waiting and says to approve again");
}
if (cards("ct7")[0]) await approve(cards("ct7")[0]);
assert(cards("ct7").length === 1 && cards("ct7")[0].status === "done" && reqs("ct7") === 1, "...and approving again sends it, once");
// GoHighLevel can't be read when the visit is marked done: the request isn't lost, and isn't sent either
ghlDown = true; await done("ct8"); ghlDown = false;
assert(cards("ct8").length === 1 && cards("ct8")[0].status === "pending" && !reqs("ct8"), "GoHighLevel down when Hal's visit is marked done: the card is still made and nothing is tagged");

// 6. Never in one tap with other cards, never by itself
const src = readFileSync(new URL("../src/063-autopilot.mjs", import.meta.url), "utf8");
const cut = (name) => { const i = src.indexOf("function " + name + "("); return src.slice(i, src.indexOf("\n", i)); };
const F = new Function("AP_NEVER_BULK", "AP_CUSTOMER", "AP_TYPES", "AP_COLD", [cut("apNeverBulk"), cut("apCustomerMsg"), cut("apEligible")].join("\n") + "\nreturn { apNeverBulk, apCustomerMsg, apEligible };")(new Set(), new Set(), new Set(["ghl_followup"]), /cold/);
const card = cards("ct8")[0] || { type: "ghl_tags", params: {} };
assert(F.apNeverBulk(card) && F.apCustomerMsg(card) && !F.apEligible(card), "the card is a customer message: never in an Approve all, never held for a list, never on Autopilot");
assert(!F.apNeverBulk({ type: "ghl_tags", params: { add: ["outreach-replied"] } }) && !F.apCustomerMsg({ type: "ghl_tags", params: {} }), "...and other tag cards are as they were");

// 7. With "Ask how it went first" on: the answer brings the card, not the tag
inbox().review_first = "on";
await done("ct9");
const q9 = asks("ct9")[0];
assert(asks("ct9").length === 1 && /follows once, as its own card for you to approve, after their answer/.test(q9.reason) && !cards("ct9").length, "Ivy gets the 1 to 5 question first, and its card says the review request comes as its own card (" + (q9 && q9.reason) + ")");
await approve(q9); await reply("ct9", "5!");
assert(cards("ct9").length === 1 && cards("ct9")[0].status === "pending" && !reqs("ct9") && /Ivy Lane answered how did we go: "5!"/.test(cards("ct9")[0].reason), "her \"5!\" makes ONE review request card and adds no tag (" + (cards("ct9")[0] || {}).reason + ")");
assert(!drafts("ct9").length, "...and no other reply is drafted for it");
if (cards("ct9")[0]) await approve(cards("ct9")[0]);
assert(reqs("ct9") === 1, "approved: the tag goes on");
// a low score: the make-it-right card and the request card both wait for the owner
await done("ct10"); await approve(asks("ct10")[0]); await reply("ct10", "2, the wait was long");
assert(DB.team_actions.filter((a) => a.params && a.params.kind === "make_it_right" && a.params.contact_id === "ct10").length === 1 && cards("ct10").length === 1 && !reqs("ct10") && /2, the wait was long/.test(cards("ct10")[0].reason), "Jo scores 2: a make-it-right card, and the review request waits on its own card that shows what Jo said");
// no answer: the card after 2 days, once
await done("ct11"); await approve(asks("ct11")[0]);
shift = 2 * D + H;
ghlDown = true; r = await call("/reviews/first", {}); ghlDown = false;
assert(!cards("ct11").length && !reqs("ct11"), "2 days with no answer from Kit, but GoHighLevel is down: nothing yet");
r = await call("/reviews/first", {});
assert(cards("ct11").length === 1 && cards("ct11")[0].status === "pending" && !reqs("ct11") && /didn't answer how did we go in 2 days/.test(cards("ct11")[0].reason), "the next hour makes ONE card and no tag (" + JSON.stringify(r.j) + ")");
r = await call("/reviews/first", {});
assert(cards("ct11").length === 1, "...and the run after that makes no second one");
shift = 0;

// 8. Auto-send stays as it was: the tag straight away, no card
inbox().reviews = "auto"; inbox().review_first = "off";
await done("ct12");
assert(!cards("ct12").length && reqs("ct12") === 1, "on Auto-send, Lou is tagged straight away with no card");
assert(readFileSync(WC, "utf8").includes("data-v476-review-card"), "Settings › Message replies says each request waits on its own card on Approve first");
Date.now = realNow;

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
