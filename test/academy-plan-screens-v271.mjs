// v271 Test Academy (NICE 14): plans in the app. On a client copy, a screen the plan doesn't include (Today › Phone
// calls, Money › Where clients come from and All locations, Settings › What's changed, Get set up's phone step,
// the Team Leader review) shows one calm "part of Growth, ask Studio Flow" card instead of an error or a blank.
// Get set up shows the phone step locked on Core and doesn't count it, so a Core client can still finish set-up.
// Studio's own Command never sees a lock. Everything is mocked; the screens are the real shipped app code.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [] }, "sb-studio.test": { team_settings: [] } };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?ps-c")).default, studio = (await import(W + "?ps-s")).default;
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "d".repeat(64), SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.join(" "));
import { setPlan } from "./lib/plan.mjs";
const guide = async (w = client, env = envC, key = "academy-key") => (await go(w, env, key, "/api/v1/team/setup-guide?fresh=0")).j;

let r = await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", booking_link: "https://academy.test/book", modules: {} });
assert(r.s === 200, "Test Academy is set up (no plan set: Core)");

// 1. The plan the app reads says what each locked feature needs, in plain words.
const plan = (await go(client, envC, "academy-key", "/api/v1/team/instance")).j.plan;
assert(plan.plan === "core" && plan.features.phone === false, "Test Academy is on Core with the phone receptionist off");
assert(plan.needs && plan.needs.phone.label === "Phone receptionist" && plan.needs.phone.plan === "Growth" && plan.needs.locations.plan === "Multi-location" && plan.needs.team_leader.plan === "Growth", "The plan says which plan each feature is part of (phone: Growth, All locations: Multi-location)");

// 2. Get set up on Core: the phone step is shown locked, says which plan, gives no setup steps, and doesn't count.
let g = await guide();
let ph = g.steps.find((x) => x.id === "phone");
assert(ph && ph.locked === true && ph.done === false && ph.plan_label === "Growth" && /part of the Growth plan/.test(ph.lock_text), "Core: Get set up shows the phone step locked as part of Growth");
assert(!ph.how && !ph.list && !ph.hook, "...with no Voice AI setup steps or webhook address to follow");
assert(g.total === g.steps.length - 1 && g.next !== ph.title, "...and it isn't counted: " + g.total + " steps to do, next is not the phone (" + g.next + ")");
const fi = (await go(client, envC, "academy-key", "/api/v1/team/fleet-info")).j;
assert(fi.setup && fi.setup.total === g.total && !fi.setup.stuck.includes("phone") && fi.setup.channels.phone === false, "Studio's console doesn't list the phone as a stuck set-up step for a Core client (it shows phone: no)");

// 3. Add-on and Growth unlock it; it counts again.
await setPlan(client, envC, "https://academy.test", "core", ["phone"]);
g = await guide(); ph = g.steps.find((x) => x.id === "phone");
assert(!ph.locked && ph.how && g.total === g.steps.length, "Core + phone add-on: the phone step is a normal step again and counts");
await setPlan(client, envC, "https://academy.test", "growth");
g = await guide(); ph = g.steps.find((x) => x.id === "phone");
assert(!ph.locked && g.total === g.steps.length, "Growth: the phone step is a normal step");
await setPlan(client, envC, "https://academy.test", "core");

// 4. Studio's own Command: nothing is ever locked, and the Academy's plan never reaches it (separate databases).
const sg = await guide(studio, envS, "studio-key");
assert(sg.steps.every((x) => !x.locked) && sg.total === sg.steps.length, "Studio's own Command: no locked steps");
assert(!JSON.stringify(DBS["sb-studio.test"]).includes("plan_tier"), "The Academy's plan is stored only in the Academy's own database");

// 5. The screens: the real shipped app code, extracted from /app/app.js.
const js = await (await client.fetch(new Request("https://academy.test/app/app.js"), envC, ctx)).text();
const a = js.indexOf("// v271 plan-lock start"), b = js.indexOf("// v271 plan-lock end");
assert(a > 0 && b > a, "The app ships the plan-lock code");
const mk = (INST, team) => new Function("INST", "team", "esc", js.slice(a, b) + "\nreturn { planLock, planOff, planLockHtml };")(INST, team, (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"));
let calls = 0;
const box = () => ({ innerHTML: "loading" });
let U = mk({ custom: true }, async (p) => { calls++; assert(p === "/instance", "reads the plan from /team/instance"); return { ok: true, plan }; });
let bx = box();
assert(await U.planLock(bx, "phone") === true && /data-nobrand/.test(bx.innerHTML) && /Phone receptionist is part of the Growth plan \(you’re on Core\)\. Ask Studio Flow/.test(bx.innerHTML), "Core: Today › Phone calls shows the calm card (kept as 'Studio Flow', not white-labelled)");
for (const [f, name, pl] of [["sources", "Where clients come from", "Growth"], ["locations", "All locations", "Multi-location"], ["biz_updates", "Business updates by text", "Growth"]]) { bx = box(); assert(await U.planLock(bx, f) === true && bx.innerHTML.includes(name + " is part of the " + pl + " plan"), "Core: " + name + " shows the card (" + pl + ")"); }
assert(calls === 1, "The plan is read once and reused");
assert(/Team Leader daily review is part of the Growth plan/.test(U.planLockHtml("team_leader", null)), "The Team Leader card works without a plan read");
U = mk({ custom: true }, async () => ({ ok: true, plan: { ...plan, plan: "growth", label: "Growth", features: { ...plan.features, phone: true, sources: true, biz_updates: true, team_leader: true } } }));
bx = box();
assert(await U.planLock(bx, "phone") === false && bx.innerHTML === "loading", "Growth: the phone screen loads as normal");
bx = box();
assert(await U.planLock(bx, "locations") === true && /Multi-location/.test(bx.innerHTML), "Growth: All locations still shows the Multi-location card");
U = mk({ custom: true }, async () => { throw new Error("offline"); });
bx = box();
assert(await U.planLock(bx, "phone") === false && bx.innerHTML === "loading", "Plan can't be read: the screen loads as before (the server still decides)");
calls = 0; U = mk({ custom: false }, async () => { calls++; return { ok: true, plan }; });
bx = box();
assert(await U.planLock(bx, "phone") === false && calls === 0, "Studio's own Command never checks or locks");

// 6. Each screen is wired to it.
const has = (s, m) => assert(js.includes(s), m);
has("if (await planLock(lk, 'phone'))", "Today › Phone calls checks the plan first");
has("if (await planLock(box, 'sources')) return;", "Where clients come from checks the plan first");
has("if (await planLock(box, 'locations')) return;", "All locations checks the plan first");
has("planLock($('#ib-upd', el), 'biz_updates')", "Settings › What's changed checks the plan first");
has("x.locked ? '<article class=\"wf-glass sg-step locked\"", "Get set up draws a locked step");
has("INST && INST.custom ? planLockHtml('team_leader', null)", "Performance shows the Team Leader card on a client's Core plan");
console.error = ce;
console.log("academy-plan-screens-v271 OK");
