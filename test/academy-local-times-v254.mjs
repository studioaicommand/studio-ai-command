// v254 Test Academy: client-facing times follow the client's own time zone (SHOULD 52b, first part).
// A Sydney Test Academy and a Perth Test Academy (each its own Command, database, bot and GoHighLevel location):
// - the "New booking" Telegram ping shows the booking in THEIR time,
// - the home screen's greeting and "done today" follow THEIR clock and THEIR day,
// - the AI team and Command chat are told the time in THEIR time zone (never "Brisbane"),
// Studio's own Command stays on Brisbane for all of these.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);

const DBS = { "sb-syd.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-per.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const EVENTS = { sydCal: [], perCal: [], stuCal: [] };
const tg = { syd: [], per: [], studio: [] }, ai = { syd: [], per: [], studio: [] }; let seq = 0;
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
    if (/\/calendars\/\?/.test(u)) return Response.json({ calendars: u.includes("loc-syd") ? [{ id: "sydCal", name: "Classes", isActive: true }] : u.includes("loc-per") ? [{ id: "perCal", name: "Classes", isActive: true }] : [{ id: "stuCal", name: "Sales calls", isActive: true }] });
    if (u.includes("/calendars/events")) { const id = (u.match(/calendarId=([^&]+)/) || [])[1]; const s = +(u.match(/startTime=(\d+)/) || [])[1] || 0, e = +(u.match(/endTime=(\d+)/) || [])[1] || 9e15; return Response.json({ events: (EVENTS[id] || []).filter((x) => { const t = Date.parse(x.startTime); return t >= s && t < e; }).map((x) => ({ ...x, appointmentStatus: "confirmed" })) }); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] });
  }
  if (u.includes("api.telegram.org")) { const who = u.includes("fake-tg-syd") ? "syd" : u.includes("fake-tg-per") ? "per" : "studio"; tg[who].push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { const k = init.headers?.["x-api-key"] || ""; const who = k.includes("syd") ? "syd" : k.includes("per") ? "per" : "studio"; ai[who].push(JSON.stringify(body?.system || "")); return Response.json({ content: [{ type: "text", text: "All good." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };

const syd = (await import(W + "?lt-syd")).default, per = (await import(W + "?lt-per")).default, studio = (await import(W + "?lt-studio")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", GHL_TOKEN: "fake-ghl" };
const envS = { ...base, ANTHROPIC_API_KEY: "fake-a-syd", STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envP = { ...base, ANTHROPIC_API_KEY: "fake-a-per", STUDIO_TEST_KEY: "fake-per-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-per.test", TELEGRAM_BOT_TOKEN: "fake-tg-per", GHL_LOCATION_ID: "loc-per", PUBLIC_ORIGIN: "https://test-academy-perth.test" };
const envT = { ...base, ANTHROPIC_API_KEY: "fake-a-stu", STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", GHL_LOCATION_ID: "loc-studio", GHL_CALENDAR_ID: "stuCal", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };

NOW = Z("2026-12-14T10:00:00Z");
assert((await go(syd, envS, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Sydney Test Academy profile (no time zone set: Sydney)");
assert((await go(per, envP, "/api/v1/team/instance", { business_name: "Test Academy Perth", owner_name: "Pat Perth", owner_first: "Pat", timezone: "Australia/Perth", modules: {} })).status === 200, "Perth Test Academy profile (Australia/Perth)");

// 1. "New booking" ping. First hour learns what's already booked; a booking made after that is pinged once.
for (const [w, env] of [[syd, envS], [per, envP], [studio, envT]]) await hour(w, env, "2026-12-14T10:00:00Z");
for (const k of Object.keys(tg)) tg[k].length = 0;
EVENTS.sydCal.push({ id: "s9", title: "Beginners class with Sam", startTime: "2026-12-15T22:00:00Z" }); // Wed 9:00am Sydney (8:00am Brisbane)
EVENTS.perCal.push({ id: "p9", title: "Evening retreat chat", startTime: "2026-12-15T15:30:00Z" }); // Tue 11:30pm Perth (Wed 1:30am Brisbane)
EVENTS.stuCal.push({ id: "t9", title: "Discovery call", startTime: "2026-12-15T22:00:00Z" }); // Wed 8:00am Brisbane
for (const [w, env] of [[syd, envS], [per, envP], [studio, envT]]) await hour(w, env, "2026-12-14T11:00:00Z");
const ping = (who) => tg[who].find((t) => /New booking/.test(t)) || "";
assert(/Beginners class with Sam/.test(ping("syd")) && /Wed.*9:00\s?am/i.test(ping("syd")), "Sydney's booking ping says Wed 9:00am, Sydney time (Brisbane would say 8:00am)");
assert(/Evening retreat chat/.test(ping("per")) && /Tue.*11:30\s?pm/i.test(ping("per")), "Perth's booking ping says Tue 11:30pm, Perth time (Brisbane would say Wed 1:30am)");
assert(/Discovery call/.test(ping("studio")) && /Wed.*8:00\s?am/i.test(ping("studio")), "Studio's booking ping is still in Brisbane time (Wed 8:00am)");
assert(!tg.syd.some((t) => /retreat|Discovery/.test(t)) && !tg.per.some((t) => /Sam|Discovery/.test(t)), "Each Command pings only its own bookings");

// 2. Home screen: greeting by local clock, "done today" by local day.
// Tue 15 Dec 06:30 UTC = 5:30pm Sydney (evening), 4:30pm Brisbane (afternoon), 2:30pm Perth (afternoon).
DBS["sb-syd.test"].team_audit = [{ actor: "Front desk", action: "reply", summary: "Answered Ann at 12:30am", created_at: "2026-12-14T13:30:00.000Z" }]; // Tue 00:30 Sydney = Mon 11:30pm Brisbane
DBS["sb-per.test"].team_audit = [{ actor: "Front desk", action: "reply", summary: "Answered Kim at 1am", created_at: "2026-12-14T15:30:00.000Z" }, // Mon 11:30pm Perth = Tue 1:30am Brisbane
  { actor: "Front desk", action: "reply", summary: "Answered Jo this morning", created_at: "2026-12-15T01:00:00.000Z" }];
NOW = Z("2026-12-15T06:30:00Z");
const hs = await (await go(syd, envS, "/api/v1/team/ceo-home")).json(), hp = await (await go(per, envP, "/api/v1/team/ceo-home")).json(), ht = await (await go(studio, envT, "/api/v1/team/ceo-home")).json();
assert(hs.greeting === "Good evening, Tess", "Sydney at 5:30pm local is greeted 'Good evening' (Brisbane's clock says afternoon)");
assert(hs.done_today === 1, "Sydney's 'done today' counts a 12:30am Tuesday reply (Brisbane's day would put it on Monday)");
assert(hp.greeting === "Good afternoon, Pat" && hp.done_today === 1, "Perth: 'Good afternoon', and a reply at 11:30pm Monday Perth time isn't today (Brisbane's day would count it)");
assert(/^Good afternoon/.test(ht.greeting), "Studio's home still greets by Brisbane's clock");
NOW = Z("2026-12-15T00:30:00Z"); // 11:30am Sydney, 10:30am Brisbane... and 8:30am Perth
assert((await (await go(per, envP, "/api/v1/team/ceo-home")).json()).greeting === "Good morning, Pat", "Perth at 8:30am is 'Good morning'");

// 3. The AI team is told the time in the client's own time zone. Tue 15 Dec 12:30 UTC = 11:30pm Sydney, 10:30pm Brisbane, 8:30pm Perth.
NOW = Z("2026-12-15T12:30:00Z");
for (const k of Object.keys(ai)) ai[k].length = 0;
await go(syd, envS, "/api/v1/team/chat", { department: "head_of_sales", message: "When is tomorrow's first class?" });
await go(per, envP, "/api/v1/team/chat", { department: "head_of_sales", message: "When is tomorrow's first class?" });
await go(studio, envT, "/api/v1/team/chat", { department: "head_of_sales", message: "Who should I call tomorrow?" });
const nowLine = (who) => (ai[who].join("\n").match(/Now: [^"]*?\)\./) || [""])[0];
assert(/Tuesday.*11:30\s?pm/i.test(nowLine("syd")) && /Sydney time/.test(nowLine("syd")) && !/Brisbane/.test(nowLine("syd")), "Sydney's AI team is told it's Tuesday 11:30pm, Sydney time (not Brisbane's 10:30pm)");
assert(/Tuesday.*8:30\s?pm/i.test(nowLine("per")) && /Perth time/.test(nowLine("per")) && !/Brisbane/.test(nowLine("per")), "Perth's AI team is told it's 8:30pm, Perth time");
assert(/10:30\s?pm/i.test(nowLine("studio")) && /\(Brisbane\)\./.test(nowLine("studio")), "Studio's AI team still gets Brisbane time");

// 4. Command chat's live snapshot. 13:30 UTC = Wed 12:30am Sydney (a new day), Tue 11:30pm Brisbane, Tue 9:30pm Perth.
NOW = Z("2026-12-15T13:30:00Z");
for (const k of Object.keys(ai)) ai[k].length = 0;
await go(syd, envS, "/api/v1/operator/chat", { message: "What's on today?" });
await go(per, envP, "/api/v1/operator/chat", { message: "What's on today?" });
await go(studio, envT, "/api/v1/operator/chat", { message: "What's on today?" });
const snap = (who) => ai[who].join("\n");
assert(/now_local\\":\\"Wednesday 16 December/.test(snap("syd")) && /time_zone\\":\\"Australia\/Sydney/.test(snap("syd")) && !/now_brisbane/.test(snap("syd")), "Sydney's Command chat sees it's already Wednesday in Sydney (Brisbane is still Tuesday)");
assert(/now_local\\":\\"Tuesday 15 December/.test(snap("per")) && /9:30\s?pm/i.test(snap("per")) && /Australia\/Perth/.test(snap("per")), "Perth's Command chat sees Tuesday 9:30pm Perth time");
assert(/now_brisbane\\":\\"Tuesday 15 December/.test(snap("studio")) && !/now_local/.test(snap("studio")), "Studio's Command chat still sees now_brisbane");
assert(!snap("syd").includes("Perth") && !snap("per").includes("Tess"), "Neither client's prompts carry the other's details");
console.log("academy local times: all passed");
