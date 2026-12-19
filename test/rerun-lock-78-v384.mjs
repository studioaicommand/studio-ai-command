// v384 (SHOULD 78) an approved "Run again" card (Claude link rerun_job, v311) never runs a job at the same time as the
// hourly run or another rerun of the same job. Client build (worker-client.mjs, fake client "Test Academy"), everything
// mocked. The Inbox sweep is held mid-run (its GoHighLevel search waits) to make the overlap happen for sure:
// (1) a rerun approved while the hourly run is in the Inbox sweep runs nothing, says why, and leaves the streak alone;
// (2) the hourly run leaves out a job a rerun is already running (as not due, streak kept) and runs the rest;
// (3) a second rerun of the same job while the first runs is refused; (4) a claim the database won't save runs nothing;
// (5) every claim is gone afterwards, and a rerun with nothing else running still works.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => (d += c)); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let sweeps = 0, hold = null, claimDown = false;
hooks.before = async (u, m, init) => {
  if (claimDown && u.includes("sb-academy.test") && u.includes("team_settings") && m === "POST" && String(init?.body || "").includes("cronrun:")) return new Response("Service Unavailable", { status: 503 });
  if (u.includes("leadconnectorhq.com") && /\/conversations\/search/.test(u)) { sweeps++; if (hold) await hold.p; }
  return null;
};
const gate = () => { let open; const p = new Promise((r) => (open = r)); hold = { p, open: () => { hold = null; open(); } }; return hold; };
const until = async (f, ms = 15000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) return false; await sleep(20); } return true; };
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const rerun = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "rerun_job", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return j; };
const card = (id) => (S.DB.team_actions || []).find((a) => a.id === id);
const pendingCard = () => (S.DB.team_actions || []).find((a) => a.type === "rerun_job" && a.status === "pending");
const health = () => S.DB.team_settings.find((r) => r.key === "cron_health")?.value;
// the Inbox sweep skips itself for 4 minutes after a run, so each part starts from a sweep that hasn't run lately
const fresh = () => { const i = S.DB.team_settings.findIndex((r) => r.key === "inbox_sweep"); if (i >= 0) S.DB.team_settings.splice(i, 1); };
const claims = () => S.DB.team_settings.filter((r) => typeof r.key === "string" && r.key.startsWith("cronrun:"));
const seedHealth = () => {
  const v = { at: "2026-12-16T14:00:00.000Z", took_ms: 9000, steps: { "Inbox sweep": { s: "fail", ms: 300, err: "GHL said 401 Unauthorized" }, "Review desk": { s: "ok", ms: 20 } }, streaks: { "Inbox sweep": 3 }, skipped: [], history: [{ at: "2026-12-16T14:00:00.000Z", took_ms: 9000, failed: ["Inbox sweep"], skipped: [] }] };
  const i = S.DB.team_settings.findIndex((r) => r.key === "cron_health");
  if (i >= 0) S.DB.team_settings[i] = { key: "cron_health", value: v }; else S.DB.team_settings.push({ key: "cron_health", value: v });
};
// the worker hands the hourly run to waitUntil, so wait for everything it handed over and pick the run's record
const hourly = async () => {
  const waits = [], ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => null)); }, passThroughOnException() {} };
  await w.scheduled({ scheduledTime: Date.now(), cron: "0 * * * *" }, S.env, ctx);
  for (let i = 0; i < waits.length; i++) await waits[i]; // waitUntil can be called again while earlier work runs
  return (await Promise.all(waits)).find((r) => r && typeof r === "object" && r.steps) || null;
};
const approve = (id) => raw("POST", "/api/v1/team/actions/" + id + "/approve", {}, true);
try {
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  const on = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(on.s === 200, "Owner switches Claude drafting on");

  // (1) the hourly run is in the Inbox sweep when the owner approves Claude's "Run again" card
  seedHealth();
  let d = await rerun(mp, { job: "Inbox sweep" });
  const c1 = d?.action_id; ok(d?.saved_for_approval === true && c1, "Claude asks to run the Inbox sweep again: a waiting card");
  sweeps = 0; fresh(); const g1 = gate();
  const h1 = hourly();
  ok(await until(() => sweeps >= 1), "The hourly run has started the Inbox sweep (held mid-run)");
  // on the old code the rerun starts a second sweep, which waits on the same hold: give it 8 seconds, then let go
  const a1p = approve(c1); let a1 = await Promise.race([a1p, sleep(8000).then(() => null)]);
  ok(a1, "The approval answers straight away (it doesn't wait for the hourly run's sweep)");
  if (!a1) { g1.open(); a1 = await a1p; }
  ok(sweeps === 1, "Approved during the hourly run: the Inbox sweep isn't started a second time (" + sweeps + " sweeps)");
  ok(card(c1)?.status === "failed" && /hourly run is going/.test(JSON.stringify(card(c1)?.result || {}) + JSON.stringify(a1.j || {})), "The card says it didn't run because the hourly run is going");
  ok(health().streaks["Inbox sweep"] === 3 && !health().steps["Inbox sweep"]?.rerun_at, "The rerun wrote nothing to the job health record");
  g1.open(); await h1;
  ok(claims().length === 0, "The hourly run's claim is gone once it ends");

  // (2) a rerun is running the Inbox sweep when the hourly run starts
  seedHealth();
  d = await rerun(mp, { job: "Inbox sweep" });
  const c2 = d?.action_id; ok(d?.saved_for_approval === true && c2 && c2 !== c1, "Claude asks again: a new waiting card");
  // (3) a second card for the same job, approved while the first one runs
  const twin = { ...card(c2), id: "twin-" + c2, created_at: new Date().toISOString() }; S.DB.team_actions.push(twin);
  sweeps = 0; fresh(); const g2 = gate();
  const a2p = approve(c2);
  ok(await until(() => sweeps >= 1), "Approved: the rerun has started the Inbox sweep (held mid-run)");
  const a3p = approve(twin.id); let a3 = await Promise.race([a3p, sleep(8000).then(() => null)]);
  if (!a3) { g2.open(); a3 = await a3p; } // the old code runs a second sweep, which waits on the same hold
  ok(sweeps === 1 && card(twin.id)?.status === "failed" && /already being run again/.test(JSON.stringify(card(twin.id)?.result || {}) + JSON.stringify(a3.j || {})), "A second rerun of the same job while the first runs is refused and runs nothing");
  let hDone = false; const h2 = hourly().then((r) => { hDone = true; return r; });
  const finished = await until(() => hDone, 60000);
  ok(finished, "The hourly run finishes while the rerun still holds the Inbox sweep");
  if (!finished) g2.open(); // the old code's hourly run waits on the rerun's held sweep
  ok(sweeps === 1, "The hourly run left the Inbox sweep out while a rerun was running it (" + sweeps + " sweeps)");
  const rec = await h2;
  ok(rec?.steps?.["Inbox sweep"]?.s === "idle" && health().streaks["Inbox sweep"] === 3, "The hourly run records the Inbox sweep as not run this hour and keeps its streak");
  ok(rec?.steps?.["Review desk"] && Object.values(rec.steps).some((v) => v.s === "ok"), "The rest of the hourly run ran as normal");
  g2.open(); const a2 = await a2p;
  ok(a2.s === 200 && card(c2)?.status === "done" && sweeps === 1, "The rerun then finishes on its own: one sweep, card done");
  ok(!("Inbox sweep" in (health().streaks || {})) && health().steps["Inbox sweep"]?.rerun_at, "Its good run clears the streak");
  ok(claims().length === 0, "Every claim is gone once the runs end");

  // (4) the claim can't be saved: nothing runs
  seedHealth();
  d = await rerun(mp, { job: "Inbox sweep" }); const c4 = d?.action_id;
  sweeps = 0; fresh(); claimDown = true; const a4 = await approve(c4); claimDown = false;
  ok(sweeps === 0 && card(c4)?.status === "failed" && /Couldn't check whether/.test(JSON.stringify(card(c4)?.result || {}) + JSON.stringify(a4.j || {})), "When the claim can't be saved the job doesn't run and the card says why");
  ok(health().streaks["Inbox sweep"] === 3, "Its streak is untouched");

  // (5) nothing else running: a rerun works as before
  d = await rerun(mp, { job: "Inbox sweep" }); const c5 = d?.action_id;
  sweeps = 0; fresh(); const a5 = await approve(c5);
  ok(a5.s === 200 && sweeps >= 1 && card(c5)?.status === "done" && !("Inbox sweep" in (health().streaks || {})), "With nothing else running, an approved rerun runs and clears the streak");
  ok(claims().length === 0 && !pendingCard(), "No claims or waiting cards are left");
} finally { if (hold) hold.open(); await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("rerun lock: all passed");
