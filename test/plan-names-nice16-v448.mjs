// v448 (NICE 16): old plan names on client copies. The client's Team screen ("CORE TEAM · 8 AI AGENTS", "On Full
// Company, every head leads its own specialists") and the AI roster and Plan box on Performance still said the old
// Core Team / Full Company. A client's screens now name its own plan from the price list (Core, Growth,
// Multi-location), and on Core the Team screen shows the calm plan card for what Growth adds. The Team Leader's
// "not on your plan" answer says Growth too. Everything is mocked; the screens are the real shipped app code.
const WC = process.argv[2] ? process.argv[2].replace(/worker\.mjs$/, "worker-client.mjs") : new URL("../worker-client.mjs", import.meta.url).pathname;
const WS = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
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
const client = (await import(WC + "?pn-c")).default, studio = (await import(WS + "?pn-s")).default;
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "d".repeat(64), SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.join(" "));
import { setPlan } from "./lib/plan.mjs";
const OLD = /Full Company|FULL COMPANY|Core Team|CORE TEAM/;

let r = await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", booking_link: "https://academy.test/book", modules: {} });
assert(r.s === 200, "Test Academy is set up (no plan set: Core)");

// 1. The server says which plan the client is on, in the price list's words.
const perf = async () => (await go(client, envC, "academy-key", "/api/v1/team/performance")).j;
let core = await perf();
assert(core && core.ok && core.tier === "core" && core.plan_label === "Core", "Core: /performance names the plan Core (" + (core && core.plan_label) + ")");
r = await go(client, envC, "academy-key", "/api/v1/team/performance/review", {});
assert(r.s === 403 && /Growth plan/.test(r.j.error) && !OLD.test(r.j.error), "Core: running the Team Leader review says it's part of Growth, not Full Company (" + r.j.error + ")");
await setPlan(client, envC, "https://academy.test", "growth");
const growth = await perf();
assert(growth.tier === "company" && growth.plan_label === "Growth" && growth.specialists, "Growth: /performance names the plan Growth, with specialists");
await setPlan(client, envC, "https://academy.test", "multi");
const multi = await perf();
assert(multi.plan_label === "Multi-location", "Multi-location: /performance names the plan Multi-location");
await setPlan(client, envC, "https://academy.test", "core", ["team_leader"]);
const addon = await perf();
assert(addon.tier === "company" && addon.plan_label === "Core", "Core with the Team Leader add-on: still named Core");
await setPlan(client, envC, "https://academy.test", "core");

// 2. The screens: the real shipped app code from the client's /app/app.js, drawn with a tiny page.
const js = await (await client.fetch(new Request("https://academy.test/app/app.js"), envC, ctx)).text();
assert(!OLD.test(js), "The client's app has no old plan names anywhere (Core Team, Full Company)");
const cut = (a, b) => { const i = js.indexOf(a), j = js.indexOf(b, i + 1); assert(i > 0 && j > i, "The app ships: " + a.slice(0, 50)); return js.slice(i, j); };
const lockSrc = cut("// v271 plan-lock start", "// v271 plan-lock end");
const v49 = cut("// v49 Performance:", "const PF76 = VIEWS.performance;");
const v50 = cut("// v50 the AI company roster on Performance", "// v52 Voice");
const v69 = cut("const TEAM69 = VIEWS.team;", "VIEWS.knowledge = async");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const { planLockHtml } = new Function("INST", "team", "esc", lockSrc + "\nreturn { planLockHtml };")({ custom: true }, async () => null, esc);
const node = () => { const n = { innerHTML: "", className: "", dataset: {}, kids: [], prepend(x) { n.kids.unshift(x); }, append(x) { n.kids.push(x); }, before(x) { n.kids.unshift(x); }, after(x) { n.kids.push(x); } }; return n; };
const html = (n) => n.innerHTML + n.kids.map(html).join("");
const draw = async (d, which) => {
  const VIEWS = { performance: async () => {}, team: async () => {} }, el = node(), agents = node();
  const $ = (q) => q === ".v49-agents" ? agents : null, $$ = () => [];
  const args = ["VIEWS", "team", "still", "$", "$$", "document", "esc", "ROUTE", "BY", "INST", "INST_OFF", "sk", "workflowDate", "planLockHtml", "goalStrip", "toast"];
  const vals = [VIEWS, async () => d, () => true, $, $$, { createElement: () => node() }, esc, {}, {}, { custom: true }, new Set(), () => "", () => "", planLockHtml, () => {}, () => {}];
  new Function(...args, (which === "team" ? v69 : v49 + v50))(...vals);
  await VIEWS[which](el);
  return html(el) + html(agents);
};
for (const [name, d, plan, card] of [["Core", core, "Core", true], ["Growth", growth, "Growth", false], ["Multi-location", multi, "Multi-location", false], ["Core + Team Leader add-on", addon, "Core", false]]) {
  const t = await draw(d, "team"), p = await draw(d, "performance");
  assert(!OLD.test(t), name + ": the Team screen has no old plan names");
  assert(t.includes(esc(plan.toUpperCase()) + " · ") && t.includes('class="chip' + (d.specialists ? " ok" : "") + '">' + esc(plan) + "</span>"), name + ": the Team screen says " + plan);
  assert(card === t.includes('data-plan-lock="team_leader"'), name + ": the Team screen " + (card ? "shows" : "has no") + " plan card for the Team Leader");
  if (card) assert(/Team Leader daily review is part of the Growth plan \(you’re on Core\)/.test(t) && /On Growth, every head also leads its own specialists/.test(t), "Core: the card says what Growth adds and the line says Growth");
  assert(!OLD.test(p), name + ": Performance (Plan box, Team Leader and the AI roster) has no old plan names");
  assert(p.includes('<span class="mu sm">Plan</span><strong>' + esc(plan) + "</strong>"), name + ": Performance's Plan box says " + plan);
  assert(d.specialists ? p.includes('<span class="chip ok">' + esc(plan) + "</span>") : /On Growth, each head leads its own specialists/.test(p), name + ": the AI roster on Performance " + (d.specialists ? "names " + plan : "says what Growth adds"));
}

// 3. Studio's own Command: its screens show its own team shape and are left as they were.
const s = (await go(studio, envS, "studio-key", "/api/v1/team/performance")).j;
assert(s && s.ok && s.plan_label === null && s.shape, "Studio's own Command: no client plan name, its own team shape as before");
console.error = ce;
console.log("plan-names-nice16-v448 OK");
