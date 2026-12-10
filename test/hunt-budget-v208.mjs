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
assert.ok(now - start <= 210e3, "stops starting new steps after 2.5 minutes (ended at " + (now - start) / 1000 + "s)");
assert.equal(calls[0], "j5", "oldest hunt first");
console.log("  ✓ Hunts stop starting new work after 2.5 minutes, oldest first (" + calls.length + " steps)");
console.log("1 passed, 0 failed");
