// v431 (PREMIUM 7a) "Due for your next visit": the usual gap per offer and the due list. On a client Command (Test
// Academy, Sydney, Growth) each offer can carry a usual gap ("6 weeks"); blank gets a suggested one from the offer's
// name (class pack 4 weeks), "none" leaves the offer out. GET /team/due lists customers whose newest visit was at least
// that gap ago with nothing booked since, before win-back's 90 days. Never: anyone booked ahead, anyone in win-back's
// range or sent win-back lately, anyone who can't be contacted, anyone sent a rebooking text this week, anyone nudged
// since that visit, or a visit for an offer with no gap. Reads only. A Core client and Studio's own Command don't run it.
// Everything mocked in memory. Fails on v430: offers have no usual gap and GET /team/due doesn't exist.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, WK = 7 * D, T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }, { key: "winback", value: { sent: { ctG: iso(T0 - 10 * D) }, campaigns: [] } }, { key: "due_visits", value: { people: { ctL: iso(T0 - 1 * WK) } } }], team_actions: [
  { id: "f1", type: "ghl_followup", status: "pending", created_at: iso(T0 - 2 * D), params: { kind: "rebook", contact_id: "ctJ", message: "Hi Jo" } }
] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const CALS = [{ id: "cal-class", name: "Reformer class", isActive: true }, { id: "cal-cut", name: "Haircuts", isActive: true }, { id: "cal-gen", name: "Calendar", isActive: true }];
const ev = (id, cal, cid, at, st = "showed", title = "") => ({ id, calendarId: cal, contactId: cid, appointmentStatus: st, startTime: iso(at), title });
const EVENTS = [
  ev("a1", "cal-class", "ctA", T0 - 5 * WK), ev("a0", "cal-class", "ctA", T0 - 9 * WK),
  ev("b1", "cal-class", "ctB", T0 - 3 * WK),
  ev("c1", "cal-class", "ctC", T0 - 5 * WK), ev("c2", "cal-cut", "ctC", T0 + 1 * WK, "confirmed"),
  ev("d1", "cal-cut", "ctD", T0 - 7.5 * WK, "showed", "Men's haircut with Sam"),
  ev("e1", "cal-cut", "ctE", T0 - 5 * WK),
  ev("f1", "cal-class", "ctF", T0 - 14 * WK),
  ev("g1", "cal-class", "ctG", T0 - 6 * WK),
  ev("h1", "cal-gen", "ctH", T0 - 8 * WK, "showed", "Private session"),
  ev("i1", "cal-class", "ctI", T0 - 6 * WK),
  ev("j1", "cal-class", "ctJ", T0 - 6 * WK),
  ev("k1", "cal-class", "ctK", T0 - 6 * WK), ev("k2", "cal-class", "ctK", T0 + 3 * D, "cancelled"), ev("k3", "cal-class", "ctK", T0 - 2 * WK, "noshow"),
  ev("l1", "cal-class", "ctL", T0 - 6 * WK),
  ev("m1", "cal-gen", "ctM", T0 - 8 * WK, "showed", "Consult"),
  ev("n1", "cal-class", "ctN", T0 - 6 * WK)
];
const C = (id, first, extra = {}) => ({ id, firstName: first, phone: "+614000000" + (id.charCodeAt(2) - 60), tags: [], ...extra });
const CONTACTS = { ctA: C("ctA", "Ava", { lastName: "Hart" }), ctB: C("ctB", "Ben"), ctC: C("ctC", "Cleo"), ctD: C("ctD", "Dev"), ctE: C("ctE", "Eli"), ctF: C("ctF", "Fay"), ctG: C("ctG", "Gus"), ctH: C("ctH", "Hal"), ctI: C("ctI", "Ivy", { dnd: true }), ctJ: C("ctJ", "Jo"), ctK: C("ctK", "Kai"), ctL: C("ctL", "Lou"), ctM: C("ctM", "Max"), ctN: C("ctN", "Nia", { tags: ["unsubscribed"] }) };
const tg = [], sent = [];
let DOWN = false, CAL_DOWN = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (DOWN && u.includes("/rest/v1/team_actions")) return new Response("down", { status: 500 });
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/calendars/events") { const cal = url.searchParams.get("calendarId"), a = +url.searchParams.get("startTime"), b = +url.searchParams.get("endTime"); if (CAL_DOWN && cal === "cal-cut") return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json({ events: EVENTS.filter((e) => e.calendarId === cal && Date.parse(e.startTime) >= a && Date.parse(e.startTime) < b) }); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: CALS });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\w+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?due7a")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. The usual gap on each offer line
r = await call(acad, env, "/client-offers", { items: [
  { name: "Reformer class pack", price: "$250", gap: "" },
  { name: "Men's haircut", price: "$60", gap: "6 weeks" },
  { name: "Gift voucher", price: "$100" },
  { name: "Private session", price: "$120", gap: "none" },
  { name: "Remedial massage", price: "$90", gap: "2 months" },
  { name: "Brow tint", gap: "3w" }
] });
assert(r.s === 200 && r.j && r.j.ok && r.j.items.length === 6, "the owner saves six offers, with or without a usual gap (" + r.s + ")");
r = await call(acad, env, "/client-offers");
const g = Object.fromEntries(((r.j && r.j.items) || []).map((o) => [o.name, o.gap_weeks + "/" + o.gap_from]));
assert(g["Reformer class pack"] === "4/suggested", "a blank gap on a class pack gets a suggested 4 weeks (" + g["Reformer class pack"] + ")");
assert(g["Men's haircut"] === "6/you", "the owner's own \"6 weeks\" is kept as theirs (" + g["Men's haircut"] + ")");
assert(g["Gift voucher"] === "null/null", "an offer the name gives no clue about gets no gap (" + g["Gift voucher"] + ")");
assert(g["Private session"] === "0/off", "\"none\" leaves an offer out of due-for-your-next-visit (" + g["Private session"] + ")");
assert(g["Remedial massage"] === "9/you" && g["Brow tint"] === "3/you", "\"2 months\" and \"3w\" are read as weeks (" + g["Remedial massage"] + ", " + g["Brow tint"] + ")");
assert(((r.j && r.j.items) || []).find((o) => o.name === "Reformer class pack")?.price === "$250", "the rest of the offer is kept as it was");
// the screen shows the usual gap as a sixth part of each line
const src = (await import("node:fs")).readFileSync(WC, "utf8");
assert(/Name \| Price \| Who it’s for \| Details \| Link \| Usual gap/.test(src) && /gap: a\[5\]/.test(src), "Settings › Offers and prices has a Usual gap part on each line, and saves it");

// 2. The due list
const tgBefore = tg.length, cardsBefore = DB.team_actions.length;
r = await call(acad, env, "/due");
assert(r.s === 200 && r.j && r.j.ok && Array.isArray(r.j.due), "GET /team/due answers on a Growth client's Command (" + r.s + " " + JSON.stringify(r.j).slice(0, 200) + ")");
const due = (r.j && r.j.due) || [], ids = due.map((x) => x.contact_id);
assert(ids.join(",") === "ctK,ctD,ctA", "due: Kai, Dev and Ava, most overdue first (" + ids.join(",") + ")");
const ava = due.find((x) => x.contact_id === "ctA") || {};
assert(ava.name === "Ava Hart" && ava.offer === "Reformer class pack" && ava.gap_weeks === 4 && ava.gap_from === "suggested" && ava.weeks_since === 5, "a member last in 5 weeks ago on a 4-week class pack is due (" + JSON.stringify(ava) + ")");
const dayA = new Date(T0 - 5 * WK).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "Australia/Sydney" }).replace(/,/g, "");
assert(ava.last_visit === dayA && /5 weeks ago for Reformer class pack \(usually every 4 weeks\)/.test(ava.why), "it says when they last came, in Sydney time, and why (" + ava.last_visit + "; " + ava.why + ")");
const dev = due.find((x) => x.contact_id === "ctD") || {};
assert(dev.offer === "Men's haircut" && dev.gap_from === "you" && dev.channel === "sms", "a haircut 7 weeks ago on the owner's 6-week gap is due, matched by the calendar's name (" + JSON.stringify(dev) + ")");
assert(!ids.includes("ctB") && !ids.includes("ctE"), "someone who came within the usual gap isn't due yet");
assert(!ids.includes("ctC"), "someone with a future booking (on any calendar) isn't due");
assert(ids.includes("ctK"), "a cancelled booking ahead, or a later no-show, doesn't count as booked or as a visit");
assert(!ids.includes("ctF"), "someone last in 14 weeks ago is left to win-back (its 90 days)");
assert(!ids.includes("ctG"), "someone sent win-back lately isn't on the due list");
assert(!ids.includes("ctH"), "a visit for an offer set to none isn't due");
assert(!ids.includes("ctM"), "a visit that matches no offer with a gap isn't due");
assert(!ids.includes("ctI") && !ids.includes("ctN"), "someone on do-not-disturb or unsubscribed isn't on the list");
assert(!ids.includes("ctJ"), "someone sent a rebooking text this week isn't on the list");
assert(!ids.includes("ctL"), "someone already nudged since their last visit isn't on the list again");
assert(r.j.total === 3 && r.j.tz === "Australia/Sydney" && r.j.week_of, "the list has its total, time zone and the week it's for");
assert(DB.team_actions.length === cardsBefore && tg.length === tgBefore && !sent.length, "the due list drafts nothing, asks nothing on Telegram and sends nothing");
assert(!JSON.stringify(r.j).match(/Studio|\bTy\b|Brazel/), "no Studio words");

// 3. When something can't be read, no list is made
CAL_DOWN = true;
r = await call(acad, env, "/due");
assert(r.j && r.j.error && !r.j.due && /Haircuts/.test(r.j.error), "if a calendar's bookings can't be read, no list is made (" + JSON.stringify(r.j).slice(0, 140) + ")");
CAL_DOWN = false;
DOWN = true;
r = await call(acad, env, "/due");
assert(r.j && r.j.error && !r.j.due, "if last week's cards can't be read, no list is made (" + JSON.stringify(r.j).slice(0, 140) + ")");
DOWN = false;

// 4. No gaps at all: an empty list that says why
const saved = DB.team_settings.find((x) => x.key === "client_offers");
const keep = JSON.parse(JSON.stringify(saved.value));
await call(acad, env, "/client-offers", { items: [{ name: "Gift voucher" }, { name: "Private session", gap: "none" }] });
r = await call(acad, env, "/due");
assert(r.j && r.j.ok && r.j.due.length === 0 && /usual gap/.test(String(r.j.note || "")), "with no offer carrying a usual gap, the list is empty and says why (" + JSON.stringify(r.j).slice(0, 160) + ")");
saved.value = keep;

// 5. A Core client doesn't run it
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call(acad, env, "/due");
assert(r.j && /Growth/.test(String(r.j.skipped || "")) && !r.j.due, "a Core client gets no due list (" + JSON.stringify(r.j) + ")");

// 6. Studio's own Command never runs it
const studio = (await import(W + "?due7a-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-acad.test" };
DB.team_settings = DB.team_settings.filter((x) => !/^instance|plan/.test(x.key));
r = await call(studio, envS, "/due");
assert(r.j && /Studio's own Command/.test(String(r.j.skipped || "")), "Studio's own Command doesn't make a due list (" + JSON.stringify(r.j) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
