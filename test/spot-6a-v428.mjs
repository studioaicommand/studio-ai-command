// v428 (PREMIUM 6a) Fill a freed spot fast: who to offer it to. On a client Command (Test Academy, Sydney, Growth) a
// booking in the next 72 hours that was cancelled, and whose time is free again on the calendar, is an open spot.
// Command picks up to 5 people for it: waitlist tag first, then customers who asked for an earlier time or a
// cancellation spot in the last 30 days, then regulars of that service. Never the person who cancelled, anyone already
// booked then, anyone who can't be contacted, or anyone offered a spot or sent a rebooking text in the last 7 days.
// Picking drafts nothing and sends nothing. A spot already taken again, one in the past or more than 72 hours away is
// not a spot. A Core client and Studio's own Command don't run it. Everything mocked in memory.
// Fails on v427: GET /team/spot doesn't exist.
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
const acad = (await import(WC + "?spot6a")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const cardsBefore = DB.team_actions.length, tgBefore = tg.length;

// 1. The open spots
r = await call(acad, env, "/spot");
assert(r.s === 200 && r.j && r.j.ok && Array.isArray(r.j.spots), "GET /team/spot answers on a Growth client's Command (" + r.s + " " + JSON.stringify(r.j).slice(0, 160) + ")");
const spots = (r.j && r.j.spots) || [];
assert(spots.length === 1 && spots[0].event_id === "ev-open" && spots[0].calendar_id === "cal-class", "one open spot: the Reformer class cancelled for tomorrow (" + spots.map((x) => x.event_id).join(", ") + ")");
assert(!spots.some((x) => x.event_id === "ev-taken"), "a cancelled time that's no longer free (taken again) is not a spot");
assert(!spots.some((x) => x.event_id === "ev-far"), "a cancellation more than 72 hours away is not a spot");
assert(!spots.some((x) => x.event_id === "ev-past" || x.event_id === "ev-soon"), "a cancellation in the past or under 2 hours away is not a spot");
assert(!spots.some((x) => x.event_id === "ev-gen") && r.j && r.j.left_out === 1, "when a calendar's free times can't be read, its spot is left out, not guessed (left_out " + (r.j && r.j.left_out) + ")");
const sp = spots[0] || { people: [] };
const when = new Date(SPOT).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "Australia/Sydney" }).replace(/,/g, "");
assert(sp.when && sp.when.startsWith(when), "the spot says when, in Sydney time (" + sp.when + ")");
const ids = sp.people.map((x) => x.contact_id);
assert(ids.length === 5, "at most 5 people are picked (" + ids.join(", ") + ")");
assert(ids[0] === "ct10" && /waitlist/.test(sp.people[0].why), "someone tagged Waitlist comes first (" + JSON.stringify(sp.people[0]) + ")");
assert(ids[1] === "ct12" && /earlier time/.test(sp.people[1].why), "then a customer who asked for an earlier time in the last 30 days (" + JSON.stringify(sp.people[1]) + ")");
assert(ids.slice(2).join(",") === "ct16,ct17,ct18" && /Reformer class often \(4 bookings/.test(sp.people[2].why), "then regulars of that class, most bookings first (" + sp.people.slice(2).map((x) => x.contact_id + " " + x.why).join("; ") + ")");
assert(!ids.includes("ct20"), "...and no more than 5, so the sixth (a two-time regular) is left out");
assert(sp.people.every((x) => x.name && x.why) && (sp.people[0] || {}).name === "Wren Ali", "each person has a name and a reason");
assert(!ids.includes("ct11"), "a waitlist customer on do-not-disturb is not picked");
assert(!ids.includes("ct13"), "asking about the cancellation policy isn't asking for an earlier time");
assert(!ids.includes("ct14"), "someone who asked more than 30 days ago isn't counted as asking");
assert(!ids.includes("ct15"), "someone sent a rebooking text this week isn't contacted again within 7 days");
assert(!ids.includes("ct1"), "the person who cancelled isn't offered their own spot back");
assert(!ids.includes("ct9"), "someone already booked into that class isn't offered it");
assert(!ids.includes("ct21") && !ids.includes("ct19"), "someone who asked not to be contacted, or who came once, isn't a regular to offer it to");
assert(DB.team_actions.length === cardsBefore && tg.length === tgBefore && !sent.length, "picking the people drafts nothing, asks nothing on Telegram and sends nothing");
assert(!JSON.stringify(r.j).match(/Studio|\bTy\b|Brazel/), "no Studio words");

// 2. Someone offered a spot this week (6b remembers them) isn't picked again
DB.team_settings.push({ key: "spot_fill", value: { people: { ct10: iso(T0 - 2 * D), ct16: iso(T0 - 9 * D) } } });
r = await call(acad, env, "/spot");
const ids2 = (((r.j && r.j.spots) || [])[0] || { people: [] }).people.map((x) => x.contact_id);
assert(!ids2.includes("ct10") && ids2.includes("ct16") && ids2[0] === "ct12", "offered 2 days ago: left out; offered 9 days ago: picked again (" + ids2.join(", ") + ")");
// a spot card already made this week for someone counts too, even with the memory wiped
DB.team_settings = DB.team_settings.filter((x) => x.key !== "spot_fill");
DB.team_actions.push({ id: "f2", type: "ghl_followup", status: "pending", created_at: iso(T0 - 1 * D), params: { kind: "spot", contact_id: "ct12", message: "Hi Ava" } });
r = await call(acad, env, "/spot");
const ids3 = (((r.j && r.j.spots) || [])[0] || { people: [] }).people.map((x) => x.contact_id);
assert(!ids3.includes("ct12") && ids3[0] === "ct10", "a spot card made this week for someone keeps them out too (" + ids3.join(", ") + ")");

// 3. When the cards can't be read, nothing is guessed
DOWN = true;
r = await call(acad, env, "/spot");
assert(r.j && r.j.error && !r.j.spots, "if last week's cards can't be read, no picks are made (" + JSON.stringify(r.j).slice(0, 140) + ")");
DOWN = false;

// 4. A Core client doesn't run it
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call(acad, env, "/spot");
assert(r.j && /Growth/.test(String(r.j.skipped || "")) && !r.j.spots, "a Core client gets no spot picks (" + JSON.stringify(r.j) + ")");

// 5. Studio's own Command never runs it
const studio = (await import(W + "?spot6a-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-acad.test" };
DB.team_settings = DB.team_settings.filter((x) => !/^instance|plan/.test(x.key));
r = await call(studio, envS, "/spot");
assert(r.j && /Studio's own Command/.test(String(r.j.skipped || "")), "Studio's own Command doesn't pick people for spots (" + JSON.stringify(r.j) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
