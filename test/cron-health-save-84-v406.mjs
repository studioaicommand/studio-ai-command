// v406 (SHOULD 84) The hourly run's health record is saved with a checked write, tried twice. A save the database
// refuses is no longer silent: that run is kept for the next one in the same worker, and when a job has failed 2 runs
// in a row while saves fail, the owner is told straight away, so a job failing every hour on a database that refuses
// writes still alerts within a couple of hours (before: hours later, or never). "Run again" says when it couldn't
// update the record. Runs Studio's built worker and the client build, through the real cronRun with the database mocked.
import { readFileSync } from "node:fs";
const origErr = console.error;
const assert = (c, m) => { if (!c) { origErr("FAIL:", m); process.exit(1); } console.log("✓", m); };
const grab = (src, head) => { const i = src.indexOf(head); if (i < 0) return null; let d = 0; const j = src.indexOf(") {\n", i) + 2; for (let k = j; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}") { d--; if (!d) return src.slice(i, k + 1); } } };
const files = (process.argv[2] ? [process.argv[2]] : [new URL("../worker.mjs", import.meta.url).pathname, new URL("../worker-client.mjs", import.meta.url).pathname]);
for (const W of files) {
  const src = readFileSync(W, "utf8"), label = W.endsWith("worker-client.mjs") ? "client build" : "Studio's build";
  const body = grab(src, "async function cronRun(");
  assert(body, label + ": cronRun is in the build");
  // the database: `fail(n)` says whether the n-th write attempt of cron_health is refused
  const db = (fail = () => false) => ({ store: {}, tgs: [], attempts: 0, saves: 0, fail });
  const mk = (st, { custom = false } = {}) => {
    const secGetStrict = async (e, k) => ({ ok: true, value: st.store[k] ?? null });
    const secGet = async (e, k) => st.store[k] ?? null;
    const secPut = async (e, k, v) => { st.attempts++; if (st.fail(st.attempts)) return false; st.saves++; st.store[k] = JSON.parse(JSON.stringify(v)); return true; };
    const notify = async (e, t) => { st.tgs.push(t); return { sent: true }; };
    const instGet = async () => ({ custom });
    // each mk() is a fresh worker: its own carry map
    return new Function("secGet", "secGetStrict", "secPut", "notify", "instGet", "var CRON_STEP_MS = 150000; var CRON_BUDGET_MS = 780000; var CRON_ALERT_STREAK = 3; var CRON_READ_RETRY_MS = 0; var CRON_HEALTH_CARRY = {}; var CRON_NOT_DUE = Symbol('nd');" + body + "; return cronRun;")(secGet, secGetStrict, secPut, notify, instGet);
  };
  const base = Date.parse("2026-12-20T00:00:00Z"), at = (i) => ({ now: () => base + i * 36e5 });
  const steps = () => [["Inbox sweep", async () => {}], ["Phone calls", async () => { throw new Error("GoHighLevel said 500"); }]];
  console.error = () => {};
  // A: every save from run 2 on is refused, and every run is a fresh worker: before, no alert ever; now one by run 2
  {
    const st = db((n) => n > 1), alertAt = [];
    for (let i = 1; i <= 5; i++) { const before = st.tgs.length; const rec = await mk(st)({}, steps(), at(i)); if (st.tgs.length > before) alertAt.push(i); if (i === 2) assert(rec.unsaved === true, label + ": a run whose save was refused twice says it wasn't saved"); }
    console.error = origErr;
    assert(alertAt.length === 1 && alertAt[0] === 2 && /Phone calls/.test(st.tgs[0]), label + ": a job failing every hour alerts on run 2 even when every save is refused, and only once (alerts on runs " + (alertAt.join(", ") || "none") + ")");
    assert(st.attempts === 1 + 4 * 2, label + ": each refused save is tried twice (" + st.attempts + " write attempts)");
    if (label === "Studio's build") assert(/couldn't save its job health record/.test(st.tgs[0]) && /Supabase/.test(st.tgs[0]), label + ": Studio's own Command is told the record couldn't be saved and where to look");
    console.error = () => {};
  }
  // B: both tries refused on every second run (2, 4, 6) in one worker: the run is carried, so 3 in a row lands on run 3
  {
    const st = db(), alertAt = [], run = mk(st);
    let run2 = false;
    st.fail = () => run2;
    for (let i = 1; i <= 6; i++) { run2 = i % 2 === 0; const before = st.tgs.length; await run({}, steps(), at(i)); if (st.tgs.length > before) alertAt.push(i); if (i === 3) { const s3 = st.store.cron_health; console.error = origErr; assert(s3.streaks["Phone calls"] === 3 && s3.history.length === 3, label + ": the run whose save was refused is counted when the next save lands (streak " + s3.streaks["Phone calls"] + ", " + s3.history.length + " runs in the history)"); console.error = () => {}; } }
    console.error = origErr;
    assert(alertAt.length && alertAt[0] <= 3 && alertAt.length <= 2, label + ": a job failing every hour with every second save refused alerts by run 3, at most twice in 6 runs (alerts on runs " + (alertAt.join(", ") || "none") + ")");
    assert(st.tgs.some((t) => /3 runs in a row|needs a fix/.test(t)), label + ": ...including the usual alert");
    console.error = () => {};
  }
  // C: a flaky database refusing every second write attempt: the retry saves every run, the alert comes once, on run 3
  {
    const st = db((n) => n % 2 === 1), alertAt = [], run = mk(st);
    for (let i = 1; i <= 5; i++) { const before = st.tgs.length; const rec = await run({}, steps(), at(i)); if (st.tgs.length > before) alertAt.push(i); if (rec.unsaved) alertAt.push("unsaved" + i); }
    console.error = origErr;
    assert(st.saves === 5 && alertAt.length === 1 && alertAt[0] === 3, label + ": a write refused once is saved on the retry, every run counts and the alert comes once on run 3 (" + alertAt.join(", ") + ")");
    assert(st.store.cron_health.streaks["Phone calls"] === 5 && st.store.cron_health.history.length === 5, label + ": ...and every run is in the record");
    console.error = () => {};
  }
  // D: a client copy is told calmly, with no database detail, and only once
  {
    const st = db((n) => n > 1);
    for (let i = 1; i <= 5; i++) await mk(st, { custom: true })({}, steps(), at(i));
    console.error = origErr;
    assert(st.tgs.length >= 1 && st.tgs.every((t) => !/Supabase|database|Ty\b/.test(t)) && /needs a fix \(Phone calls\)/.test(st.tgs[0]), label + ": a client's owner gets the calm heads-up, no database talk");
    assert(st.tgs.length === 1, label + ": ...once, not every hour while saves are refused (" + st.tgs.length + " messages in 5 runs)");
    console.error = () => {};
  }
  // E: a healthy database: nothing new is said, and a job that works again is cleared
  {
    const st = db(), run = mk(st);
    await run({}, steps(), at(1));
    await run({}, [["Phone calls", async () => {}]], at(2));
    console.error = origErr;
    assert(st.tgs.length === 0 && !st.store.cron_health.streaks["Phone calls"] && st.attempts === 2, label + ": a healthy database saves once a run and says nothing");
    console.error = () => {};
  }
  // F: Run again says when it couldn't update the record, and retries once first
  {
    const rb = grab(src, "async function cronRerunLocked(");
    console.error = origErr;
    assert(rb, label + ": cronRerunLocked is in the build");
    console.error = () => {};
    const mkR = (st) => new Function("secGetStrict", "secPut", "var CRON_READ_RETRY_MS = 0; var CRON_NOT_DUE = Symbol('nd');" + rb + "; return cronRerunLocked;")(async (e, k) => ({ ok: true, value: st.store[k] ?? null }), async (e, k, v) => { st.attempts++; if (st.fail(st.attempts)) return false; st.store[k] = JSON.parse(JSON.stringify(v)); return true; });
    const st1 = db((n) => true); st1.store.cron_health = { at: "x", steps: {}, streaks: { "Phone calls": 3 } };
    const r1 = await mkR(st1)({}, "Phone calls", async () => ({ ok: true }), 1000);
    const st2 = db((n) => n === 1); st2.store.cron_health = { at: "x", steps: {}, streaks: { "Phone calls": 3 } };
    const r2 = await mkR(st2)({}, "Phone calls", async () => ({ ok: true }), 1000);
    console.error = origErr;
    assert(r1.ok === true && r1.health_saved === false && /couldn't be updated/.test(r1.note) && st1.attempts === 2, label + ": Run again that worked but couldn't update the record says so (tried twice)");
    assert(r2.ok === true && r2.health_saved === undefined && !st2.store.cron_health.streaks["Phone calls"], label + ": a refused first write is saved on the retry and the job is cleared");
  }
  // G: secPut answers whether the database took the write
  {
    const sp = grab(src, "async function secPut(");
    const fetchOk = (ok) => async () => ({ ok });
    const mkP = (f) => new Function("fetch", "var SEC_CACHE = {}; function secSb(env) { return { url: env.SUPABASE_URL || '', key: env.SUPABASE_SERVICE_ROLE_KEY }; } var secDbLimit = (env, i) => i;" + sp + "; return secPut;")(f);
    const env = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "k" };
    assert(await mkP(fetchOk(false))(env, "x", 1) === false && await mkP(async () => { throw new Error("timeout"); })(env, "x", 1) === false, label + ": secPut answers false when the database refuses or doesn't answer");
    assert(await mkP(fetchOk(true))(env, "x", 1) === true && await mkP(fetchOk(true))({}, "x", 1) === undefined, label + ": ...true when it saved, and nothing when there's no database");
  }
}
console.error = origErr;
console.log("cron-health-save-84-v406 OK");
