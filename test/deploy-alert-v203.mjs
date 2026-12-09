// v203 Ty is told on Telegram when Deploy Command fails, stops or rolls back (SHOULD 2c).
// Runs the real scripts/deploy.mjs against a local fake Cloudflare + live site, then scripts/notify-deploy.mjs
// against a mocked Telegram. All tokens here are fake; nothing leaves this machine.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import http from "node:http";
import { execFile } from "node:child_process";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const ROOT = new URL("..", import.meta.url).pathname;
const DEPLOY = path.join(ROOT, "scripts/deploy.mjs"), NOTIFY = path.join(ROOT, "scripts/notify-deploy.mjs");
const OLD = "// old\n" + "x".repeat(600000) + '\nvar APP = { "v": "aaaaaaaaaa" };';
const NEW = "// new\n" + "y".repeat(600000) + '\nvar APP = { "v": "bbbbbbbbbb" };';
const FAKE_BOT = "000000:FAKE-test-bot-token-not-real", FAKE_CF = "fake-cf-token-not-real";

// ---- fake Cloudflare + live site ----
let st;
const reset = (o = {}) => { st = { live: OLD, uploads: [], backupStatus: 200, failUploadNo: 0, newNeverLive: false, dbDown: false, ...o }; };
const verOf = (s) => (s.match(/"v": "([0-9a-f]+)"/) || [])[1] || "";
const srv = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks).toString();
  const u = req.url;
  if (u.endsWith("/workers/scripts/studio-intelligence-core-cb9c/content/v2")) { res.writeHead(st.backupStatus, { "content-type": "application/javascript" }); return res.end(st.backupStatus === 200 ? st.live : "nope"); }
  if (u.endsWith("/workers/scripts/studio-intelligence-core-cb9c/content") && req.method === "PUT") {
    st.uploads.push(body.includes("bbbbbbbbbb") ? "new" : "old");
    if (st.failUploadNo === st.uploads.length) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ success: false, errors: [{ message: "Script too large" }] })); }
    st.live = body.includes("bbbbbbbbbb") ? NEW : OLD;
    res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ success: true }));
  }
  if (u === "/app/app.js") { const v = st.newNeverLive ? "aaaaaaaaaa" : verOf(st.live); res.writeHead(200, { etag: 'W/"' + v + '"' }); return res.end("js"); }
  if (u === "/command-next") { res.writeHead(200); return res.end("ok"); }
  if (u === "/api/v1/instance/health") { res.writeHead(st.dbDown ? 503 : 200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: !st.dbDown, db: !st.dbDown })); }
  res.writeHead(404); res.end();
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + srv.address().port;
const work = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-v203-")); fs.writeFileSync(path.join(work, "worker.mjs"), NEW);
const runDeploy = (env = {}) => new Promise((resolve) => {
  fs.rmSync(path.join(work, "backup"), { recursive: true, force: true });
  execFile("node", [DEPLOY, "worker.mjs"], { cwd: work, env: { PATH: process.env.PATH, CF_API: BASE + "/client/v4", ORIGIN: BASE, POLL_MS: "1", CLOUDFLARE_API_TOKEN: FAKE_CF, CLOUDFLARE_ACCOUNT_ID: "acc-test", ...env } },
    (err, stdout, stderr) => { let result = null; try { result = JSON.parse(fs.readFileSync(path.join(work, "backup/deploy-result.json"), "utf8")); } catch {} resolve({ code: err ? err.code : 0, out: stdout + stderr, result }); });
});

// 1. Happy path: live, recorded as live
reset(); let d = await runDeploy();
assert(d.code === 0 && d.result?.stage === "live" && d.result.version === "bbbbbbbbbb", "A good deploy is recorded as live");
assert(!JSON.stringify(d.result).includes(FAKE_CF), "The result file holds no Cloudflare token");
// 2. New version never passes its check: rolled back, recorded
reset({ dbDown: true }); d = await runDeploy();
assert(d.code === 1 && d.result?.stage === "rolled_back" && st.live === OLD && st.uploads.join() === "new,old", "A deploy that fails its health check is rolled back and recorded as rolled_back");
// 3. Rollback upload also fails: restore_failed
reset({ newNeverLive: true, failUploadNo: 2 }); d = await runDeploy();
assert(d.code === 1 && d.result?.stage === "restore_failed" && /too large/.test(d.result.detail), "A failed restore is recorded as restore_failed with Cloudflare's reason");
// 4. Can't get a backup: nothing changed
reset({ backupStatus: 500 }); d = await runDeploy();
assert(d.code === 1 && d.result?.stage === "backup_failed" && st.uploads.length === 0, "No backup means nothing is uploaded, recorded as backup_failed");
// 5. Upload refused: nothing changed
reset({ failUploadNo: 1 }); d = await runDeploy();
assert(d.code === 1 && d.result?.stage === "upload_failed" && st.live === OLD, "A refused upload leaves live unchanged, recorded as upload_failed");
// 6. Missing secrets
reset(); d = await runDeploy({ CLOUDFLARE_API_TOKEN: "" });
assert(d.code === 1 && d.result?.stage === "config" && st.uploads.length === 0, "Missing Cloudflare secrets are recorded as config");

// ---- notifier ----
const { deployMessage, notify } = await import(new URL("../scripts/notify-deploy.mjs", import.meta.url));
const sent = []; let tgMode = "ok";
const tgFetch = async (u, init) => { sent.push({ u: String(u), body: JSON.parse(init.body) });
  if (tgMode === "down") throw new Error("connect ECONNREFUSED " + String(u)); // error text includes the token: must be hidden
  if (tgMode === "refuse") return new Response(JSON.stringify({ ok: false }), { status: 403 });
  return Response.json({ ok: true }); };
const file = (stage, extra = {}) => { const f = path.join(work, "r-" + stage + ".json"); fs.writeFileSync(f, JSON.stringify({ stage, detail: "x", origin: "https://studioflowandsystems.app", ...extra })); return f; };
const env = (o) => ({ DEPLOY_ALERT_TELEGRAM_TOKEN: FAKE_BOT, DEPLOY_ALERT_CHAT_ID: "123456789", TELEGRAM_API: "https://tg.test", RUN_URL: "https://github.com/x/y/actions/runs/1", COMMIT: "abcdef1234567", JOB_STATUS: "failure", DEPLOY_RESULT_FILE: path.join(work, "none.json"), ...o });
const logs = []; const origLog = console.log; const quiet = async (fn) => { console.log = (...a) => logs.push(a.join(" ")); try { return await fn(); } finally { console.log = origLog; } };

// 7. Rolled back -> Telegram to Ty's chat, plain words
let r = await quiet(() => notify(env({ DEPLOY_RESULT_FILE: file("rolled_back") }), tgFetch));
assert(r.sent && sent.length === 1 && sent[0].u === "https://tg.test/bot" + FAKE_BOT + "/sendMessage" && sent[0].body.chat_id === "123456789", "A rollback messages Ty's chat through the bot");
assert(/rolled back/.test(sent[0].body.text) && /previous version was put back/.test(sent[0].body.text) && /abcdef1/.test(sent[0].body.text) && /actions\/runs\/1/.test(sent[0].body.text), "...saying it rolled back, which commit, and the run link");
// 8. Restore failed -> urgent with exact steps
sent.length = 0; r = await quiet(() => notify(env({ DEPLOY_RESULT_FILE: file("restore_failed") }), tgFetch));
assert(r.sent && /URGENT/.test(sent[0].body.text) && /live-before-deploy\.js/.test(sent[0].body.text), "A failed restore is URGENT and says exactly how to restore by hand");
// 9. Tests failed (deploy never ran) -> live unchanged
sent.length = 0; r = await quiet(() => notify(env({ TESTS_OUTCOME: "failure" }), tgFetch));
assert(r.sent && /tests failed/.test(sent[0].body.text) && /unchanged/.test(sent[0].body.text), "Failing tests: Ty hears nothing was deployed and live is unchanged");
// 10. Stopped before changing anything; config gives the fix
for (const s of ["backup_failed", "upload_failed", "config"]) { sent.length = 0; await quiet(() => notify(env({ DEPLOY_RESULT_FILE: file(s) }), tgFetch)); assert(/stopped before changing anything/.test(sent[0].body.text) && /unchanged/.test(sent[0].body.text), "Stopped at " + s + ": says live is unchanged"); }
assert(/CLOUDFLARE_API_TOKEN/.test(deployMessage({ result: { stage: "config" } })), "Missing secrets: the message names the secrets to add");
// 11. Crash with no result, and cancelled
assert(/failed before the deploy finished/.test(deployMessage({ result: null, jobStatus: "failure", testsOutcome: "success" })), "A crash without a result still tells Ty to check the site");
assert(/cancelled/.test(deployMessage({ result: null, jobStatus: "cancelled" })), "A cancelled run is reported");
// 12. Success sends nothing
sent.length = 0; r = await quiet(() => notify(env({ JOB_STATUS: "success", DEPLOY_RESULT_FILE: file("live") }), tgFetch));
assert(!r.sent && sent.length === 0, "A good deploy sends nothing");
// 13. No secrets -> prints only, never calls Telegram
sent.length = 0; r = await quiet(() => notify(env({ DEPLOY_ALERT_TELEGRAM_TOKEN: "", DEPLOY_RESULT_FILE: file("rolled_back") }), tgFetch));
assert(!r.sent && r.reason === "no secrets" && sent.length === 0, "Without the alert secrets nothing is sent (message only printed)");
// 14. Telegram down or refusing: no crash, token never printed
logs.length = 0; tgMode = "down"; r = await quiet(() => notify(env({ DEPLOY_RESULT_FILE: file("rolled_back") }), tgFetch));
assert(!r.sent && r.reason === "telegram unreachable" && !logs.join("\n").includes(FAKE_BOT), "Telegram unreachable: no crash and the bot token is never printed");
tgMode = "refuse"; r = await quiet(() => notify(env({ DEPLOY_RESULT_FILE: file("rolled_back") }), tgFetch));
assert(!r.sent && r.reason === "telegram refused", "Telegram refusing: reported, no crash");
// 15. As a workflow step it always exits 0 (never makes things worse), even with nothing to read
const code = await new Promise((res) => execFile("node", [NOTIFY], { cwd: work, env: { PATH: process.env.PATH, JOB_STATUS: "failure", TESTS_OUTCOME: "failure" } }, (e) => res(e ? e.code : 0)));
assert(code === 0, "notify-deploy.mjs exits 0 as a workflow step");

// ---- workflow wiring ----
const wf = fs.readFileSync(path.join(ROOT, ".github/workflows/deploy.yml"), "utf8");
const step = wf.slice(wf.indexOf("Tell Ty if the deploy failed"), wf.indexOf("actions/upload-artifact"));
assert(step.length > 0 && wf.indexOf("node scripts/deploy.mjs") < wf.indexOf("Tell Ty if the deploy failed"), "Deploy workflow has the alert step after the deploy");
assert(/if: failure\(\) \|\| cancelled\(\)/.test(step) && /continue-on-error: true/.test(step) && /node scripts\/notify-deploy\.mjs/.test(step), "...it runs only on failure or cancel and can't fail the run itself");
assert(/\$\{\{ secrets\.DEPLOY_ALERT_TELEGRAM_TOKEN \}\}/.test(step) && /\$\{\{ secrets\.DEPLOY_ALERT_CHAT_ID \}\}/.test(step) && /steps\.tests\.outcome/.test(step) && /id: tests/.test(wf), "...reads its token and chat from GitHub secrets (none in the repo) and knows if the tests failed");
assert(!/workflow_dispatch[\s\S]*push:/.test(wf) && /confirm == 'DEPLOY'/.test(wf), "Deploy still only runs when Ty types DEPLOY");
srv.close(); fs.rmSync(work, { recursive: true, force: true });
console.log("deploy-alert: all passed");
