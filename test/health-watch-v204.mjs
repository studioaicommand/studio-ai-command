// v204 Outside health watch (SHOULD 2d): a GitHub workflow checks Studio's Command every hour and tells Ty on Telegram
// when the site is down, the database is down or the hourly run has stopped. The watch script reads the REAL built
// worker's /api/v1/instance/health (mocked Supabase); Telegram is mocked. All tokens are fake; nothing leaves this machine.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFile } from "node:child_process";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const FAKE_BOT = "000000:FAKE-health-bot-token-not-real";

// ---- the real worker behind a mocked Supabase ----
let dbDown = false, cronAt = null;
globalThis.fetch = async (u) => { u = String(u?.url || u);
  if (u.includes("sb-studio.test")) {
    if (dbDown) return new Response("down", { status: 503 });
    if (u.includes("key=eq.cron_health")) return Response.json(cronAt ? [{ key: "cron_health", value: { at: cronAt } }] : []);
    return Response.json([]);
  }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", PUBLIC_ORIGIN: "https://studio.test" };
let siteDown = false, siteBroken = false;
const sent = []; let tgMode = "ok";
const watchFetch = async (u, init = {}) => { u = String(u);
  if (u.startsWith("https://tg.test/")) { sent.push({ u, body: JSON.parse(init.body) });
    if (tgMode === "down") throw new Error("connect ECONNREFUSED " + u);
    return tgMode === "refuse" ? new Response(JSON.stringify({ ok: false }), { status: 403 }) : Response.json({ ok: true }); }
  if (u.startsWith("https://studio.test/")) {
    if (siteDown) throw new Error("getaddrinfo ENOTFOUND studio.test");
    if (siteBroken) return new Response("<html>Error 1101 Worker threw exception</html>", { status: 500 });
    return w.fetch(new Request(u, { headers: init.headers }), env, { waitUntil() {} });
  }
  throw new Error("unexpected call " + u); };

const { watch, diagnose, decide } = await import(new URL("../scripts/watch-health.mjs", import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "health-v204-")), STATE = path.join(dir, "state.json");
const H = 3600e3, T0 = Date.parse("2026-12-10T01:23:00Z");
const wenv = (o = {}) => ({ ORIGIN: "https://studio.test", DEPLOY_ALERT_TELEGRAM_TOKEN: FAKE_BOT, DEPLOY_ALERT_CHAT_ID: "123456789", TELEGRAM_API: "https://tg.test", STATE_FILE: STATE, RETRY_MS: "1", RUN_URL: "https://github.com/x/y/actions/runs/9", NOW_MS: String(T0), ...o });
const logs = []; const origLog = console.log;
const run = async (o) => { console.log = (...a) => logs.push(a.join(" ")); try { return await watch(wenv(o), watchFetch); } finally { console.log = origLog; } };
const minsAgo = (m) => new Date(Date.now() - m * 6e4).toISOString();

// 1. Healthy: nothing sent
cronAt = minsAgo(20); let r = await run();
assert(!r.problem && !r.message && sent.length === 0, "Healthy Command (hourly run 20 min ago): nothing is sent");
// 2. Hourly run stopped (3 hours old): one alert, plain words, the fix and the run link
cronAt = minsAgo(185); r = await run();
assert(r.problem?.code === "stale" && r.sent && sent.length === 1 && sent[0].body.chat_id === "123456789" && sent[0].u === "https://tg.test/bot" + FAKE_BOT + "/sendMessage", "Hourly run 3 hours old: Ty gets one Telegram alert");
assert(/hasn't done its hourly run for 3 hours/.test(sent[0].body.text) && /Triggers/.test(sent[0].body.text) && /actions\/runs\/9/.test(sent[0].body.text), "...saying what's wrong, where to look and the run link");
// 3. Next hour, same problem: no repeat; after 6 hours a reminder
r = await run({ NOW_MS: String(T0 + H) });
assert(!r.message && sent.length === 1, "Same problem an hour later: no repeat message");
r = await run({ NOW_MS: String(T0 + 6 * H + 60e3) });
assert(r.sent && sent.length === 2 && /Still a problem/.test(sent[1].body.text) && /since 6 hours ago/.test(sent[1].body.text), "Still broken after 6 hours: one reminder, saying how long");
// 4. Fixed: back to normal, once
cronAt = minsAgo(5); r = await run({ NOW_MS: String(T0 + 7 * H) });
assert(r.sent && sent.length === 3 && /back to normal/.test(sent[2].body.text), "Hourly run back: Ty hears it's back to normal");
r = await run({ NOW_MS: String(T0 + 8 * H) });
assert(!r.message && sent.length === 3, "...and nothing more while it stays healthy");
// 5. Database down: the worker answers 503 db:false -> database alert (a different problem alerts straight away)
dbDown = true; r = await run({ NOW_MS: String(T0 + 9 * H) });
assert(r.problem?.code === "db_down" && /can't read its database/.test(sent.at(-1).body.text) && /Supabase/.test(sent.at(-1).body.text), "Database down: alert names the database and Supabase");
cronAt = minsAgo(500); dbDown = false; r = await run({ NOW_MS: String(T0 + 9 * H + 60e3) });
assert(r.problem?.code === "stale" && /🚨/.test(sent.at(-1).body.text) && !/Still/.test(sent.at(-1).body.text), "A new kind of problem is alerted straight away, not held as a reminder");
// 6. Site doesn't answer, or the worker throws: alerted (after one retry)
siteDown = true; r = await run({ NOW_MS: String(T0 + 10 * H) });
assert(r.problem?.code === "unreachable" && /doesn't answer/.test(sent.at(-1).body.text), "Site unreachable: alert");
siteDown = false; siteBroken = true; r = await run({ NOW_MS: String(T0 + 11 * H) });
assert(r.problem?.code === "bad_answer" && /HTTP 500/.test(sent.at(-1).body.text) && /roll back/.test(sent.at(-1).body.text), "Worker erroring (HTTP 500): alert with the roll-back pointer");
siteBroken = false;
// 7. A Command with no hourly run on record at all
cronAt = null; r = await run({ NOW_MS: String(T0 + 12 * H) });
assert(r.problem?.code === "never_ran" && /Triggers/.test(sent.at(-1).body.text), "No hourly run on record: alert to check the cron trigger");
// 8. One blip that clears on the retry is not an alert
cronAt = minsAgo(10); fs.rmSync(STATE, { force: true });
let calls = 0; const blip = async (u, i) => { if (String(u).startsWith("https://studio.test/") && calls++ === 0) throw new Error("socket hang up"); return watchFetch(u, i); };
const n = sent.length; console.log = (...a) => logs.push(a.join(" "));
try { r = await watch(wenv({ NOW_MS: String(T0 + 13 * H) }), blip); } finally { console.log = origLog; }
assert(!r.problem && sent.length === n && calls === 2, "A single blip that answers on the retry is not an alert");
// 9. Telegram down: no crash, token never printed, and the alert is tried again next hour
cronAt = minsAgo(300); tgMode = "down"; logs.length = 0; r = await run({ NOW_MS: String(T0 + 14 * H) });
assert(!r.sent && r.reason === "telegram unreachable" && !logs.join("\n").includes(FAKE_BOT), "Telegram unreachable: no crash and the bot token is never printed");
tgMode = "ok"; r = await run({ NOW_MS: String(T0 + 15 * H) });
assert(r.sent && /hourly run/.test(sent.at(-1).body.text), "...the undelivered alert is sent on the next run");
// 10. Without the secrets nothing is sent (message only printed)
cronAt = minsAgo(5); await run({ NOW_MS: String(T0 + 16 * H) }); // recover
cronAt = minsAgo(400); const before = sent.length;
r = await run({ NOW_MS: String(T0 + 17 * H), DEPLOY_ALERT_TELEGRAM_TOKEN: "" });
assert(!r.sent && r.reason === "no secrets" && sent.length === before, "No alert secrets: nothing sent, message only printed");
// 11. The health answer the watch reads holds no business data
cronAt = minsAgo(5); const hr = await w.fetch(new Request("https://studio.test/api/v1/instance/health"), env, { waitUntil() {} }); const hj = await hr.json();
assert(Object.keys(hj).sort().join(",") === "client_copy,db,hourly_run_minutes_ago,ok,version" && hj.hourly_run_minutes_ago === 5, "Health answer has only status fields (the watch reads hourly_run_minutes_ago)");
// 12. Pure helpers: threshold is 2 hours
assert(diagnose({ status: 200, body: { ok: true, db: true, hourly_run_minutes_ago: 119 } }, {}) === null && diagnose({ status: 200, body: { ok: true, db: true, hourly_run_minutes_ago: 121 } }, {})?.code === "stale", "Over 2 hours counts as stopped; under doesn't");
assert(decide(null, null).message === null, "First ever run, healthy: silent");
// 13. As a workflow step it always exits 0, even when the site can't be reached at all
const code = await new Promise((res) => execFile("node", [path.join(ROOT, "scripts/watch-health.mjs")], { cwd: dir, env: { PATH: process.env.PATH, ORIGIN: "http://127.0.0.1:9", RETRY_MS: "1", HEALTH_TIMEOUT_MS: "2000" } }, (e) => res(e ? e.code : 0)));
assert(code === 0 && fs.existsSync(path.join(dir, ".health-watch/state.json")), "watch-health.mjs exits 0 as a workflow step and leaves its state file for the cache");

// ---- workflow wiring ----
const wf = fs.readFileSync(path.join(ROOT, ".github/workflows/health-watch.yml"), "utf8");
assert(/schedule:\s*\n\s*- cron: "\d+ \* \* \* \*"/.test(wf), "Health watch runs every hour on a schedule");
assert(/ORIGIN: https:\/\/studioflowandsystems\.app/.test(wf) && /node scripts\/watch-health\.mjs/.test(wf), "...checks Studio's own Command with the watch script");
assert(/\$\{\{ secrets\.DEPLOY_ALERT_TELEGRAM_TOKEN \}\}/.test(wf) && /\$\{\{ secrets\.DEPLOY_ALERT_CHAT_ID \}\}/.test(wf) && !/\d{6,}:[A-Za-z0-9_-]{20,}/.test(wf), "...reads its Telegram token and chat from GitHub secrets (none in the repo)");
assert(/actions\/cache\/restore@v4/.test(wf) && /actions\/cache\/save@v4/.test(wf) && /path: \.health-watch/.test(wf), "...remembers the last result between runs (no repeat alerts)");
assert(!/CLOUDFLARE|deploy\.mjs|wrangler/i.test(wf) && /contents: read/.test(wf), "...is read-only: no Cloudflare secrets, never deploys");
fs.rmSync(dir, { recursive: true, force: true });
console.log("health watch: all passed");
