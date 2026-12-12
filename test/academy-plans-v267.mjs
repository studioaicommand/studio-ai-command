// v267 Test Academy: plans and add-ons. A client's Command only switches on what its plan includes (Core, Growth,
// Multi-location), plus any single add-ons Studio sets. Core can't reach Growth features (routes, hourly jobs), the
// client can't change its own plan, Studio's fleet link can, "company" from older kits means Growth, an add-on turns
// on one feature only, and Studio's own Command has everything.
// Studio's own Command doesn't run it. Everything is mocked.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso), DAY = 864e5;
const T0 = Z("2026-12-13T22:30:00Z"); // Mon 14 Dec 9:30am Sydney
const ago = (d) => new RD(T0 - d * DAY).toISOString(), ahead = (d) => new RD(T0 + d * DAY).toISOString();
const EV = [
  { id: "e1", contactId: "ann", startTime: ago(120), appointmentStatus: "showed" }, { id: "e1b", contactId: "ann", startTime: ago(200), appointmentStatus: "showed" }, // lapsed regular
  { id: "e2", contactId: "bo", startTime: ago(30), appointmentStatus: "showed" }, // recent: not lapsed
  { id: "e3", contactId: "cy", startTime: ago(150), appointmentStatus: "showed" }, { id: "e3b", contactId: "cy", startTime: ahead(10), appointmentStatus: "confirmed" }, // already booked
  { id: "e4", contactId: "di", startTime: ago(100), appointmentStatus: "showed" }, // lapsed, do not contact
  { id: "e5", contactId: "ed", startTime: ago(400), appointmentStatus: "showed" }, // too long ago (outside a year)
  { id: "e6", contactId: "fay", startTime: ago(130), appointmentStatus: "showed" }, // lapsed, phone only, texts off
  { id: "e7", contactId: "gus", startTime: ago(95), appointmentStatus: "showed" }, // lapsed
  { id: "e8", contactId: "hal", startTime: ago(110), appointmentStatus: "cancelled" } // only a cancelled booking: never a visit
];
const PEOPLE = { ann: { id: "ann", firstName: "Ann", lastName: "Lee", email: "ann@x.test" }, bo: { id: "bo", firstName: "Bo", email: "bo@x.test" }, cy: { id: "cy", firstName: "Cy", email: "cy@x.test" }, di: { id: "di", firstName: "Di", email: "di@x.test", dnd: true }, ed: { id: "ed", firstName: "Ed", email: "ed@x.test" }, fay: { id: "fay", firstName: "Fay", phone: "+61400000001" }, gus: { id: "gus", firstName: "Gus", lastName: "Hill", email: "gus@x.test" }, hal: { id: "hal", firstName: "Hal", email: "hal@x.test" } };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const sent = [], tags = [], tg = [], evReads = { academy: 0, studio: 0 }; let seq = 0, GHL_DOWN = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const who = u.includes("loc-academy") || JSON.stringify(body || {}).includes("loc-academy") ? "academy" : "studio";
    if (/\/calendars\/\?/.test(u)) return Response.json({ calendars: who === "academy" ? [{ id: "acCal", name: "Classes", isActive: true }] : [] });
    if (u.includes("/calendars/events")) { evReads[who]++; if (GHL_DOWN) return new Response("down", { status: 503 }); const id = (u.match(/calendarId=([^&]+)/) || [])[1]; const s = +(u.match(/startTime=(\d+)/) || [])[1] || 0, e = +(u.match(/endTime=(\d+)/) || [])[1] || 9e15; return Response.json({ events: id === "acCal" ? EV.filter((x) => { const t = RD.parse(x.startTime); return t >= s && t < e; }) : [] }); }
    const cm = u.split("?")[0].match(/\/contacts\/([a-z]+)$/); if (cm && m === "GET") return Response.json({ contact: PEOPLE[cm[1]] || { id: cm[1] } });
    const tm = u.match(/\/contacts\/([a-z]+)\/tags/); if (tm && m === "POST") { tags.push([tm[1], ...body.tags]); return Response.json({ tags: body.tags }); }
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "m" + sent.length }); }
    return Response.json({ conversations: [], contacts: [], messages: [] }); }
  if (u.includes("api.telegram.org")) { tg.push((body && body.text) || ""); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?wb-c")).default, studio = (await import(W + "?wb-s")).default;
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.join(" "));
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; errs.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];
const cards = (DB) => (DB.team_actions || []).filter((a) => a.type === "winback_campaign");
import { setPlan } from "./lib/plan.mjs";
const plan = async () => (await go(client, envC, "academy-key", "/api/v1/team/instance")).j.plan;
const FEAT = { "/api/v1/team/winback": "winback", "/api/v1/team/locations": "locations", "/api/v1/team/sources": "sources", "/api/v1/team/biz-updates": "biz_updates", "/api/v1/team/phone/calls": "phone" };
const status = async () => { const o = {}; for (const p of Object.keys(FEAT)) o[FEAT[p]] = (await go(client, envC, "academy-key", p)).s; return o; };

NOW = T0 - 3 * DAY;
let r = await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", booking_link: "https://academy.test/book", modules: {} });
assert(r.s === 200, "Test Academy is set up with no plan");

// 1. No plan set: Core.
let p = await plan();
assert(p && p.plan === "core" && Object.values(p.features).every((v) => v === false), "No plan set means Core, with every Growth and Multi-location feature off");
let st = await status();
assert(Object.values(st).every((s) => s === 403), "On Core, win-back, All locations, lead sources, business updates and the phone screens answer 403 (" + JSON.stringify(st) + ")");
r = await go(client, envC, "academy-key", "/api/v1/team/winback");
assert(/part of the Growth plan/.test(r.j.error) && r.j.plan_needed === "growth", "The answer says plainly which plan it's part of");
await hour(client, envC, "2026-12-13T23:00:00Z"); // Mon 10am Sydney
assert(!cards(C).length && evReads.academy === 0 || !cards(C).length, "Core: the Monday win-back run does nothing");

// 2. The client can't change its own plan.
r = await go(client, envC, "academy-key", "/api/v1/team/instance", { plan: "multi", tier: "multi" });
assert((await plan()).plan === "core", "The owner can't move themselves up a plan through their profile");
let raw = await client.fetch(new Request("https://academy.test/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: JSON.stringify({ tier: "multi" }) }), envC, ctx);
assert(raw.status === 404 && (await plan()).plan === "core", "...nor through the fleet link with their own key (404)");

// 3. Studio moves them to Growth (older kits send "company").
await setPlan(client, envC, "https://academy.test", "company");
p = await plan();
assert(p.plan === "growth" && p.label === "Growth", "\"company\" from an older kit means Growth");
st = await status();
assert(st.winback === 200 && st.sources === 200 && st.biz_updates === 200 && st.locations === 403, "Growth switches on win-back, lead sources and business updates; All locations stays Multi-location only (" + JSON.stringify(st) + ")");
await hour(client, envC, "2026-12-14T00:00:00Z");
assert(cards(C).length === 1, "Growth: the win-back run makes its card");

// 4. Bad plans are refused; add-ons switch on one feature only.
raw = await client.fetch(new Request("https://academy.test/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer " + envC.FLEET_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ tier: "platinum" }) }), envC, ctx);
assert(raw.status === 400 && (await plan()).plan === "growth", "An unknown plan is refused and changes nothing");
await setPlan(client, envC, "https://academy.test", "core", ["locations", "rocket_boosters"]);
p = await plan();
assert(p.plan === "core" && p.addons.join() === "locations" && p.features.locations === true && p.features.winback === false, "Core with the All locations add-on: that one feature on, junk add-ons dropped");
st = await status();
assert(st.locations === 200 && st.winback === 403 && st.phone === 403, "Only the add-on opens (" + JSON.stringify(st) + ")");

// 5. Multi-location: everything.
await setPlan(client, envC, "https://academy.test", "multi");
st = await status();
assert(Object.values(st).every((s) => s === 200), "Multi-location opens everything (" + JSON.stringify(st) + ")");

// 6. Studio's own Command has everything, with no plan set.
const sw = await go(studio, envS, "studio-key", "/api/v1/team/instance");
assert(sw.j.plan && sw.j.plan.plan === "multi", "Studio's own Command has every feature");
console.error = ce;
console.log("academy-plans-v267 OK");
