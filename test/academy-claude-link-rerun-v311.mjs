// v311 (BLOCKER 59a3) Claude link rerun_job: with the owner's "Claude can draft" switch on, Claude can ask to run one
// failing background job again. The ask is a normal waiting "Run again" card for the owner (sent on Telegram); the job
// runs only when they approve, and then only that job's line in the job health record changes (a good run clears its
// streak, a failed run keeps it and the card shows why). Jobs that aren't failing, aren't on this Command (Studio's own
// jobs on a client copy) or don't exist save nothing, nor does an unreadable health record; the same ask twice is one
// card. Off, it isn't offered. Client build (worker-client.mjs, fake client "Test Academy"), everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
let ghlDown = false, healthDown = false, sweeps = 0;
hooks.before = async (u, m) => {
  if (healthDown && u.includes("sb-academy.test") && u.includes("team_settings") && u.includes("key=eq.cron_health") && m === "GET") return new Response("Service Unavailable", { status: 503 });
  if (u.includes("leadconnectorhq.com") && /\/conversations\/search/.test(u)) { sweeps++; if (ghlDown) return new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 }); }
  return null;
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const names = async (mp) => ((await rpc(mp, "tools/list")).j?.result?.tools || []).map((t) => t.name);
const rerun = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "rerun_job", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return { r, j, err: r.j?.error }; };
const cards = () => (S.DB.team_actions || []).filter((a) => a.params?.source === "claude_link" && a.type === "rerun_job");
const health = () => S.DB.team_settings.find((r) => r.key === "cron_health")?.value;
const seedHealth = () => {
  const v = { at: "2026-12-16T14:00:00.000Z", took_ms: 9000, steps: { "Inbox sweep": { s: "fail", ms: 300, err: "GHL said 401 Unauthorized" }, "Review desk": { s: "ok", ms: 20 }, "Call sheet": { s: "fail", err: "boom" } }, streaks: { "Inbox sweep": 3, "Call sheet": 2 }, skipped: [], history: [{ at: "2026-12-16T14:00:00.000Z", took_ms: 9000, failed: ["Inbox sweep"], skipped: [] }] };
  const i = S.DB.team_settings.findIndex((r) => r.key === "cron_health");
  if (i >= 0) S.DB.team_settings[i] = { key: "cron_health", value: v }; else S.DB.team_settings.push({ key: "cron_health", value: v });
};
try {
  seedHealth();
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  ok(!(await names(mp)).includes("rerun_job"), "Switch off: rerun_job isn't offered");
  let d = await rerun(mp, { job: "Inbox sweep" });
  ok(d.err && !cards().length, "Switch off: rerun_job is refused and saves nothing");

  const on = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(on.s === 200, "Owner switches Claude drafting on");
  const tool = ((await rpc(mp, "tools/list")).j?.result?.tools || []).find((t) => t.name === "rerun_job");
  ok(tool && /approv/i.test(tool.description) && (tool.inputSchema?.required || []).includes("job"), "On: rerun_job is offered, says it waits for approval and needs a job");

  d = await rerun(mp, { job: "Review desk" }); ok(d.j?.error && /isn't failing/.test(d.j.error), "A job that isn't failing can't be asked for");
  d = await rerun(mp, { job: "Call sheet" }); ok(d.j?.error && /no background job/.test(d.j.error), "Studio's own job isn't on a client's Command, so it can't be asked for");
  d = await rerun(mp, { job: "Make me rich" }); ok(d.j?.error, "A job that doesn't exist is refused");
  d = await rerun(mp, { job: "" }); ok(d.j?.error, "An empty job name is refused");
  healthDown = true; d = await rerun(mp, { job: "Inbox sweep" }); healthDown = false;
  ok(d.j?.error && /Couldn't read/.test(d.j.error), "An unreadable job health record saves nothing");
  ok(!cards().length, "None of those saved a card");

  sweeps = 0;
  d = await rerun(mp, { job: "Inbox sweep", reason: "The GoHighLevel key was replaced" });
  ok(d.j?.saved_for_approval === true && d.j?.action_id, "rerun_job saves the ask for approval");
  let cs = cards();
  ok(cs.length === 1 && cs[0].status === "pending" && cs[0].params.job === "Inbox sweep", "It is one waiting Run again card for Inbox sweep");
  ok(cs[0] && /Claude/.test(cs[0].title) && /Inbox sweep/.test(cs[0].title) && /only when you approve/.test(cs[0].reason || "") && /401/.test(cs[0].reason || "") && /key was replaced/.test(cs[0].reason || ""), "The card says Claude asked, shows the last error and Claude's note, and runs only when approved");
  ok(cs[0] && !cs[0].auto && !(cs[0].result && cs[0].result.auto_at), "Never set to happen on its own");
  ok(sweeps === 0 && health().streaks["Inbox sweep"] === 3, "Nothing ran yet: the streak is still there");
  d = await rerun(mp, { job: "Inbox sweep" });
  ok(d.j?.already_waiting === true && cards().length === 1, "The same ask again is still one card");

  // approved while GoHighLevel still refuses: the job runs, fails, the card says why and the streak stays
  ghlDown = true;
  let ap = cs[0] ? await raw("POST", "/api/v1/team/actions/" + cs[0].id + "/approve", {}, true) : { s: 0 };
  ghlDown = false;
  cs = cards();
  ok(sweeps >= 1, "Approved: the job really ran");
  ok(cs[0]?.status === "failed" && /failed/i.test(JSON.stringify(cs[0].result || {})), "A failed run shows on the card as failed, with the reason");
  ok(health().streaks["Inbox sweep"] === 3 && health().steps["Inbox sweep"]?.s === "fail", "A failed run keeps the streak");

  // asked again and approved with GoHighLevel back: the streak clears and the rest of the record is untouched
  d = await rerun(mp, { job: "Inbox sweep" });
  ok(d.j?.saved_for_approval === true && !d.j?.already_waiting, "After a failed run Claude can ask again");
  const c2 = cards().find((a) => a.status === "pending");
  sweeps = 0;
  ap = c2 ? await raw("POST", "/api/v1/team/actions/" + c2.id + "/approve", {}, true) : { s: 0 };
  const h = health();
  ok(ap.s === 200 && sweeps >= 1 && cards().find((a) => a.id === c2.id)?.status === "done", "Approved with GoHighLevel back: the job runs and the card is done");
  ok(h && !("Inbox sweep" in (h.streaks || {})) && h.steps["Inbox sweep"]?.s === "ok" && h.steps["Inbox sweep"]?.rerun_at, "A good run clears the streak and records the rerun");
  ok(h && h.streaks["Call sheet"] === 2 && h.steps["Review desk"]?.s === "ok" && h.history?.length === 1 && h.at === "2026-12-16T14:00:00.000Z", "Only that job's line changed: the rest of the last run is kept");
  d = await rerun(mp, { job: "Inbox sweep" }); ok(d.j?.error && /isn't failing/.test(d.j.error), "Once it's healthy it can't be asked for again");

  await raw("POST", "/api/v1/team/claude-link/actions", { on: false }, true);
  seedHealth();
  d = await rerun(mp, { job: "Inbox sweep" });
  ok(d.err && !(await names(mp)).includes("rerun_job"), "Switched off: refused and no longer offered");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link rerun_job: all passed");
