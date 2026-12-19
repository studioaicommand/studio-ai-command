// v379 (SHOULD 69) A database blip while the hourly run reads its last health record must not wipe the failure
// streaks or the run history: a job failing every hour on a flaky database still reaches 3 in a row and alerts.
// Runs Studio's built worker and the client build, through the real cronRun with the database read mocked.
import { readFileSync } from "node:fs";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const grabFrom = (src, name) => { const i = src.indexOf("async function " + name + "("); if (i < 0) return null; let d = 0; const j = src.indexOf(") {\n", i) + 2; for (let k = j; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}") { d--; if (!d) return src.slice(i, k + 1); } } };
const files = (process.argv[2] ? [process.argv[2]] : [new URL("../worker.mjs", import.meta.url).pathname, new URL("../worker-client.mjs", import.meta.url).pathname]);
for (const W of files) {
  const src = readFileSync(W, "utf8"), label = W.endsWith("worker-client.mjs") ? "client build" : "Studio's build";
  const body = grabFrom(src, "cronRun");
  assert(body, label + ": cronRun is in the build");
  const mk = () => {
    const st = { store: {}, tgs: [], badRead: false, reads: 0, puts: 0 };
    // a failing read: the plain read gives null (as secGet does on a 5xx or timeout), the strict read says it couldn't read
    const secGet = async (e, k) => { st.reads++; return st.badRead ? null : (st.store[k] ?? null); };
    const secGetStrict = async (e, k) => { st.reads++; return st.badRead ? { ok: false, value: null } : { ok: true, value: st.store[k] ?? null }; };
    const secPut = async (e, k, v) => { st.puts++; st.store[k] = JSON.parse(JSON.stringify(v)); };
    const notify = async (e, t) => { st.tgs.push(t); return { sent: true }; };
    const run = new Function("secGet", "secGetStrict", "secPut", "notify", "var CRON_STEP_MS = 150000; var CRON_BUDGET_MS = 780000; var CRON_ALERT_STREAK = 3; var CRON_READ_RETRY_MS = 0; var CRON_NOT_DUE = Symbol('nd');" + body + "; return cronRun;")(secGet, secGetStrict, secPut, notify);
    return { st, run };
  };
  const steps = () => [["Inbox sweep", async () => {}], ["Phone calls", async () => { throw new Error("GoHighLevel said 500"); }]];
  // A: the read fails on every second run (2, 4, 6): the job still alerts once, on run 5
  {
    const { st, run } = mk();
    const alertAt = [];
    for (let i = 1; i <= 6; i++) { st.badRead = i % 2 === 0; const before = st.tgs.length; await run({}, steps()); if (st.tgs.length > before) alertAt.push(i); }
    assert(alertAt.length === 1, label + ": a job failing every hour alerts once even when every second health read fails (alerts on runs " + (alertAt.join(", ") || "none") + ")");
    assert(alertAt[0] <= 5 && /Phone calls/.test(st.tgs[0]), label + ": ...by run 5, naming the job");
    assert(st.store.cron_health.history.length === 3, label + ": the runs whose read worked are all kept in the history (" + st.store.cron_health.history.length + ")");
  }
  // B: one blip on run 2 of 4: alert by run 4, history from run 1 kept, nothing written over the record on run 2
  {
    const { st, run } = mk();
    const alertAt = [];
    for (let i = 1; i <= 4; i++) {
      st.badRead = i === 2; const before = st.tgs.length, putsBefore = st.puts, prev = JSON.stringify(st.store.cron_health || null);
      const rec = await run({}, steps());
      if (st.tgs.length > before) alertAt.push(i);
      if (i === 2) {
        assert(st.puts === putsBefore && JSON.stringify(st.store.cron_health) === prev, label + ": a run that couldn't read the last record saves nothing over it");
        assert(rec && rec.steps && rec.steps["Phone calls"].s === "fail" && rec.unsaved === true, label + ": ...but still reports what ran and that it wasn't saved");
      }
    }
    assert(alertAt.length === 1 && alertAt[0] <= 4, label + ": one blip on run 2 still alerts by run 4 (alerts on runs " + (alertAt.join(", ") || "none") + ")");
    const h = st.store.cron_health.history;
    assert(h.length === 3 && h[h.length - 1].failed.includes("Phone calls"), label + ": run 1 is still in the history after the blip");
    assert(st.store.cron_health.streaks["Phone calls"] === 3, label + ": the streak counts every saved failing run (3)");
  }
  // C: a healthy database works as before: a job that works again is cleared, and a first run with no record starts fresh
  {
    const { st, run } = mk();
    await run({}, steps());
    assert(st.store.cron_health.streaks["Phone calls"] === 1 && st.store.cron_health.history.length === 1, label + ": the first run with no record yet saves a fresh record");
    await run({}, [["Phone calls", async () => {}]]);
    assert(!st.store.cron_health.streaks["Phone calls"] && st.store.cron_health.history.length === 2 && st.tgs.length === 0, label + ": a job that works again is cleared, no alert");
  }
}
console.log("cron-health-read-69-v379 OK");
