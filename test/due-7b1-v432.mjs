// v432 (PREMIUM 7b1) "Due for your next visit": the weekly batch of nudge cards. On a client Command (Test Academy,
// Sydney, Growth) the top 10 of the due list (most overdue first) each get ONE approval card: a friendly nudge in the
// owner's name, under 45 words, naming the offer and with the booking link, asked on the owner's Telegram. Each person
// is remembered so the due list leaves them out; anyone with a nudge still waiting never gets a second one. Never on
// autopilot or in Approve all. Approving sends exactly that text, unless they've booked since or the calendar can't be
// asked. If the due list can't be read, no cards are made. A Core client and Studio's own Command don't run it.
// Everything mocked in memory. Fails on v431: POST /team/due/scan doesn't exist and no nudge cards are made.
import { readFileSync } from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, WK = 7 * D, T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }, { key: "winback", value: { sent: {}, campaigns: [] } }], team_actions: [
  { id: "old1", type: "ghl_followup", status: "pending", created_at: iso(T0 - 3 * WK), params: { kind: "due", source: "due_visits", contact_id: "ct13", message: "Hi Pia" } }
] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const CALS = [{ id: "cal-class", name: "Reformer class", isActive: true }];
const ev = (id, cid, at, st = "showed") => ({ id, calendarId: "cal-class", contactId: cid, appointmentStatus: st, startTime: iso(at) });
// ct1..ct12 due on the 4-week class pack, ct1 the most overdue (12 weeks) down to ct12 (5 weeks); ct13 due but already
// has a nudge waiting; ct14 came 2 weeks ago; ct15 is due and has only an email
const EVENTS = [];
for (let i = 1; i <= 12; i++) EVENTS.push(ev("e" + i, "ct" + i, T0 - (12.5 - (i - 1) * 7 / 11) * WK));
EVENTS.push(ev("e13", "ct13", T0 - 8 * WK), ev("e14", "ct14", T0 - 2 * WK), ev("e15", "ct15", T0 - 4.5 * WK));
const NAMES = ["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jo", "Kai", "Lou", "Pia", "Quinn", "Rae"];
const CONTACTS = {};
NAMES.forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, phone: "+6140000001" + String(i).padStart(2, "0"), tags: [] }; });
CONTACTS.ct1.lastName = "Hart";
CONTACTS.ct15 = { id: "ct15", firstName: "Rae", email: "rae@example.com", tags: [] };
const tg = [], sent = [];
let DOWN_CAL = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/calendars/events") { if (DOWN_CAL) return new Response("{\"message\":\"boom\"}", { status: 500 }); const cal = url.searchParams.get("calendarId"), a = +url.searchParams.get("startTime"), b = +url.searchParams.get("endTime"); return Response.json({ events: EVENTS.filter((e) => e.calendarId === cal && Date.parse(e.startTime) >= a && Date.parse(e.startTime) < b) }); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: CALS });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?due7b1")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", booking_link: "https://book.test/academy", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney, with a booking link)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
r = await call(acad, env, "/client-offers", { items: [{ name: "Reformer class pack", price: "$250" }] });
assert(r.s === 200 && r.j && r.j.ok, "the owner's class pack is saved (its usual gap is the suggested 4 weeks)");
const cards = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "due" && a.params.source === "due_visits" && a.id !== "old1");
const card = (cid) => cards().find((a) => a.params.contact_id === cid);
const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
const tgBefore = tg.length;

// 1. The weekly batch: one card each for the 10 most overdue
r = await call(acad, env, "/due/scan", {});
assert(r.s === 200 && r.j && r.j.ok && r.j.queued === 10, "the weekly nudge batch runs on a Growth client's Command and makes 10 cards (" + r.s + " " + JSON.stringify(r.j).slice(0, 200) + ")");
const who = cards().map((a) => a.params.contact_id);
assert(who.join(",") === "ct1,ct2,ct3,ct4,ct5,ct6,ct7,ct8,ct9,ct10", "at most 10, the most overdue first (" + who.join(",") + ")");
assert(!who.includes("ct13"), "someone with a nudge card still waiting doesn't get a second one");
assert(!who.includes("ct14"), "someone who came within the usual gap gets no card");
const ava = card("ct1");
assert(ava && ava.status === "pending" && ava.params.channel === "sms" && ava.params.send_type === "SMS", "Ava's card is a text waiting for the owner's approval");
assert(ava && /^Hi Ava,/.test(ava.params.message) && /Tess from Test Academy/.test(ava.params.message) && /Reformer class pack/.test(ava.params.message) && /12 weeks/.test(ava.params.message) && ava.params.message.includes("https://book.test/academy"), "the nudge is in the owner's name, names the offer and how long it's been, and has the booking link (" + (ava && ava.params.message) + ")");
assert(cards().every((a) => words(a.params.message) < 45), "every nudge is under 45 words (" + cards().map((a) => words(a.params.message)).join(", ") + ")");
assert(ava && /Ava Hart/.test(ava.title) && /usually every 4 weeks/.test(ava.reason) && /Nothing is sent until you approve it/.test(ava.reason), "the card says who, why they're due, and that nothing goes without approval (" + (ava && ava.reason) + ")");
assert(cards().every((a) => a.params.last_visit_at && a.params.drafted_at), "each card remembers the last visit it's about");
assert(!cards().some((a) => /Studio|\bTy\b|Brazel/.test(a.params.message + " " + a.reason + " " + a.title)), "no Studio words on the cards");
const bh = +new Date().toLocaleString("en-AU", { hour: "numeric", hour12: false, timeZone: "Australia/Brisbane" });
if (bh >= 21 || bh < 7) assert(tg.length === tgBefore, "Telegram's quiet hours (9pm to 7am) hold the ask; the cards wait in Approvals");
else assert(tg.length > tgBefore && tg.some((t) => String(t.chat_id) === "7" && /Due back: Ava Hart/.test(String(t.text || ""))), "the owner is asked on their own Telegram");
assert(!sent.length, "nothing is sent before the owner approves");
const mem = (DB.team_settings.find((x) => x.key === "due_visits") || {}).value || {};
assert(who.every((c) => mem.people && mem.people[c]), "the people nudged are remembered");
r = await call(acad, env, "/due");
const dueNow = ((r.j && r.j.due) || []).map((x) => x.contact_id);
assert(r.j && r.j.ok && !dueNow.some((c) => who.includes(c)) && dueNow.includes("ct11"), "the due list now leaves out everyone nudged (" + dueNow.join(",") + ")");

// 2. The next batch only reaches the rest; nobody gets two
r = await call(acad, env, "/due/scan", {});
assert(r.j && r.j.ok && cards().length === 13 && new Set(cards().map((a) => a.params.contact_id)).size === 13, "the next batch reaches only the three left, nobody twice (" + cards().map((a) => a.params.contact_id).join(",") + ")");
const rae = card("ct15");
assert(rae && rae.params.channel === "email" && rae.params.send_type === "Email" && /^Time for your next visit, Rae/.test(rae.params.subject), "someone with only an email gets an email nudge with a plain subject (" + JSON.stringify(rae && { c: rae.params.channel, s: rae.params.subject }) + ")");
const st = DB.team_settings.find((x) => x.key === "due_visits"); if (st) st.value = {};
r = await call(acad, env, "/due/scan", {});
assert(cards().length === 13, "with its memory wiped, the waiting cards themselves stop anyone being nudged twice (" + cards().length + ")");

// 3. Never on autopilot, never in Approve all
const code = readFileSync(WC, "utf8");
const grab = (re) => { const m = code.match(re); return m ? m[0] : ""; };
const apSrc = [/var AP_TYPES = [^\n]*/, /var AP_COLD = [^\n]*/, /var AP_NEVER_BULK = [^\n]*/, /function apNeverBulk\(a\) \{[^\n]*/, /function apEligible\(a\) \{[^\n]*/].map(grab).join("\n");
const ap = new Function(apSrc + "\nreturn { apNeverBulk, apEligible };")();
assert(ava && ap.apNeverBulk(ava) && !ap.apEligible(ava), "a nudge card is never approved in bulk and never sent on autopilot");
assert(/\["Due for next visit", inst\.custom && typeof dueScan === "function"/.test(code) && /now\.dow !== 1 \|\| now\.hour < 10/.test(code), "it runs by itself once a week, Monday from 10am on the client's clock");

// 4. Approving sends exactly that text, unless they've booked since
r = await call(acad, env, "/actions/" + ava.id + "/approve", {});
assert(r.s === 200 && sent.length === 1 && sent[0].contactId === "ct1" && sent[0].type === "SMS" && sent[0].message === ava.params.message, "approving Ava's card sends exactly that text to Ava (" + r.s + " " + JSON.stringify(r.j).slice(0, 140) + ")");
EVENTS.push(ev("e2b", "ct2", T0 + 3 * D, "confirmed"));
let before = sent.length;
r = await call(acad, env, "/actions/" + card("ct2").id + "/approve", {});
assert(sent.length === before && /booked since/.test(JSON.stringify(r.j || {})), "someone who has booked since gets nothing, and the owner is told why (" + JSON.stringify(r.j).slice(0, 140) + ")");
DOWN_CAL = true;
r = await call(acad, env, "/actions/" + card("ct3").id + "/approve", {});
assert(sent.length === before && /Couldn't check/.test(JSON.stringify(r.j || {})), "if the calendar can't be asked, nothing is sent (" + JSON.stringify(r.j).slice(0, 140) + ")");

// 5. If the due list can't be read, no cards are made
DB.team_actions = DB.team_actions.filter((a) => !(a.params && a.params.kind === "due"));
DB.team_settings = DB.team_settings.filter((x) => x.key !== "due_visits");
r = await call(acad, env, "/due/scan", {});
assert(r.j && r.j.error && !cards().length, "if the bookings can't be read, no nudge cards are made (" + JSON.stringify(r.j).slice(0, 160) + ")");
DOWN_CAL = false;

// 6. A Core client doesn't run it
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call(acad, env, "/due/scan", {});
assert(r.j && /Growth/.test(String(r.j.skipped || "")) && !cards().length, "a Core client gets no nudge cards (" + JSON.stringify(r.j) + ")");

// 7. Studio's own Command never runs it
const studio = (await import(W + "?due7b1-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-acad.test" };
DB.team_settings = DB.team_settings.filter((x) => !/^instance|plan/.test(x.key));
r = await call(studio, envS, "/due/scan", {});
assert(r.j && /Studio's own Command/.test(String(r.j.skipped || "")) && !cards().length, "Studio's own Command makes no nudge cards (" + JSON.stringify(r.j) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
