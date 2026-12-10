// v242 (36c) Test Academy: Get set up's "Google Calendar and Google reviews" step shows live evidence from the
// client's own GoHighLevel (active booking calendars and real bookings, cancelled ones not counted), never ticks itself
// (GoHighLevel's API can't see Google sync or reviews), keeps the owner's tick, and reads only its own location.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [] }, "sb-other.test": { team_settings: [] } };
const ACAD = { tok: "pit-academy-fake-0000000000000000", loc: "AcademyLoc000001" }, OTHER = { tok: "pit-other-fake-11111111111111111", loc: "OtherLoc00000002" };
// What each fake GoHighLevel location's Voice AI call log holds, and whether its key has the Voice AI scope.
const LOGS = { [ACAD.loc]: [], [OTHER.loc]: [] }; const NOSCOPE = new Set();
const CALS = { [ACAD.loc]: [{ id: "acadIntro01", name: "Intro class", isActive: true }, { id: "acadRetreat2", name: "Retreat call", isActive: true }, { id: "acadOld", name: "Old", isActive: false }], [OTHER.loc]: [] };
const EVS = { [ACAD.loc]: [{ id: "e1", calendarId: "acadIntro01", appointmentStatus: "confirmed" }, { id: "e2", calendarId: "acadRetreat2", appointmentStatus: "showed" }, { id: "e3", calendarId: "acadIntro01", appointmentStatus: "cancelled" }, { id: "e4", calendarId: "acadOld", appointmentStatus: "confirmed" }], [OTHER.loc]: [] };
let seq = 0, ghlDown = false; const ghlCalls = [], tg = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|neq|like|lt)\.(.*)$/); if (!m) return true; const x = String(r[k] ?? "");
  if (m[1] === "neq") return x !== m[2]; if (m[1] === "like") return x.startsWith(m[2].replace(/\*$/, "")); if (m[1] === "lt") return x < m[2]; return m[1] === "eq" ? x === m[2] : x >= m[2]; });
const sortBy = (rows, qs) => { const o = new URLSearchParams(qs).get("order"); if (!o) return rows; const [k, d] = o.split("."); return rows.slice().sort((a, b) => (String(a[k] ?? "") < String(b[k] ?? "") ? -1 : 1) * (d === "desc" ? -1 : 1)); };
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") { const lim = Number(new URLSearchParams(qq).get("limit") || 1e9); return Response.json(sortBy(t.filter((r) => match(r, qq)), qq).slice(0, lim)); }
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { const keyed = path === "team_settings" ? "key" : r.id && path === "studio_command_records" ? "id" : null; const i = keyed ? t.findIndex((x) => x[keyed] === r[keyed]) : -1; if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.startsWith("https://services.leadconnectorhq.com/")) {
    const auth = String(init.headers?.Authorization || init.headers?.authorization || "");
    const qs = new URL(u).searchParams, loc = qs.get("locationId");
    ghlCalls.push({ u, auth, loc });
    if (ghlDown) return Response.json({ message: "Internal error" }, { status: 502 });
    const own = (auth === "Bearer " + ACAD.tok && loc === ACAD.loc) || (auth === "Bearer " + OTHER.tok && loc === OTHER.loc);
    if (/\/calendars\/\?/.test(u)) return own ? Response.json({ calendars: CALS[loc] || [] }) : Response.json({}, { status: 401 });
    if (/\/calendars\/events\?/.test(u)) { if (!own) return Response.json({}, { status: 401 }); return Response.json({ events: (EVS[loc] || []).filter((e) => e.calendarId === qs.get("calendarId")) }); }
    if (/\/voice-ai\/dashboard\/call-logs/.test(u)) {
      if (!own) return Response.json({ message: "Unauthorized" }, { status: 401 });
      if (NOSCOPE.has(loc)) return Response.json({ message: "The token is not authorized for this scope." }, { status: 401 });
      return Response.json({ callLogs: LOGS[loc] || [] });
    }
    if (/\/conversations\/search\?/.test(u)) return own ? Response.json({ conversations: [] }) : Response.json({}, { status: 401 });
    if (/\/contacts\/\?/.test(u)) return own ? Response.json({ contacts: [] }) : Response.json({}, { status: 401 });
    if (/\/contacts\/[^/?]+$/.test(u) && m === "GET") return Response.json({ contact: { id: u.split("/").pop(), firstName: "Pat", lastName: "Caller", phone: "+61400000000" } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ u, body }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const AO = "https://command-test-academy.studioflowandsystems.app", OO = "https://command-other-school.studioflowandsystems.app";
const base = { COMMAND_2FA: "off", SEAL_KEY: "s".repeat(64), SUPABASE_SECRET_KEY: "fake-sb-key", ANTHROPIC_API_KEY: "fake-anthropic", PHONE_NO_RETRY: "1" };
const envA = { ...base, STUDIO_TEST_KEY: "academy-key", TEAM_API_KEY: "academy-team-fake", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-academy.test", PUBLIC_ORIGIN: AO, GHL_TOKEN: ACAD.tok, GHL_LOCATION_ID: ACAD.loc };
const envO = { ...base, STUDIO_TEST_KEY: "other-key", TEAM_API_KEY: "other-team-fake", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-other.test", PUBLIC_ORIGIN: OO, GHL_TOKEN: OTHER.tok, GHL_LOCATION_ID: OTHER.loc };
const call = async (O, env, key, path, b) => { const r = await w.fetch(new Request(O + path, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const A = (p, b) => call(AO, envA, "academy-key", p, b), B = (p, b) => call(OO, envO, "other-key", p, b);
const by = (j, id) => j.steps.find((s) => s.id === id);
const hookPost = async (O, env, url, b) => { const r = await w.fetch(new Request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), env, ctx); await Promise.allSettled(waits.splice(0)); return r; };
const log = (id, extra = {}) => ({ id, contactId: "k-" + id, fromNumber: "+61400000000", createdAt: new Date(Date.now() - 36e5).toISOString(), duration: 95, summary: "Asked about the beginners' meditation course and booked Thursday.", executedCallActions: [{ actionType: "APPOINTMENT_BOOKING" }], ...extra });

await A("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tutor", industry: "courses_coaching", colours: { primary: "#7c3aed" } });
await B("/api/v1/team/instance", { business_name: "Other School", owner_name: "Olly Owner", colours: { primary: "#0f766e" } });

let x = await A("/api/v1/team/setup-guide");
let g = by(x.j, "google");
assert(x.s === 200 && g && /2 booking calendars with 2 bookings/.test(g.detail || ""), "Test Academy's Google step shows its 2 active calendars and 2 real bookings (cancelled and inactive ones not counted): " + (g && g.detail));
assert(!g.done && g.checked === null, "...but never ticks itself: Google sync and reviews can't be seen from GoHighLevel's API");
assert(/tick this once both are linked/.test(g.detail), "It tells the owner what's left to do");
x = await A("/api/v1/team/setup-guide/tick", { id: "google" });
g = by(x.j, "google");
assert(g.done && g.checked === "ticked" && /2 bookings/.test(g.detail || ""), "Once ticked it's Done (shown as ticked), and the calendar evidence stays beside it");
const other = ghlCalls.filter((c) => /\/calendars\//.test(c.u));
assert(other.length > 0 && other.every((c) => c.loc === ACAD.loc && c.auth === "Bearer " + ACAD.tok), "Test Academy reads only its own calendars with its own key");
ghlCalls.length = 0;
x = await B("/api/v1/team/setup-guide");
assert(!by(x.j, "google").detail && !by(x.j, "google").done, "Other School has no calendars: no evidence shown and nothing ticked");
assert(ghlCalls.filter((c) => /\/calendars\//.test(c.u)).every((c) => c.loc === OTHER.loc && !c.auth.includes(ACAD.tok)), "Other School never reads Test Academy's calendars");
DBS["sb-other.test"].team_settings = DBS["sb-other.test"].team_settings.filter((s) => s.key !== "setup_guide");
CALS[OTHER.loc] = [{ id: "otherCal", name: "Consult", isActive: true }]; ghlDown = true;
x = await B("/api/v1/team/setup-guide");
assert(x.s === 200 && !by(x.j, "google").detail && !by(x.j, "google").done, "With GoHighLevel down the guide still opens and shows no made-up calendar evidence");
ghlDown = false;
console.log("\nacademy-google-step-v242 passed");
