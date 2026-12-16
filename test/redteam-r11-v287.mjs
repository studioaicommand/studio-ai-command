// v287 Red team R11 (13 Dec): a client's own Command address showed Studio's name on its other pages (/, /api/v1,
// /test, /hud, /admin, /command, /api/v1/db/health). On the client build every one of them now names only the client
// (or sends the visitor to their own Command), and nothing says Studio.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const get = (p, auth) => new Promise((res, rej) => { const u = new URL(S.origin + p); const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "GET", headers: auth ? { authorization: "Bearer academy-key" } : {} }, (rs) => { let b = ""; rs.on("data", (c) => b += c); rs.on("end", () => res({ s: rs.statusCode, loc: rs.headers.location || "", b })); }); r.on("error", rej); r.end(); });
const STUDIO = /Studio|sales-agent|Ty Brazel/;
try {
  { const r = await get("/experience"); ok((r.s === 302 || r.s === 404) && !STUDIO.test(r.b), "/experience (Studio's public trial) isn't there on a client (" + r.s + ")"); }
  for (const p of ["/", "/command", "/admin", "/test", "/hud"]) {
    const r = await get(p);
    ok(r.s === 302 && r.loc === "/command-next" && !STUDIO.test(r.b), p + " goes to the client's own Command (" + r.s + " " + r.loc + " " + r.b.slice(0, 60) + ")");
  }
  for (const [p, auth] of [["/api/v1"], ["/health"], ["/api/v1/db/health", true], ["/no-such-page"]]) {
    const r = await get(p, auth);
    ok(!STUDIO.test(r.b), p + " never names Studio (" + r.s + " " + r.b.slice(0, 90) + ")");
  }
  const api = await get("/api/v1"); ok(/Test Academy Command/.test(api.b), "/api/v1 names the client's own Command");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r11: all passed");
