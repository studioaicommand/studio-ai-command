// v236 Test Academy: guided channel setup, phone receptionist (SHOULD 36b, supersedes SHOULD 12). Get set up's phone
// step is a guided list of the GoHighLevel Voice AI steps (with this Command's own webhook address for the post-call
// workflow and a link to the Phone script builder), and it shows Done by itself once the receptionist's first real
// call has reached this Command: through the post-call webhook (event = call) or the hourly call-log read. A trial
// call from GoHighLevel's test button, a key without the Voice AI scope or GoHighLevel being down never shows Done;
// the manual "It's working" tick stays as a fallback. Data separation: each Command reads only its own GoHighLevel
// location's call logs and its own records. All Supabase, GoHighLevel and Telegram calls are mocked.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [] }, "sb-other.test": { team_settings: [] } };
const ACAD = { tok: "pit-academy-fake-0000000000000000", loc: "AcademyLoc000001" }, OTHER = { tok: "pit-other-fake-11111111111111111", loc: "OtherLoc00000002" };
// What each fake GoHighLevel location's Voice AI call log holds, and whether its key has the Voice AI scope.
const LOGS = { [ACAD.loc]: [], [OTHER.loc]: [] }; const NOSCOPE = new Set();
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
await setPlan(w, envA, AO, "growth"); await setPlan(w, envO, OO, "growth");

// 1. Before any call: the phone step is a guided list with this Command's own webhook address, and isn't Done.
let x = await A("/api/v1/team/setup-guide");
const ph = by(x.j, "phone");
assert(x.j.ok && x.j.total === 15 && ph && !ph.done, "Get set up still has 15 steps and the phone step isn't Done before any call");
assert(Array.isArray(ph.list) && ph.list.length >= 6 && ph.list.some((t) => /Voice AI/.test(t)) && ph.list.some((t) => /event = call/.test(t)) && /Phone script builder/.test(ph.how), "The phone step is a guided list of the GoHighLevel Voice AI steps, pointing to the Phone script builder");
assert(ph.go === "calls" && ph.manual && (ph.hook || "").startsWith(AO + "/api/v1/inbox/ghl/") && ph.hook === by(x.j, "inbox").hook, "It opens Phone calls, keeps the manual tick, and shows this Command's own webhook address for the post-call workflow");
assert(!JSON.stringify(ph).includes("We switch this on"), "The old 'we switch this on with you' text is gone");

// 2. A key without the Voice AI scope: the call-log read is refused and the step stays not Done.
NOSCOPE.add(ACAD.loc); LOGS[ACAD.loc] = [log("trial0")];
let r = await hookPost(AO, envA, ph.hook, { event: "call" });
assert(r.status === 200, "GoHighLevel's post-call webhook is accepted");
x = await A("/api/v1/team/setup-guide?fresh=0");
assert(!by(x.j, "phone").done, "Without the Voice AI scope, no call is read and the phone step isn't Done");
NOSCOPE.delete(ACAD.loc);

// 3. GoHighLevel's test button (a trial call) doesn't count.
LOGS[ACAD.loc] = [log("trial1", { trialCall: true })];
await hookPost(AO, envA, ph.hook, { event: "call" });
x = await A("/api/v1/team/setup-guide?fresh=0");
assert(!by(x.j, "phone").done, "A trial call from GoHighLevel's test button doesn't tick the phone step");

// 4. A real call reaches the Command through the post-call webhook: the step ticks itself, checked live.
LOGS[ACAD.loc] = [log("real1"), log("trial1", { trialCall: true })];
await hookPost(AO, envA, ph.hook, { event: "call" });
x = await A("/api/v1/team/setup-guide?fresh=0");
assert(by(x.j, "phone").done && by(x.j, "phone").checked === "live" && /calls are reaching your Command/.test(by(x.j, "phone").detail), "The first real call ticks the phone step by itself (checked live)");
assert((DBS["sb-academy.test"].studio_command_records || []).filter((c) => /^voiceai:/.test(c.external_key)).length === 1, "Only the real call was saved, once");
assert(ghlCalls.filter((c) => /voice-ai/.test(c.u)).every((c) => c.loc === ACAD.loc && c.auth === "Bearer " + ACAD.tok), "Test Academy only ever reads its own GoHighLevel call logs");

// 5. Data separation: Test Academy's call never ticks Other School's phone step; Other's reads stay its own.
ghlCalls.length = 0;
x = await B("/api/v1/team/setup-guide");
assert(!by(x.j, "phone").done && !by(x.j, "phone").detail, "Test Academy's call never ticks Other School's phone step");
await hookPost(OO, envO, by(x.j, "phone").hook, { event: "call" });
x = await B("/api/v1/team/setup-guide?fresh=0");
assert(!by(x.j, "phone").done && ghlCalls.filter((c) => /voice-ai/.test(c.u)).every((c) => c.loc === OTHER.loc && !c.auth.includes(ACAD.tok)), "Other School's webhook reads only its own (empty) call log");
r = await hookPost(OO, envO, OO + "/api/v1/inbox/ghl/" + ph.hook.split("/").pop(), { event: "call" });
assert(r.status === 404, "Test Academy's webhook address doesn't work on Other School's Command");

// 6. The hourly read also ticks it (no webhook), and GoHighLevel down shows nothing as Done.
ghlDown = true; LOGS[OTHER.loc] = [log("other1")];
x = await B("/api/v1/team/setup-guide");
assert(x.s === 200 && !by(x.j, "phone").done, "With GoHighLevel down, the guide opens and the phone step isn't Done");
ghlDown = false;
r = await call(OO, envO, "other-key", "/api/v1/team/phone/sync", {});
x = await B("/api/v1/team/setup-guide?fresh=0");
assert(by(x.j, "phone").done && by(x.j, "phone").checked === "live", "A call read by the hourly check (no webhook) ticks Other School's phone step too");

// 7. The fallback tick still works, and Studio's console sees progress, never the address.
DBS["sb-other.test"].studio_command_records = [];
DBS["sb-other.test"].team_settings = DBS["sb-other.test"].team_settings.filter((s) => s.key !== "setup_guide");
x = await B("/api/v1/team/setup-guide/tick", { id: "phone" });
assert(by(x.j, "phone").done && by(x.j, "phone").checked === "ticked", "The owner can still tick the phone step (shown as ticked, not checked live)");
r = await w.fetch(new Request(AO + "/api/v1/fleet/status", { headers: { Authorization: "Bearer " + envA.FLEET_TOKEN } }), envA, ctx);
const fleet = await r.json();
assert(fleet.setup && fleet.setup.total === 15 && !JSON.stringify(fleet).includes(ph.hook.split("/").pop()), "Studio's console sees Test Academy's progress, never its webhook address");
console.log("\nacademy-phone-setup-v236 passed");
