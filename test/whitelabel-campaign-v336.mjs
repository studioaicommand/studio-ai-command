// v336 (BLOCKER 58b7) Studio's cold email campaign module (030-team-campaign: the "Australia Campaign 02" set-up, enrolling
// prospects, call lists, the workday screen, demo follow-ups, the Growth Pack re-approach, the daily outreach plan and
// Studio's own public offers page with Studio's prices) is not inside a client's build at all. What a client's Command
// shares with it (tidying a name for matching, and the "Hi <name>," greeting on an email card) lives in
// src/029b-text-helpers.mjs and stays real. Studio's public offers page is Studio only: a client copy can't switch it on,
// so a client can never publish Studio's price list as theirs.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };
const NAME = "030-team-campaign", SHARED = "029b-text-helpers";

// 1. The campaign module is a stub in the client build and its Studio words are gone; Studio keeps it whole.
const st = section(C, NAME);
ok(st && st.startsWith("// " + NAME + ": Studio Flow's own module, not part of a client's Command."), "The campaign module (030) is left out of the client build");
for (const s of ["Australia Campaign 02", "SFS | Australia 100 | Campaign 02", "sf-au-campaign02-2026", "Offers & founding prices | Studio Flow & Systems", "STUDIO FLOW &amp; SYSTEMS · BRISBANE", "Founding offer for our first 3 businesses: $997/month for 12 months, $2,900 setup. In return"])
  ok(!C.includes(s), "The client build no longer contains \"" + s + "\"");
const sS = section(S, NAME);
ok(sS && sS.includes("Australia Campaign 02") && /^async function campaignSetup\(env, settings/m.test(sS) && /^async function offersPublic\(request,env\)/m.test(sS) && /^function offersPageHtml\(/m.test(sS), "Studio's own build keeps the whole campaign module and its offers page");

// 2. The shared helpers are real in both builds, defined exactly once in the client build, and behave as before.
const sh = section(C, SHARED), shS = section(S, SHARED);
ok(sh && shS && sh === shS, "The shared text helpers ship whole in both builds");
for (const n of ["norm", "demoContactName", "demoPersonaliseGreeting"]) {
  const k = (C.match(new RegExp("^(?:async function|function|var|let|const) " + n + "\\b", "gm")) || []).length;
  ok(k === 1 && new RegExp("^(?:function|var) " + n + "\\b", "m").test(sh || ""), n + " is defined once in the client build, in the shared module (" + k + ")");
}
const ctx = vm.createContext({}); vm.runInContext((sh || "") + "\nthis.N = typeof norm === \"function\" ? norm : null; this.DC = typeof demoContactName === \"function\" ? demoContactName : null; this.DP = typeof demoPersonaliseGreeting === \"function\" ? demoPersonaliseGreeting : null;", ctx);
ok(ctx.N && ctx.N("Personalised Email-Body!") === "personalisedemailbody" && ctx.N(null) === "", "norm still tidies a name for matching");
ok(ctx.DC && ctx.DC(" Kim <b>\nLee ") === "Kim  b Lee", "demoContactName still cleans a name");
ok(ctx.DP && ctx.DP("Kim", "Hello there,\n\nThanks for the call today.") === "Hi Kim,\n\nThanks for the call today." && ctx.DP("", "Hey all,\nok") === "Hey all,\nok", "An email card's greeting is still personalised (never blanked) on a client copy");
const tools = section(C, "034-team-tools") || "";
ok(/params\.body = demoPersonaliseGreeting\(demoContactName\(params\.contact_name\), params\.body\)/.test(tools), "The client's email cards still personalise their greeting through the shared code");

// 3. Real calls into the built client worker.
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const srv = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const seen = []; L.hooks.before = (u) => { if (u.includes("leadconnectorhq.com")) seen.push(u); return null; };
const req = (method, p, body, auth) => new Promise((res, rej) => { const u = new URL(srv.origin + p); const r = http.request({ method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(auth ? { authorization: "Bearer academy-key" } : {}) } }, (x) => { let b = ""; x.on("data", (d) => (b += d)); x.on("end", () => { let j = null; try { j = JSON.parse(b); } catch {} res({ s: x.statusCode, b, j }); }); }); r.on("error", rej); if (body) r.write(JSON.stringify(body)); r.end(); });
try {
  // The owner tries to switch Studio's public offers page on: it stays off, and its screens and page don't exist.
  let r = await req("POST", "/api/v1/team/instance", { modules: { offers_page: true, site_assistant: true } }, true);
  ok(r.s === 200, "The owner saves their features (" + r.s + ")");
  r = await req("GET", "/api/v1/instance/brand");
  ok(r.j && r.j.custom === true && r.j.modules && r.j.modules.offers_page === false && r.j.modules.site_assistant === true, "Studio's public offers page stays off on a client copy, even when switched on (" + JSON.stringify(r.j && r.j.modules) + ")");
  r = await req("GET", "/api/v1/team/instance", null, true);
  ok(r.j && r.j.modules && !("offers_page" in r.j.modules) && !("outreach" in r.j.modules), "A client's Brand & features doesn't offer Studio's public offers page");
  for (const [m, p, body] of [["GET", "/offers"], ["GET", "/api/v1/team/offers"], ["POST", "/api/v1/team/offers", { changes: { headline: "Mine" }, revision: "x" }], ["POST", "/api/v1/team/offers/preview", { changes: {}, revision: "x" }]]) {
    r = await req(m, p, body, true);
    ok(r.s === 404 && !/Founding|Studio Flow|Leak Report/.test(r.b), m + " " + p + " is not found on a client's Command (" + r.s + " " + r.b.slice(0, 60) + ")");
  }
  // A saved profile from before this version that still says offers_page:true is read as off.
  const row = srv.DB.team_settings.find((x) => x.key === "instance");
  if (row && row.value && typeof row.value === "object" && row.value.modules) row.value.modules.offers_page = true;
  r = await req("GET", "/offers");
  ok(r.s === 404, "An older saved profile with the offers page on still gets no offers page on a client (" + r.s + ")");
  // System check: no Studio campaign set-up read from the client's GoHighLevel.
  seen.length = 0;
  r = await req("GET", "/api/v1/team/system-check", null, true);
  ok(r.s === 200 && r.j && !r.j.campaign && !/Australia Campaign|sf-au-campaign/.test(r.b), "A client's System check answers without Studio's campaign (" + r.s + ")");
  ok(!seen.some((u) => /\/workflows|customFields|\/tags/.test(u)), "and never reads Studio's campaign workflow, fields or tags from the client's GoHighLevel (" + seen.filter((u) => /workflows|customFields|tags/.test(u)).length + ")");
  // Studio's campaign screens are not part of a client's Command.
  for (const p of ["/api/v1/team/campaign", "/api/v1/team/calls", "/api/v1/team/workday", "/api/v1/team/demo-followups", "/api/v1/team/growth-pack", "/api/v1/team/outreach-plan"]) {
    r = await req("GET", p, null, true);
    ok(r.s === 404 || r.s === 403, p + " is refused on a client's Command (" + r.s + ")");
  }
} finally { L.hooks.before = null; await srv.close(); }

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel campaign module: all passed");
