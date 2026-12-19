// v390 (SHOULD 82, Ty 18 Dec: "push to all") Real deals in the GoHighLevel pipeline. On the client build
// (worker-client.mjs, Test Academy, everything mocked) and then on Studio's own build (worker.mjs): a person who
// really writes in gets one deal (opportunity) in the location's main pipeline at the Contacted stage; a second
// reply, or two replies handled at the same moment while GoHighLevel's search hasn't caught up, never makes a second
// one; an automatic reply, an opt-out and an email open make none; a booking moves the deal to Booked (or makes one
// there), a cancelled booking moves nothing, and a later reply never moves a deal back; a person with an open deal
// made by hand in another pipeline gets no new one; a GoHighLevel key without the opportunities scope never stops
// the reply being drafted. Fails on v389, which makes no deals at all.
import { fileURLToPath } from "node:url";
const CLIENT = process.argv[2] || fileURLToPath(new URL("../worker-client.mjs", import.meta.url));
const STUDIO = process.argv[3] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let DB = {};
const tg = [], sent = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
let clock = Date.parse("2026-12-15T00:05:00Z"); // Tue 15 Dec 11:05am Sydney
const RD = Date; globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } };
// GoHighLevel: one main pipeline (and another one), the deals made so far, each contact's newest message, bookings
const PIPES = [
  { id: "pipe-other", name: "Partnerships", stages: [{ id: "po-1", name: "Intro", position: 0 }, { id: "po-2", name: "Talks", position: 1 }] },
  { id: "pipe-main", name: "Enquiries (sales)", stages: [{ id: "st-new", name: "New Lead", position: 0 }, { id: "st-won", name: "Won", position: 4 }, { id: "st-contacted", name: "Contacted", position: 1 }, { id: "st-booked", name: "Booked", position: 2 }, { id: "st-lost", name: "Lost", position: 5 }] }
];
let OPPS = [], LAST = {}, EVENTS = [], oppSeq = 0, noScope = false, searchLag = false, slowCreate = 0, slowDealRead = 0;
const NAMES = { ct1: "Mia Lane", ct2: "Noah Reid", ct3: "Ava Stone", ct4: "Leo Park", ct5: "Zoe King", ct6: "Kai Ward", ct7: "Ivy Moss", ct8: "Eli Hart" };
const say = (cid, text, type = "TYPE_SMS") => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: type, body: text, dateAdded: new Date(clock - 6e4).toISOString() }; };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    const prefer = String((init.headers && (init.headers.Prefer || init.headers.prefer || (init.headers.get && init.headers.get("Prefer")))) || "");
    if (m === "GET" && slowDealRead && path === "team_settings" && /key=eq\.deal:/.test(q)) await new Promise((r) => setTimeout(r, slowDealRead)); // both copies read "no deal yet" before either saves
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = [];
      for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) { if (/ignore-duplicates/.test(prefer)) continue; t[i] = r; } else t.push(r); } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const path = u.split("services.leadconnectorhq.com")[1], [where, qs = ""] = path.split("?"), sp = new URLSearchParams(qs);
    if (where.startsWith("/opportunities")) {
      if (noScope) return new Response(JSON.stringify({ message: "The token is not authorized for this scope." }), { status: 401 });
      if (where === "/opportunities/pipelines") return Response.json({ pipelines: PIPES });
      if (where === "/opportunities/search") return Response.json({ opportunities: OPPS.filter((o) => (!sp.get("contact_id") || o.contactId === sp.get("contact_id")) && (!sp.get("status") || o.status === sp.get("status")) && !(searchLag && o.fresh)) });
      if (where === "/opportunities/" && m === "POST") { if (slowCreate) await new Promise((r) => setTimeout(r, slowCreate)); const o = { id: "opp" + (++oppSeq), ...body, fresh: true }; OPPS.push(o); return Response.json({ opportunity: o }); }
      const om = where.match(/^\/opportunities\/([A-Za-z0-9_-]+)$/);
      if (om && m === "GET") { const o = OPPS.find((x) => x.id === om[1]); return o ? Response.json({ opportunity: o }) : new Response("{}", { status: 404 }); }
      if (om && m === "PUT") { const o = OPPS.find((x) => x.id === om[1]); if (o) Object.assign(o, body); return Response.json({ opportunity: o }); }
    }
    if (where.startsWith("/conversations/search")) { const cid = sp.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = where.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/);
    if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (where === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if (where === "/calendars/events") return Response.json({ events: EVENTS });
    const cm = where.match(/^\/contacts\/([a-z0-9]+)$/);
    if (cm && m === "GET") { const [f, l] = (NAMES[cm[1]] || "Some One").split(" "); return Response.json({ contact: { id: cm[1], firstName: f, lastName: l, phone: "+61412345678", tags: [] } }); }
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 });
  }
  if (u.includes("api.telegram.org")) { tg.push(String(body?.text || "")); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks for getting in touch! The January course starts on the 12th. Would you like a spot?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };

async function run(W, label, studio) {
  DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }; OPPS = []; LAST = {}; EVENTS = []; oppSeq = 0; noScope = false; searchLag = false; slowCreate = 0;
  const w = (await import(W + "?" + label)).default;
  const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", GHL_CALENDAR_ID: "cal-1", PUBLIC_ORIGIN: "https://academy.test", GHL_TIMEOUT_MS: "500", PHONE_NO_RETRY: "1", BRAIN_QA: "off" };
  if (!studio) env.FLEET_TOKEN = "cd".repeat(24);
  const go = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j: j || {} }; };
  const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:academy-key")))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
  const hook = async (b) => { const mine = []; const c2 = { waitUntil(p) { mine.push(p); }, passThroughOnException() {} }; const r = await w.fetch(new Request("https://academy.test/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), env, c2); for (let i = 0; i < 20 && mine.length; i++) { const p = mine.splice(0); await Promise.all(p); } return r.status; };
  const hour = async () => { clock += 36e5; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: clock }, env, ctx); for (let i = 0; i < 20 && waits.length; i++) { const p = waits.splice(0); await Promise.all(p); } };
  const deals = (cid) => OPPS.filter((o) => o.contactId === cid);
  const stage = (cid) => { const d = deals(cid); return d.length === 1 ? d[0].pipelineStageId : d.length + " deals"; };
  const cards = (cid) => (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && a.params?.contact_id === cid);

  if (!studio) {
    const r0 = await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, brief: "We run a 6-week Beginners Meditation course for $390.", modules: {} });
    assert(r0.s === 200, label + ": Test Academy client copy is set up");
  }
  // first hour files the bookings already there (none) so later bookings count as new
  await hour();

  // 1. a real reply makes one deal in the main pipeline at Contacted
  say("ct1", "Hi, is there still room in the January course? I'd love to join.");
  assert(await hook({ type: "InboundMessage", contactId: "ct1", messageType: "SMS", body: LAST.ct1.body }) === 200, label + ": the inbox webhook takes Mia's text");
  assert(deals("ct1").length === 1, label + ": Mia's real reply makes one deal (" + deals("ct1").length + ")");
  const d1 = deals("ct1")[0];
  assert(d1.pipelineId === "pipe-main" && d1.pipelineStageId === "st-contacted" && d1.status === "open" && d1.locationId === "loc-academy", label + ": ...in the main pipeline, at Contacted, open, in this Command's own location (" + [d1.pipelineId, d1.pipelineStageId, d1.status].join(" ") + ")");
  assert(/Mia Lane/.test(d1.name) && /^Command: /.test(d1.source || ""), label + ": ...named for Mia, with where it came from (" + d1.name + " / " + d1.source + ")");
  assert(cards("ct1").length === 1, label + ": ...and her reply is still drafted for approval as before");

  // 2. a second reply makes no second deal
  clock += 5 * 6e4; say("ct1", "Also, can I bring a friend?");
  await hook({ type: "InboundMessage", contactId: "ct1", messageType: "SMS", body: LAST.ct1.body });
  assert(deals("ct1").length === 1 && stage("ct1") === "st-contacted", label + ": a second reply from Mia makes no second deal (" + deals("ct1").length + ")");

  // 3. two replies handled at once, while GoHighLevel's search hasn't caught up with new deals yet
  searchLag = true; slowCreate = 40; slowDealRead = 60;
  say("ct2", "How much is the course and when does it start?");
  await Promise.all([hook({ type: "InboundMessage", contactId: "ct2", messageType: "SMS", body: LAST.ct2.body }), hook({ type: "InboundMessage", contactId: "ct2", messageType: "SMS", body: LAST.ct2.body + " " })]);
  assert(deals("ct2").length === 1, label + ": two of Noah's messages handled at the same moment make one deal (" + deals("ct2").length + ")");
  clock += 5 * 6e4; say("ct2", "Thanks, I'll think about it");
  await hook({ type: "InboundMessage", contactId: "ct2", messageType: "SMS", body: LAST.ct2.body });
  assert(deals("ct2").length === 1, label + ": ...and a later reply, with the search still behind, still finds that deal (" + deals("ct2").length + ")");
  searchLag = false; slowCreate = 0; slowDealRead = 0;

  // 4. an automatic reply, an opt-out and an email open make none
  say("ct3", "Thank you for your email. We have received your enquiry and will get back to you within 2 business days.", "TYPE_EMAIL");
  await hook({ type: "InboundMessage", contactId: "ct3", messageType: "Email", body: LAST.ct3.body });
  assert(!deals("ct3").length, label + ": an automatic 'we received your enquiry' reply makes no deal");
  say("ct4", "STOP");
  await hook({ type: "InboundMessage", contactId: "ct4", messageType: "SMS", body: "STOP" });
  assert(!deals("ct4").length, label + ": an opt-out (STOP) makes no deal");
  await hook({ event: "email opened", contactId: "ct7", email: "ivy@example.com" });
  await hook({ event: "email clicked", contactId: "ct7", email: "ivy@example.com" });
  assert(!deals("ct7").length, label + ": an email open and a link click make no deal");

  // 5. bookings: Mia's moves to Booked, a booking for someone new makes one at Booked, a cancelled one moves nothing
  EVENTS = [
    { id: "ev1", contactId: "ct1", title: "Intro call", startTime: new Date(clock + 864e5).toISOString(), appointmentStatus: "confirmed" },
    { id: "ev2", contactId: "ct5", title: "Trial class", startTime: new Date(clock + 2 * 864e5).toISOString(), appointmentStatus: "booked" },
    { id: "ev3", contactId: "ct2", title: "Intro call", startTime: new Date(clock + 3 * 864e5).toISOString(), appointmentStatus: "cancelled" }
  ];
  await hour();
  assert(stage("ct1") === "st-booked", label + ": Mia's booking moves her deal to Booked (" + stage("ct1") + ")");
  assert(deals("ct5").length === 1 && stage("ct5") === "st-booked" && deals("ct5")[0].pipelineId === "pipe-main", label + ": a booking for Zoe, who never wrote, makes one deal at Booked (" + stage("ct5") + ")");
  assert(stage("ct2") === "st-contacted", label + ": Noah's cancelled booking moves nothing (" + stage("ct2") + ")");
  await hour();
  assert(deals("ct1").length === 1 && deals("ct5").length === 1, label + ": the next hour makes no second deal for the same bookings");

  // 6. never backwards: Mia writes again after booking
  clock += 5 * 6e4; say("ct1", "See you tomorrow!");
  await hook({ type: "InboundMessage", contactId: "ct1", messageType: "SMS", body: LAST.ct1.body });
  assert(stage("ct1") === "st-booked", label + ": a reply after the booking never moves Mia's deal back (" + stage("ct1") + ")");

  // 7. a deal made by hand in another pipeline: no new one, and it isn't moved
  OPPS.push({ id: "hand1", contactId: "ct6", pipelineId: "pipe-other", pipelineStageId: "po-1", status: "open", name: "Kai partnership" });
  say("ct6", "Happy to chat about working together next week.");
  await hook({ type: "InboundMessage", contactId: "ct6", messageType: "SMS", body: LAST.ct6.body });
  assert(deals("ct6").length === 1 && deals("ct6")[0].pipelineStageId === "po-1", label + ": Kai's open deal in another pipeline is left alone and no new one is made (" + deals("ct6").length + ")");

  // 8. a key without the opportunities scope never stops the reply being drafted
  noScope = true;
  say("ct8", "Do you run weekend classes?");
  await hook({ type: "InboundMessage", contactId: "ct8", messageType: "SMS", body: LAST.ct8.body });
  assert(!deals("ct8").length && cards("ct8").length === 1, label + ": with no opportunities scope Eli's reply is still drafted (" + cards("ct8").length + " card)");
  noScope = false;

  // 9. switched off in settings: nothing
  DB.team_settings.push({ key: "deals", value: { on: false } });
  say("ct3", "Actually yes, please book me in for Saturday.");
  await hook({ type: "InboundMessage", contactId: "ct3", messageType: "SMS", body: LAST.ct3.body });
  assert(!deals("ct3").length && cards("ct3").length === 1, label + ": with deals switched off a real reply makes no deal but is still drafted");
  DB.team_settings = DB.team_settings.filter((r) => r.key !== "deals");
  assert(!errs.some((e) => /TypeError|ReferenceError|is not defined|is not a function/.test(e)), label + ": no crashes (" + (errs.find((e) => /TypeError|ReferenceError|is not defined|is not a function/.test(e)) || "") + ")");
}
await run(CLIENT, "Client", false);
await run(STUDIO, "Studio", true);
console.log("deals-82-v390: all checks passed");
process.exit(0);
