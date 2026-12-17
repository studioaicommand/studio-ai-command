// v333 (BLOCKER 58b4) Studio's website demo studio (023-team-website-demos: concept homepages for prospects, the design
// team, the critique panel, the demo receptionists) is not inside a client's build at all, while the quick AI ask the
// client features share with it (wsdAsk, wsdLog, wsdUsage, WSD_FAST, WSD_SMART, wsdNow, wsdId) is still real there.
// A demo receptionist key, a demo page or the demo route asked of a client's Command answers "not found" (no crash),
// and Studio's own build keeps the whole demo studio.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };

// 1. The demo studio is a stub in the client build and its words are gone.
const wsdC = section(C, "023-team-website-demos");
ok(wsdC !== null, "The client build still has the demo studio marked (so a stub can sit there)");
ok(wsdC && wsdC.startsWith("// 023-team-website-demos: Studio Flow's own module, not part of a client's Command."), "The demo studio (023) is left out of the client build");
for (const s of ["critique panel of Studio Flow & Systems' outreach design team", "studioflowandsystems.com/vendor/motion.js", "is chatting with their AI receptionist demo right now", "save_critique", "submit_businesses"])
  ok(!C.includes(s), "The client build no longer contains \"" + s + "\"");
for (const n of ["wsdBuild", "wsdRoute", "wsdWidget", "wsdPublic", "wsdIndex", "wsdRetro"]) ok(new RegExp("async function " + n + "\\(").test(wsdC || ""), "The client build still defines " + n + " (as a stub)");
for (const n of ["wsdGet", "wsdBrainSave"]) ok(new RegExp("var " + n + " = async ").test(wsdC || ""), n + " is an async stub (so .catch on it still works)");

// 2. The shared quick ask is real in the client build, outside the demo studio, and defined once.
const sh = section(C, "022b-quick-ask");
ok(sh && /async function wsdAsk\(env, u, tier, body, toolName, nudge\)/.test(sh) && /async function wsdLog\(env, u, source\)/.test(sh) && /function wsdUsage\(\)/.test(sh), "The quick AI ask, its usage counter and its log are real in the client build");
for (const n of ["WSD_FAST", "WSD_SMART", "wsdNow", "wsdId"]) ok((C.match(new RegExp("^var " + n + " = ", "gm")) || []).length === 1, n + " is defined exactly once in the client build");
for (const n of ["wsdUsage", "wsdAud"]) ok((C.match(new RegExp("^function " + n + "\\(", "gm")) || []).length === 1, n + " is defined exactly once in the client build");
for (const n of ["wsdAsk", "wsdLog"]) ok((C.match(new RegExp("^async function " + n + "\\(", "gm")) || []).length === 1, n + " is defined exactly once in the client build");
if (sh) {
  const calls = [], logged = [];
  const emptyUsage = () => ({ calls: 0, input_tokens: 0, output_tokens: 0 });
  const addUsage = (a, b) => { a.calls += 1; a.input_tokens += (b && b.input_tokens) || 0; a.output_tokens += (b && b.output_tokens) || 0; };
  const answers = [{ content: [{ type: "text", text: "thinking" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }, { content: [{ type: "tool_use", name: "save_it", input: { answer: 42 } }], usage: { input_tokens: 12, output_tokens: 6 } }];
  const callClaude = async (env, body) => { calls.push(body); return answers[calls.length - 1]; };
  const pricing = () => ({ input_per_m: 3, output_per_m: 15, cache_write_per_m: 3.75, cache_read_per_m: 0.3 });
  const costOf = (u, pr) => ({ aud: (u.input_tokens * pr.input_per_m + u.output_tokens * pr.output_per_m) / 1e6 });
  const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
  const getSettings = async () => ({});
  const logUsage = async (env, s, row) => { logged.push(row); };
  const freeAsk = async () => null;
  const reqErr = (m, s) => Object.assign(new Error(m), { status: s });
  const m = new Function("emptyUsage", "addUsage", "callClaude", "pricing", "costOf", "round", "getSettings", "logUsage", "freeAsk", "reqErr", "MODEL", sh + "\nreturn { wsdAsk, wsdLog, wsdUsage, WSD_FAST, WSD_SMART, wsdNow, wsdId };")(emptyUsage, addUsage, callClaude, pricing, costOf, round, getSettings, logUsage, freeAsk, reqErr, "claude-test-model");
  const u = m.wsdUsage();
  const out = await m.wsdAsk({}, u, "fast", { max_tokens: 100, system: "s", messages: [{ role: "user", content: "hi" }], tools: [{ name: "save_it" }] }, "save_it");
  ok(out && out.answer === 42, "The quick ask keeps asking until the tool is called and returns its answer in the client build");
  ok(calls.length === 2 && calls[0].model === "claude-haiku-5-5" && calls[1].tool_choice?.name === "save_it" || calls.length === 2 && calls[0].model === "claude-haiku-5-5", "The quick ask uses the fast model (" + calls.map((c) => c.model).join(",") + ")");
  ok(u.fast.calls === 2 && u.smart.calls === 0, "The quick ask counts its usage");
  const aud = await m.wsdLog({}, u, "finder_run");
  ok(logged.length === 1 && logged[0].source === "finder_run" && aud > 0, "The quick ask's cost is logged and returned in the client build");
  ok(m.WSD_SMART({ DESIGN_MODEL: "x-design" }) === "x-design" && m.WSD_SMART({}) === "claude-test-model", "The smart model pick works in the client build");
  ok(/^[0-9a-f]{16}$/.test(m.wsdId()) && !isNaN(Date.parse(m.wsdNow())), "wsdId and wsdNow work in the client build");
}
// Shared callers still reach it in the client build.
for (const s of ['wsdLog(env, u, "finder_run")', 'wsdLog(env, u, "writing_voice")', "model: WSD_FAST(env)"]) ok(C.includes(s), "Client features still call " + s);

// 3. Studio's own build keeps the whole demo studio and reads the shared ask.
const wsdS = section(S, "023-team-website-demos");
ok(wsdS && /async function wsdBuild\(env, /.test(wsdS) && wsdS.includes("save_critique") && /async function wsdWidget\(request, env/.test(wsdS), "Studio's own build keeps the website demo studio");
ok(!/^async function wsdAsk\(/m.test(wsdS || "") && !/^var WSD_FAST = /m.test(wsdS || ""), "The demo studio no longer defines the shared ask itself");
ok(section(S, "022b-quick-ask") !== null, "Studio's own build has the shared quick ask module");

// 4. Real calls into the built client worker: demo keys, demo pages and the demo route are "not found", never a crash.
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const srv = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const req = (method, p, { auth, body } = {}) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p), data = body ? JSON.stringify(body) : null;
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { ...(auth ? { authorization: "Bearer " + auth } : {}), ...(data ? { "content-type": "application/json", "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let b = ""; x.on("data", (d) => (b += d)); x.on("end", () => res({ s: x.statusCode, b })); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
try {
  const tok = "abcdef0123456789";
  // Switch on "Sell AI receptionists" so the demo keys get past the module gate and reach the widget router itself.
  const on = await srv.call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess", modules: { receptionist_product: true, outreach: true } });
  ok(on && on.ok !== false, "Test Academy switches on its receptionist product (" + JSON.stringify(on).slice(0, 80) + ")");
  for (const [m, p, body] of [["GET", "/w/demo-karinya.js"], ["GET", "/w/demo-" + tok], ["POST", "/api/v1/w/demo-" + tok + "/chat", { session: "s".repeat(16), messages: [{ role: "user", content: "hi" }] }], ["GET", "/demo/" + tok + "/site"], ["GET", "/demo/" + tok + "/report"]]) {
    const r = await req(m, p, { body });
    ok(r.s === 404 && !/Studio|Ty Brazel/.test(r.b), m + " " + p + " is not found on a client's Command (" + r.s + " " + r.b.slice(0, 60) + ")");
  }
  for (const p of ["/api/v1/team/website-demos", "/api/v1/team/website-demos/find"]) {
    const r = await req("GET", p, { auth: "academy-key" });
    ok(r.s >= 400 && r.s < 500 && !/save_critique|design_brain|Studio/.test(r.b), "The owner asking for " + p + " gets a refusal, not demos (" + r.s + ")");
  }
} finally { await srv.close(); }

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel demos module: all passed");
