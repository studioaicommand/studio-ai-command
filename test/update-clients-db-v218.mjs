// v218 "Update all clients" brings each client's database up to date (kit/install.sql, safe to re-run) before its new
// code goes on, and stops without touching that client if the database update fails.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const { run } = await import(new URL("../scripts/update-clients.mjs", import.meta.url));
const OLD = "x".repeat(600000) + '\nvar APP = { "v": "aaaaaaaaaa" };', NEW = "y".repeat(600000) + '\nvar APP = { "v": "bbbbbbbbbb" };';
let workers, uploads, queries, sqlFails;
const reset = (names) => { workers = Object.fromEntries(names.map((n) => [n, OLD])); uploads = []; queries = []; sqlFails = new Set(); };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase();
  if (u.startsWith("https://sb.test")) {
    if (u.endsWith("/v1/projects")) return Response.json([{ id: "ref-ta", name: "command-test-academy" }, { id: "ref-zen", name: "command-zen-academy" }]);
    const mm = u.match(/\/v1\/projects\/([^/]+)\/database\/query$/); if (mm) { if (sqlFails.has(mm[1])) return new Response("syntax error", { status: 400 }); queries.push(mm[1] + ":" + JSON.parse(init.body).query.slice(0, 20)); return Response.json([]); }
  }
  if (u.startsWith("https://cf.test")) {
    const p = u.slice("https://cf.test".length);
    if (p.endsWith("/workers/scripts") && m === "GET") return Response.json({ result: Object.keys(workers).map((id) => ({ id })) });
    if (p.endsWith("/workers/domains")) return Response.json({ result: Object.keys(workers).map((n) => ({ service: n, hostname: n.replace("command-", "") + ".test" })) });
    let mm = p.match(/\/workers\/scripts\/([^/]+)\/content\/v2$/); if (mm) return new Response(workers[mm[1]] || "", { status: workers[mm[1]] ? 200 : 404 });
    mm = p.match(/\/workers\/scripts\/([^/]+)$/); if (mm && m === "PUT") { workers[mm[1]] = await init.body.get("worker.mjs").text(); uploads.push(mm[1]); return Response.json({ success: true }); }
  }
  const hm = u.match(/^https:\/\/h\.test\/([^/]+)\.test\/api\/v1\/instance\/health/);
  if (hm) { const v = (workers["command-" + hm[1]].match(/"v": "([0-9a-f]+)"/) || [])[1]; return Response.json({ ok: true, db: true, version: v }); }
  return new Response("", { status: 404 }); };
const base = (extra) => ({ api: "https://cf.test", token: "t", account: "acc", code: NEW, hostOverride: "https://h.test", pollMs: 0, tries: 2, minSize: 1000, log: () => {}, backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "bk-")), sbApi: "https://sb.test", sql: "create table if not exists x (id int);", ...extra });
reset(["command-test-academy", "command-zen-academy", "command-no-db"]);
let r = await run(base({ sbToken: "sbp_x" }));
assert(queries[0].startsWith("ref-ta:create table") && queries.some((q) => q.startsWith("ref-zen:")), "Each client's own database is brought up to date, Test Academy first");
assert(r.migrated.length === 2 && r.updated.length === 3 && !r.failed, "Then the new code goes on; a client with no matching database still gets its code (and it's said)");
reset(["command-test-academy", "command-zen-academy"]); sqlFails.add("ref-zen");
r = await run(base({ sbToken: "sbp_x" }));
assert(r.failed === "command-zen-academy" && workers["command-zen-academy"] === OLD && !uploads.includes("command-zen-academy"), "A database update that fails stops before that client's code is touched");
reset(["command-test-academy"]);
r = await run(base({ sbToken: "" }));
assert(!queries.length && r.updated.length === 1, "No Supabase token: code only, as before");
console.log("update-clients databases: all passed");
