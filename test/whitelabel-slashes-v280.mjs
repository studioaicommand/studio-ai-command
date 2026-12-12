// v280 (red team R8) One path, one meaning. "/api/v1/team//growth-pack" used to walk past the v278 client boundary and
// the staff/manager role check, because those gates matched the raw path while the router splits on "/" and drops
// empty parts. On the built client worker every Studio route must be refused however the slashes are written, and a
// Staff session must be refused the owner-only screens with a doubled slash too.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const src = fs.readFileSync(path.join(ROOT, "src/045-team-members.mjs"), "utf8");
const list = (n) => [...new Set(JSON.parse(src.match(new RegExp("var " + n + " = new Set\\((\\[[^\\]]*\\])\\)"))[1]))];
const STUDIO = list("STUDIO_TEAM_ROUTES");
const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const Sv = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
const ctx = { waitUntil(p) { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} };
const raw = async (p, post) => { const r = await w.fetch(new Request(Sv.origin + p, { method: post ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: post ? "{}" : undefined }), Sv.env, ctx); let j = null; try { j = await r.clone().json(); } catch {} return { s: r.status, j, loc: r.headers.get("location") }; };
const refused = (x) => x.s >= 400 && x.s < 500 && (!x.j || x.j.ok === false);
try {
  const leaks = [];
  for (const r of STUDIO) {
    for (const p of ["/api/v1/team//" + r, "/api/v1/team/" + r + "/", "/api/v1/team///" + r, "/api/v1/team//" + r + "//", "/api/v1/team" + r]) {
      for (const post of [false, true]) { const x = await raw(p, post); if (!refused(x)) leaks.push((post ? "POST " : "GET ") + p + " -> " + x.s); }
    }
  }
  ok(!leaks.length, "Every Studio route is refused on a client's Command whatever the slashes (" + STUDIO.length + " routes x 5 spellings x GET/POST)" + (leaks.length ? ": " + leaks.slice(0, 8).join("; ") : ""));
  // the red team's exact calls
  for (const p of ["/api/v1/team//growth-pack", "/api/v1/team//outreach-plan", "/api/v1/team//arena"]) { const x = await raw(p); ok(refused(x) && !/Message 3 people|cost model/i.test(JSON.stringify(x.j || "")), "Refused: GET " + p); }
  for (const p of ["/api/v1/team//owner-find", "/api/v1/team//leak-tidy", "/api/v1/team//task-doer", "/api/v1/team//release-announce"]) { const x = await raw(p, true); ok(refused(x), "Refused: POST " + p); }
  const rules = JSON.stringify(Sv.DB.team_settings || []);
  ok(!/release/i.test(rules.match(/team_rules[^\]]*/)?.[0] || ""), "No Studio release notes were written into the client's team rules");
  // a client route still answers normally, and a page with a doubled slash goes to its tidy address on the same site
  ok((await raw("/api/v1/team/settings")).j?.ok !== false, "Client copy still answers /settings");
  ok((await raw("/api/v1/team/summary")).j?.ok !== false, "Client copy still answers /summary");
  const pg = await raw("//command-next"); ok(pg.s === 308 && pg.loc === Sv.origin + "/command-next", "A page with a doubled slash is sent to its tidy address on the same site");
  const ev = await raw("//evil.example/x"); ok(ev.s === 308 && new URL(ev.loc).origin === Sv.origin, "A doubled slash can't send anyone to another site");
} finally { await Sv.close(); }
// The staff/manager/support role check reads the path the way the router does.
const built = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const fn = built.match(/function memAllowed\(role, p, m\) \{[\s\S]*?\n\}\n/);
ok(!!fn, "memAllowed found in the client build");
if (fn) {
  const memAllowed = new Function(fn[0] + "\nreturn memAllowed;")();
  for (const role of ["staff", "manager", "support"]) {
    for (const r of ["value", "trust", "trial", "money", "costs", "subcare", "fleet"]) {
      for (const p of ["/api/v1/team//" + r, "/api/v1/team///" + r + "/", "/api/v1/team" + r]) ok(memAllowed(role, p, "GET") === false, `${role} is refused GET ${p}`);
    }
  }
  ok(memAllowed("staff", "/api/v1/team/summary", "GET") === true, "Staff still reads /summary");
  ok(memAllowed("owner", "/api/v1/team//value", "GET") === true, "The owner is not limited by the role check");
}
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel slashes: all passed");
