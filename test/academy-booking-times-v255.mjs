// v255 Test Academy: booking tools and appointment cards follow the client's own time zone (SHOULD 52c, first part).
// A Sydney Test Academy and Studio's own Command (each its own database, bot, AI key and GoHighLevel location):
// - free times are asked of GoHighLevel in the client's zone and handed to the AI as "business_time" (Sydney), not Brisbane,
// - "Book … at …" and "Move appointment … to …" cards (web Inbox, Telegram, Command chat) show the client's time,
// - the AI can't pick the card's time zone, and the booked note says "(Sydney time)",
// Studio's own Command is unchanged: Brisbane slots, Brisbane titles, "(Brisbane time)", no new card field.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-14T10:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const SLOT = "2026-12-16T22:00:00.000Z"; // Thu 17 Dec 9:00am Sydney (AEDT) = Thu 8:00am Brisbane
const NEW = "2026-12-17T23:30:00.000Z"; // Fri 18 Dec 10:30am Sydney = Fri 9:30am Brisbane
const DBS = { "sb-syd.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const ghl = { syd: [], studio: [] }, tg = { syd: [], studio: [] }, asks = { syd: [], studio: [] };
let seq = 0, script = [];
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
    const who = /loc-syd/.test(u + JSON.stringify(body || {})) || init.headers?.Authorization === "Bearer fake-ghl-syd" ? "syd" : "studio";
    const p = u.replace("https://services.leadconnectorhq.com", ""); ghl[who].push(m + " " + decodeURIComponent(p) + (body ? " " + JSON.stringify(body) : ""));
    if (/^\/contacts\/c1(\?|$)/.test(p) && m === "GET") return Response.json({ contact: { id: "c1", firstName: "Mia", lastName: "Chen", email: "mia@example.com" } }); // v367: cards read the real contact
    if (p.startsWith("/calendars/?")) return Response.json({ calendars: [{ id: "cal1", name: "Classes", slotDuration: 60, slotDurationUnit: "mins" }] });
    if (p.startsWith("/calendars/cal1/free-slots")) return Response.json({ "2026-12-17": { slots: [SLOT] } });
    if (p.startsWith("/calendars/events/appointments") && m === "POST") return Response.json({ id: "ap1" });
    if (p.startsWith("/calendars/events/appointments/") && m === "PUT") return Response.json({ id: "ap9" });
    if (p === "/calendars/events/appointments/appt123" && m === "GET") return Response.json({ appointment: { id: "appt123", contactId: "c1", startTime: "2026-12-16T23:00:00.000Z" } }); // v369: move cards read the appointment
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] });
  }
  if (u.includes("api.telegram.org")) { const who = u.includes("fake-tg-syd") ? "syd" : "studio"; tg[who].push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { const who = String(init.headers?.["x-api-key"] || "").includes("syd") ? "syd" : "studio"; asks[who].push(body); const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };

const syd = (await import(W + "?bt-syd")).default, studio = (await import(W + "?bt-studio")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s" };
const envS = { ...base, ANTHROPIC_API_KEY: "fake-a-syd", STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", GHL_TOKEN: "fake-ghl-syd", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envT = { ...base, ANTHROPIC_API_KEY: "fake-a-stu", STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", GHL_TOKEN: "fake-ghl-stu", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const toolResult = (who) => JSON.stringify(asks[who].at(-1)?.messages || []);

assert((await go(syd, envS, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).s === 200, "Sydney Test Academy profile (no time zone set: Sydney)");

// 1. Free times. The AI asks for slots without a caller zone.
for (const [who, w, env] of [["syd", syd, envS], ["studio", studio, envT]]) {
  script = [[tu("ghl_free_slots", { calendar_id: "cal1" })], [{ type: "text", text: "Thursday works." }]];
  await go(w, env, "/api/v1/operator/chat", { message: "any free class times?" });
}
const fsq = (who) => ghl[who].find((l) => l.startsWith("GET /calendars/cal1/free-slots")) || "";
assert(/timezone=Australia\/Sydney/.test(fsq("syd")), "Test Academy asks GoHighLevel for free times in Sydney time");
assert(/timezone=Australia\/Brisbane/.test(fsq("studio")), "Studio still asks in Brisbane time");
const rs = toolResult("syd"), rt = toolResult("studio");
assert(/business_time\\":\\"Thu,? 17 Dec,? 9:00\s?am/i.test(rs) && /Australia\/Sydney/.test(rs) && !/brisbane/i.test(rs), "Test Academy's AI gets the slot as Thu 17 Dec 9:00am, Sydney time, with no Brisbane time anywhere");
assert(/brisbane\\":\\"Thu,? 17 Dec,? 8:00\s?am/i.test(rt) && !/business_time/.test(rt), "Studio's AI still gets the slot in Brisbane time (8:00am)");

// 2. Booking card, then approval.
for (const [who, w, env] of [["syd", syd, envS], ["studio", studio, envT]]) {
  script = [[tu("propose_ghl_appointment_book", { contact_id: "c1", contact_name: "Mia Chen", calendar_id: "cal1", calendar_name: "Classes", start: SLOT, biz_tz: "Australia/Perth", reason: "Mia asked for Thursday" })], [{ type: "text", text: "Waiting for your yes." }]];
  await go(w, env, "/api/v1/operator/chat", { message: "book Mia into Thursday's class" });
}
const card = (host, type) => (DBS[host].team_actions || []).find((a) => a.type === type);
const bs = card("sb-syd.test", "ghl_appointment_book"), bt = card("sb-studio.test", "ghl_appointment_book");
assert(bs && bs.status === "pending" && /Book Mia Chen into Classes at Thu,? 17 Dec,? 9:00\s?am/i.test(bs.title), "Test Academy's approval card says 'Book Mia Chen into Classes at Thu 17 Dec 9:00am' (Sydney)");
assert(bs.params.biz_tz === "Australia/Sydney", "The card keeps the client's own zone; the AI's 'Perth' is ignored");
assert(bt && /at Thu,? 17 Dec,? 8:00\s?am/i.test(bt.title) && !("biz_tz" in bt.params), "Studio's card is still in Brisbane time and carries no new field (the AI's zone dropped)");
assert(!ghl.syd.some((l) => l.startsWith("POST /calendars/events/appointments")), "Nothing is booked before the owner approves");
let a = await go(syd, envS, `/api/v1/team/actions/${bs.id}/approve`, {});
assert(a.j.ok && /Booked for Thu,? 17 Dec,? 9:00\s?am \(Sydney time\)/i.test(JSON.stringify(a.j)), "Approved: 'Booked for Thu 17 Dec 9:00am (Sydney time)'");
assert(ghl.syd.some((l) => l.startsWith("POST /calendars/events/appointments") && l.includes(`"startTime":"${SLOT}"`)), "The booking goes to the client's own GoHighLevel at the exact slot");
assert(ghl.syd.filter((l) => l.startsWith("GET /calendars/cal1/free-slots")).at(-1).includes("timezone=Australia/Sydney"), "The 'still free?' check before booking asks in Sydney time too");
a = await go(studio, envT, `/api/v1/team/actions/${bt.id}/approve`, {});
assert(a.j.ok && /Booked for Thu,? 17 Dec,? 8:00\s?am \(Brisbane time\)/i.test(JSON.stringify(a.j)), "Studio's booking still says '(Brisbane time)'");

// 3. Move card: title, the Command chat preview and the done note.
for (const [who, w, env] of [["syd", syd, envS], ["studio", studio, envT]]) {
  script = [[tu("propose_ghl_appointment_move", { appointment_id: "appt123", contact_name: "Mia Chen", when: "Thu 17 Dec 9:00am", new_start: NEW, reason: "Mia asked to move" })], [{ type: "text", text: "Move waiting." }]];
  await go(w, env, "/api/v1/operator/chat", { message: "move Mia to Friday" });
}
const ms = card("sb-syd.test", "ghl_appointment_move"), mt = card("sb-studio.test", "ghl_appointment_move");
assert(ms && /to Fri,? 18 Dec,? 10:30\s?am/i.test(ms.title), "Test Academy's move card says 'to Fri 18 Dec 10:30am' (Sydney)");
assert(mt && /to Fri,? 18 Dec,? 9:30\s?am/i.test(mt.title), "Studio's move card still says 9:30am (Brisbane)");
script = [[{ type: "text", text: "You have one waiting." }]];
await go(syd, envS, "/api/v1/operator/chat", { message: "what's waiting for me?" });
const prev = JSON.stringify(asks.syd.at(-1) || {});
assert(/Fri,? 18 Dec,? 10:30\s?am/i.test(prev) && !/Fri,? 18 Dec,? 9:30\s?am/i.test(prev), "Command chat's list of waiting approvals shows the Sydney time");
a = await go(syd, envS, `/api/v1/team/actions/${ms.id}/approve`, {});
assert(a.j.ok && /Appointment moved to Fri,? 18 Dec,? 10:30\s?am \(Sydney time\)/i.test(JSON.stringify(a.j)), "Approved move: 'Appointment moved to Fri 18 Dec 10:30am (Sydney time)'");
a = await go(studio, envT, `/api/v1/team/actions/${mt.id}/approve`, {});
assert(a.j.ok && /Appointment moved to Fri,? 18 Dec,? 9:30\s?am\.\\?"/i.test(JSON.stringify(a.j)), "Studio's move note is unchanged ('… 9:30am.')");

// 4. Separation: neither Command's AI or GoHighLevel saw the other's booking.
assert(!ghl.studio.some((l) => /loc-syd|Mia Chen.*Classes.*Sydney/.test(l)) && !JSON.stringify(asks.studio).includes("Test Academy"), "Studio's AI and GoHighLevel never see Test Academy's booking");
const results = asks.syd.flatMap((b) => (b.messages || []).flatMap((m) => Array.isArray(m.content) ? m.content.filter((c) => c.type === "tool_result") : [])).map((c) => JSON.stringify(c.content)).join("\n");
assert(results.includes("business_time") && !/Brisbane/i.test(results), "No booking tool answer Test Academy's AI gets mentions Brisbane");
const tools = JSON.stringify((asks.syd.at(-1) || {}).tools || []);
assert(!/Brisbane time, as Ty|Current time, Brisbane|Times come back in Brisbane/.test(tools), "Test Academy's booking tool hints no longer say Brisbane");
console.log("academy booking times: all passed");
