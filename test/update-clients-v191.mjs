// v191 Client updates: canary first (never a real client by choice), backup before touching anyone, real health
// check (database + version), automatic restore and stop on failure, rollback later from the kept backup.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const { run } = await import(new URL("../scripts/update-clients.mjs", import.meta.url));
const OLD = "x".repeat(600000) + '\nvar APP = { "v": "aaaaaaaaaa" };', NEW = "y".repeat(600000) + '\nvar APP = { "v": "bbbbbbbbbb" };';
let workers, uploads, dbDownFor;
const reset = (names) => { workers = Object.fromEntries(names.map((n) => [n, OLD])); uploads = []; dbDownFor = new Set(); };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase();
  if (u.startsWith("https://cf.test")) {
    const p = u.slice("https://cf.test".length);
    if (p.endsWith("/workers/scripts") && m === "GET") return Response.json({ result: Object.keys(workers).map((id) => ({ id })).concat([{ id: "studio-intelligence-core-cb9c" }]) });
    if (p.endsWith("/workers/domains")) return Response.json({ result: Object.keys(workers).map((n) => ({ service: n, hostname: n.replace("command-", "") + ".test" })) });
    let mm = p.match(/\/workers\/scripts\/([^/]+)\/content\/v2$/); if (mm) return new Response(workers[mm[1]] || "", { status: workers[mm[1]] ? 200 : 404 });
    mm = p.match(/\/workers\/scripts\/([^/]+)$/); if (mm && m === "PUT") { const f = init.body.get("worker.mjs"); workers[mm[1]] = await f.text(); uploads.push(mm[1]); return Response.json({ success: true }); }
    return Response.json({}, { status: 404 });
  }
  const hm = u.match(/^https:\/\/h\.test\/([^/]+)\.test\/api\/v1\/instance\/health/);
  if (hm) { const n = "command-" + hm[1]; const v = (workers[n].match(/"v": "([0-9a-f]+)"/) || [])[1]; const down = dbDownFor.has(n) && v === "bbbbbbbbbb"; return Response.json({ ok: !down, db: !down, version: v }, { status: down ? 503 : 200 }); }
  return new Response("", { status: 404 }); };
const base = (extra) => ({ api: "https://cf.test", token: "t", account: "acc", code: NEW, hostOverride: "https://h.test", pollMs: 0, tries: 2, minSize: 1000, log: () => {}, backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "bk-")), ...extra });
// 1. No canary named and no test client: refuses to start
reset(["command-zen-academy", "command-byte-me"]);
let err = ""; try { await run(base()); } catch (e) { err = e.message; }
assert(/CANARY/.test(err) && !uploads.length, "It never picks a real client to go first by itself");
// 2. Happy path with the test client first
reset(["command-zen-academy", "command-test-academy", "command-byte-me"]);
let o = base(); let r = await run(o);
assert(uploads[0] === "command-test-academy" && r.updated.length === 3 && !r.failed, "Test Academy goes first, then everyone, each health-checked");
assert(fs.existsSync(path.join(r.backups, "command-zen-academy.mjs")), "A backup of every client is kept before it is touched");
// 3. Canary is healthy but the next client's database check fails: it is restored, the rollout stops
reset(["command-test-academy", "command-zen-academy", "command-byte-me"]); dbDownFor.add("command-zen-academy");
r = await run(base());
assert(r.failed === "command-zen-academy" && r.rolled_back.includes("command-zen-academy") && workers["command-zen-academy"] === OLD, "A client that fails its health check is put straight back");
assert(workers["command-byte-me"] === OLD && !uploads.includes("command-byte-me"), "...and nobody after it is touched");
// 4. Owner says no after the canary
reset(["command-test-academy", "command-zen-academy"]);
r = await run(base({ confirm: async () => false }));
assert(r.updated.length === 1 && workers["command-zen-academy"] === OLD, "Stops after the test client when Ty says no");
// 5. Rollback later from the kept backup
reset(["command-test-academy", "command-zen-academy"]);
o = base(); r = await run(o);
assert(workers["command-zen-academy"] === NEW, "(updated)");
const rb = await run({ ...o, rollback: "command-zen-academy" });
assert(workers["command-zen-academy"] === OLD && rb.healthy, "Any client can be put back on its previous version later");
// 6. The worker exposes the health check the script relies on
const src = fs.readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
assert(/\/api\/v1\/instance\/health/.test(src), "Command has the /api/v1/instance/health check");
console.log("update-clients: all passed");
