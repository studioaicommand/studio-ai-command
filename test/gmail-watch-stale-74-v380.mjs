// v380 (SHOULD 74) The Gmail watch notices when it stops. The owner's Google script posts every 10 minutes; if it stops
// (Google sign-in revoked, trigger deleted, quota, password change) Settings must stop saying Connected once the last
// post is over an hour old, and the owner gets one calm Telegram after 3 hours (not again the next hour), cleared when
// posts resume. A watch that was never set up never alerts. Runs on the client build and on Studio's own build.
// Failed on v379: Settings said Connected 4 hours after the last post and no Telegram was sent.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
// a controllable clock (Date.now and new Date()), started at 7:05am Brisbane and kept inside the day, so no message is held for quiet hours
const RD = Date; let off = RD.UTC(2026, 11, 17, 21, 5, 0) - RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } };
const H = 36e5;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const builds = process.argv[2] ? [process.argv[2]] : [path.join(ROOT, "worker-client.mjs"), path.join(ROOT, "worker.mjs")];
for (const WP of builds) {
  const label = WP.endsWith("worker-client.mjs") ? "client build" : "Studio's build";
  off = RD.UTC(2026, 11, 17, 21, 5, 0) - RD.now();
  const S = await L.startClient(WP, 20000 + Math.floor(Math.random() * 20000));
  S.DB.team_settings = (S.DB.team_settings || []).filter((x) => !/^gmail_watch/.test(x.key)); // the mock database is shared by both builds
  const w = (await import(WP + "?ui")).default;
  const tg = [];
  L.hooks.before = async (u, m, init) => { if (u.includes("api.telegram.org") && /sendMessage/.test(u)) tg.push(String(init?.body || "")); return null; };
  const quiet = () => tg.filter((t) => /Gmail watch has gone quiet/.test(t));
  const post = (p, body) => new Promise((res, rej) => { const u = new URL(S.origin + p), data = JSON.stringify(body); const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data) } }, (rs) => { let b = ""; rs.on("data", (c) => b += c); rs.on("end", () => { let j = {}; try { j = JSON.parse(b); } catch {} res({ s: rs.statusCode, j }); }); }); r.on("error", rej); r.write(data); r.end(); });
  const waits = [], ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
  const hourly = async () => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now(), cron: "15 * * * *" }, S.env, ctx); await Promise.all(waits); };
  const job = async () => ((await S.call("/api/v1/team/cron-health")) || {}).steps?.["Gmail watch"] || null;
  try {
    // never set up: hours pass, nothing is said
    await hourly(); off += 3.5 * H; await hourly();
    ok(!quiet().length, label + ": a Gmail watch that was never set up never alerts");
    const g0 = await S.call("/api/v1/team/gmail-watch");
    ok(!g0.connected && !g0.stale && !g0.last, label + ": ...and Settings says Not connected yet");
    const hookPath = new URL(g0.hook).pathname;
    let r = await post(hookPath, { new: [], waiting: [] });
    ok(r.s === 200, label + ": the script posts once");
    ok((await S.call("/api/v1/team/gmail-watch")).connected === true, label + ": Settings says Connected straight after a post");
    off += 50 * 6e4;
    ok((await S.call("/api/v1/team/gmail-watch")).connected === true, label + ": ...and still Connected 50 minutes later");
    off += 30 * 6e4; // 80 minutes
    let g = await S.call("/api/v1/team/gmail-watch");
    ok(!g.connected && g.stale && g.last, label + ": over an hour with no post: Settings no longer says Connected, it says when Gmail was last heard from");
    await hourly();
    ok(!quiet().length, label + ": no Telegram yet at 80 minutes");
    off += 160 * 6e4; // 4 hours since the post
    await hourly();
    ok(quiet().length === 1, label + ": 4 hours with no post: the owner gets one calm Telegram (" + quiet().length + ")");
    ok(/startCommandWatch/.test(quiet()[0] || "") && !/\bTy\b|Studio Flow|Brazel/.test(quiet()[0] || ""), label + ": ...which says how to start it again, in the owner's own words");
    const j = await job();
    ok(j && j.s === "ok", label + ": the Gmail watch job shows as healthy in Health, not failing (" + JSON.stringify(j) + ")");
    off += H; await hourly();
    ok(quiet().length === 1, label + ": not again on the next hourly run");
    r = await post(hookPath, { new: [], waiting: [] });
    g = await S.call("/api/v1/team/gmail-watch");
    ok(r.s === 200 && g.connected && !g.stale, label + ": posts resume: Settings says Connected again");
    off += H; await hourly();
    ok(quiet().length === 1, label + ": ...and no alert while it is posting");
    off += 4 * H; await hourly();
    ok(quiet().length === 2, label + ": a later silence is told once again (" + quiet().length + ")");
  } finally { L.hooks.before = null; await S.close(); }
}
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("gmail watch going quiet: all passed");
