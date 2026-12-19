// SHOULD 75 (QA 16 Dec): a test's random port can already be taken (another program, or an outgoing
// connection on a busy runner), and startClient then crashed the whole test with `listen EADDRINUSE`.
// startClient must fall back to a free port the system picks, and use the port it really got for its
// origin and PUBLIC_ORIGIN, so a busy port can't fail a QA or deploy run.
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0;
// Plain node http (fetch is mocked by the test library and loops on localhost under schema/strict.mjs).
const get = (url) => new Promise((res) => { const q = http.get(url, { headers: { Authorization: "Bearer academy-key" } }, (r) => { let b = ""; r.on("data", (c) => (b += c)); r.on("end", () => res({ status: r.statusCode, text: b })); }); q.on("error", () => res(null)); q.setTimeout(15000, () => { q.destroy(); res(null); }); });
const ok = (c, m) => { console.log((c ? "ok: " : "FAIL: ") + m); if (!c) fails++; };
process.on("uncaughtException", (e) => { console.log("FAIL: startClient crashed on a busy port: " + (e && e.message || e)); process.exit(1); });

// Hold a port the way another program would.
const blocker = http.createServer((q, r) => r.end("not Command"));
await new Promise((res) => blocker.listen(0, res));
const busy = blocker.address().port;

const L = await import("./lib/client-ui-server.mjs");
let S = null;
try { S = await L.startClient(path.join(ROOT, "worker-client.mjs"), busy); }
catch (e) { ok(false, "startClient on a busy port starts anyway (threw " + (e && e.message || e) + ")"); }
if (S) {
  const port = Number(new URL(S.origin).port);
  ok(port > 0 && port !== busy, "A busy port moves to a free one (" + busy + " -> " + port + ")");
  ok(S.env.PUBLIC_ORIGIN === S.origin, "PUBLIC_ORIGIN is the port it really got");
  const r = await get(S.origin + "/api/v1/team/upgrades");
  ok(r && r.status === 200 && !/not Command/.test(r.text) && /plan|upgrade/i.test(r.text), "The client Command answers on its own port, not the program holding the busy one");
  await S.close();
}

// Asking for port 0 gives a real port too.
const S0 = await L.startClient(path.join(ROOT, "worker-client.mjs"), 0);
const p0 = Number(new URL(S0.origin).port);
ok(p0 > 0, "Port 0 gives the port the system chose (" + p0 + ")");
const r0 = await get(S0.origin + "/api/v1/team/upgrades");
ok(r0 && r0.status === 200, "...and the Command answers there");
await S0.close();

// A free port asked for by number is still used as asked.
const free = await new Promise((res) => { const t = http.createServer(); t.listen(0, () => { const p = t.address().port; t.close(() => res(p)); }); });
const S1 = await L.startClient(path.join(ROOT, "worker-client.mjs"), free);
ok(S1.origin === "http://localhost:" + free, "A free port asked for is the one used");
await S1.close();
blocker.close();
console.log(fails ? "failures: " + fails : "all passed");
process.exit(fails ? 1 : 0);
