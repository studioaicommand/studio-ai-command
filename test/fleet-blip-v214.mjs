// v214 One slow answer from a client's Command (busy with its own hourly run) isn't an outage: retry, and only
// alert Ty after two hourly checks in a row have failed.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const code = src.match(/async function fleetFairUseWatch\([\s\S]*?\n}/)[0];
let S = {}, tg = [], answers = [];
const deps = { secGet: async (e, k) => S[k] || null, secPut: async (e, k, v) => { S[k] = JSON.parse(JSON.stringify(v)); }, fleetList: async () => [{ id: "c1", business: "Test Academy", host: "https://ta.test" }],
  fleetCall: async () => { const a = answers.shift(); if (a === "throw") throw new Error("timeout"); return a; }, aiMonth: () => "2026-12", notify: async (e, t) => tg.push(t), fleetTrialWatch: async () => {}, fleetWinsWatch: async () => {}, fleetUpgradeWatch: async () => {}, setTimeout: (f) => f() };
const F = new Function(...Object.keys(deps), code + ";return fleetFairUseWatch")(...Object.values(deps));
const ok = { ok: true, health: { last_run_at: new Date().toISOString() } };
const run = async (...a) => { answers = a; if (S.fleet_fair_use_alerts) S.fleet_fair_use_alerts.checked_at = null; await F({}).catch((e) => { throw e; }); };
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
await t("A timeout then an answer on the retry: no alert", async () => { await run("throw", ok); assert.equal(tg.length, 0); });
await t("Down for one whole check: still no alert", async () => { await run("throw", "throw"); assert.equal(tg.filter((x) => /isn't answering/.test(x)).length, 0); });
await t("Down two checks in a row: Ty is told once", async () => { await run("throw", "throw"); assert.equal(tg.filter((x) => /isn't answering/.test(x)).length, 1); });
await t("Back up: the count resets", async () => { await run(ok); assert.ok(!(S.fleet_fair_use_alerts.miss || {}).c1); });
await t("A client whose hourly run stopped (4 hours ago) gets Ty a 'needs a fix' message", async () => { tg = []; await run({ ok: true, health: { last_run_at: new Date(Date.now() - 4 * 36e5).toISOString() } }); assert.ok(tg.some((x) => /needs a fix/.test(x))); });
console.log(n + " passed, 0 failed");
