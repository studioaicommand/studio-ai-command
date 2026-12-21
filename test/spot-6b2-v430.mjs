// v430 (PREMIUM 6b2) A yes to a freed spot. On a client Command (Test Academy, Sydney, Growth) the spot texts from 6b1
// went to Wren, Ava, Eli and Gus (Fay's card is still waiting). The FIRST person to reply yes gets ONE booking card
// for that exact class, time and length, asked on the owner's Telegram; nothing is booked until the owner approves,
// and only while the time is still free (when the calendar can't be asked, the card waits). A yes after someone else's
// yes, or after the time was taken on the calendar, gets a polite "sorry, it's gone" draft instead. Once the booking is
// approved, everyone else offered the spot who replied gets the same draft, once each. These replies don't get the
// inbox's usual AI draft (it could say "you're booked" before they are). Never on autopilot or in Approve all.
// Everything mocked in memory.
// Fails on v429: a yes to a spot text only gets the usual AI reply draft; no booking card is made.
import { readFileSync } from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CALS = [{ id: "cal-class", name: "Reformer class", isActive: true }];
const SPOT = T0 + 26 * H;
const hist = (cid, k) => Array.from({ length: k }, (_, i) => ({ id: "h-" + cid + "-" + i, calendarId: "cal-class", contactId: cid, appointmentStatus: "showed", startTime: iso(T0 - (10 + i * 20) * D) }));
const EVENTS = [
  { id: "ev-open", calendarId: "cal-class", contactId: "ct1", appointmentStatus: "cancelled", startTime: iso(SPOT), endTime: iso(SPOT + 50 * 6e4) },
  ...hist("ct16", 4), ...hist("ct17", 3), ...hist("ct18", 3), ...hist("ct19", 2), ...hist("ct20", 2)
];
const FREE = { "cal-class": [iso(SPOT)] };
const C = (id, first, extra = {}) => ({ id, firstName: first, phone: "+614000000" + id.slice(2).padStart(2, "0"), tags: [], ...extra });
const CONTACTS = { ct1: C("ct1", "Mia"), ct10: C("ct10", "Wren", { lastName: "Ali", tags: ["Waitlist"] }), ct16: C("ct16", "Eli"), ct17: C("ct17", "Fay"), ct18: C("ct18", "Gus"), ct19: C("ct19", "Hal"), ct20: C("ct20", "Ivy"), ct12: C("ct12", "Ava", { lastName: "Hart" }) };
DB.team_actions.push({ id: "r1", type: "ghl_reply", status: "done", created_at: iso(T0 - 3 * D), params: { contact_id: "ct12", contact_name: "Ava Hart", inbound: "Anything earlier this week? Happy to take a cancellation." } });
const LAST = {};
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const tg = [], sent = [], booked = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/calendars/events") { const cal = url.searchParams.get("calendarId"), a = +url.searchParams.get("startTime"), b = +url.searchParams.get("endTime"); return Response.json({ events: EVENTS.filter((e) => e.calendarId === cal && Date.parse(e.startTime) >= a && Date.parse(e.startTime) < b) }); }
    if (url.pathname === "/calendars/events/appointments" && m === "POST") { booked.push(body); EVENTS.push({ id: "ap" + booked.length, calendarId: body.calendarId, contactId: body.contactId, appointmentStatus: "confirmed", startTime: body.startTime, endTime: body.endTime }); FREE[body.calendarId] = []; return Response.json({ id: "ap" + booked.length }); }
    const fs = url.pathname.match(/^\/calendars\/([^/]+)\/free-slots$/); if (fs) { const sl = FREE[fs[1]]; if (!sl) return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json({ _dates_: { slots: sl }, traceId: "x" }); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: CALS });
    if (url.pathname === "/contacts/search" && m === "POST") { const tag = String(((body && body.filters) || [])[0]?.value || "").toLowerCase(); return Response.json({ contacts: Object.values(CONTACTS).filter((c) => c.tags.some((t) => t.toLowerCase().includes(tag))) }); }
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Great, you're all booked in!", handoff: false, intent: "client" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?spot6b2")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + env.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (cid) => { waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: LAST[cid].body }) }), env, ctx); await drain(); };
const reply = async (cid, text) => { say(cid, text); await hook(cid); };

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const offers = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "spot");
const offer = (cid) => offers().find((a) => a.params.contact_id === cid);
const books = () => DB.team_actions.filter((a) => a.type === "ghl_appointment_book" && a.params && a.params.source === "spot_fill");
const gones = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "spot_gone" && (!cid || a.params.contact_id === cid));
const aiReplies = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === cid);
const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
const when = new Date(SPOT).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "Australia/Sydney" }).replace(/,/g, "");

r = await call("/spot/scan", {});
const picked = offers().map((a) => a.params.contact_id);
assert(r.j && r.j.ok && picked.length === 5 && ["ct10", "ct12", "ct16", "ct17", "ct18"].every((c) => picked.includes(c)), "the spot is offered to five people (" + picked.join(", ") + ")");
assert(offers().every((a) => a.params.calendar_name === "Reformer class"), "each spot card now carries the class's name");
for (const c of ["ct10", "ct12", "ct16", "ct18"]) await call("/actions/" + offer(c).id + "/approve", {});
assert(sent.length === 4 && ["ct10", "ct12", "ct16", "ct18"].every((c) => offer(c).status === "done") && offer("ct17").status === "pending", "the owner approves four of the texts; Fay's still waits");
sent.length = 0;

// 1. Fay's text never went: her yes is an ordinary message
await reply("ct17", "Yes please");
assert(!books().length && !gones("ct17").length && aiReplies("ct17").length === 1, "Fay's yes (her text never went) gets the usual reply draft, no booking card");

// 2. Ava asks something without saying yes: the usual draft, nothing booked
await reply("ct12", "What time does it finish?");
assert(!books().length && !gones("ct12").length && aiReplies("ct12").length === 2, "Ava's question gets the usual reply draft, no booking card and no 'it's gone'");

// 3. Eli says yes after the time was taken on the calendar: a polite "it's gone", not a booking
FREE["cal-class"] = [];
await reply("ct16", "Yes!");
const eliGone = gones("ct16")[0];
assert(!books().length && eliGone && eliGone.status === "pending", "Eli's yes after the time was taken gets an 'it's gone' draft waiting for approval, not a booking card");
assert(eliGone && /^Hi Eli,/.test(eliGone.params.message) && /taken/.test(eliGone.params.message) && eliGone.params.message.includes(when) && words(eliGone.params.message) < 45 && eliGone.params.send_type === "SMS", "it's a short, kind text that names the time (" + (eliGone && eliGone.params.message) + ")");
assert(eliGone && /taken on your calendar/.test(eliGone.reason) && /Nothing is sent until you approve it/.test(eliGone.reason), "the card says why and that nothing goes without approval");
assert(!aiReplies("ct16").length, "and Eli's yes doesn't also get an AI draft");
FREE["cal-class"] = [iso(SPOT)];

// 4. Wren is the first yes while the spot is free: one booking card, nothing booked yet
const tgBefore = tg.length;
await reply("ct10", "Yes please! 🙂");
const bk = books()[0];
assert(books().length === 1 && bk.status === "pending" && bk.params.contact_id === "ct10", "Wren, the first yes, gets ONE booking card waiting for the owner (" + books().length + ")");
assert(bk && bk.params.calendar_id === "cal-class" && bk.params.start === iso(SPOT) && bk.params.duration_minutes === 50 && bk.params.event_id === "ev-open", "for that exact class, time and length (" + JSON.stringify(bk && { s: bk.params.start, d: bk.params.duration_minutes }) + ")");
assert(bk && /Book Wren Ali into the spot/.test(bk.title) && /first to reply yes/.test(bk.reason) && /Reformer class/.test(bk.reason) && /Sydney time/.test(bk.reason) && /Nothing is booked until you approve it/.test(bk.reason), "the card says who, which spot, in Sydney time, and that nothing is booked until approved");
assert(tg.length > tgBefore && tg.some((t) => String(t.chat_id) === "7" && /Book Wren Ali/.test(String(t.text || ""))), "the owner is asked on their own Telegram");
assert(!booked.length && !sent.length, "nothing is booked or sent yet");
assert(!aiReplies("ct10").length, "no AI reply draft that could tell Wren she's booked before she is");
assert(!books().concat(gones()).some((a) => /Studio|\bTy\b|Brazel/.test(a.title + " " + a.reason + " " + (a.params.message || ""))), "no Studio words on the cards");
const code = readFileSync(WC, "utf8");
const grab = (re) => { const m = code.match(re); return m ? m[0] : ""; };
const ap = new Function([/var AP_TYPES = [^\n]*/, /var AP_COLD = [^\n]*/, /var AP_NEVER_BULK = [^\n]*/, /function apNeverBulk\(a\) \{[^\n]*/, /function apEligible\(a\) \{[^\n]*/].map(grab).join("\n") + "\nreturn { apNeverBulk, apEligible };")();
assert(ap.apNeverBulk(bk) && !ap.apEligible(bk) && ap.apNeverBulk(eliGone) && !ap.apEligible(eliGone), "booking and 'it's gone' cards are never approved in bulk or on autopilot");

// 5. The same message again makes nothing new
await hook("ct10");
assert(books().length === 1 && !gones("ct10").length, "the same message arriving again makes no second card");

// 6. Gus says yes after Wren: "it's gone", naming that Wren's booking is waiting
await reply("ct18", "Yep I'll take it");
const gusGone = gones("ct18")[0];
assert(books().length === 1 && gusGone && /Wren Ali said yes first/.test(gusGone.reason) && /waiting for your OK/.test(gusGone.reason), "Gus's later yes gets an 'it's gone' draft that says Wren said yes first and her booking is waiting (" + (gusGone && gusGone.reason) + ")");

// 7. Approving the booking: the calendar can't be asked, so the card waits
FREE["cal-class"] = null;
r = await call("/actions/" + bk.id + "/approve", {});
assert(!booked.length && /Couldn't check/.test(JSON.stringify(r.j || {})) && DB.team_actions.find((a) => a.id === bk.id).status === "pending", "if the calendar can't be asked, nobody is booked and the card waits to try again (" + JSON.stringify(r.j).slice(0, 140) + ")");
FREE["cal-class"] = [iso(SPOT)];

// 8. Approving the booking books Wren, and Ava (who replied) hears it's gone
r = await call("/actions/" + bk.id + "/approve", {});
assert(r.s === 200 && booked.length === 1 && booked[0].contactId === "ct10" && booked[0].calendarId === "cal-class" && booked[0].startTime === iso(SPOT) && booked[0].endTime === iso(SPOT + 50 * 6e4), "approving books Wren into that class at that time for 50 minutes (" + r.s + " " + JSON.stringify(booked[0] || r.j).slice(0, 160) + ")");
assert(gones("ct12").length === 1 && gones("ct12")[0].status === "pending" && /Wren Ali has now been booked/.test(gones("ct12")[0].reason), "Ava, who replied to her text, gets one 'it's gone' draft for approval");
assert(gones("ct16").length === 1 && gones("ct18").length === 1 && !gones("ct17").length && !gones("ct10").length, "Eli and Gus aren't told twice, Fay (whose text never went) and Wren get nothing");
assert(!sent.length, "nothing is sent by itself");

// 9. Approving Gus's draft sends exactly that text
r = await call("/actions/" + gusGone.id + "/approve", {});
assert(sent.length === 1 && sent[0].contactId === "ct18" && sent[0].type === "SMS" && sent[0].message === gusGone.params.message, "approving Gus's 'it's gone' sends exactly that text to Gus (" + JSON.stringify(sent[0] || r.j).slice(0, 140) + ")");

// 10. A second approval of a spot booking for a time that's gone books nobody
DB.team_actions.push({ id: "bk2", type: "ghl_appointment_book", status: "pending", created_at: iso(Date.now()), title: "Book Hal", params: { kind: "spot_book", source: "spot_fill", event_id: "ev-open", calendar_id: "cal-class", start: iso(SPOT), contact_id: "ct19", contact_name: "Hal" } });
r = await call("/actions/bk2/approve", {});
assert(booked.length === 1 && /taken since/.test(JSON.stringify(r.j || {})), "a spot booking for a time that's been taken books nobody and says why (" + JSON.stringify(r.j).slice(0, 140) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
