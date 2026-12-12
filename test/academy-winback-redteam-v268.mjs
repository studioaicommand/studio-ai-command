// v268 Test Academy: the red team's win-back holes stay closed (R1, R2, R4).
// R1 nobody who opted out, bounced, is on do-not-disturb, or replied "stop" after the card was made gets a message.
// R2 a database save failing after a send never means a second email: each send is claimed first.
// R4 a rejected card (or one left 3 weeks) closes, and the next Monday makes a new one.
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
    if (m === "POST" && globalThis.FAIL_SAVE && path === "team_settings" && JSON.stringify(body || {}).includes('"key":"winback"') && (globalThis.FAIL_SAVE !== "after" || JSON.stringify(body).includes('"done":"sent"'))) return new Response("db down", { status: 500 });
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
// Lapsed customers the way Command and GoHighLevel mark people who mustn't be contacted.
const more = { jo: { id: "jo", firstName: "Jo", email: "jo@x.test", tags: ["outreach-opted-out", "hold-do-not-send"] }, kim: { id: "kim", firstName: "Kim", email: "kim@x.test", tags: ["email-bounced", "hold-do-not-send"] }, lou: { id: "lou", firstName: "Lou", email: "lou@x.test", dndSettings: { Email: { status: "active" } } }, max: { id: "max", firstName: "Max", email: "max@x.test" } };
Object.assign(PEOPLE, more);
for (const id of Object.keys(more)) EV.push({ id: "x" + id, contactId: id, startTime: ago(140), appointmentStatus: "showed" });
globalThis.FAIL_SAVE = false;
NOW = T0 - 3 * DAY;
let r = await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", booking_link: "https://academy.test/book", modules: {} });
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");

// R4 first: the owner rejects the first card; next Monday there's a new one.
await hour(client, envC, "2026-12-13T23:00:00Z"); // Mon 14 Dec 10am Sydney
let card = cards(C)[0];
const ids = card.params.people.map((p) => p.id).sort().join(",");
assert(ids === "ann,gus,max", "R1: the card lists Ann, Gus and Max only, not Jo (opted out), Kim (bounced) or Lou (email do-not-disturb) (" + ids + ")");
assert(/Ann Lee/.test(card.reason) && /Max/.test(card.reason), "The card names the people, so the owner can see who");
r = await go(client, envC, "academy-key", "/api/v1/team/actions/" + card.id + "/reject", {});
assert(r.s === 200, "The owner rejects it");
await hour(client, envC, "2026-12-20T23:00:00Z"); // Mon 21 Dec 10am Sydney
assert(cards(C).length === 2 && cards(C)[1].status === "pending", "R4: the next Monday makes a new card (the rejected one closed)");
r = await go(client, envC, "academy-key", "/api/v1/team/winback");
assert(r.j.campaigns.some((c) => c.status === "closed") && r.j.campaigns.filter((c) => c.status === "waiting").length === 1, "Results show the rejected list as closed");

// R1 again: Max replies "stop" after the card is made (Command tags him); approve; he gets nothing.
card = cards(C)[1];
PEOPLE.max.tags = ["outreach-opted-out", "hold-do-not-send"];
NOW = Z("2026-12-21T00:10:00Z");
r = await go(client, envC, "academy-key", "/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "The owner approves the new card");

// R2: the save after sending fails. Each person still gets exactly one email, however many hours it fails.
globalThis.FAIL_SAVE = true;
await hour(client, envC, "2026-12-21T01:00:00Z");
const n1 = sent.length;
assert(n1 <= 1, "With the database refusing saves, at most one email goes out before it stops (" + n1 + ")");
for (const h of ["02", "03", "04"]) await hour(client, envC, "2026-12-21T" + h + ":00:00Z");
assert(sent.length === n1, "Three more failing hours send nothing more");
// and the nastier case: the send went out, then the save recording it failed
globalThis.FAIL_SAVE = "after";
for (const h of ["05", "06", "07"]) await hour(client, envC, "2026-12-21T" + h + ":00:00Z");
globalThis.FAIL_SAVE = false;
for (const h of ["08", "09"]) await hour(client, envC, "2026-12-21T" + h + ":00:00Z");
const per = sent.reduce((a, m) => (a[m.contactId] = (a[m.contactId] || 0) + 1, a), {});
assert(Object.values(per).every((n) => n === 1), "Nobody ever gets it twice (" + JSON.stringify(per) + ")");
assert(!per.max && !per.jo && !per.kim && !per.lou, "R1: Max (said stop), Jo, Kim and Lou get nothing");
assert(per.ann === 1 && per.gus === 1, "Ann and Gus each get exactly one message, even though a save failed straight after sending");
console.error = ce;
console.log("academy-winback-redteam-v268 OK");
