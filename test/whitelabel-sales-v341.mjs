// v341 (58b8b3) Studio's Sales Agent #01 controlled test (its prompt naming Studio Flow & Systems, the Leak Report &
// Systems Audit price and Ty, POST /api/v1/sales/test and the Studio-branded /test page) is left out of a client's build:
// it lives in 044c-studio-sales-test, which the client build replaces with stubs. On a client copy /api/v1/sales/ answers
// "not part of this Command" (even with a test key set) and /test goes to the client's own Command, also when the
// business profile can't be read. Studio's own Command keeps all of it. Client build, then Studio build; everything mocked.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
// text only Studio's sales test has
const MARKS = ["You are Sales Agent #01, the AI assistant for Studio Flow & Systems", "Leak Report & Systems Audit at $497 AUD",
  "Studio Flow &amp; Systems | Intelligence Command", "Ty has not been notified or connected through this interface", "studio-test-session"];

// 1. the client build carries none of it; Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has its Sales Agent #01 test");
ok(C.includes("// 044c-studio-sales-test: Studio Flow's own module, not part of a client's Command."), "044c-studio-sales-test is a stub in the client build");
for (const [name, p] of [["client", CPATH], ["Studio", SPATH]]) {
  try { const m = await import(p + "?v341=" + name); ok(typeof m.default?.fetch === "function", "The " + name + " build loads"); }
  catch (e) { fails.push(name + " build doesn't load: " + (e && e.message || e)); }
}

const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const raw = (srv, method, p, body, headers = {}) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, d, loc: x.headers.location }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const KEY = { authorization: "Bearer academy-key" };
let aiCalls = 0, leadWrites = 0;
hooks.before = async (u, m) => {
  if (u.includes("api.openai.com")) { aiCalls++; return Response.json({ output: [] }); }
  if (u.includes("/rest/v1/leads") && m !== "GET") leadWrites++;
  return null;
};

// 2. client copy: the sales test routes aren't there, even with the test key; /test never shows Studio's page
try {
  const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
  const t = await raw(S, "POST", "/api/v1/sales/test", { message: "Hi, what does a Leak Report cost?" }, KEY);
  ok(t.s === 404 && t.j?.module === "studio_only", "On a client copy POST /api/v1/sales/test isn't part of the Command (" + t.s + " " + String(t.d).slice(0, 80) + ")");
  for (const p of ["/api/v1/sales/sessions", "/api/v1/sales/session?session_id=00000000-0000-4000-8000-000000000000"]) {
    const r = await raw(S, "GET", p, null, KEY);
    ok(r.s === 404 && !r.j?.ok, "On a client copy GET " + p.split("?")[0] + " isn't part of the Command (" + r.s + ")");
  }
  ok(aiCalls === 0 && leadWrites === 0, "No AI call and no test lead written on a client copy (" + aiCalls + " AI, " + leadWrites + " writes)");
  for (const p of ["/test", "/hud"]) {
    const r = await raw(S, "GET", p);
    ok(r.s === 302 && r.loc === "/command-next" && !/Studio Flow/.test(r.d), "On a client copy " + p + " goes to the client's own Command (" + r.s + " " + r.loc + ")");
  }
  // the business profile can't be read: still no Studio page and no crash
  const prev = hooks.before;
  hooks.before = async (u, m, init) => (u.includes("/rest/v1/team_settings") ? new Response("down", { status: 503 }) : prev(u, m, init));
  for (const p of ["/test", "/hud"]) {
    const r = await raw(S, "GET", p);
    ok(r.s !== 500 && !/Intelligence Command|Studio Flow/.test(r.d), "With the profile unreadable, a client's " + p + " still shows no Studio page (" + r.s + " " + (r.loc || "") + ")");
  }
  const r2 = await raw(S, "POST", "/api/v1/sales/test", { message: "hi" }, KEY);
  ok(r2.s === 404 && aiCalls === 0, "With the profile unreadable, a client's sales test is still not there (" + r2.s + ")");
  hooks.before = prev;
  await S.close();
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); }

// 3. Studio's own Command: the sales test page and its key-checked routes still answer
try {
  const T = await startClient(SPATH, 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  const rows = T.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { is_studio: true, modules: { ...(cur.modules || {}) } } });
  const p = await raw(T, "GET", "/test");
  ok(p.s === 200 && p.d.includes("Studio Flow &amp; Systems | Intelligence Command"), "Studio's own Command still serves its /test page (" + p.s + ")");
  const bad = await raw(T, "POST", "/api/v1/sales/test", { message: "hi" }, { authorization: "Bearer wrong" });
  ok(bad.s === 401 && /Incorrect test key/.test(bad.d), "Studio's own sales test still checks its key (" + bad.s + " " + String(bad.d).slice(0, 60) + ")");
  const ss = await raw(T, "GET", "/api/v1/sales/sessions", null, KEY);
  ok(ss.s === 200 && ss.j?.ok === true, "Studio's own saved test sessions still list (" + ss.s + ")");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

hooks.before = null;
if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\nFAIL: ")); process.exit(1); }
console.log("\nwhitelabel sales v341: all passed");
