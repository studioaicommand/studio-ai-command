// v429 (PREMIUM 6b1) Offer a freed spot: one approval card per picked person. On a client Command (Test Academy,
// Sydney, Growth) the open spot from 6a (a Reformer class cancelled for tomorrow, free again on the calendar) gets ONE
// card per picked person (up to 5): a short text in the owner's name that names the time, asked on the owner's
// Telegram, nothing sent until approved. A spot gets its cards once, even with the memory wiped; the people are
// remembered so they aren't offered another spot for 7 days. Never on autopilot or in Approve all. On approval the
// text goes only while the time is still free on the calendar; taken since, or the calendar can't be asked: nothing.
// Core and Studio's own Command don't run it. Everything mocked in memory.
// Fails on v428: POST /team/spot/scan doesn't exist.
import { readFileSync } from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [
  { id: "r1", type: "ghl_reply", status: "done", created_at: iso(T0 - 3 * D), params: { contact_id: "ct12", contact_name: "Ava Hart", inbound: "Hi! Do you have anything earlier this week? Happy to take a cancellation." } },
  { id: "r2", type: "ghl_reply", status: "done", created_at: iso(T0 - 2 * D), params: { contact_id: "ct13", contact_name: "Ben", inbound: "What's your cancellation policy?" } },
  { id: "r3", type: "ghl_reply", status: "done", created_at: iso(T0 - 40 * D), params: { contact_id: "ct14", contact_name: "Cleo", inbound: "Anything sooner?" } },
  { id: "r4", type: "ghl_reply", status: "done", created_at: iso(T0 - 1 * D), params: { contact_id: "ct15", contact_name: "Dev", inbound: "Could I come in earlier?" } },
  { id: "f1", type: "ghl_followup", status: "pending", created_at: iso(T0 - 2 * D), params: { kind: "rebook", contact_id: "ct15", message: "Hi Dev" } }
] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const CALS = [{ id: "cal-class", name: "Reformer class", isActive: true }, { id: "cal-gen", name: "Calendar", isActive: true }];
const SPOT = T0 + 26 * H, TAKEN = T0 + 30 * H;
const hist = (cid, k) => Array.from({ length: k }, (_, i) => ({ id: "h-" + cid + "-" + i, calendarId: "cal-class", contactId: cid, appointmentStatus: "showed", startTime: iso(T0 - (10 + i * 20) * D) }));
let EVENTS = [
  { id: "ev-open", calendarId: "cal-class", contactId: "ct1", appointmentStatus: "cancelled", startTime: iso(SPOT) },
  { id: "ev-in", calendarId: "cal-class", contactId: "ct9", appointmentStatus: "confirmed", startTime: iso(SPOT) },
  { id: "ev-taken", calendarId: "cal-class", contactId: "ct2", appointmentStatus: "cancelled", startTime: iso(TAKEN) },
  { id: "ev-far", calendarId: "cal-class", contactId: "ct3", appointmentStatus: "cancelled", startTime: iso(T0 + 80 * H) },
  { id: "ev-past", calendarId: "cal-class", contactId: "ct4", appointmentStatus: "cancelled", startTime: iso(T0 - 5 * H) },
  { id: "ev-soon", calendarId: "cal-class", contactId: "ct5", appointmentStatus: "cancelled", startTime: iso(T0 + 1 * H) },
  { id: "ev-gen", calendarId: "cal-gen", contactId: "ct6", appointmentStatus: "cancelled", startTime: iso(T0 + 20 * H) },
  ...hist("ct16", 4), ...hist("ct17", 3), ...hist("ct18", 3), ...hist("ct20", 2), ...hist("ct19", 1), ...hist("ct9", 5), ...hist("ct1", 3), ...hist("ct21", 4)
];
let FREE = { "cal-class": [iso(SPOT), iso(T0 + 80 * H), iso(T0 + 1 * H)], "cal-gen": null };
const C = (id, first, extra = {}) => ({ id, firstName: first, phone: "+614000000" + id.slice(2).padStart(2, "0"), tags: [], ...extra });
const CONTACTS = {
  ct1: C("ct1", "Mia"), ct9: C("ct9", "Zoe"), ct10: C("ct10", "Wren", { lastName: "Ali", tags: ["Waitlist"] }), ct11: C("ct11", "Nico", { tags: ["waitlist"], dnd: true }),
  ct12: C("ct12", "Ava", { lastName: "Hart" }), ct13: C("ct13", "Ben"), ct14: C("ct14", "Cleo"), ct15: C("ct15", "Dev"),
  ct16: C("ct16", "Eli"), ct17: C("ct17", "Fay"), ct18: C("ct18", "Gus"), ct19: C("ct19", "Hal"), ct20: C("ct20", "Ivy"), ct21: C("ct21", "Jen", { tags: ["do-not-contact"] })
};
const tg = [], sent = [], ghlCalls = [];
let DOWN = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (DOWN && u.includes("/rest/v1/team_actions")) return new Response("down", { status: 500 });
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { ghlCalls.push(m + " " + u);
    const url = new URL(u);
    if (url.pathname === "/calendars/events") { const cal = url.searchParams.get("calendarId"), a = +url.searchParams.get("startTime"), b = +url.searchParams.get("endTime"); return Response.json({ events: EVENTS.filter((e) => e.calendarId === cal && Date.parse(e.startTime) >= a && Date.parse(e.startTime) < b) }); }
    const fs = url.pathname.match(/^\/calendars\/([^/]+)\/free-slots$/); if (fs) { const sl = FREE[fs[1]]; if (!sl) return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json({ _dates_: { slots: sl }, traceId: "x" }); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: CALS });
    if (url.pathname === "/contacts/search" && m === "POST") { const tag = String(((body && body.filters) || [])[0]?.value || "").toLowerCase(); return Response.json({ contacts: Object.values(CONTACTS).filter((c) => c.tags.some((t) => t.toLowerCase().includes(tag))) }); }
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?spot6b1")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };


let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const cards = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "spot" && a.params.source === "spot_fill");
const card = (cid) => cards().find((a) => a.params.contact_id === cid);
const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
const when = new Date(SPOT).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "Australia/Sydney" }).replace(/,/g, "");
const tgBefore = tg.length;

// 1. The scan: one card per picked person for the open spot
r = await call(acad, env, "/spot/scan", {});
assert(r.s === 200 && r.j && r.j.ok, "the spot scan runs on a Growth client's Command (" + r.s + " " + JSON.stringify(r.j).slice(0, 160) + ")");
const who = cards().map((a) => a.params.contact_id);
assert(who.length === 5 && ["ct10", "ct12", "ct16", "ct17", "ct18"].every((c) => who.includes(c)), "five cards, one for each person picked for the spot (" + who.join(", ") + ")");
assert(cards().every((a) => a.params.event_id === "ev-open" && a.params.calendar_id === "cal-class" && a.params.start === iso(SPOT)), "each card says which spot it is for");
const wren = card("ct10"), ava = card("ct12");
assert(wren && wren.status === "pending" && wren.params.channel === "sms" && wren.params.send_type === "SMS", "Wren's card is a text waiting for the owner's approval");
assert(wren && /^Hi Wren,/.test(wren.params.message) && /Tess from Test Academy/.test(wren.params.message) && /Reformer class/.test(wren.params.message) && wren.params.message.includes(when) && /reply yes/i.test(wren.params.message), "the text is in the owner's name, names the class and the time in Sydney time, and asks them to reply (" + (wren && wren.params.message) + ")");
assert(cards().every((a) => words(a.params.message) < 45), "every text is under 45 words (" + cards().map((a) => words(a.params.message)).join(", ") + ")");
assert(wren && /waitlist/.test(wren.reason) && /Nothing is sent until you approve it/.test(wren.reason) && /Sydney time/.test(wren.reason), "the card says why this person, in the client's time, and that nothing goes without approval");
assert(ava && /earlier time/.test(ava.reason), "Ava's card says she asked for an earlier time");
assert(!cards().some((a) => /Studio|\bTy\b|Brazel/.test(a.params.message + " " + a.reason + " " + a.title)), "no Studio words on the cards");
const bh = +new Date().toLocaleString("en-AU", { hour: "numeric", hour12: false, timeZone: "Australia/Brisbane" });
if (bh >= 21 || bh < 7) assert(tg.length === tgBefore, "Telegram's quiet hours (9pm to 7am) hold the ask; the cards wait in Approvals");
else assert(tg.length > tgBefore && tg.some((t) => String(t.chat_id) === "7" && /Offer Wren Ali the spot/.test(String(t.text || ""))), "the owner is asked on their own Telegram");
assert(!sent.length, "nothing is sent before the owner approves");
const mem = (DB.team_settings.find((x) => x.key === "spot_fill") || {}).value || {};
assert(["ct10", "ct12", "ct16", "ct17", "ct18"].every((c) => mem.people && mem.people[c]), "the people offered it are remembered (so 6a leaves them out for a week)");

// 2. A spot gets its cards once
r = await call(acad, env, "/spot/scan", {});
assert(r.j && r.j.ok && cards().length === 5, "a second scan makes no new cards (" + JSON.stringify(r.j).slice(0, 120) + ")");
const st = DB.team_settings.find((x) => x.key === "spot_fill"); if (st) st.value = {};
r = await call(acad, env, "/spot/scan", {});
assert(cards().length === 5, "and with its memory wiped, the cards themselves stop five more people being offered the same spot (" + cards().length + ")");

// 3. Never on autopilot, never in Approve all
const code = readFileSync(WC, "utf8");
const grab = (re) => { const m = code.match(re); return m ? m[0] : ""; };
const apSrc = [/var AP_TYPES = [^\n]*/, /var AP_COLD = [^\n]*/, /var AP_NEVER_BULK = [^\n]*/, /function apNeverBulk\(a\) \{[^\n]*/, /function apEligible\(a\) \{[^\n]*/].map(grab).join("\n");
const ap = new Function(apSrc + "\nreturn { apNeverBulk, apEligible };")();
assert(wren && ap.apNeverBulk(wren) && !ap.apEligible(wren), "a spot card is never approved in bulk and never sent on autopilot");

// 4. Approving sends that one text, while the spot is still free
r = await call(acad, env, "/actions/" + wren.id + "/approve", {});
assert(r.s === 200 && sent.length === 1 && sent[0].contactId === "ct10" && sent[0].type === "SMS" && sent[0].message === wren.params.message, "approving Wren's card sends exactly that text to Wren (" + r.s + " " + JSON.stringify(r.j).slice(0, 140) + ")");
// the calendar can't be asked: nothing goes
FREE["cal-class"] = null;
let before = sent.length;
r = await call(acad, env, "/actions/" + card("ct16").id + "/approve", {});
assert(sent.length === before && /Couldn't check/.test(JSON.stringify(r.j || {})), "if the calendar can't be asked, nothing is sent and the owner is told (" + JSON.stringify(r.j).slice(0, 140) + ")");
// the time has been taken since: nothing goes
FREE["cal-class"] = [iso(T0 + 80 * H)];
before = sent.length;
r = await call(acad, env, "/actions/" + ava.id + "/approve", {});
assert(sent.length === before && /taken since/.test(JSON.stringify(r.j || {})), "once the spot is taken, approving Ava's card sends nothing and says why (" + JSON.stringify(r.j).slice(0, 140) + ")");
// they're already booked into it themselves
FREE["cal-class"] = [iso(SPOT)];
EVENTS.push({ id: "ev-fay", calendarId: "cal-class", contactId: "ct17", appointmentStatus: "confirmed", startTime: iso(SPOT) });
before = sent.length;
r = await call(acad, env, "/actions/" + card("ct17").id + "/approve", {});
assert(sent.length === before && /already booked/.test(JSON.stringify(r.j || {})), "someone who has booked themselves into that time gets nothing (" + JSON.stringify(r.j).slice(0, 140) + ")");

// 5. A Core client doesn't run it
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
EVENTS.push({ id: "ev-new", calendarId: "cal-class", contactId: "ct9", appointmentStatus: "cancelled", startTime: iso(T0 + 40 * H) });
FREE["cal-class"] = [iso(SPOT), iso(T0 + 40 * H)];
r = await call(acad, env, "/spot/scan", {});
assert(r.j && /Growth/.test(String(r.j.skipped || "")) && cards().length === 5, "a Core client gets no spot cards (" + JSON.stringify(r.j) + ")");

// 6. Studio's own Command never runs it
const studio = (await import(W + "?spot6b1-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-acad.test" };
DB.team_settings = DB.team_settings.filter((x) => !/^instance|plan/.test(x.key));
r = await call(studio, envS, "/spot/scan", {});
assert(r.j && /Studio's own Command/.test(String(r.j.skipped || "")) && cards().length === 5, "Studio's own Command makes no spot cards (" + JSON.stringify(r.j) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
