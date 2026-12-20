// v409 (SHOULD 88) A client's Command can show its own location code again. Money is off on every client copy (v275),
// and the All locations card (with "Copy this location's code" and Connect location) was only drawn inside Money, so a
// business couldn't copy the code a portfolio or its other sites need. The card is now drawn on Value, owner only, on a
// client copy, never on a portfolio Command or an embedded view; Money stays off; on Core it is the calm plan card.
// Real client builds against a mock Supabase; the screens are the real shipped app code from /app/app.js.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };

const SITES = ["multi", "core"];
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
for (const s of SITES) { W_[s] = (await import(WC + "?loc88-" + s)).default; kk++; ENV[s] = { ...bse, STUDIO_TEST_KEY: s + "-key", SETUP_TOKEN: "setup-" + s, FLEET_TOKEN: String(kk).repeat(48).slice(0, 48), SEAL_KEY: String(kk).repeat(64).slice(0, 64), SUPABASE_URL: "https://sb-" + s + ".test", PUBLIC_ORIGIN: "https://" + s + ".test" }; }
const go = (s) => async (p, b, method) => { const r = await W_[s].fetch(new Request(ENV[s].PUBLIC_ORIGIN + p, { method: method || (b ? "POST" : "GET"), headers: { Authorization: "Bearer " + ENV[s].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[s], ctx); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
for (const s of SITES) { await go(s)("/api/v1/team/instance", { business_name: s === "multi" ? "Test Academy Noosa" : "Test Academy Core", owner_name: "Tess Tester", template: "courses_coaching", apply_template: true, modules: {} }); await setPlan(W_[s], ENV[s], ENV[s].PUBLIC_ORIGIN, s === "multi" ? "multi" : "core"); }

// 1. The real shipped app code: the card is wired to Value on a client copy, Money stays off
const js = await (await W_.multi.fetch(new Request("https://multi.test/app/app.js"), ENV.multi, ctx)).text();
const a = js.indexOf("// v409 location card start"), b = js.indexOf("// v409 location card end");
assert(a > 0 && b > a, "A client's app draws the All locations card on Value");
if (!(a > 0 && b > a)) { console.log(n + " passed, " + (bad + 1) + " failed"); process.exit(1); }
assert(/INST_OFF\.add\('money'\)/.test(js), "Money is still off on a client copy");
assert(new Function("return " + (js.match(/const CV = new Set\((\[[^\]]+\])\)/) || [])[1])().includes("value"), "Value is on a client's menu (allow-list)");

// 2. Who sees it: the client's owner on Value; never a team member, Studio's own Command, a portfolio or an embed
const run = async ({ inst = { custom: true }, me = null, embed = false, still = true, portfolio = false } = {}) => {
  const calls = { base: 0, card: 0 }, VIEWS = { value: async () => { calls.base++; } };
  const f = new Function("VIEWS", "INST", "ME", "still", "pfoCheck", "v240locations", js.slice(a, b) + "\nreturn VIEWS;")(VIEWS, inst, me, () => still, async () => portfolio, async () => { calls.card++; });
  await f.value({ dataset: embed ? { embed: "1" } : {} });
  return calls;
};
let c = await run();
assert(c.base === 1 && c.card === 1, "The client's owner (signed in with the owner key) gets Value and the All locations card under it");
c = await run({ me: { role: "owner" } });
assert(c.base === 1 && c.card === 1, "...and signed in as the owner with a passkey");
for (const role of ["manager", "staff", "support"]) { c = await run({ me: { role } }); assert(c.base === 1 && c.card === 0, "A " + role + " gets Value without the card (locations are the owner's)"); }
c = await run({ inst: { custom: false } });
assert(c.base === 1 && c.card === 0, "Studio's own Command: Value unchanged, no card (it uses Clients › Client Commands)");
c = await run({ portfolio: true });
assert(c.base === 1 && c.card === 0, "A portfolio Command: no card on Value (its home already is the portfolio)");
c = await run({ embed: true });
assert(c.base === 1 && c.card === 0, "An embedded Value view draws no card");
c = await run({ still: false });
assert(c.card === 0, "Left Value before it loaded: no card is drawn");

// 3. The real card on the real servers: a Multi-location client can copy its own code; Core gets the plan card
const fi = js.indexOf("  async function v240locations(el) {"), fj = js.indexOf("\n  }\n", fi);
const pi = js.indexOf("  const PLAN_UI = {"), pj = js.indexOf("  function instApply(b)");
assert(fi > 0 && fj > fi && pi > 0 && pj > pi, "The app ships the All locations card and the plan card");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const card = async (s) => {
  const team = async (p, o = {}) => { const r = await go(s)("/api/v1/team" + p, o.body, o.method); if (r.s >= 400 && !(r.j && r.j.ok === false)) throw new Error(r.j.error || "HTTP " + r.s); if (r.s >= 400) throw new Error(r.j.error); return r.j; };
  const mkEl = (id) => { const e = { id, className: "", innerHTML: "", children: [], dataset: {}, removed: false, remove() { this.removed = true; } }; return e; };
  const root = { firstChild: mkEl("intro"), kids: [], insertBefore(x) { this.kids.push(x); } };
  root.firstChild.nextSibling = null;
  const btn = {}; let copied = null, toasts = [];
  const $ = (sel, box) => { if (sel === "#locBox") return root.kids.find((x) => x.id === "locBox" && !x.removed) || null; const id = sel.replace(/^#/, ""); if (box && box.innerHTML.includes('id="' + id + '"')) return btn[id] || (btn[id] = { id, disabled: false, onclick: null, value: "" }); return null; };
  const document = { createElement: () => mkEl("") };
  const navigator = { clipboard: { writeText: async (t) => { copied = t; } } };
  const fn = new Function("$", "$$", "team", "esc", "sk", "document", "navigator", "toast", "INST", "prompt", js.slice(pi, pj) + "\n" + js.slice(fi, fj + 4) + "\nreturn v240locations;")($, () => [], team, esc, () => "", document, navigator, (m) => toasts.push(m), { custom: true }, () => {});
  await fn(root);
  const box = root.kids.find((x) => x.id === "locBox");
  if (btn.locMine && btn.locMine.onclick) await btn.locMine.onclick();
  return { html: box && !box.removed ? box.innerHTML : "", copied, toasts };
};
let r = await card("multi");
assert(/ALL LOCATIONS/.test(r.html) && r.html.includes('id="locMine"') && r.html.includes("Copy this location’s code") && r.html.includes('id="locAdd"'), "Multi-location client: the card offers Copy this location's code and Connect location");
assert(/^SFL1\./.test(r.copied || "") && r.toasts.includes("Copied this location’s code"), "...and Copy this location's code copies its own read-only code (SFL1)");
r = await card("core");
assert(/PART OF MULTI-LOCATION/.test(r.html) && /All locations/.test(r.html) && !r.html.includes('id="locMine"') && r.copied === null, "Core client: the calm plan card (part of Multi-location), no code to copy");

// 4. The server still decides: a Core client can't get a code, a Multi-location one can
let x = await go("core")("/api/v1/team/locations/code");
assert(x.s === 403 || (x.j && x.j.plan_needed), "Core: the location code route is refused by the plan");
x = await go("multi")("/api/v1/team/locations/code");
assert(x.j.ok && /^SFL1\./.test(x.j.code), "Multi-location: the owner's location code route answers");

// 5. The words a client reads point to Value, not the hidden Money screen
const fs = await import("node:fs");
const guide = fs.readFileSync(new URL("../kit/CLIENT GUIDE - your Command.md", import.meta.url), "utf8");
assert(/Value › All locations/.test(guide) && !/Money › All locations/.test(guide), "The client guide says Value › All locations");
const wc = fs.readFileSync(WC, "utf8");
assert(!wc.includes("Command › Money › All locations"), "A client's Command never tells its owner to open Money › All locations");
console.log(n + " passed, " + bad + " failed");
if (bad) process.exit(1);
