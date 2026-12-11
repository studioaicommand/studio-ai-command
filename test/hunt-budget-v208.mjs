// v208 Prospect hunts stay inside the hourly run's 4-minute limit
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const m = src.match(/async function continueHunts\([\s\S]*?\n}/); assert.ok(m);
let now = 0; const RealDate = Date;
const FakeDate = class extends RealDate { static now() { return now; } };
const calls = [];
const jobs = async () => [1, 2, 3, 4, 5].map((i) => ({ id: "j" + i, status: "running", updated_at: new RealDate(1e12 + (6 - i) * 1e6).toISOString() }));
const huntStep = async (env, id) => { calls.push(id); now += 60e3; return { status: "running" }; };
const continueHunts = new Function("jobs", "huntStep", "Date", m[0] + ";return continueHunts")(jobs, huntStep, Object.assign(FakeDate, { parse: RealDate.parse }));
// pretend every job was last touched long ago
now = 2e12;
const start = now;
const n = await continueHunts({}, 2);
assert.equal(n, 5);
assert.equal(calls.length, 1, "v243: with each step taking a minute, only one step starts (a new one only in the first 45s)");
assert.equal(calls[0], "j5", "oldest hunt first");
console.log("  ✓ Hunts stop starting new work after 45 seconds, oldest first (" + calls.length + " steps)");
// v243: quick steps still get through more than one in a run
calls.length = 0; const quick = new Function("jobs", "huntStep", "Date", m[0] + ";return continueHunts")(jobs, async (env, id) => { calls.push(id); now += 10e3; return { status: "running" }; }, Object.assign(FakeDate, { parse: RealDate.parse }));
await quick({}, 2);
assert.ok(calls.length >= 4, "quick steps keep going for the first 45 seconds (" + calls.length + ")");
console.log("  ✓ Quick steps still run several in one hour (" + calls.length + ")");
// v243: the hourly run gives hunts 6 minutes, a slow website is capped at 70s and a rendered page at 35s
assert.ok(/\["Prospect hunts", out\(ai\(\(\) => continueHunts\(e, 2\)\)\), \{ ms: 360000 \}\]/.test(src), "hunts get 6 minutes in the hourly run");
assert.ok(/var HUNT_SCAN_MS = 70e3;/.test(src) && /var RENDER_MS = 35e3;/.test(src) && /signal: AbortSignal\.timeout\(RENDER_MS\)/.test(src), "slow websites and the page renderer have time limits");
const hs = src.match(/async function huntStep\([\s\S]*?\n}/)[0];
assert.ok(/c\.slow >= 2\) \{ c\.state = "skipped"/.test(hs), "a website that's slow twice is skipped, not retried forever");
console.log("  ✓ Time limits on slow websites and page rendering; hunts get 6 minutes");
console.log("3 passed, 0 failed");
