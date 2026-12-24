// v475 (SHOULD 101) The owner can switch off offers for a freed spot and "due for your next visit" nudges. Before this,
// the only way to stop either was to reject every card.
// Test Academy (a real client build, worker-client.mjs, Growth plan, Sydney time), everything mocked in memory.
// - Settings › Autopilot › Message replies has "Fill freed spots" and "Next-visit nudges", both on by default, client
//   Commands only. POST /settings { inbox: { spots, due } } saves "on" or "off" and keeps every other setting.
// - Off: that scan makes no cards, asks nobody and doesn't read the calendar, by hand and on the hourly run; the other
//   one still works. Back on: it makes them as before.
// - A customer who was already offered a spot and says yes still gets the booking card, for the owner to decide.
// - If the switch can't be read, no cards are made (never "on" by mistake) and it's tried again next hour.
// Fails on v474: neither switch is saved and both scans make cards anyway.
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CALS = [{ id: "cal-class", name: "Reformer class", isActive: true }];
const SPOT = T0 + 26 * H;
const hist = (cid, k) => Array.from({ length: k }, (_, i) => ({ id: "h-" + cid + "-" + i, calendarId: "cal-class", contactId: cid, appointmentStatus: "showed", startTime: iso(T0 - (10 + i * 20) * D) }));
const EVENTS = [
  { id: "ev-open", calendarId: "cal-class", contactId: "ct1", appointmentStatus: "cancelled", startTime: iso(SPOT), endTime: iso(SPOT + 50 * 6e4) },
  // three people last here 5 to 7 weeks ago: due back on the 4-week class pack
  ...[["ct31", 7], ["ct32", 6], ["ct33", 5]].map(([cid, w]) => ({ id: "d-" + cid, calendarId: "cal-class", contactId: cid, appointmentStatus: "showed", startTime: iso(T0 - w * 7 * D) })),
  ...hist("ct16", 4), ...hist("ct17", 3), ...hist("ct18", 3), ...hist("ct19", 2), ...hist("ct20", 2)
];
const FREE = { "cal-class": [iso(SPOT)] };
const C = (id, first, extra = {}) => ({ id, firstName: first, phone: "+614000000" + id.slice(2).padStart(2, "0"), tags: [], ...extra });
const CONTACTS = { ct1: C("ct1", "Mia"), ct31: C("ct31", "Pia"), ct32: C("ct32", "Quinn"), ct33: C("ct33", "Rae"), ct10: C("ct10", "Wren", { lastName: "Ali", tags: ["Waitlist"] }), ct16: C("ct16", "Eli"), ct17: C("ct17", "Fay"), ct18: C("ct18", "Gus"), ct19: C("ct19", "Hal"), ct20: C("ct20", "Ivy"), ct12: C("ct12", "Ava", { lastName: "Hart" }) };
DB.team_actions.push({ id: "r1", type: "ghl_reply", status: "done", created_at: iso(T0 - 3 * D), params: { contact_id: "ct12", contact_name: "Ava Hart", inbound: "Anything earlier this week? Happy to take a cancellation." } });
const LAST = {};
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const tg = [], sent = [], booked = []; let ghlReads = 0, NO_SETTINGS = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && NO_SETTINGS && path === "team_settings" && /key=eq\.inbox(&|$)|key=not\.like|^select=key,value$/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/calendars/events") { ghlReads++; const cal = url.searchParams.get("calendarId"), a = +url.searchParams.get("startTime"), b = +url.searchParams.get("endTime"); return Response.json({ events: EVENTS.filter((e) => e.calendarId === cal && Date.parse(e.startTime) >= a && Date.parse(e.startTime) < b) }); }
    if (url.pathname === "/calendars/events/appointments" && m === "POST") { booked.push(body); EVENTS.push({ id: "ap" + booked.length, calendarId: body.calendarId, contactId: body.contactId, appointmentStatus: "confirmed", startTime: body.startTime, endTime: body.endTime }); FREE[body.calendarId] = []; return Response.json({ id: "ap" + booked.length }); }
    const fs = url.pathname.match(/^\/calendars\/([^/]+)\/free-slots$/); if (fs) { const sl = FREE[fs[1]]; if (!sl) return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json({ _dates_: { slots: sl }, traceId: "x" }); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: CALS });
    if (url.pathname === "/contacts/search" && m === "POST") { const tag = String(((body && body.filters) || [])[0]?.value || "").toLowerCase(); return Response.json({ contacts: Object.values(CONTACTS).filter((c) => c.tags.some((t) => t.toLowerCase().includes(tag))) }); }
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Great, you're all booked in!", handoff: false, intent: "client" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?switches101")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + env.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (cid) => { waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: LAST[cid].body }) }), env, ctx); await drain(); };
const reply = async (cid, text) => { say(cid, text); await hook(cid); };

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
r = await call("/client-offers", { items: [{ name: "Reformer class pack", price: "$250" }] });
assert(r.s === 200 && r.j && r.j.ok, "the class pack is saved (its suggested gap is 4 weeks)");
const inboxRow = () => (DB.team_settings.find((x) => x.key === "inbox") || {}).value || {};
const spots = () => DB.team_actions.filter((a) => a.params && a.params.kind === "spot");
const dues = () => DB.team_actions.filter((a) => a.params && a.params.kind === "due");
const books = () => DB.team_actions.filter((a) => a.type === "ghl_appointment_book" && a.params && a.params.source === "spot_fill");
const off = (x) => /switched off/i.test(String((x.j || {}).skipped || ""));

// 1. Both off: saved, nothing else changed, no cards
DB.team_settings.find((x) => x.key === "inbox").value.review_link = "https://g.page/r/testacademy";
r = await call("/settings", { inbox: { spots: "off", due: "off" } });
assert(r.s === 200 && inboxRow().spots === "off" && inboxRow().due === "off", "switching both off is saved (" + JSON.stringify(inboxRow()) + ")");
assert(inboxRow().sms_live === true && inboxRow().sms === "approve" && inboxRow().rebook === "on" && inboxRow().review_link === "https://g.page/r/testacademy", "...and every other message-reply setting is kept");
let reads = ghlReads, tg0 = tg.length;
r = await call("/spot/scan", {});
assert(off(r) && !spots().length, "off, a freed spot makes no cards (" + JSON.stringify(r.j) + ")");
r = await call("/due/scan", {});
assert(off(r) && !dues().length, "off, nobody due back gets a card (" + JSON.stringify(r.j) + ")");
assert(ghlReads === reads && tg.length === tg0 && !sent.length, "...the calendar isn't read, the owner isn't asked and nothing is sent");
r = await call("/settings", { inbox: { spots: "banana", due: true } });
assert(inboxRow().spots === "off" && inboxRow().due === "off", "a value that isn't on or off changes nothing");
r = await call("/settings", { inbox: { rebook: "off" } });
assert(inboxRow().spots === "off" && inboxRow().due === "off" && inboxRow().rebook === "off", "saving another setting keeps both off");

// 2. Each switch is its own
r = await call("/settings", { inbox: { due: "on" } });
r = await call("/due/scan", {});
assert(r.j && r.j.ok && ["ct31", "ct32", "ct33"].every((c) => dues().some((a) => a.params.contact_id === c && a.status === "pending")), "nudges back on: Pia, Quinn and Rae each get a card, waiting for approval (" + JSON.stringify(r.j) + ")");
r = await call("/spot/scan", {});
assert(off(r) && !spots().length, "...while freed spots stay off");
r = await call("/settings", { inbox: { spots: "on", due: "off" } });
r = await call("/spot/scan", {});
assert(r.j && r.j.ok && spots().length === 5 && spots().every((a) => a.status === "pending"), "freed spots back on: the spot is offered to five people, as before (" + JSON.stringify(r.j) + ")");

// 3. Switched off after an offer went: a yes still reaches the owner as a booking card
const wren = spots().find((a) => a.params.contact_id === "ct10");
await call("/actions/" + wren.id + "/approve", {});
assert(sent.length === 1 && sent[0].contactId === "ct10", "Wren's offer goes when the owner approves it");
await call("/settings", { inbox: { spots: "off" } });
await reply("ct10", "Yes please!");
assert(books().length === 1 && books()[0].params.contact_id === "ct10" && books()[0].status === "pending" && !booked.length, "with the switch now off, Wren's yes still makes her booking card, and nothing is booked until approved");

// 4. The switch can't be read: no cards, and it says so
const wipe = () => { DB.team_actions = DB.team_actions.filter((a) => !(a.params && (a.params.source === "spot_fill" || a.params.kind === "due"))); DB.team_settings = DB.team_settings.filter((x) => x.key !== "spot_fill" && x.key !== "due_visits"); };
wipe(); NO_SETTINGS = true;
r = await call("/spot/scan", {});
assert(r.j && /couldn't read your settings/.test(String(r.j.error || "")) && !spots().length, "a database that can't say whether spots are off makes no cards (" + JSON.stringify(r.j) + ")");
r = await call("/due/scan", {});
assert(r.j && /couldn't read your settings/.test(String(r.j.error || "")) && !dues().length, "...nor nudges (" + JSON.stringify(r.j) + ")");
NO_SETTINGS = false;

// 5. On when the owner has never chosen
DB.team_settings.find((x) => x.key === "inbox").value = { sms_live: true, sms: "approve" };
await call("/spot/scan", {}); await call("/due/scan", {});
assert(spots().length === 5 && dues().length === 3, "both are on when the owner hasn't chosen (" + spots().length + ", " + dues().length + ")");

// 6. The hourly run, Monday 10am in Sydney: off makes nothing, on makes the week's nudges
const cl = fs.readFileSync(WC, "utf8");
const grabFn = (name) => { const a = cl.indexOf("async function " + name + "("); return a < 0 ? "" : cl.slice(a, cl.indexOf("\n}", a) + 2); };
for (const [name, key, now] of [["spotScan", "spots", { hour: 10, dow: 1, date: "2026-12-28" }], ["dueScan", "due", { hour: 10, dow: 1, date: "2026-12-28" }]]) {
  const run = async (v) => { let listed = 0; const list = async () => { listed++; return { skipped: "reached the list" }; };
    const f = new Function("instGet", "enabled", "spotPlanOk", "duePlanOk", "localNow", "select", "inboxSettings", "spotOpenings", "dueList", "dueState", grabFn("inboxSwitchOff") + grabFn(name) + "; return " + name + ";")(async () => ({ custom: true }), () => true, async () => true, async () => true, async () => now, async () => [{ value: { [key]: v } }], (s) => ({ spots: "on", due: "on", ...s.inbox }), list, list, async () => ({ people: {} }));
    const out = await f({}); return { listed, out }; };
  const a = await run("off"), b = await run("on");
  assert(a.listed === 0 && /switched off/.test(a.out.skipped || "") && b.listed === 1, "the hourly " + name + " stops before looking when off, and looks when on");
}

// 7. The two ticks in the client's app, saved with the rest; not on Studio's own
const js = await (await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/app/app.js"), env, ctx)).text();
for (const [id, key, label] of [["ib_spots", "spots", "Fill freed spots"], ["ib_due", "due", "Next-visit nudges"]]) {
  assert(js.includes('id="' + id + '"') && js.includes(label) && js.includes('ib.' + key + ' = $("#' + id + '", el).checked ? "on" : "off"'), "a client's Message replies has the " + label + " tick, saved with the rest");
  const at = js.indexOf("data-v475-" + key); assert(js.slice(at - 140, at).includes("(INST && INST.custom) ?"), "...only on a client's Command");
}
console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
