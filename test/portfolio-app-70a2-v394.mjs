// v394 (SHOULD 70a2) Portfolio mode, the app side. The setup kit asks a Multi-location client "Is this a portfolio
// Command (no business of its own)?" and sends the answer to setup; on a portfolio Command the app's home is the
// portfolio (every business connected to it, from GET /portfolio) and its own Inbox, Phone calls and outreach screens
// and their menu items are hidden; a normal Multi-location Command is unchanged. The kit is the real kit against a mock
// Supabase/Cloudflare; the Commands are real client builds; the screens are the real shipped app code from /app/app.js.
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };

// 1. The kit asks a Multi-location client whether it is a portfolio, and sends the answer to setup
const seen = { setup: null };
const srv = http.createServer(async (q, r) => {
  let b = ""; for await (const c of q) b += c;
  const p = new URL(q.url, "http://x").pathname, J = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (p === "/sb/v1/organizations") return J([{ slug: "org" }]);
  if (p === "/sb/v1/projects" && q.method === "POST") return J({ id: "ref1" });
  if (p === "/sb/v1/projects/ref1") return J({ status: "ACTIVE_HEALTHY" });
  if (p === "/sb/v1/projects/ref1/database/query") return J([]);
  if (p === "/sb/v1/projects/ref1/api-keys") return J([{ name: "service_role", api_key: "svc" }]);
  if (p === "/cf/accounts") return J({ success: true, result: [{ id: "acc" }] });
  if (p === "/cf/accounts/acc/workers/scripts/studio-intelligence-core-cb9c/content/v2") { r.writeHead(200); return r.end('var APP = { "v": "abcdef1234" };\n' + "x".repeat(600000) + "\nexport default {};"); }
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+\/schedules$/.test(p)) return J({ success: true });
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+$/.test(p) && q.method === "PUT") return J({ success: true });
  if (p === "/cf/zones") return J({ success: true, result: [{ id: "z" }] });
  if (p === "/cf/accounts/acc/workers/domains") return J({ success: true, result: {} });
  if (p === "/client/health") return J({ ok: true });
  if (p === "/client/api/v1/setup") { seen.setup = JSON.parse(b); return J({ ok: true, invites: [{ name: "Owner", role: "owner", link: "https://coast.test/command-next#invite=t" }] }); }
  J({ error: "unknown " + p }, 404);
});
await new Promise((ok) => srv.listen(0, ok));
const base = "http://127.0.0.1:" + srv.address().port;
const runKit = async (plan, extra) => {
  seen.setup = null;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-pf-")), kit = path.join(root, "Client setup kit");
  fs.mkdirSync(kit); for (const f of ["New client Command.command", "install.sql"]) fs.copyFileSync(path.join("kit", f), path.join(kit, f));
  const answers = ["Coast Group", "", "Pat Owner", "", "other", "investment group", "", "", "Noosa QLD", "Australia/Brisbane", "", "", "", "", plan, ...extra, "A group that owns three meditation schools.", "", "sbtok", "cftok", "anth", "", "", "", ""].join("\n") + "\n";
  const run = await new Promise((ok) => { const c = spawn("bash", [path.join(kit, "New client Command.command")], { env: { ...process.env, SB_API: base + "/sb", CF_API: base + "/cf", CLIENT_URL_BASE: base + "/client", POLL_SECONDS: "0", NO_OPEN: "1" } }); let so = ""; c.stdout.on("data", (d) => so += d); c.stderr.on("data", (d) => so += d); const t = setTimeout(() => c.kill(), 60000); c.on("close", (code) => { clearTimeout(t); ok({ status: code, out: so }); }); c.stdin.end(answers); });
  const dir = path.join(root, "Client setups"); run.saved = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n") : "";
  fs.rmSync(root, { recursive: true, force: true });
  return run;
};
const kitText = fs.readFileSync("kit/New client Command.command", "utf8");
let k = await runKit("multi", ["yes"]);
const BRIEF = "A group that owns three meditation schools.";
assert(k.status === 0 && seen.setup && seen.setup.instance.brief === BRIEF && kitText.includes("Is this a portfolio Command (no business of its own)? yes or no [no]"), "The kit asks a Multi-location client whether it's a portfolio Command (one extra question)" + (k.status ? "\n" + k.out.slice(-600) : ""));
assert(seen.setup && seen.setup.tier === "multi" && seen.setup.portfolio === true, "...and a yes sends portfolio to setup with Multi-location");
assert(/Plan:\s+Multi-location \(portfolio\)/.test(k.saved), "The kit's saved setup notes say Multi-location (portfolio)");
const kitBody = seen.setup;
k = await runKit("multi", ["no"]);
assert(k.status === 0 && seen.setup && seen.setup.tier === "multi" && seen.setup.portfolio === false, "A no keeps a normal Multi-location Command");
k = await runKit("multi", [""]);
assert(k.status === 0 && seen.setup && seen.setup.portfolio === false, "Pressing Enter means no");
k = await runKit("growth", []);
assert(k.status === 0 && seen.setup && seen.setup.tier === "growth" && seen.setup.portfolio === false && seen.setup.instance.brief === BRIEF && /Plan:\s+Growth\n/.test(k.saved), "A Growth client is never asked and is never a portfolio");
k = await runKit("multi", ["maybe"]);
assert(k.status !== 0 && /Answer yes or no/.test(k.out) && !seen.setup, "An answer that isn't yes or no stops the kit before anything is set up");
srv.close();

// 2. The kit's setup call makes a real portfolio Command (client build), and a normal one stays normal
const SITES = ["hub", "plain", "a1", "a2"];
const DBS = {}; for (const s of SITES) DBS["sb-" + s + ".test"] = { team_settings: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[kk] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const W_ = {}, ENV = {}; const ctx = { waitUntil() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  const sh = host && host.replace(/\.test$/, "");
  if (W_[sh]) return W_[sh].fetch(new Request(u, init), ENV[sh], ctx);
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const bse = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t" };
let kk = 0;
for (const s of SITES) { W_[s] = (await import(WC + "?pf2-" + s)).default; kk++; ENV[s] = { ...bse, STUDIO_TEST_KEY: s + "-key", SETUP_TOKEN: "setup-" + s, FLEET_TOKEN: String(kk).repeat(48).slice(0, 48), SEAL_KEY: String(kk).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
const go = (s) => async (p, b, method) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + p, { method: method || (b ? "POST" : "GET"), headers: { Authorization: "Bearer " + ENV[s].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const setup = async (s, body) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + "/api/v1/setup", { method: "POST", headers: { Authorization: "Bearer " + ENV[s].SETUP_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(body) }), ENV[s], ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
let x = await setup("hub", kitBody);
assert(x.s === 200 && x.j.ok, "The kit's own setup call sets up Coast Group's Command (status " + x.s + ")");
const plan = (await go("hub")("/api/v1/team/instance")).j.plan || {};
assert(plan.plan === "multi" && plan.portfolio === true, "Coast Group's Command is a Multi-location portfolio from setup");
x = await setup("plain", { ...kitBody, portfolio: false, instance: { ...kitBody.instance, business_name: "Test Academy Group" } });
const plainPlan = (await go("plain")("/api/v1/team/instance")).j.plan || {};
assert(x.j.ok && plainPlan.plan === "multi" && plainPlan.portfolio === false, "A Multi-location Command set up with a no is not a portfolio");
for (const s of ["a1", "a2"]) { await go(s)("/api/v1/team/instance", { business_name: s === "a1" ? "Test Academy Noosa" : "Test <b>Academy</b> Byron", owner_name: "Tess Tester", template: "courses_coaching", apply_template: true, modules: {} }); await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, "multi"); }

// 3. The real shipped app code
const js = await (await W_.hub.fetch(new Request("https://hub.test/app/app.js"), ENV.hub, ctx)).text();
const a = js.indexOf("// v394 portfolio start"), b = js.indexOf("// v394 portfolio end");
assert(a > 0 && b > a, "The client's app ships the portfolio screens");
if (!(a > 0 && b > a)) { console.log(n + " passed, " + (bad + 1) + " failed"); process.exit(1); }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const P = new Function(js.slice(a, b) + "\nreturn { pfoNav, pfoHtml, PFO_OFF };")();
const lit = (name) => { const i = js.indexOf("const " + name + " = ["); const j = js.indexOf("];", i); return new Function("return " + js.slice(i + ("const " + name + " = ").length, j + 1))(); };
const TITLES_KEYS = (() => { const i = js.indexOf("const TITLES = {"); const j = js.indexOf("\n  };", i); return [...js.slice(i, j).matchAll(/^\s+([a-z]+):\s*\[/gm)].map((mm) => mm[1]); })();
const CV = new Function("return " + (js.match(/const CV = new Set\((\[[^\]]+\])\)/) || [])[1])();
// the menus a client's Command shows (as instApply leaves them): only allow-listed screens, fleet/money/rankings off,
// outreach modules off unless asked; Overview is the client's home
const clientNav = ({ social = false } = {}) => {
  const hubs = lit("HUBS"), tabs = lit("TABS"), off = new Set(TITLES_KEYS.filter((t) => !CV.includes(t)).concat(["fleet", "money", "rankings"]));
  if (!social) ["dms", "copilot"].forEach((v) => off.add(v)); ["today", "growth", "demos", "business", "outreach", "clients"].forEach((v) => off.add(v));
  if (!hubs[0][3].some((s) => s[0] === "home")) hubs[0][3].unshift(["home", "Overview"]);
  for (let hi = hubs.length - 1; hi >= 0; hi--) { const h = hubs[hi]; const keep = h[3].filter((s) => !off.has(s[0])); if (keep.length) h[3] = keep; else if (hi) { hubs.splice(hi, 1); const ti = tabs.findIndex((t) => t[0] === h[0]); if (ti >= 0) tabs.splice(ti, 1); } }
  return { hubs, tabs, off };
};
const subs = (hubs) => hubs.flatMap((h) => h[3].map((s) => s[0]));
const normal = clientNav({ social: true });
assert(["home", "approvals", "calls", "dms", "copilot", "finder"].every((v) => subs(normal.hubs).includes(v)), "A normal Multi-location Command's menus have its Inbox, Phone calls and outreach screens");
const pf = clientNav({ social: true });
const gone = P.pfoNav(pf.hubs, pf.tabs, pf.off);
const left = subs(pf.hubs);
assert(!["approvals", "calls", "dms", "copilot", "finder", "outreach"].some((v) => left.includes(v)), "Portfolio: no Inbox, Phone calls or outreach screen is left in any menu (" + left.join(", ") + ")");
assert(["approvals", "calls", "dms", "copilot", "finder", "outreach"].every((v) => pf.off.has(v)), "Portfolio: those screens can't be opened by address either (they fall back to the home)");
assert(pf.hubs[0][3][0][0] === "home" && left.includes("value") && left.includes("studio") && pf.hubs.some((h) => h[0] === "settings"), "Portfolio: the home, Value, Studio chat and Settings stay");
assert(gone.includes("growth") && !pf.hubs.some((h) => h[0] === "growth") && !pf.tabs.some((t) => t[0] === "growth"), "Portfolio: the Sales menu (only outreach screens) goes, on the phone tabs too");
assert(!gone.includes("today") && pf.hubs[0][0] === "today", "Portfolio: the first menu is never taken out");
const n2 = clientNav({ social: true });
assert(JSON.stringify(n2.hubs) === JSON.stringify(normal.hubs), "A normal Multi-location Command's menus are unchanged (nothing is hidden without portfolio mode)");

// 4. The home: the portfolio from GET /portfolio, every business, none of its own
for (const s of ["a1", "a2"]) { const c = (await go(s)("/api/v1/team/locations/code")).j.code; x = await go("hub")("/api/v1/team/locations/add", { code: c }); assert(x.j.ok, "Coast Group connects " + s); }
const d = (await go("hub")("/api/v1/team/portfolio")).j;
let h = P.pfoHtml(d, esc);
assert(/PORTFOLIO/.test(h) && /across 2 businesses/.test(h), "The portfolio home shows the businesses (2 businesses)");
assert(h.includes("Test Academy Noosa") && h.includes("Test &#60;b&#62;Academy&#60;/b&#62; Byron") && !h.includes("<b>Academy</b>"), "Each business is named, its name escaped");
assert(!h.includes("Coast Group") && !h.includes("(this one)") && !/This location’s code/.test(h), "Coast Group itself isn't a row and has no location code of its own to copy");
assert((h.match(/data-pfo-rm="/g) || []).length === 2 && /Connect another business/.test(h), "Each business can be disconnected and another connected");
h = P.pfoHtml({ ok: true, portfolio: true, empty: true, rows: [], totals: null, notes: [] }, esc);
assert(/Connect the businesses this Command oversees/.test(h) && /id="pfoCode"/.test(h) && /no business of its own/.test(h), "With nothing connected yet, the home says how to connect the businesses");
h = P.pfoHtml({ ok: true, rows: [{ id: "x", business: "Down Co", online: false, value: 0, bookings: 0, hours: 0 }], totals: { value: 0, sites: 1, online: 0, bookings: 0, hours: 0, after_hours: 0, approvals_waiting: 0 }, notes: ["Down Co isn't answering"] }, esc);
assert(/across 1 business</.test(h) && /Not answering/.test(h) && /Needs attention/.test(h), "A business that isn't answering is flagged");
x = await go("plain")("/api/v1/team/portfolio");
assert(x.s === 403, "A normal Multi-location Command has no portfolio to show");

// 5. pfoCheck: reads the plan once after sign-in; on a portfolio hides the menus, the badge and re-draws; otherwise nothing
const ci = js.indexOf("  function pfoCheck()"), cj = js.indexOf("  (function pfoWatch()");
assert(ci > b && cj > ci, "The app checks for portfolio mode after sign-in");
const mk = (planRes) => {
  const removed = [], renders = []; const cn = clientNav({ social: true }), off = cn.off, hubs = cn.hubs, tabs = cn.tabs, off0 = off.size;
  const el = (attr) => ({ dataset: attr, href: "", remove() { removed.push(JSON.stringify(attr)); } });
  const doc = { querySelectorAll: (sel) => /data-badge/.test(sel) ? [el({ badge: "1" })] : /data-nav="growth"/.test(sel) ? [el({ nav: "growth" })] : /data-nav\]/.test(sel) ? hubs.map((hh) => el({ nav: hh[0] })) : [] };
  let calls = 0;
  const fn = new Function("INST", "KEY", "planGet", "HUBS", "TABS", "INST_OFF", "document", "render", "setTimeout", "ROUTE", "pfoNav", "let INST_HOME = 'today'; let PFO_P = null;\n" + js.slice(ci, cj) + "\nreturn { pfoCheck, home: () => INST_HOME };")({ custom: true }, "key", () => { calls++; return Promise.resolve(planRes); }, hubs, tabs, off, doc, () => renders.push(1), (f) => f(), { view: "approvals" }, P.pfoNav);
  return { ...fn, removed, renders, off, off0, hubs, calls: () => calls };
};
const C = mk({ plan: "multi", portfolio: true });
assert(await C.pfoCheck() === true && C.off.has("approvals") && C.off.has("calls"), "On a portfolio Command the app hides its Inbox and Phone calls");
assert(C.removed.some((r) => /growth/.test(r)) && C.removed.some((r) => /badge/.test(r)), "...takes the emptied menu and the waiting-for-you badge off the page");
assert(C.home() === "home" && C.renders.length === 1, "...lands on the home and draws the page again");
await C.pfoCheck(); await C.pfoCheck();
assert(C.calls() === 1 && C.renders.length === 1, "The plan is checked once, not on every page");
let C2 = mk({ plan: "multi", portfolio: false });
assert(await C2.pfoCheck() === false && C2.off.size === C2.off0 && !C2.removed.length && !C2.renders.length, "A normal Multi-location Command: nothing is hidden or re-drawn");
C2 = mk(null);
assert(await C2.pfoCheck() === false && C2.off.size === C2.off0, "Plan can't be read: nothing is hidden (the server still decides)");
await C2.pfoCheck();
assert(C2.calls() === 2, "...and it's read again later rather than remembered as no");

// 6. Wired in: the home is the portfolio on a portfolio Command, the normal home otherwise
assert(js.includes("if (el.dataset.embed || !(INST && INST.custom) || !(await pfoCheck())) return H394(el);") && js.includes("return v394portfolio(el);") && js.includes("d = await team('/portfolio')"), "The app's home shows the portfolio only on a portfolio Command");
const sjs = await (await W_.hub.fetch(new Request("https://hub.test/app/app.js"), ENV.hub, ctx)).text();
assert(sjs === js, "Same app code served every time");
console.log(n + " passed, " + bad + " failed");
if (bad) process.exit(1);
