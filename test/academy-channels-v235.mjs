// v235 Test Academy: guided channel setup, first part (SHOULD 36a). Get set up now has an "Instant replies"
// webhook step (with this Command's own webhook address to paste into GoHighLevel) that only shows Done once
// GoHighLevel really hands a message over, and the email and Instagram/Facebook DM steps tick themselves once
// a real inbound email or DM has reached the client's GoHighLevel inbox (the manual tick stays as a fallback).
// An outbound-only email, a GoHighLevel outage or a wrong webhook address never shows Done. Data separation:
// each Command only reads its own GoHighLevel location, has its own webhook address, and Studio's fleet view
// never sees the address. All Supabase, GoHighLevel and Telegram calls are mocked; nothing real is called.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [] }, "sb-other.test": { team_settings: [] } };
const ACAD = { tok: "pit-academy-fake-0000000000000000", loc: "AcademyLoc000001" }, OTHER = { tok: "pit-other-fake-11111111111111111", loc: "OtherLoc00000002" };
// What each fake GoHighLevel location's inbox holds.
const INBOX = { [ACAD.loc]: [], [OTHER.loc]: [] };
let seq = 0, ghlDown = false; const ghlCalls = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|neq)\.(.*)$/); if (!m) return true; if (m[1] === "neq") return String(r[k] ?? "") !== m[2]; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.startsWith("https://services.leadconnectorhq.com/")) {
    const auth = String(init.headers?.Authorization || init.headers?.authorization || "");
    const qs = new URL(u).searchParams, loc = qs.get("locationId");
    ghlCalls.push({ u, auth, loc });
    if (ghlDown) return Response.json({ message: "Internal error" }, { status: 502 });
    const own = (auth === "Bearer " + ACAD.tok && loc === ACAD.loc) || (auth === "Bearer " + OTHER.tok && loc === OTHER.loc);
    if (/\/conversations\/search\?/.test(u)) {
      if (!own) return Response.json({ message: "Unauthorized" }, { status: 401 });
      let list = INBOX[loc] || [];
      if (qs.get("lastMessageType")) list = list.filter((c) => c.lastMessageType === qs.get("lastMessageType"));
      return Response.json({ conversations: list.slice(0, Number(qs.get("limit") || 20)), total: list.length });
    }
    if (/\/contacts\/\?/.test(u)) return own ? Response.json({ contacts: [] }) : Response.json({}, { status: 401 });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
import { setPlan } from "./lib/plan.mjs";
const w = (await import(W)).default;
const AO = "https://command-test-academy.studioflowandsystems.app", OO = "https://command-other-school.studioflowandsystems.app";
const base = { COMMAND_2FA: "off", SEAL_KEY: "s".repeat(64), SUPABASE_SECRET_KEY: "fake-sb-key", ANTHROPIC_API_KEY: "fake-anthropic" };
const envA = { ...base, STUDIO_TEST_KEY: "academy-key", TEAM_API_KEY: "academy-team-fake", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-academy.test", PUBLIC_ORIGIN: AO, GHL_TOKEN: ACAD.tok, GHL_LOCATION_ID: ACAD.loc };
const envO = { ...base, STUDIO_TEST_KEY: "other-key", TEAM_API_KEY: "other-team-fake", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-other.test", PUBLIC_ORIGIN: OO, GHL_TOKEN: OTHER.tok, GHL_LOCATION_ID: OTHER.loc };
const call = async (O, env, key, path, b) => { const r = await w.fetch(new Request(O + path, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const A = (p, b) => call(AO, envA, "academy-key", p, b), B = (p, b) => call(OO, envO, "other-key", p, b);
// The live check is kept for 10 minutes; "Check again" a little later is simulated by ageing it.
const age = (host) => { const r = DBS[host].team_settings.find((x) => x.key === "setup_guide"); if (r?.value) r.value.live_at = 0; };
const ago = (h) => Date.now() - h * 36e5;

await A("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tutor", industry: "courses_coaching", colours: { primary: "#7c3aed" } });
// v271 the phone step only counts on a plan with the phone receptionist (Core shows it locked): Test Academy is on Growth
await setPlan(w, envA, AO, "growth");
await B("/api/v1/team/instance", { business_name: "Other School", owner_name: "Olly Owner", colours: { primary: "#0f766e" } });

// 1. Only texts so far: webhook, email and DM steps are not done; the webhook step carries this Command's own address.
INBOX[ACAD.loc] = [{ id: "c1", contactId: "k1", type: "TYPE_PHONE", lastMessageType: "TYPE_SMS", lastMessageDirection: "inbound", lastMessageDate: ago(2) }];
let x = await A("/api/v1/team/setup-guide");
const by = (j, id) => j.steps.find((s) => s.id === id);
assert(x.j.ok && x.j.total === 15 && by(x.j, "ghl").done, "Get set up has 15 steps and GoHighLevel is connected");
assert(!by(x.j, "inbox").done && !by(x.j, "email").done && !by(x.j, "instagram").done, "With only texts in GoHighLevel, the webhook, email and DM steps are not Done");
const hookA = by(x.j, "inbox").hook || "";
assert(hookA.startsWith(AO + "/api/v1/inbox/ghl/") && /Customer Replied/.test(by(x.j, "inbox").how), "The webhook step shows this Command's own address and how to add the Customer Replied workflow");
assert(by(x.j, "instagram").logos.join() === "instagram,facebook" && by(x.j, "instagram").manual, "The Instagram and Facebook step has their logos and a manual fallback tick");
assert(ghlCalls.filter((c) => /conversations\/search/.test(c.u)).every((c) => c.loc === ACAD.loc && c.auth === "Bearer " + ACAD.tok), "The live check only reads Test Academy's own GoHighLevel location");

// 2. An outbound-only email (a GoHighLevel campaign) isn't proof the inbox is linked.
INBOX[ACAD.loc].unshift({ id: "c2", contactId: "k2", type: "TYPE_EMAIL", lastMessageType: "TYPE_EMAIL", lastMessageDirection: "outbound", lastMessageDate: ago(1) });
age("sb-academy.test"); x = await A("/api/v1/team/setup-guide");
assert(!by(x.j, "email").done, "An email Test Academy only sent out doesn't tick the email step");

// 3. A real inbound email and an Instagram DM arrive: both steps tick themselves, with what was seen.
INBOX[ACAD.loc].unshift({ id: "c3", contactId: "k3", type: "TYPE_EMAIL", lastMessageType: "TYPE_EMAIL", lastMessageDirection: "inbound", lastMessageDate: ago(1) },
  { id: "c4", contactId: "k4", type: "TYPE_INSTAGRAM", lastMessageType: "TYPE_INSTAGRAM", lastMessageDirection: "inbound", lastMessageDate: new Date(ago(3)).toISOString() });
age("sb-academy.test"); x = await A("/api/v1/team/setup-guide");
assert(by(x.j, "email").done && by(x.j, "email").checked === "live" && /Emails are reaching your inbox/.test(by(x.j, "email").detail), "An inbound email ticks the email step by itself (checked live)");
assert(by(x.j, "instagram").done && /DMs are reaching your inbox/.test(by(x.j, "instagram").detail), "An Instagram DM ticks the Instagram and Facebook step by itself");
assert(!by(x.j, "inbox").done, "The webhook step still waits for GoHighLevel to call the webhook");

// 4. The webhook: a wrong address does nothing; the real one ticks the step.
let r = await w.fetch(new Request(AO + "/api/v1/inbox/ghl/notthekey0000000000000000000", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contact_id: "k1" }) }), envA, ctx);
assert(r.status === 404, "A wrong webhook address is refused");
x = await A("/api/v1/team/setup-guide?fresh=0");
assert(!by(x.j, "inbox").done, "...and doesn't tick the webhook step");
r = await w.fetch(new Request(hookA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contact_id: "k1", first_name: "Pat", message: { type: 2, body: "Hi, is the Thursday class full?" } }) }), envA, ctx);
assert(r.status === 200, "GoHighLevel's first call to the webhook is accepted");
await Promise.allSettled(waits.splice(0));
x = await A("/api/v1/team/setup-guide?fresh=0");
assert(by(x.j, "inbox").done && /handed a message over/.test(by(x.j, "inbox").detail), "The webhook step shows Done once GoHighLevel really hands a message over");

// 5. Data separation: Other School has its own webhook address, its own inbox reads, nothing from Test Academy.
ghlCalls.length = 0;
x = await B("/api/v1/team/setup-guide");
const hookB = by(x.j, "inbox").hook || "";
assert(hookB.startsWith(OO + "/api/v1/inbox/ghl/") && hookB.split("/").pop() !== hookA.split("/").pop(), "Other School gets its own webhook address, never Test Academy's");
assert(!by(x.j, "inbox").done && !by(x.j, "email").done && !by(x.j, "instagram").done, "Test Academy's webhook calls, emails and DMs never tick Other School's steps");
assert(ghlCalls.length && ghlCalls.every((c) => c.loc !== ACAD.loc && !c.auth.includes(ACAD.tok)), "Other School's check never reads Test Academy's GoHighLevel");
r = await w.fetch(new Request(OO + "/api/v1/inbox/ghl/" + hookA.split("/").pop(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contact_id: "k1" }) }), envO, ctx);
assert(r.status === 404, "Test Academy's webhook address doesn't work on Other School's Command");
r = await w.fetch(new Request(AO + "/api/v1/fleet/status", { headers: { Authorization: "Bearer " + envA.FLEET_TOKEN } }), envA, ctx);
const fleet = await r.json();
assert(fleet.setup && fleet.setup.total === 15 && !JSON.stringify(fleet).includes(hookA.split("/").pop()), "Studio's console sees Test Academy's progress, never its webhook address");

// 6. GoHighLevel down: nothing shows Done that wasn't seen, and nothing breaks.
DBS["sb-other.test"].team_settings = DBS["sb-other.test"].team_settings.filter((s) => s.key !== "setup_guide");
ghlDown = true;
x = await B("/api/v1/team/setup-guide");
assert(x.s === 200 && x.j.ok && !by(x.j, "ghl").done && !by(x.j, "email").done && !by(x.j, "instagram").done, "With GoHighLevel down, the guide still opens and shows nothing as Done that wasn't seen");
ghlDown = false;

// 7. The manual tick still works when the owner knows it's linked before any message arrives.
x = await B("/api/v1/team/setup-guide/tick", { id: "instagram" });
assert(by(x.j, "instagram").done && by(x.j, "instagram").checked === "ticked", "The owner can tick Instagram once it's connected (shown as ticked, not checked live)");
x = await B("/api/v1/team/setup-guide/tick", { id: "inbox" });
assert(x.s === 400, "The webhook step can't just be ticked: it's only Done when it really works");
console.log("\nacademy-channels-v235 passed");
