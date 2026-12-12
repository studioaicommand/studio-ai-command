// v266 Test Academy: win back past customers. On Monday at 10am in the client's own time zone, Command reads the
// client's own calendars, finds customers whose last visit was 3 to 12 months ago with nothing booked, and puts ONE
// approval card with one personal message and the list in front of the owner. Nothing is sent before approval, the
// card never goes out in Approve all, sends happen a few an hour in business hours, anyone who books, opts out or has
// no way to be reached is skipped, and a customer who books again is counted as won back and the owner is told.
// Studio's own Command doesn't run it. Everything is mocked.
import { setPlan } from "./lib/plan.mjs";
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

NOW = T0 - 3 * DAY;
let r = await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", booking_link: "https://academy.test/book", modules: {} });
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");
assert(r.s === 200, "Sydney Test Academy profile saved, with its booking link");

// Sunday and Monday 9am: nothing yet.
await hour(client, envC, "2026-12-13T21:00:00Z"); // Mon 8am Sydney
assert(!cards(C).length, "Nothing before 10am Monday (Sydney)");
await hour(client, envC, "2026-12-13T23:00:00Z"); // Mon 10am Sydney
const card = cards(C)[0];
assert(card && card.status === "pending" && cards(C).length === 1, "At 10am Monday Sydney time there is ONE win-back card waiting for approval");
const ids = card.params.people.map((p) => p.id).sort().join(",");
assert(ids === "ann,gus", "It lists Ann and Gus only (" + ids + "): not Bo (seen last month), Cy (booked), Di (do not contact), Ed (over a year), Fay (texts off, no email) or Hal (cancelled, never visited)");
assert(card.params.people[0].id === "ann", "Regulars come first (Ann has been twice)");
assert(/Hi \{first_name\}/.test(card.params.message) && /Tess from Test Academy/.test(card.params.message) && card.params.message.includes("https://academy.test/book"), "One personal message in Tess's name with the booking link");
assert(/Win back 2 past students/.test(card.title), "The card says how many (" + card.title + ")");
assert(!sent.length, "Nothing is sent before the owner approves");
assert(tg.some((t) => /Win back 2 past students/.test(t)), "The owner is asked on Telegram");
await hour(client, envC, "2026-12-14T00:00:00Z");
assert(cards(C).length === 1, "No second card the same week");

// Autopilot: the card is a customer message, never in Approve all.
r = await go(client, envC, "academy-key", "/api/v1/team/winback");
assert(r.s === 200 && r.j.campaigns.length === 1 && r.j.campaigns[0].status === "waiting", "Win-back results show one waiting list");

// Approve: queued, sent in business hours a few an hour, tagged.
NOW = Z("2026-12-14T00:10:00Z");
r = await go(client, envC, "academy-key", "/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "The owner approves the card (" + r.s + " " + r.t.slice(0, 120) + ")");
assert(!sent.length, "Approving queues the messages; the hourly run sends them");
await hour(client, envC, "2026-12-14T01:00:00Z"); // Mon 12pm Sydney
const toAnn = sent.find((x) => x.contactId === "ann"), toGus = sent.find((x) => x.contactId === "gus");
assert(toAnn && toAnn.type === "Email" && /Hi Ann,/.test(toAnn.html) && /It's been a while, Ann/.test(toAnn.subject) && toAnn.html.includes("academy.test/book"), "Ann gets her own email: her name, Tess's words and the booking link");
assert(toGus && /Hi Gus,/.test(toGus.html), "Gus gets his");
assert(sent.length === 2, "Only the approved two are sent");
assert(tags.some((t) => t[0] === "ann" && t.includes("win-back-sent")) && tags.some((t) => t[0] === "gus" && t.includes("win-back-sent")), "Each is tagged win-back-sent in GoHighLevel");
await hour(client, envC, "2026-12-14T02:00:00Z");
assert(sent.length === 2, "Nobody gets a second message");

// Ann books again: counted as won back, owner told once.
EV.push({ id: "e9", contactId: "ann", startTime: ahead(5), dateAdded: "2026-12-14T03:00:00Z", appointmentStatus: "confirmed" });
const tg0 = tg.length;
await hour(client, envC, "2026-12-14T04:00:00Z");
assert(tg.slice(tg0).some((t) => /Won back/.test(t) && /Ann Lee/.test(t)), "When Ann books again, the owner hears she was won back");
r = await go(client, envC, "academy-key", "/api/v1/team/winback");
assert(r.j.won_total === 1 && r.j.campaigns[0].sent === 2 && r.j.campaigns[0].status === "sent", "Results: 2 sent, 1 won back");
const tg1 = tg.length;
await hour(client, envC, "2026-12-15T04:00:00Z");
assert(!tg.slice(tg1).some((t) => /Won back/.test(t)), "She's only counted once");

// The next Monday: Ann and Gus aren't asked again (4-month gap); GoHighLevel down is a loud failure, not a quiet skip.
GHL_DOWN = true;
await hour(client, envC, "2026-12-20T23:00:00Z"); // Mon 21 Dec 10am Sydney
assert(errs.some((e) => /^Win-back:/.test(e) && /GoHighLevel/.test(e)), "GoHighLevel down: the hourly run records win-back as failed");
GHL_DOWN = false;
await hour(client, envC, "2026-12-21T00:00:00Z");
assert(cards(C).length === 1, "Next week nobody new is lapsed, and Ann and Gus aren't asked again so soon");

// Studio's own Command: never runs it.
await hour(studio, envS, "2026-12-13T23:00:00Z");
assert(!cards(S).length && !JSON.stringify(S.team_settings).includes("campaigns"), "Studio's own Command doesn't run win-back");
r = await go(studio, envS, "studio-key", "/api/v1/team/winback/scan", {});
assert(r.j && r.j.skipped, "...even when asked");
assert(!JSON.stringify(S).includes("Ann Lee"), "The client's customers never reach Studio's database");
console.error = ce;
console.log("academy-winback-v266 OK");
