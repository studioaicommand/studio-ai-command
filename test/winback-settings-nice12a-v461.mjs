// v461 (NICE 12a) Settings › Brand & features › Win back past customers. The owner of a client Command (Growth and up)
// switches win-back on or off, picks how many months since a customer's last visit (2 to 9) and how many people go on
// each Monday list (1 to 100) with POST /api/v1/team/winback/settings, and GET /api/v1/team/winback shows them. The
// Monday scan uses them; off means no new list and nothing more is sent from an approved list until it's back on. A
// save the database refuses changes nothing and says so; managers can't change it; Studio's own Command has no
// win-back. Client build (worker-client.mjs, Test Academy) plus Studio's worker.mjs, everything mocked.
// Fails on v460: GET /winback has no settings and POST /winback/settings answers 404.
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const ROOT = new URL("..", import.meta.url).pathname;
const W = ROOT + "worker.mjs", WC = ROOT + "worker-client.mjs";
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso), DAY = 864e5;
const T0 = Z("2026-12-13T22:30:00Z"); // Mon 14 Dec 9:30am Sydney
const ago = (d) => new RD(T0 - d * DAY).toISOString(), ahead = (d) => new RD(T0 + d * DAY).toISOString();
const EV = [
  { id: "e1", contactId: "ann", startTime: ago(200), appointmentStatus: "showed" }, { id: "e1b", contactId: "ann", startTime: ago(260), appointmentStatus: "showed" }, // 6+ months, a regular
  { id: "e2", contactId: "bo", startTime: ago(120), appointmentStatus: "showed" }, // 4 months: in at 3, out at 6
  { id: "e3", contactId: "cy", startTime: ago(250), appointmentStatus: "showed" }, // 8 months
  { id: "e4", contactId: "di", startTime: ago(300), appointmentStatus: "showed" } // 10 months
];
const PEOPLE = { ann: { id: "ann", firstName: "Ann", lastName: "Lee", email: "ann@x.test" }, bo: { id: "bo", firstName: "Bo", email: "bo@x.test" }, cy: { id: "cy", firstName: "Cy", email: "cy@x.test" }, di: { id: "di", firstName: "Di", email: "di@x.test" } };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const sent = [], tags = [], tg = [], evReads = { academy: 0, studio: 0 }; let seq = 0, GHL_DOWN = false, SET_DOWN = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST" && path === "team_settings" && SET_DOWN && JSON.stringify(body).includes("winback_cfg")) return new Response("down", { status: 503 });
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
const client = (await import(WC + "?wb12a-c")).default, studio = (await import(W + "?wb12a-s")).default;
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
assert(r.s === 200, "Sydney Test Academy profile saved");

// What the owner sees before changing anything: on, 3 months, 40 a week
r = await go(client, envC, "academy-key", "/api/v1/team/winback");
const st0 = r.j && r.j.settings;
assert(r.s === 200 && st0 && st0.on === true && st0.months === 3 && st0.per_week === 40, "GET /winback shows the settings: on, 3 months, 40 a week (" + JSON.stringify(st0) + ")");
assert(JSON.stringify(st0.months_range) === "[2,9]" && JSON.stringify(st0.per_week_range) === "[1,100]", "...with the ranges the owner can pick from");

// Mistakes are refused and change nothing
for (const [b, why] of [[{ months: 12 }, "12 months"], [{ months: 1 }, "1 month"], [{ months: 2.5 }, "2.5 months"], [{ per_week: 0 }, "0 a week"], [{ per_week: 500 }, "500 a week"], [{ on: "yes" }, "on as text"], [{}, "nothing"]]) {
  r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", b);
  assert(r.s === 400 && r.j && r.j.ok === false && r.j.error, "refused: " + why + " (" + r.s + " " + (r.j && r.j.error) + ")");
}
assert(!(C.team_settings || []).some((x) => x.key === "winback_cfg"), "nothing saved by a refused change");

// The owner picks 6 months and 2 people a week
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { months: 6, per_week: 2 });
assert(r.s === 200 && r.j.ok && r.j.settings.months === 6 && r.j.settings.per_week === 2 && r.j.settings.on === true, "saved: 6 months, 2 a week (" + r.t.slice(0, 160) + ")");
r = await go(client, envC, "academy-key", "/api/v1/team/winback");
assert(r.j.settings.months === 6 && r.j.settings.per_week === 2, "GET /winback shows the new settings");
assert(!(C.team_settings.find((x) => x.key === "winback") || {}).value?.on, "the win-back record itself isn't overwritten by the settings");

// The database refuses the save: nothing changes, and the owner is told plainly
SET_DOWN = true;
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { per_week: 9 });
SET_DOWN = false;
assert(r.s === 503 && r.j.ok === false && /as they were/.test(r.j.error), "a refused save answers 503 and says nothing changed (" + r.s + " " + (r.j && r.j.error) + ")");
r = await go(client, envC, "academy-key", "/api/v1/team/winback");
assert(r.j.settings.per_week === 2, "...and the settings are still 2 a week");

// Monday 10am: the list uses 6 months and stops at 2 (Bo, seen 4 months ago, isn't on it)
await hour(client, envC, "2026-12-13T23:00:00Z");
const card = cards(C)[0];
assert(card && cards(C).length === 1, "one win-back card on Monday at 10am");
const ids = card.params.people.map((p) => p.id);
assert(ids.length === 2 && !ids.includes("bo") && ids[0] === "ann", "it lists 2 people, Ann first, and not Bo (" + ids.join(",") + ")");
assert(/6\+ months ago/.test(card.title), "the card says 6+ months (" + card.title + ")");

// Approved, then switched off before the sends: nothing goes out until it's back on
NOW = Z("2026-12-14T00:10:00Z");
r = await go(client, envC, "academy-key", "/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "the owner approves the card");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: false });
assert(r.s === 200 && r.j.settings.on === false && r.j.settings.months === 6 && r.j.settings.per_week === 2, "switched off; months and people a week kept");
await hour(client, envC, "2026-12-14T01:00:00Z");
await hour(client, envC, "2026-12-14T02:00:00Z");
assert(!sent.length, "while it's off, nothing is sent from the approved list");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: true });
assert(r.s === 200 && r.j.settings.on === true, "switched back on");
await hour(client, envC, "2026-12-14T03:00:00Z");
assert(sent.length === 2 && sent.some((x) => x.contactId === "ann"), "back on: the 2 approved messages go (" + sent.length + ")");

// Off: next Monday there's no new list
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: false });
PEOPLE.eve = { id: "eve", firstName: "Eve", email: "eve@x.test" }; EV.push({ id: "e5", contactId: "eve", startTime: ago(220), appointmentStatus: "showed" });
await hour(client, envC, "2026-12-20T23:00:00Z");
await hour(client, envC, "2026-12-21T00:00:00Z");
assert(cards(C).length === 1, "switched off: no new list the next Monday");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: true });
await hour(client, envC, "2026-12-21T01:00:00Z");
assert(cards(C).length === 2 && cards(C)[1].params.people.some((p) => p.id === "eve"), "switched back on: that Monday's list is made (" + cards(C).length + ")");

// Only the owner can change it
const wsrc = fs.readFileSync(WC, "utf8");
const ms = wsrc.indexOf("function memAllowed("), me = wsrc.indexOf("\nfunction ", ms + 10);
const memAllowed = new Function(wsrc.slice(ms, me) + "\nreturn memAllowed;")();
for (const role of ["manager", "staff", "support"]) {
  assert(memAllowed(role, "/api/v1/team/winback/settings", "POST") === false && memAllowed(role, "/api/v1/team//winback/settings", "POST") === false, role + " can't change the win-back settings");
}
assert(memAllowed("owner", "/api/v1/team/winback/settings", "POST") === true, "the owner can");

// Core plan: win-back isn't on the plan, so the settings aren't either
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "core");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { months: 4 });
assert(r.s !== 200 && (C.team_settings.find((x) => x.key === "winback_cfg").value.days === 180), "on Core the settings can't be changed (" + r.s + ")");
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");

// Studio's own Command has no win-back to set
r = await go(studio, envS, "studio-key", "/api/v1/team/winback/settings", { months: 4 });
assert(r.s === 400 && !(S.team_settings || []).some((x) => x.key === "winback_cfg"), "Studio's own Command: refused and nothing saved (" + r.s + ")");

// The owner's card ships in the client's app
const js = (await go(client, envC, "academy-key", "/app/app.js")).t;
for (const t of ["WIN BACK PAST CUSTOMERS", "Save win-back", "v461 win-back card start"]) assert(js.includes(t), "the client's app ships the win-back card: " + t);
const a = js.indexOf("\n", js.indexOf("v461 win-back card start")), b = js.indexOf("v461 win-back card end");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const { winbackCardHtml } = new Function("esc", js.slice(a, b) + "\nreturn { winbackCardHtml };")(esc);
const h1 = winbackCardHtml({ on: true, months: 6, per_week: 2, months_range: [2, 9], per_week_range: [1, 100] });
assert(/On: a list each Monday of people not seen for 6\+ months/.test(h1) && /<option value="6" selected>/.test(h1) && /value="2"/.test(h1) && /Turn off win-back/.test(h1), "the card shows on, 6 months picked and 2 a week");
assert((h1.match(/<option /g) || []).length === 8, "8 month choices, 2 to 9");
const h0 = winbackCardHtml({ on: false, months: 3, per_week: 40 });
assert(/Off: no win-back lists, nothing sent/.test(h0) && /Turn on win-back/.test(h0) && /nothing more is sent from a list you already approved/.test(h0), "off says no lists and nothing more sent");
assert(/if \(!\(INST && INST\.custom\)\) return;\s*if \(typeof ME !== 'undefined' && ME && ME\.role && ME\.role !== 'owner'\) return;/.test(js), "the card is drawn on a client Command for the owner only");
let parses = true; try { new Function(js); } catch (e) { parses = e.message; }
assert(parses === true, "the app's script still parses (" + parses + ")");
assert(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "no crashes" + (errs.length ? " (" + errs.find((e) => /TypeError|ReferenceError/.test(e)) + ")" : ""));
console.error = ce;
console.log("winback-settings-nice12a-v461 OK");
