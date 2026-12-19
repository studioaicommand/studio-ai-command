// SHOULD 73 (v386): running the setup kit again for the same web name keeps the keys from the first run.
// Before, a run again made a new STUDIO_TEST_KEY, SEAL_KEY and FLEET_TOKEN and uploaded them over the first ones,
// while the database (picked up again) kept what the first run had signed and sealed: the security log's entry 1
// ("Command set up for ...") then read "changed after it was written" (seen on Test Academy), saved keys in the
// vault couldn't be opened and the connect code stopped working.
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
import { startClient } from "./lib/client-ui-server.mjs";
let pass = 0, fail = 0; const assert = (c, m) => { if (c) { pass++; console.log("✓ " + m); } else { fail++; console.log("FAIL: " + m); } };
const LIVE = 'var APP = { "v": "abcdef1234" };\n' + "x".repeat(600000) + "\nexport default {};";
const st = { uploads: [], projects: [], dbPass: null, setups: 0 };
const srv = http.createServer(async (q, r) => {
  let b = ""; for await (const c of q) b += c;
  const u = new URL(q.url, "http://x"), p = u.pathname, J = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (p === "/sb/v1/organizations") return J([{ slug: "org" }]);
  if (p === "/sb/v1/projects" && q.method === "POST") { const j = JSON.parse(b); st.dbPass = j.db_pass; st.projects.push({ name: j.name, id: "ref1" }); return J({ id: "ref1" }); }
  if (p === "/sb/v1/projects") return J(st.projects);
  if (p === "/sb/v1/projects/ref1") return J({ status: "ACTIVE_HEALTHY" });
  if (p === "/sb/v1/projects/ref1/database/query") return J([]);
  if (p === "/sb/v1/projects/ref1/api-keys") return J([{ name: "service_role", api_key: "svc" }]);
  if (p === "/cf/accounts") return J({ success: true, result: [{ id: "acc" }] });
  if (p === "/cf/accounts/acc/workers/scripts/studio-intelligence-core-cb9c/content/v2") { r.writeHead(200); return r.end(LIVE); }
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+\/schedules$/.test(p)) return J({ success: true });
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+\/settings$/.test(p)) return st.uploads.length ? J({ success: true, result: {} }) : J({ success: false, errors: [{ message: "not found" }] }, 404);
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+$/.test(p) && q.method === "PUT") { st.uploads.push(b); return J({ success: true }); }
  if (p === "/cf/zones") return J({ success: true, result: [{ id: "z" }] });
  if (p === "/cf/accounts/acc/workers/domains") return J({ success: true, result: {} });
  if (p === "/client/health") return J({ ok: true });
  if (p === "/client/api/v1/setup") { if (st.setups++) return J({ ok: false, error: "This Command is already set up. Use Settings > Brand & features." }, 409); return J({ ok: true, invites: [{ name: "Sam Lee", role: "owner", link: "https://harbour-physio.studioflowandsystems.app/command-next#invite=t" }] }); }
  J({ error: "unknown " + p }, 404);
});
await new Promise((ok) => srv.listen(0, ok));
const base = "http://127.0.0.1:" + srv.address().port;
const mkRoot = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit73-")), kit = path.join(root, "Client setup kit"); fs.mkdirSync(kit); for (const f of ["New client Command.command", "install.sql"]) fs.copyFileSync(path.join("kit", f), path.join(kit, f)); return root; };
const answers = ["Harbour Physio", "", "Sam Lee", "", "allied_health", "physiotherapy clinic", "", "", "Noosa QLD", "Australia/Brisbane", "", "", "", "", "growth", "Physio clinic.", "", "sbtok", "cftok", "anth", "", "", "", ""].join("\n") + "\n";
const runKit = (root) => new Promise((ok) => { const c = spawn("bash", [path.join(root, "Client setup kit", "New client Command.command")], { env: { ...process.env, SB_API: base + "/sb", CF_API: base + "/cf", CLIENT_URL_BASE: base + "/client", POLL_SECONDS: "0", NO_OPEN: "1" } }); let o = ""; c.stdout.on("data", (d) => o += d); c.stderr.on("data", (d) => o += d); const t = setTimeout(() => c.kill(), 60000); c.on("close", (code) => { clearTimeout(t); ok({ status: code, out: o }); }); c.stdin.end(answers); });
const bind = (up, name) => ((up || "").match(new RegExp('"name":\\s*"' + name + '",\\s*"text":\\s*"([^"]+)"')) || [])[1] || null;
const priv = (root) => { try { return fs.readFileSync(path.join(root, "Client setups", "harbour-physio (KEEP PRIVATE).txt"), "utf8"); } catch { return ""; } };

// 1. First run, then a run again for the same web name (the database is picked up, the setup says "already set up").
const root = mkRoot();
const r1 = await runKit(root);
assert(r1.status === 0 && st.uploads.length === 1, "First run finishes and uploads the client's Command" + (r1.status ? "\n" + r1.out.slice(-600) : ""));
const k1 = { key: bind(st.uploads[0], "STUDIO_TEST_KEY"), seal: bind(st.uploads[0], "SEAL_KEY"), fleet: bind(st.uploads[0], "FLEET_TOKEN") };
const keysFile = path.join(root, "Client setups", "harbour-physio keys (KEEP PRIVATE).txt");
assert(fs.existsSync(keysFile) && (fs.statSync(keysFile).mode & 0o777) === 0o600, "The keys are saved privately on this Mac (only Ty's user can read them)");
const r2 = await runKit(root);
assert(r2.status === 0 && st.uploads.length === 2 && /Already branded on an earlier run/.test(r2.out), "A run again finishes and keeps the branding" + (r2.status ? "\n" + r2.out.slice(-600) : ""));
const k2 = { key: bind(st.uploads[1], "STUDIO_TEST_KEY"), seal: bind(st.uploads[1], "SEAL_KEY"), fleet: bind(st.uploads[1], "FLEET_TOKEN") };
assert(k1.key && k1.key === k2.key, "The run again uploads the same Studio key, so the security log still checks out");
assert(k1.seal && k1.seal === k2.seal, "The run again uploads the same SEAL_KEY, so saved keys in the vault still open");
assert(k1.fleet && k1.fleet === k2.fleet, "The run again keeps the same connect key");
assert(/keeping the keys from the first run/.test(r2.out), "The run again says it is keeping the first run's keys");
const p2 = priv(root);
assert(p2.includes("Backup access key (Studio key, needs their Telegram for codes): " + k1.key) && p2.includes(st.dbPass) && st.projects.length === 1, "The private details show the real key and the database password the project was made with");

// 2. No saved keys on this Mac, but their Command is already on Cloudflare: stop, don't replace its keys.
const root2 = mkRoot();
const r3 = await runKit(root2);
assert(r3.status !== 0 && st.uploads.length === 2 && /already on Cloudflare and this Mac doesn't have its keys/.test(r3.out), "With their Command already on Cloudflare and no saved keys, the kit stops before replacing them");
srv.close(); fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(root2, { recursive: true, force: true });

// 3. A kit-style setup on the client build reads as intact with the key it was set up with; a changed key is what
// made Test Academy's entry 1 read as changed.
const c = await startClient(new URL("../worker-client.mjs", import.meta.url).pathname, 0);
c.env.SETUP_TOKEN = "setup-tok";
c.DB.team_settings = c.DB.team_settings.filter((x) => x.key !== "setup_done");
// node http here, not fetch: an in-process fetch to localhost loops under schema/strict.mjs
const req = (pth, auth, body) => new Promise((ok, no) => { const q = http.request(c.origin + pth, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + auth, "Content-Type": "application/json" } }, (res) => { let d = ""; res.on("data", (x) => d += x); res.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} ok({ status: res.statusCode, json: j }); }); }); q.on("error", no); if (body) q.write(JSON.stringify(body)); q.end(); });
const s = await req("/api/v1/setup", "setup-tok", ({ tier: "growth", instance: { business_name: "Test Academy", owner_name: "Tess Tester", template: "courses_coaching" }, owner: { name: "Tess Tester" }, invites: [] }));
assert(s.status === 200, "Kit-style setup on the client build works");
const log = async () => (await req("/api/v1/members/admin/log", c.env.STUDIO_TEST_KEY)).json || {};
const l1 = await log();
assert(l1.intact === true && l1.checked === 1 && !l1.problem, "Right after setup the security log is intact (no warning on entry 1)");
const was = c.env.STUDIO_TEST_KEY; c.env.STUDIO_TEST_KEY = "a-new-key-from-a-run-again";
const l2 = await log();
assert(l2.intact === false && /Entry 1 was changed/.test(l2.problem || ""), "With a new key (what a run again used to upload) entry 1 reads as changed: the cause of the warning");
c.env.STUDIO_TEST_KEY = was;
await c.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
