// v274 Test Academy: a client's Command never shows or saves Studio Flow's own sales prices and payment links
// (the "Receptionist plans & payment links" box on Settings), and its Live mode wording talks about the client's own
// work, not Studio's clinic outreach. Studio's own Command keeps both. Found by Ty on Test Academy, 12 Dec.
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
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
NOW = T0;
await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });
let r = await go(client, envC, "academy-key", "/api/v1/team/settings", { offer: { payment_link_voice: "https://buy.stripe.com/test_hijack", pilot_price_voice: 1 } });
assert(r.s === 403, "A client's Command refuses to save Studio's receptionist prices and payment links (" + r.s + ")");
assert(!JSON.stringify(C.team_settings).includes("test_hijack"), "...and nothing was saved");
r = await go(studio, envS, "studio-key", "/api/v1/team/settings", { offer: { pilot_price_voice: 2197, monthly_voice: 697 } });
assert(r.s === 200, "Studio's own Command still saves them (" + r.s + ")");
assert(src.includes("(INST && INST.custom ? '' : '<div class=\"rule\" style=\"flex-wrap:wrap;align-items:flex-start\"><div class=\"grow\" style=\"flex:1 1 260px\"><b>Receptionist plans &amp; payment links</b>"), "The Settings box with Studio's prices is left out on a client's Command");
assert(/INST && INST\.custom \? 'Command approves routine internal work on your behalf/.test(src), "Live mode on a client's Command talks about their own work, not clinic enrolments");
console.error = ce;
console.log("academy-studio-prices-hidden-v274 OK");
