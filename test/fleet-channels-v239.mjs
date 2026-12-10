// v239 (36d): Studio's console shows each client's channel ticks (yes/no only, nothing about their customers).
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const f = src.match(/async function setupProgress\([\s\S]*?\n}/)[0];
const steps = [{ id: "inbox", done: true }, { id: "email", done: false }, { id: "instagram", done: true }, { id: "phone", done: false }, { id: "brand", done: true }];
const P = new Function("instGet", "setupGuideState", f + ";return setupProgress;")(async () => ({ custom: true }), async () => ({ done: 3, total: 5, next: "Email", started_at: "x", steps }));
let n = 0; const t = async (name, g) => { await g(); n++; console.log("  ✓ " + name); };
await t("Each channel is a plain yes or no", async () => { const r = await P({}); assert.deepEqual(r.channels, { inbox: true, email: false, instagram: true, phone: false }); assert.ok(!JSON.stringify(r.channels).includes("@")); });
await t("Studio's own Command has none", async () => { const Q = new Function("instGet", "setupGuideState", f + ";return setupProgress;")(async () => ({}), async () => null); assert.equal(await Q({}), null); });
await t("Client Commands shows the ticks per client", async () => { assert.ok(src.includes("x.live.setup.channels[c[0]]") && src.includes("['instagram', 'DMs']")); assert.ok(src.includes("const setup = await setupProgress(env)")); });
console.log(n + " passed, 0 failed");
