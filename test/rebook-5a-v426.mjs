// v426 (PREMIUM 5a) Rebook a client's own missed and cancelled appointments. On a client Command (Test Academy, Sydney,
// Growth) a booking in the client's own GoHighLevel calendars from the last 3 days that was marked no-show or cancelled
// gets ONE approval card: a kind rebooking text in the owner's name, under 45 words, with two real free times from
// that calendar in the client's own time (a no-show gets "we missed you", a cancellation "sorry we missed you").
// Never twice for the same booking, never for someone who has booked again or asked not to be contacted, never sent
// until the owner approves it, and not sent if they've booked by the time it's approved. Studio's own Command and a
// Core client don't run it. Everything mocked in memory. Fails on v425: no rebooking cards are ever made.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const H = 36e5, T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const CALS = [{ id: "cal-class", name: "Reformer class", isActive: true }, { id: "cal-gen", name: "Calendar", isActive: true }];
let EVENTS = [
  { id: "ev-mia", calendarId: "cal-class", contactId: "ct1", appointmentStatus: "noshow", startTime: iso(T0 - 26 * H), title: "Mia Lane - Reformer" },
  { id: "ev-sam", calendarId: "cal-class", contactId: "ct2", appointmentStatus: "cancelled", startTime: iso(T0 - 50 * H), title: "Sam" },
  { id: "ev-ash", calendarId: "cal-class", contactId: "ct3", appointmentStatus: "noshow", startTime: iso(T0 - 20 * H) },
  { id: "ev-ash-next", calendarId: "cal-class", contactId: "ct3", appointmentStatus: "confirmed", startTime: iso(T0 + 5 * 24 * H) },
  { id: "ev-lu", calendarId: "cal-class", contactId: "ct4", appointmentStatus: "no_show", startTime: iso(T0 - 10 * H) },
  { id: "ev-jo", calendarId: "cal-class", contactId: "ct6", appointmentStatus: "confirmed", startTime: iso(T0 - 8 * H) },
  { id: "ev-kai-old", calendarId: "cal-class", contactId: "ct5", appointmentStatus: "noshow", startTime: iso(T0 - 5 * 24 * H) },
  { id: "ev-ed", calendarId: "cal-gen", contactId: "ct7", appointmentStatus: "cancelled", startTime: iso(T0 - 30 * H) }
];
const SLOTS = { "cal-class": [iso(T0 + 1 * H), iso(T0 + 26 * H), iso(T0 + 27 * H), iso(T0 + 52 * H)], "cal-gen": [iso(T0 + 30 * H), iso(T0 + 60 * H)] };
const CONTACTS = {
  ct1: { id: "ct1", firstName: "Mia", lastName: "Lane", phone: "+61400000001", tags: [] },
  ct2: { id: "ct2", firstName: "Sam", lastName: "Ito", phone: "+61400000002", tags: [] },
  ct3: { id: "ct3", firstName: "Ash", phone: "+61400000003", tags: [] },
  ct4: { id: "ct4", firstName: "Lu", phone: "+61400000004", tags: ["do-not-contact"] },
  ct5: { id: "ct5", firstName: "Kai", phone: "+61400000005", tags: [] },
  ct6: { id: "ct6", firstName: "Jo", phone: "+61400000006", tags: [] },
  ct7: { id: "ct7", firstName: "Ed", lastName: "Ng", email: "ed@example.com", tags: [] }
};
const tg = [], sent = [], ghlCalls = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { ghlCalls.push(m + " " + u);
    const url = new URL(u);
    if (url.pathname === "/calendars/events") { const cal = url.searchParams.get("calendarId"), a = +url.searchParams.get("startTime"), b = +url.searchParams.get("endTime"); return Response.json({ events: EVENTS.filter((e) => e.calendarId === cal && Date.parse(e.startTime) >= a && Date.parse(e.startTime) < b) }); }
    const fs = url.pathname.match(/^\/calendars\/([^/]+)\/free-slots$/); if (fs) return Response.json({ _dates_: { slots: SLOTS[fs[1]] || [] }, traceId: "x" });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: CALS });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if (url.pathname.startsWith("/conversations/messages/email")) { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?rebook5a")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const cards = () => (DB.team_actions || []).filter((a) => a.params && a.params.kind === "rebook");
const card = (cid) => cards().find((a) => a.params.contact_id === cid);
const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
// the expected free times, worked out here in the client's own clock (Sydney) the way a person reads them
const fmt = (s, tz) => { const d = new Date(s); return d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).replace(/,/g, "") + " at " + d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", timeZone: tz }).replace(/[\s\u202f]+/g, "").replace(/:00/, "").toLowerCase(); };
const dayOf = (s, tz) => new Date(s).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).replace(/,/g, "");
const want = (cal) => { const ok = SLOTS[cal].filter((s) => Date.parse(s) > Date.now() + 2 * H); const a = ok[0], b = ok.find((s) => dayOf(s, "Australia/Sydney") !== dayOf(a, "Australia/Sydney")) || ok[1]; return [a, b]; };

let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. The scan: one card per missed or cancelled booking from the last 3 days
r = await call(acad, env, "/rebook/scan", {});
assert(r.s === 200 && r.j && r.j.ok, "the rebooking scan runs on a Growth client's Command (" + JSON.stringify(r.j).slice(0, 160) + ")");
assert(cards().length === 3, "three rebooking cards: Mia (no-show), Sam (cancelled) and Ed (cancelled) (" + cards().map((a) => a.params.contact_name).join(", ") + ")");
assert(!card("ct3"), "Ash already has another booking, so no card");
assert(!card("ct4"), "Lu asked not to be contacted, so no card");
assert(!card("ct5"), "Kai's no-show was 5 days ago (older than 3 days), so no card");
assert(!card("ct6"), "Jo came to their booking, so no card");
const mia = card("ct1"), sam = card("ct2"), ed = card("ct7");
assert(mia && mia.type === "ghl_followup" && mia.status === "pending" && mia.params.channel === "sms" && mia.params.send_type === "SMS", "Mia's card is a text waiting for the owner's approval");
const [s1, s2] = want("cal-class");
assert(mia && mia.params.message.includes(fmt(s1, "Australia/Sydney")) && mia.params.message.includes(fmt(s2, "Australia/Sydney")), "it offers two real free times from that calendar, on different days, in Sydney time (" + (mia && mia.params.message) + ")");
assert(mia && !mia.params.message.includes(fmt(s1, "Australia/Brisbane")), "...not in Brisbane time");
assert(mia && !mia.params.message.includes(fmt(SLOTS["cal-class"][0], "Australia/Sydney")), "...and not a time less than 2 hours away");
assert(mia && /^Hi Mia,/.test(mia.params.message) && /Tess from Test Academy/.test(mia.params.message) && /We missed you at your Reformer class/.test(mia.params.message) && /no worries/.test(mia.params.message), "a no-show gets the kind 'we missed you, no worries' version in the owner's name");
assert(sam && /Sorry we missed you/.test(sam.params.message) && !/no worries/.test(sam.params.message), "a cancellation gets the 'sorry we missed you' version");
assert(cards().every((a) => words(a.params.message) < 45), "every message is under 45 words (" + cards().map((a) => words(a.params.message)).join(", ") + ")");
assert(ed && ed.params.channel === "email" && ed.params.send_type === "Email" && /Sorry we missed you, Ed/.test(ed.params.subject) && /your appointment/.test(ed.params.message), "no mobile: an email with its own subject; a calendar just called 'Calendar' says 'your appointment'");
assert(cards().every((a) => a.params.source === "rebook" && a.params.event_id), "each card remembers which booking it is for (never on autopilot)");
assert(mia && /Nothing is sent until you approve it/.test(mia.reason) && /Sydney time/.test(mia.reason), "the card says why, in the client's time, and that nothing goes without approval");
assert(!cards().some((a) => /Studio|\bTy\b|Brazel/.test(a.params.message + " " + a.reason + " " + a.title)), "no Studio words on the cards");
assert(tg.some((t) => String(t.chat_id) === "7" && /Rebook Mia Lane/.test(String(t.text || ""))), "the owner is asked on their own Telegram");
assert(!sent.length, "nothing is sent before the owner approves");

// 2. The same booking never twice
r = await call(acad, env, "/rebook/scan", {});
assert(r.j && r.j.ok && cards().length === 3, "a second scan makes no new cards (" + JSON.stringify(r.j).slice(0, 120) + ")");
// even when the remembered list is lost, the cards themselves stop a repeat
const st = DB.team_settings.find((x) => x.key === "rebook"); if (st) st.value = {};
r = await call(acad, env, "/rebook/scan", {});
assert(cards().length === 3, "and with its memory wiped, still none twice");

// 3. Approving sends that one; if they've booked since, nothing goes
r = await call(acad, env, "/actions/" + sam.id + "/approve", {});
assert(r.s === 200 && sent.length === 1 && sent[0].contactId === "ct2" && sent[0].type === "SMS" && sent[0].message === sam.params.message, "approving Sam's card sends exactly that text to Sam (" + r.s + " " + JSON.stringify(r.j).slice(0, 120) + ")");
EVENTS.push({ id: "ev-mia-new", calendarId: "cal-class", contactId: "ct1", appointmentStatus: "confirmed", startTime: iso(T0 + 3 * 24 * H), dateAdded: iso(Date.now()) });
const before = sent.length;
r = await call(acad, env, "/actions/" + mia.id + "/approve", {});
assert(sent.length === before, "Mia booked again before the owner approved, so nothing is sent to her");
assert(JSON.stringify(r.j || {}).includes("booked again"), "...and the owner is told why (" + JSON.stringify(r.j).slice(0, 140) + ")");

// 4. A Core client doesn't run it
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
EVENTS.push({ id: "ev-zed", calendarId: "cal-class", contactId: "ct6", appointmentStatus: "noshow", startTime: iso(T0 - 2 * H) });
r = await call(acad, env, "/rebook/scan", {});
assert(r.j && r.j.skipped && cards().length === 3, "a Core client gets no rebooking cards (" + JSON.stringify(r.j) + ")");

// 5. Studio's own Command never runs it (its calendars hold prospects' calls; Studio's own no-show rebooker is unchanged)
const studio = (await import(W + "?rebook5a-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-acad.test" };
DB.team_settings = DB.team_settings.filter((x) => !/^instance|plan/.test(x.key));
r = await call(studio, envS, "/rebook/scan", {});
assert(r.j && /Studio's own Command/.test(String(r.j.skipped || "")) && cards().length === 3, "Studio's own Command makes no rebooking cards (" + JSON.stringify(r.j) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
