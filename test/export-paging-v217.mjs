// v217 The data export pages through big tables instead of stopping at 20,000 rows.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const N = 23456; const rows = Array.from({ length: N }, (_, i) => ({ id: i }));
const select = async (env, t, q) => { const lim = +/limit=(\d+)/.exec(q)[1], off = +(/offset=(\d+)/.exec(q) || [0, 0])[1]; return rows.slice(off, off + lim); };
const trustRows = new Function("select", src.match(/async function trustRows\([\s\S]*?\n}/)[0] + ";return trustRows")(select);
const got = await trustRows({}, "client_conversations");
assert.equal(got.length, N); assert.equal(got.at(-1).id, N - 1);
let fail = false; const bad = new Function("select", src.match(/async function trustRows\([\s\S]*?\n}/)[0] + ";return trustRows")(async (e, t, q) => { if (/offset=5000/.test(q)) throw new Error("x"); return rows.slice(0, 5000); });
await bad({}, "t").catch(() => { fail = true; });
assert.ok(fail, "a failed page stops the export with an error instead of handing over half the data");
assert.ok(/"client_offers"/.test(src.match(/var TRUST_SETTING_KEYS = \[[^\]]*\]/)[0]), "the client's offers and prices are in the export");
console.log("  ✓ Export pages past 20,000 rows, fails loudly on a bad page, includes offers\n1 passed, 0 failed");
