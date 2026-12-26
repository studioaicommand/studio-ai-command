// v248 Route sweep (SHOULD 49): every team route is called once through the BUILT worker (GET and an empty POST),
// on Studio's own Command and on a client Command (the client build, Test Academy), with a mocked database, GHL,
// Telegram and AI. Fails on anything that isn't a Response, hangs, or crashes from a bad wire-up (a missing function,
// a typo, reading a property of nothing). Unit tests that call a route function directly can't see these; v246 found
// two routes (/locations, /biz-updates) that passed their tests and failed live.
// Routes are found from src/ itself, so a new route is swept the day it is added. The test also proves it catches the
// two v246-style faults by running against a deliberately broken copy.
import fs from "fs"; import os from "os"; import path from "path";
const HERE = path.dirname(new URL(import.meta.url).pathname); const ROOT = path.join(HERE, "..");
const W = process.argv[2] || path.join(ROOT, "worker.mjs"); const WC = path.join(path.dirname(W), "worker-client.mjs");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

// 1. Find every team route in src/
const routes = new Set(), idRoutes = new Set();
for (const f of fs.readdirSync(path.join(ROOT, "src")).filter((x) => x.endsWith(".mjs"))) {
  const s = fs.readFileSync(path.join(ROOT, "src", f), "utf8");
  for (const m of s.matchAll(/\bp\s*===?\s*['"](\/[a-z0-9\-/]*)['"]/g)) routes.add(m[1]);
  for (const m of s.matchAll(/p\.startsWith\(['"](\/[a-z0-9\-/]+)['"]/g)) routes.add(m[1].replace(/\/$/, ""));
  for (const line of s.split("\n")) {
    const a = [...line.matchAll(/seg\[0\]\s*===?\s*['"]([a-z0-9-]+)['"]/g)].map((x) => x[1]);
    a.forEach((x) => routes.add("/" + x));
    if (/seg\[1\]\s*&&/.test(line)) a.forEach((x) => idRoutes.add("/" + x + "/sweep-id-1"));
    const b = [...line.matchAll(/seg\[2\]\s*===?\s*['"]([a-z0-9-]+)['"]/g)].map((x) => x[1]);
    for (const x of a) for (const y of b) idRoutes.add("/" + x + "/sweep-id-1/" + y);
  }
}
// Not team routes (other prefixes share the `p` name in other handlers)
const ALL = [...routes].filter((r) => r !== "/" && !r.startsWith("/api") && !["/admin", "/book", "/deliver"].includes(r)).concat([...idRoutes]).sort();
assert(ALL.length > 200, `Found ${ALL.length} team routes in src/ to sweep`);
assert(ALL.includes("/locations") && ALL.includes("/biz-updates") && ALL.includes("/actions/sweep-id-1/approve"), "The two v246 routes and id-shaped routes (approve an action) are in the sweep");

// 2. Mocks: nothing real is ever called
const calls = [];
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body; } catch { body = init.body; }
  calls.push(new URL(u).host);
  if (u.includes("/rest/v1/")) { if (m === "POST") return Response.json([].concat(body || {}).map((r, i) => ({ id: "row" + i, created_at: new Date().toISOString(), ...r }))); return Response.json([]); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("leadconnectorhq.com")) return Response.json({});
  if (u.includes("api.anthropic.com")) return Response.json({ id: "m", type: "message", role: "assistant", content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return new Response("{}", { status: 404, headers: { "content-type": "application/json" } }); };
process.on("unhandledRejection", () => {}); // background work (waitUntil) may fail on empty mocks; only the answer counts here

const ENV_STUDIO = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "sweep-key", SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "fake", SUPABASE_SERVICE_ROLE_KEY: "fake", ANTHROPIC_API_KEY: "fake", TELEGRAM_BOT_TOKEN: "fake", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", SEAL_KEY: "b".repeat(64) };
const ENV_ACADEMY = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "sweep-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "fake", ANTHROPIC_API_KEY: "fake", TELEGRAM_BOT_TOKEN: "fake", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
// A crash from code, not from the request: these come from the JavaScript engine, never from a route's own message
const WIRE = /is not defined|is not a function|Cannot read properties|Cannot set properties|is not iterable|is not a constructor|Assignment to constant|before initialization|Unexpected token|Maximum call stack/i;
const HANG_MS = 15000;

async function sweep(file, env, origin, list) {
  const w = (await import(file)).default; const bad = []; const st = {};
  const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); } };
  for (const r of list) for (const meth of ["GET", "POST"]) {
    const req = new Request(origin + "/api/v1/team" + r, { method: meth, headers: { Authorization: "Bearer sweep-key", "content-type": "application/json" }, body: meth === "POST" ? "{}" : undefined });
    let out; let timer;
    try { out = await Promise.race([w.fetch(req, env, ctx), new Promise((res) => { timer = setTimeout(() => res("hang"), HANG_MS); })]); } catch (e) { out = "threw " + (e && e.message); }
    clearTimeout(timer);
    const id = meth + " " + r;
    if (!(out instanceof Response)) { bad.push(id + ": " + (out === "hang" ? "no answer in 15s" : "not a Response (" + String(out && out.constructor && out.constructor.name || out).slice(0, 80) + ")")); continue; }
    st[id] = out.status;
    if (out.status >= 500) {
      const t = await out.text(); let j = null; try { j = JSON.parse(t); } catch {}
      if (!j || j.ok !== false || !j.error) bad.push(id + ": " + out.status + " without a plain error message: " + t.slice(0, 100));
      else if (WIRE.test(j.error)) bad.push(id + ": " + out.status + " crashed: " + j.error.slice(0, 120));
    } else await out.arrayBuffer().catch(() => {});
  }
  return { bad, st };
}

// 3. Studio's own Command
let r = await sweep(W, ENV_STUDIO, "https://studioflowandsystems.app", ALL);
if (r.bad.length) console.error(r.bad.join("\n"));
assert(r.bad.length === 0, `Studio: all ${ALL.length * 2} route calls answer with a Response, none hang, none crash`);
assert(r.st["GET /locations"] && r.st["GET /locations"] !== 500 && r.st["GET /biz-updates"] === 200, "Studio: /locations and /biz-updates (the v246 failures) answer properly through the worker");

// 4. Test Academy on the client build
assert(fs.existsSync(WC), "The client build (worker-client.mjs) exists");
r = await sweep(WC, ENV_ACADEMY, "https://academy.test", ALL);
if (r.bad.length) console.error(r.bad.join("\n"));
assert(r.bad.length === 0, `Test Academy (client build): all ${ALL.length * 2} route calls answer with a Response, none hang, none crash`);
assert(r.st["GET /biz-updates"] === 403 && r.st["GET /locations"] === 403, "Test Academy on Core (no plan set): What's changed and All locations answer 403, part of Growth and Multi-location (v267)");
// (autopilot stays reachable on a client copy by design since v182: off by default, only the owner can opt in)
const studioOnly = ["/outreach", "/nosite", "/studio-builds", "/mac-link", "/leak-scan", "/growth-pack", "/outreach-chat", "/owner-find", "/afterhours"];
assert(studioOnly.every((x) => r.st["GET " + x] === 404 && r.st["POST " + x] === 404), "Test Academy: Studio-only routes still answer not found");

// 5. Data separation: the academy sweep never touched Studio's database
calls.length = 0;
await sweep(WC, ENV_ACADEMY, "https://academy.test", ["/summary", "/health", "/actions", "/memory", "/settings", "/locations", "/biz-updates", "/client-offers"]);
assert(calls.length > 0 && !calls.includes("sb-studio.test") && calls.includes("sb-academy.test"), "Test Academy's routes only read Test Academy's own database");

// 6. The sweep really catches the v246 faults: a broken copy must fail it
const src = fs.readFileSync(W, "utf8");
const TYPO = 'if (seg[0] === "ceo-home" && m === "GET") return json(await ceoHome(env, { member: member402 }));';
const WRAP = 'if (!(res instanceof Response)) res = json(res && typeof res === "object" ? res : { ok: false, error: "No answer." });';
assert(src.split(TYPO).length === 2 && src.split(WRAP).length === 2, "Self-check: the lines to break are in the built worker");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-"));
const broken1 = path.join(dir, "typo.mjs"); fs.writeFileSync(broken1, src.replace(TYPO, TYPO.replace("ceoHome(", "ceoHomeTypo(")));
r = await sweep(broken1, ENV_STUDIO, "https://studioflowandsystems.app", ["/ceo-home", "/summary"]);
assert(r.bad.length === 1 && /GET \/ceo-home: 500 crashed: ceoHomeTypo is not defined/.test(r.bad[0]), "Self-check: a route calling a missing function is caught");
const broken2 = path.join(dir, "plain.mjs"); fs.writeFileSync(broken2, src.replace(WRAP, "").replace(TYPO, 'if (seg[0] === "ceo-home" && m === "GET") return await ceoHome(env);'));
r = await sweep(broken2, ENV_STUDIO, "https://studioflowandsystems.app", ["/ceo-home", "/summary"]);
assert(r.bad.length === 1 && /GET \/ceo-home: not a Response/.test(r.bad[0]), "Self-check: a route answering with a plain object (no Response) is caught");
fs.rmSync(dir, { recursive: true, force: true });
console.log("route sweep ok");
process.exit(0);
