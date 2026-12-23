// v459 (NICE 15d3) GoHighLevel care: a calendar's appointment length, how often slots start, and free time before and
// after each booking. The owner asks Command to make classes 45 minutes with 15 minutes after each one. ONE card shows
// each setting that would change, before -> after, in minutes (a setting already right isn't on it), warns when slots
// would still start more often than an appointment lasts, and says bookings already made keep their times; nothing
// changes until the owner approves. Approved, GoHighLevel gets only those settings (the calendar's hours and name stay).
// Undo puts each back in its own unit unless someone has changed it since (named). A setting changed by hand between
// the card and the approval is never overwritten. A calendar it can't read or a length that isn't whole minutes in
// range makes no card. Before v459, propose_ghl_change refused calendar_slots and ghl_list_calendars showed no buffers.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-ac.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const HOURS = [{ daysOfTheWeek: [1, 2, 3, 4, 5], hours: [{ openHour: 9, openMinute: 0, closeHour: 17, closeMinute: 0 }] }];
const GHL = { calendars: {
  calA: { id: "calA", name: "Classes", isActive: true, locationId: "loc-ac", slotDuration: 30, slotDurationUnit: "mins", slotInterval: 30, slotIntervalUnit: "mins", preBuffer: 10, preBufferUnit: "mins", slotBuffer: 0, slotBufferUnit: "mins", openHours: JSON.parse(JSON.stringify(HOURS)), appoinmentPerSlot: 6 },
  calB: { id: "calB", name: "Consults", isActive: true, locationId: "loc-ac", slotDuration: 1, slotDurationUnit: "hours", slotInterval: 1, slotIntervalUnit: "hours", openHours: [] }
} };
const writes = [], asks = []; let seq = 0, script = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const copy = (x) => JSON.parse(JSON.stringify(x));
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = u.replace("https://services.leadconnectorhq.com", "").split("?")[0];
    if (m !== "GET") writes.push(m + " " + p + " " + JSON.stringify(body || {}));
    let mm;
    if (p === "/calendars/") return Response.json({ calendars: Object.values(GHL.calendars).map(copy) });
    // GoHighLevel's calendar update changes only the fields sent
    if ((mm = p.match(/^\/calendars\/([A-Za-z0-9]+)$/))) { const x = GHL.calendars[mm[1]]; if (!x) return Response.json({ message: "Not found" }, { status: 404 }); if (m === "PUT") Object.assign(x, body); return Response.json({ calendar: copy(x) }); }
    return Response.json({ conversations: [], contacts: [], messages: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { asks.push(body); const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const ac = (await import(W + "?gc-slots")).default;
const envA = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", STUDIO_TEST_KEY: "ac-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-ac.test", TELEGRAM_BOT_TOKEN: "fake-tg-a", GHL_LOCATION_ID: "loc-ac", PUBLIC_ORIGIN: "https://test-academy.test" };
const go = async (path, b) => { waits.length = 0; const r = await ac.fetch(new Request(envA.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + envA.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envA, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const cards = () => (DBS["sb-ac.test"].team_actions || []).filter((a) => a.type === "ghl_change");
const calA = () => GHL.calendars.calA, calB = () => GHL.calendars.calB;
const lastToolResult = () => JSON.stringify((asks[asks.length - 1] || {}).messages || []).slice(-1500);

await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });

// 1. The owner asks; the AI lists the calendars, then proposes 45-minute classes, 15 minutes after each, starting every
//    30 (already 30) with 10 before (already 10): only the length and the after-buffer are on the card.
script = [[tu("ghl_list_calendars", {})], [tu("propose_ghl_change", { summary: "Classes 45 minutes with a break after", changes: [
  { op: "calendar_slots", calendar_id: "calA", slot_minutes: 45, interval_minutes: 30, buffer_before_minutes: 10, buffer_after_minutes: 15 }
] })], [{ type: "text", text: "It's on a card for you to approve." }]];
let r = await go("/api/v1/operator/chat", { message: "make classes 45 minutes with 15 minutes after each one" });
assert(r.s === 200, "Command chat answers (" + r.s + ")");
const listed = JSON.stringify(asks[1] || {});
assert(/calA/.test(listed) && /\\"buffer_before_minutes\\":10/.test(listed) && /\\"starts_every_minutes\\":60/.test(listed), "ghl_list_calendars gives the AI each calendar's start interval and buffers in minutes");
const card = cards()[0];
assert(card && card.status === "pending" && cards().length === 1, "One GoHighLevel card waits for the owner");
assert(!writes.length && calA().slotDuration === 30, "Nothing changed in GoHighLevel before approval");
const n = card.params.note;
assert(/^Classes: appointment length 30 min → 45 min/.test(n), "The card shows the appointment length before -> after (" + n.slice(0, 500) + ")");
assert(/Classes: free time after each booking none → 15 min/.test(n), "The card shows the free time after each booking before -> after");
assert(!/slots start every 30 min →/.test(n) && !/free time before each booking/.test(n), "Settings already right aren't on the card");
assert(/new slots still start every 30 min, so a 45 min appointment runs past the next start time/.test(n), "The card warns that slots would still start every 30 minutes");
assert(/bookings already made keep their times/.test(n), "The card says bookings already made keep their times");

// 2. Approve: only those settings change; the calendar's hours, name and seats stay.
r = await go("/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "The owner approves (" + r.t.slice(0, 160) + ")");
assert(calA().slotDuration === 45 && calA().slotDurationUnit === "mins" && calA().slotBuffer === 15 && calA().slotBufferUnit === "mins", "Classes are now 45 minutes with 15 minutes after");
assert(calA().slotInterval === 30 && calA().preBuffer === 10 && calA().name === "Classes" && calA().appoinmentPerSlot === 6 && JSON.stringify(calA().openHours) === JSON.stringify(HOURS), "The start interval, buffer before, name, seats and opening hours are unchanged");
const puts = writes.filter((w) => /^PUT \/calendars\//.test(w));
assert(puts.length === 1 && !/openHours|slotInterval|preBuffer/.test(puts[0]), "One write, holding only the length and the buffer after (" + puts[0] + ")");
r = await go("/api/v1/team/ghl-care");
const ch = r.j.changes[0];
assert(r.s === 200 && ch && ch.steps === 1 && !ch.undone, "The change is listed in Settings, ready to undo");

// 3. Undo puts both back.
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.ok && calA().slotDuration === 30 && calA().slotBuffer === 0 && calA().slotInterval === 30 && JSON.stringify(calA().openHours) === JSON.stringify(HOURS), "Undo puts the length and buffer back and leaves the rest");
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.already, "Undo twice does nothing more");

// 4. A setting changed by hand between the card and the approval is never overwritten.
script = [[tu("propose_ghl_change", { summary: "Classes 60", changes: [{ op: "calendar_slots", calendar_id: "calA", slot_minutes: 60, interval_minutes: 60 }] })], [{ type: "text", text: "On a card." }]];
await go("/api/v1/operator/chat", { message: "classes an hour" });
const card2 = cards().find((c) => c.id !== card.id);
assert(card2 && card2.status === "pending" && /appointment length 30 min → 1 hour/.test(card2.params.note) && /slots start every 30 min → 1 hour/.test(card2.params.note) && !/runs past/.test(card2.params.note), "A second card shows 30 min -> 1 hour for both, with no overlap warning");
calA().slotDuration = 50;
const before4 = writes.length;
r = await go("/api/v1/team/actions/" + card2.id + "/approve", {});
assert(calA().slotDuration === 50 && calA().slotInterval === 30 && writes.length === before4, "The length changed by hand to 50 is left alone on approval (nothing written)");
assert(/then stopped: the Classes calendar's appointment length has changed since this card was made \(now 50 min\)/.test(r.t), "The owner is told the setting changed since the card was made (" + r.t.slice(0, 220) + ")");

// 5. Undo leaves a setting changed by hand since, and names it; a setting in hours goes back in hours.
script = [[tu("propose_ghl_change", { summary: "Consults 90 with 15 after", changes: [{ op: "calendar_slots", calendar_id: "calB", slot_minutes: 90, interval_minutes: 90, buffer_after_minutes: 15 }] })], [{ type: "text", text: "On a card." }]];
await go("/api/v1/operator/chat", { message: "consults 90 minutes, 15 after" });
const card3 = cards().find((c) => c.id !== card.id && c.id !== card2.id);
assert(card3 && /Consults: appointment length 1 hour → 90 min/.test(card3.params.note) && /Consults: free time after each booking none → 15 min/.test(card3.params.note), "A calendar kept in hours shows 1 hour -> 90 min");
r = await go("/api/v1/team/actions/" + card3.id + "/approve", {});
assert(calB().slotDuration === 90 && calB().slotDurationUnit === "mins" && calB().slotBuffer === 15, "Consults are now 90 minutes with 15 after");
calB().slotBuffer = 20;
r = await go("/api/v1/team/ghl-care");
r = await go("/api/v1/team/ghl-care/" + r.j.changes[0].id + "/undo", {});
assert(calB().slotDuration === 1 && calB().slotDurationUnit === "hours" && calB().slotInterval === 1 && calB().slotIntervalUnit === "hours", "Undo puts the length and interval back as 1 hour");
assert(calB().slotBuffer === 20 && r.j.skipped.some((s) => /Consults free time after each booking \(changed since\)/.test(s)), "The buffer changed by hand stays at 20 and undo names it");

// 6. Already right, not whole minutes, out of range, or a calendar it can't read: no card, and the AI is told why.
const nCards = cards().length;
script = [[tu("propose_ghl_change", { summary: "Same", changes: [{ op: "calendar_slots", calendar_id: "calB", slot_minutes: 60 }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "consults an hour" });
assert(/already like that/.test(lastToolResult()), "60 minutes on a calendar kept as 1 hour is already right");
script = [[tu("propose_ghl_change", { summary: "Bad", changes: [{ op: "calendar_slots", calendar_id: "calA", slot_minutes: 7.5 }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "7 and a half minutes" });
assert(/whole minutes from 5 to 480/.test(lastToolResult()), "A length that isn't whole minutes is refused");
script = [[tu("propose_ghl_change", { summary: "Bad", changes: [{ op: "calendar_slots", calendar_id: "calA", buffer_after_minutes: 600 }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "10 hours after" });
script = [[tu("propose_ghl_change", { summary: "Gone", changes: [{ op: "calendar_slots", calendar_id: "calGone", slot_minutes: 45 }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "the gone calendar" });
assert(/couldn't read that calendar/.test(lastToolResult()), "A calendar it can't read makes no card");
assert(cards().length === nCards, "No card for any of those");
console.log("ghl-care-calendar-slots-nice15d3-v459 OK");
