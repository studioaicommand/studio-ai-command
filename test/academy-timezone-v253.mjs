// v253 Test Academy: a client's own time zone. A Sydney Test Academy and a Perth Test Academy (each its own Command,
// database, bot and GoHighLevel location) get their morning brief at 7am THEIR time, "today" is their local day and
// booking times are their local times. Autopilot's quiet hours (no sends before 7am or from 9pm) are their local hours.
// Studio's own Command stays on Brisbane. A bad time zone is refused; none set means Australia/Sydney.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

// Fake clock: the worker sees NOW for Date.now() and new Date().
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);

const DBS = { "sb-syd.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-per.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
// Bookings, by calendar. Sydney in December is UTC+11, Perth UTC+8, Brisbane UTC+10.
const EVENTS = {
  sydCal: [
    { id: "s1", title: "Early sit with Ann", startTime: "2026-12-14T13:30:00Z" }, // Tue 00:30 Sydney: today
    { id: "s2", title: "Beginners class with Sam", startTime: "2026-12-14T22:00:00Z" }, // Tue 9:00am Sydney
    { id: "s3", title: "Late call with Bo", startTime: "2026-12-15T13:30:00Z" } // Wed 00:30 Sydney: NOT today (Brisbane would say Tue 11:30pm)
  ],
  perCal: [
    { id: "p1", title: "Morning class with Kim", startTime: "2026-12-15T01:00:00Z" }, // Tue 9:00am Perth
    { id: "p2", title: "Evening retreat chat", startTime: "2026-12-15T15:30:00Z" } // Tue 11:30pm Perth: still today (Brisbane says Wed)
  ]
};
const tg = { syd: [], per: [], studio: [] }; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (/\/calendars\/\?/.test(u)) return Response.json({ calendars: u.includes("loc-syd") ? [{ id: "sydCal", name: "Classes", isActive: true }] : u.includes("loc-per") ? [{ id: "perCal", name: "Classes", isActive: true }] : [] });
    if (u.includes("/calendars/events")) { const id = (u.match(/calendarId=([^&]+)/) || [])[1]; const s = +(u.match(/startTime=(\d+)/) || [])[1] || 0, e = +(u.match(/endTime=(\d+)/) || [])[1] || 9e15; return Response.json({ events: (EVENTS[id] || []).filter((x) => { const t = Date.parse(x.startTime); return t >= s && t < e; }).map((x) => ({ ...x, appointmentStatus: "confirmed" })) }); }
    return Response.json({ conversations: [], contacts: [], messages: [] });
  }
  if (u.includes("api.telegram.org")) { const who = u.includes("fake-tg-syd") ? "syd" : u.includes("fake-tg-per") ? "per" : "studio"; tg[who].push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };

// Each Command is its own copy of the worker (own module, own caches), as in production.
const syd = (await import(W + "?tz-syd")).default, per = (await import(W + "?tz-per")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envP = { ...base, STUDIO_TEST_KEY: "fake-per-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-per.test", TELEGRAM_BOT_TOKEN: "fake-tg-per", GHL_LOCATION_ID: "loc-per", PUBLIC_ORIGIN: "https://test-academy-perth.test" };
const go = async (w, env, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const briefs = (who) => tg[who].filter((t) => /Good morning/.test(t));

// Profiles. Sydney sets nothing (default), Perth sets its own; a made-up zone is refused and changes nothing.
NOW = Z("2026-12-14T10:00:00Z");
let r = await go(syd, envS, "fake-syd-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });
assert(r.status === 200, "Sydney Test Academy profile saved without a time zone");
r = await go(per, envP, "fake-per-key", "/api/v1/team/instance", { business_name: "Test Academy Perth", owner_name: "Pat Perth", owner_first: "Pat", timezone: "Australia/Perth", modules: {} });
assert(r.status === 200 && (await r.json()).profile.timezone === "Australia/Perth", "Perth Test Academy saves Australia/Perth as its time zone");
r = await go(per, envP, "fake-per-key", "/api/v1/team/instance", { timezone: "Mars/Olympus_Mons" });
assert(r.status === 400 && /isn't a time zone/.test((await r.json()).error), "A made-up time zone is refused with a plain message");
r = await go(per, envP, "fake-per-key", "/api/v1/team/instance", { timezone: "Europe/../etc" });
assert(r.status === 400, "A time zone with odd characters is refused");
const gs = await (await go(syd, envS, "fake-syd-key", "/api/v1/team/instance")).json(), gp = await (await go(per, envP, "fake-per-key", "/api/v1/team/instance")).json();
assert(gs.computed.timezone === "Australia/Sydney", "No time zone set: the client is on Australia/Sydney");
assert(gp.computed.timezone === "Australia/Perth" && gp.profile.timezone === "Australia/Perth", "Perth's refused change left Australia/Perth in place");
assert(!JSON.stringify(DBS["sb-syd.test"]).includes("Perth") && !JSON.stringify(DBS["sb-per.test"]).includes("Tess"), "Each copy's profile stays in its own database");

// Mon 14 Dec 2026, 20:00 UTC = Tue 7:00am Sydney = Tue 6:00am Brisbane = Tue 4:00am Perth.
for (const k of Object.keys(tg)) tg[k].length = 0;
await hour(syd, envS, "2026-12-14T19:00:00Z"); // 6am Sydney
assert(briefs("syd").length === 0, "Sydney: no brief at 6am Sydney time");
await hour(syd, envS, "2026-12-14T20:00:00Z");
assert(briefs("syd").length === 1, "Sydney: the brief goes at 7am Sydney time in daylight saving (Brisbane is still 6am)");
const b = briefs("syd")[0];
assert(/Good morning, Tess/.test(b), "It greets Tess");
assert(/2 bookings today/.test(b) && /Early sit with Ann/.test(b) && /Beginners class with Sam/.test(b), "Today is Sydney's Tuesday: the 12:30am sit and the 9am class count");
assert(!/Late call with Bo/.test(b), "A booking at 12:30am Wednesday Sydney time isn't 'today' (Brisbane's day would have counted it)");
assert(/9:00\s?am Beginners class/i.test(b) && /12:30\s?am Early sit/i.test(b), "Booking times are shown in Sydney time (9:00am, not Brisbane's 8:00am)");
await hour(syd, envS, "2026-12-14T21:00:00Z");
assert(briefs("syd").length === 1, "Sydney: only one brief that day");

// Perth: nothing at 5am or 6am Perth (when Brisbane's 7am would have sent it), then one brief at 7am Perth.
await hour(per, envP, "2026-12-14T21:00:00Z"); // 5am Perth, 7am Brisbane
await hour(per, envP, "2026-12-14T22:00:00Z"); // 6am Perth
assert(briefs("per").length === 0, "Perth: no brief at 5am or 6am Perth time (Brisbane's 7am and 8am)");
await hour(per, envP, "2026-12-14T23:00:00Z"); // 7am Perth
assert(briefs("per").length === 1, "Perth: the brief goes at 7am Perth time");
const pb = briefs("per")[0];
assert(/Good morning, Pat/.test(pb) && /2 bookings today/.test(pb) && /9:00\s?am Morning class/i.test(pb) && /11:30\s?pm Evening retreat/i.test(pb), "Perth's today is Perth's Tuesday, times in Perth time (11:30pm still counts)");
await hour(per, envP, "2026-12-15T00:00:00Z");
assert(briefs("per").length === 1, "Perth: only one brief that day");
assert(!tg.syd.some((t) => /Pat|Perth/.test(t)) && !tg.per.some((t) => /Tess|Ann|Sam|Bo\b/.test(t)), "Neither Command's brief mentions the other's owner or bookings");

// Studio's own Command: still 7am Brisbane (same as before v253).
const studio = (await import(W + "?tz-studio")).default;
const envT = { ...base, STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
await hour(studio, envT, "2026-12-14T20:00:00Z"); // 6am Brisbane
assert(briefs("studio").length === 0, "Studio: no brief at 6am Brisbane");
await hour(studio, envT, "2026-12-14T21:00:00Z"); // 7am Brisbane
assert(briefs("studio").length === 1 && /Good morning, Ty/.test(briefs("studio")[0]), "Studio: Ty's brief still goes at 7am Brisbane");

// Autopilot quiet hours (only on a client that switched autopilot on): the hourly tick, taken from the built worker.
const src = (await import("node:fs")).readFileSync(W, "utf8");
const cut = (a, z) => { const i = src.indexOf(a), j = src.indexOf(z, i); if (i < 0 || j < 0) { console.error("FAIL: can't find", a); process.exit(1); } return src.slice(i, j); };
const tzSrc = cut("var CLIENT_TZ_DEFAULT", "async function instGet(") + cut("function zoneNow(", "function zoneAddDays("), apSrc = cut('var AP_KEY = "autopilot";', "function apSummaryText(");
let TZ = "Australia/Perth", client = true, S = {}, approved = [];
const due = [{ id: "a1", type: "ghl_sms", title: "Text Kim her class time", params: { source: "general" }, result: { auto_at: "2026-12-14T00:00:00Z" } }];
const deps = {
  instStudioMain: () => !client, instGet: async () => ({ custom: client, timezone: TZ }), secGet: async (e, k) => S[k] || null, secPut: async (e, k, v) => { S[k] = v; },
  select: async () => due, update: async () => [], askTy: async () => {}, approveAction: async (e, id) => { approved.push(id); }, notify: async () => {},
  esc: (s) => String(s), brisbaneNow: (d = new Date()) => { const x = new RD(d.getTime() + 10 * 36e5); return { date: x.toISOString().slice(0, 10), hour: x.getUTCHours() }; }, CRON_NOT_DUE: "nd"
};
const F = new Function(...Object.keys(deps), tzSrc + apSrc + "\nreturn { apTick, apOnAsk, zoneNow, zoneDayStart };")(...Object.values(deps));
const tick = async (iso) => { NOW = Z(iso); approved = []; await F.apTick({}); return approved.length; };
S.autopilot = { client_opt_in: true, on: true, kinds: { "ghl_sms:general": { level: "auto", streak: 10 } } };
assert(await tick("2026-12-14T21:00:00Z") === 0, "Perth autopilot: nothing sends at 5am Perth (Brisbane's 7am)");
assert(await tick("2026-12-14T23:00:00Z") === 1, "Perth autopilot: due messages send from 7am Perth");
assert(await tick("2026-12-15T12:00:00Z") === 1, "Perth autopilot: still sends at 8pm Perth (Brisbane's 10pm)");
assert(await tick("2026-12-15T13:00:00Z") === 0, "Perth autopilot: nothing from 9pm Perth");
TZ = "Australia/Sydney";
assert(await tick("2026-12-15T10:00:00Z") === 0, "Sydney autopilot: nothing at 9pm Sydney in daylight saving (Brisbane's 8pm)");
assert(await tick("2026-12-14T20:00:00Z") === 1, "Sydney autopilot: sends at 7am Sydney");
TZ = undefined;
assert(await tick("2026-12-15T10:00:00Z") === 0, "A client with no time zone set is treated as Sydney");
client = false; S.autopilot = { on: true, kinds: { "ghl_sms:general": { level: "auto", streak: 10 } } };
assert(await tick("2026-12-14T20:00:00Z") === 0 && await tick("2026-12-14T21:00:00Z") === 1, "Studio autopilot: still 7am Brisbane");

// The "sends by itself at about ..." note on a client's card is in the client's time.
client = true; TZ = "Australia/Perth"; S.autopilot = { client_opt_in: true, on: true, delay_min: 120, kinds: { "ghl_sms:general": { level: "auto", streak: 10 } } };
let note = "";
const F2 = new Function(...Object.keys(deps), tzSrc + apSrc + "\nreturn { apOnAsk };")(...Object.values({ ...deps, askTy: async (e, a) => { note = a.reason; } }));
NOW = Z("2026-12-15T01:00:00Z"); // 9am Perth; sends about 11am Perth
await F2.apOnAsk({}, { id: "a2", type: "ghl_sms", params: { source: "general" } });
assert(/at about 11:00\s?am/i.test(note), "The autopilot card says 11:00am Perth time (not Brisbane's 1:00pm)");

// Daylight saving: the day the clocks change is 23 or 25 hours long and still starts at local midnight.
const ds = F.zoneDayStart("Australia/Sydney", "2026-10-04"), de = F.zoneDayStart("Australia/Sydney", "2026-10-05");
assert(ds === Z("2026-10-03T14:00:00Z") && de - ds === 23 * 36e5, "Sydney's daylight-saving start day runs from local midnight and is 23 hours");
assert(F.zoneDayStart("Australia/Perth", "2026-12-15") === Z("2026-12-14T16:00:00Z"), "Perth's day starts at its own midnight");
console.log("academy time zone: all passed");
