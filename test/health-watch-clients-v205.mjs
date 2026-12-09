// v205 Outside health watch for every client Command (SHOULD 2e). The hourly GitHub "Health watch" now also reads each
// client's /api/v1/instance/health (list in the CLIENT_ORIGINS repository variable) and tells Ty, and only Ty, when a
// client's site, database or hourly run is down. Two client Commands ("Test Academy" and a second fake client) run on the
// REAL built worker with their own mocked Supabase; Telegram is mocked. All tokens are fake; nothing leaves this machine.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFile } from "node:child_process";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const FAKE_BOT = "000000:FAKE-health-bot-token-not-real", TY_CHAT = "123456789";

// ---- two client Commands: same real worker, separate databases ----
const db = { a: { down: false, cronAt: null, hits: 0 }, b: { down: false, cronAt: null, hits: 0 } };
globalThis.fetch = async (u) => { u = String(u?.url || u);
  const k = u.includes("sb-academy.test") ? "a" : u.includes("sb-other.test") ? "b" : null;
  if (k) { const d = db[k]; d.hits++;
    if (d.down) return new Response("down", { status: 503 });
    if (u.includes("key=eq.cron_health")) return Response.json(d.cronAt ? [{ key: "cron_health", value: { at: d.cronAt } }] : []);
    return Response.json([]); }
  if (u.includes("api.telegram.org")) throw new Error("the worker must not message anyone in this test");
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", FLEET_TOKEN: "fake-fleet" };
const envA = { ...base, SUPABASE_URL: "https://sb-academy.test", PUBLIC_ORIGIN: "https://test-academy.example.test", TELEGRAM_BOT_TOKEN: "111:FAKE-academy-bot" };
const envB = { ...base, SUPABASE_URL: "https://sb-other.test", PUBLIC_ORIGIN: "https://other-client.example.test", TELEGRAM_BOT_TOKEN: "222:FAKE-other-bot" };
const down = { a: false, b: false };
const sent = []; let tgMode = "ok"; const asked = [];
const watchFetch = async (u, init = {}) => { u = String(u); asked.push(u);
  if (u.startsWith("https://tg.test/")) { sent.push({ u, body: JSON.parse(init.body) });
    if (tgMode === "down") throw new Error("connect ECONNREFUSED"); return Response.json({ ok: true }); }
  const k = u.startsWith("https://test-academy.example.test/") ? "a" : u.startsWith("https://other-client.example.test/") ? "b" : null;
  if (k) { if (down[k]) throw new Error("getaddrinfo ENOTFOUND"); return w.fetch(new Request(u, { headers: init.headers }), k === "a" ? envA : envB, { waitUntil() {} }); }
  throw new Error("unexpected call " + u); };

const { watchClients, parseOrigins } = await import(new URL("../scripts/watch-health.mjs", import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "health-v205-"));
const H = 3600e3, T0 = Date.parse("2026-12-10T03:23:00Z");
const LIST = "https://test-academy.example.test, other-client.example.test\nhttps://test-academy.example.test/";
const wenv = (o = {}) => ({ CLIENT_ORIGINS: LIST, DEPLOY_ALERT_TELEGRAM_TOKEN: FAKE_BOT, DEPLOY_ALERT_CHAT_ID: TY_CHAT, TELEGRAM_API: "https://tg.test", STATE_DIR: dir, RETRY_MS: "1", RUN_URL: "https://github.com/x/y/actions/runs/7", NOW_MS: String(T0), ...o });
const logs = []; const origLog = console.log;
const run = async (o) => { console.log = (...a) => logs.push(a.join(" ")); try { return await watchClients(wenv(o), watchFetch); } finally { console.log = origLog; } };
const minsAgo = (m) => new Date(Date.now() - m * 6e4).toISOString();

// 0. The list: commas/new lines, bare hosts become https, duplicates and unsafe entries dropped
const po = parseOrigins("a.test, https://a.test/\nhttp://plain.test https://u:p@x.test https://b.test/path https://c.test ftp://d.test");
assert(po.origins.join(",") === "https://a.test,https://c.test" && po.skipped.length === 4, "Client list: plain https addresses only, duplicates once; http, credentials, paths and other schemes skipped");
assert(parseOrigins(Array.from({ length: 60 }, (_, i) => "c" + i + ".test").join(",")).origins.length === 50, "...at most 50 clients per run");

// 1. Both healthy: nothing sent; each client's own database is read (not the other's)
db.a.cronAt = minsAgo(15); db.b.cronAt = minsAgo(30);
let r = await run();
assert(r.checked === 2 && !r.sent && sent.length === 0, "Two healthy client Commands: both checked, nothing sent");
assert(db.a.hits > 0 && db.b.hits > 0, "...each client's health came from its own database");
// 2. Test Academy's hourly run stops: one alert to Ty, naming that client only
db.a.cronAt = minsAgo(190); r = await run({ NOW_MS: String(T0 + H) });
assert(r.sent && sent.length === 1 && sent[0].body.chat_id === TY_CHAT && sent[0].u === "https://tg.test/bot" + FAKE_BOT + "/sendMessage", "Test Academy's hourly run stopped: Ty gets one Telegram alert on his own chat");
const t1 = sent[0].body.text;
assert(/Client Command test-academy\.example\.test hasn't done its hourly run for 3 hours/.test(t1) && /that client's own worker/.test(t1) && /actions\/runs\/7/.test(t1), "...naming the client, what's wrong, where to look and the run link");
assert(!/other-client/.test(t1), "...and saying nothing about the other client");
// 3. Alerts never use a client's bot or chat
assert(!asked.some((u) => /FAKE-academy-bot|FAKE-other-bot|api\.telegram\.org/.test(u)), "Client alerts go only to Ty's alert bot, never through a client's own Telegram bot");
// 4. Next hour, same: no repeat. The other client breaking now is alerted on its own, the first one isn't repeated
r = await run({ NOW_MS: String(T0 + 2 * H) });
assert(!r.message && sent.length === 1, "Same problem an hour later: no repeat");
db.b.down = true; r = await run({ NOW_MS: String(T0 + 3 * H) });
assert(sent.length === 2 && /other-client\.example\.test is up but can't read its database/.test(sent[1].body.text) && !/test-academy/.test(sent[1].body.text), "Second client's database goes down: alerted on its own; the first client's known problem isn't repeated");
assert(!/Command's own alert should also have reached you/.test(sent[1].body.text), "...without claiming the client's own alert reached Ty (it goes to the client)");
// 5. Both fixed in the same hour: ONE message with both "back to normal"
db.a.cronAt = minsAgo(3); db.b.down = false; db.b.cronAt = minsAgo(3); r = await run({ NOW_MS: String(T0 + 4 * H) });
assert(sent.length === 3 && /Client Commands: 2 changes/.test(sent[2].body.text) && (sent[2].body.text.match(/back to normal/g) || []).length === 2, "Both back in the same hour: one message holding both");
// 6. An outage hitting every client is ONE alert, not one per client
down.a = down.b = true; r = await run({ NOW_MS: String(T0 + 5 * H) });
assert(sent.length === 4 && (sent[3].body.text.match(/doesn't answer/g) || []).length === 2, "Every client unreachable at once: one combined alert");
// 7. Telegram down: no crash, token never printed, alerts kept for next run
down.a = down.b = false; db.a.cronAt = minsAgo(2); db.b.cronAt = minsAgo(2); await run({ NOW_MS: String(T0 + 6 * H) }); // recover
db.b.cronAt = null; tgMode = "down"; logs.length = 0; r = await run({ NOW_MS: String(T0 + 7 * H) });
assert(!r.sent && !logs.join("\n").includes(FAKE_BOT), "Telegram unreachable: no crash and the bot token is never printed");
tgMode = "ok"; const n = sent.length; r = await run({ NOW_MS: String(T0 + 8 * H) });
assert(r.sent && sent.length === n + 1 && /other-client\.example\.test has no record of its hourly run/.test(sent.at(-1).body.text), "...the undelivered client alert is sent on the next run");
// 8. Each client has its own memory file
const files = fs.readdirSync(dir).sort();
assert(files.join(",") === "client-other-client.example.test.json,client-test-academy.example.test.json", "Each client keeps its own memory (one file per web address)");
// 9. Studio's own address in the list is skipped (the Studio step already checks it); nothing listed: quiet
r = await run({ CLIENT_ORIGINS: "https://studioflowandsystems.app", NOW_MS: String(T0 + 9 * H) });
assert(r.checked === 0, "Studio's own address in the client list isn't checked twice");
r = await run({ CLIENT_ORIGINS: "", NOW_MS: String(T0 + 9 * H) });
assert(r.checked === 0 && r.reason === "no clients", "No CLIENT_ORIGINS set: nothing checked, nothing sent");
// 10. Workflow step always exits 0, even if a client can't be reached
const code = await new Promise((res) => execFile("node", [path.join(ROOT, "scripts/watch-health.mjs"), "clients"], { cwd: dir, env: { PATH: process.env.PATH, CLIENT_ORIGINS: "https://127.0.0.1:9", RETRY_MS: "1", HEALTH_TIMEOUT_MS: "2000" } }, (e) => res(e ? e.code : 0)));
assert(code === 0, "watch-health.mjs clients exits 0 as a workflow step");
// ---- workflow wiring ----
const wf = fs.readFileSync(path.join(ROOT, ".github/workflows/health-watch.yml"), "utf8");
assert(/CLIENT_ORIGINS: \$\{\{ vars\.CLIENT_ORIGINS \}\}/.test(wf) && /node scripts\/watch-health\.mjs clients/.test(wf), "Health watch checks the client list from the CLIENT_ORIGINS repository variable");
assert((wf.match(/DEPLOY_ALERT_CHAT_ID: \$\{\{ secrets\.DEPLOY_ALERT_CHAT_ID \}\}/g) || []).length === 2 && !/TELEGRAM_BOT_TOKEN|CLOUDFLARE|wrangler/i.test(wf), "...alerts go to Ty's alert chat; no client bot, no Cloudflare secrets");
fs.rmSync(dir, { recursive: true, force: true });
console.log("client health watch: all passed");
