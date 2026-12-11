// v209 Monthly billing through Stripe subscriptions
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const grab = (re) => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
const code = [/var BILLING_GRACE_DAYS = \d+;/, /function billingMoney\([\s\S]*?\n}/, /function billingPublic\([\s\S]*?\n}/, /async function billingSetup\([\s\S]*?\n}/, /var BILLING_MAX_PUSHES = \d+;/, /async function billingSend\([\s\S]*?\n}/, /function billingQueue\([^\n]*\n/, /async function billingFlush\([\s\S]*?\n}/, /async function billingTick\([\s\S]*?\n}/, /async function billingFleet\([\s\S]*?\n}/, /async function billingPaused\([\s\S]*?\n}/].map(grab).join("\n");
const S = {}, calls = [], fleetCalls = [], tg = [], ownerTg = [], logs = [];
let stripe = {}, custom = false, now = Date.parse("2026-12-10T00:00:00Z");
const D = class extends Date { static now() { return now; } constructor(...a) { if (a.length) super(...a); else super(now); } };
const deps = {
  CRON_NOT_DUE: "not-due", Date: D,
  req2: async (env, m, path, p) => { calls.push([m, path, p]); const f = stripe[m + " " + path.replace(/\/sub_[A-Za-z0-9]+$/, "/:id")]; if (!f) throw new Error("Stripe " + m + " " + path + " 404"); return f(p); },
  secGet: async (env, k) => S[k] ?? null, secPut: async (env, k, v) => { S[k] = JSON.parse(JSON.stringify(v)); },
  secLog: async (env, x) => logs.push(x), secTg: async (env, t) => ownerTg.push(t), memEsc: (s) => String(s), notify: async (env, t) => tg.push(t),
  instGet: async () => (custom ? { custom: true, product_name: "Test Academy Command" } : {}),
  fleetList: async () => (S.fleet && S.fleet.items) || [],
  fleetCall: async (env, it, path, init) => { fleetCalls.push([path, init && JSON.parse(init.body)]); return { ok: true }; }
};
const F = new Function(...Object.keys(deps), code + "\nreturn { billingSetup, billingTick, billingFleet, billingPaused };")(...Object.values(deps));
const env = { STRIPE_SECRET_KEY: "sk_test" };
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ✓ " + n); };
const it = { id: "c1", business: "Test Academy", host: "https://test-academy.example" };
S.fleet = { items: [it] };
let pid = 0;
stripe["POST /prices"] = (p) => ({ id: "price_" + (++pid) });
stripe["POST /payment_links"] = (p) => ({ id: "plink_1", url: "https://buy.stripe.com/test_1" });
await t("Makes a monthly price, a one-off setup price and a payment link in AUD, tagged to the client", async () => {
  const r = await F.billingSetup(env, it, S.fleet.items, { monthly_aud: 997, setup_aud: 2900 });
  assert.equal(r.ok, true); assert.equal(r.billing.link_url, "https://buy.stripe.com/test_1");
  const [m1, m2, pl] = calls.map((c) => c[2]);
  assert.equal(m1.currency, "aud"); assert.equal(m1.unit_amount, 99700); assert.equal(m1["recurring[interval]"], "month");
  assert.equal(m2.unit_amount, 290000); assert.ok(!("recurring[interval]" in m2));
  assert.equal(pl["line_items[0][price]"], "price_1"); assert.equal(pl["line_items[1][price]"], "price_2"); assert.equal(pl["subscription_data[metadata][fleet_id]"], "c1");
  assert.ok(!Object.keys(pl).some((k) => /tax/.test(k)), "no GST or tax added");
  assert.equal(S.fleet.items[0].plan_aud, 997); assert.equal(S.fleet.items[0].billing.status, "waiting");
});
await t("Refuses a nonsense price", async () => { const r = await F.billingSetup(env, it, S.fleet.items, { monthly_aud: 0 }); assert.equal(r.ok, false); });
let subStatus = "active";
stripe["GET /checkout/sessions"] = () => ({ data: [] });
stripe["GET /subscriptions/:id"] = () => ({ status: subStatus, latest_invoice: { hosted_invoice_url: "https://invoice.stripe.com/i/abc" } });
await t("Nothing happens until they've paid", async () => { assert.equal(await F.billingTick(env), "not-due"); assert.equal(tg.length, 0); });
await t("First payment: marked paid, trial converted, Ty told", async () => {
  stripe["GET /checkout/sessions"] = () => ({ data: [{ status: "complete", subscription: "sub_123", customer: "cus_1" }] });
  await F.billingTick(env);
  const b = S.fleet.items[0].billing; assert.equal(b.status, "paid"); assert.equal(b.sub_id, "sub_123");
  assert.ok(fleetCalls.some(([p, x]) => p === "trial" && x.action === "convert"));
  assert.ok(/is now paying/.test(tg.at(-1)));
  const n = tg.length; await F.billingTick(env); assert.equal(tg.length, n, "no repeat message");
});
await t("Missed payment: Ty and the owner told with Stripe's pay link, nothing paused yet", async () => {
  subStatus = "past_due"; await F.billingTick(env);
  const b = S.fleet.items[0].billing; assert.equal(b.status, "overdue"); assert.equal(b.paused, false);
  const last = fleetCalls.at(-1); assert.equal(last[0], "billing"); assert.equal(last[1].pay_url, "https://invoice.stripe.com/i/abc"); assert.equal(last[1].paused, false);
  assert.ok(/didn't go through/.test(tg.at(-1)));
});
await t("After 7 days unpaid their background work pauses, once", async () => {
  now += 6 * 864e5; await F.billingTick(env); assert.equal(S.fleet.items[0].billing.paused, false);
  now += 2 * 864e5; await F.billingTick(env); assert.equal(S.fleet.items[0].billing.paused, true);
  assert.ok(/now paused/.test(tg.at(-1)));
  const n = tg.length; await F.billingTick(env); assert.equal(tg.length, n);
});
await t("Paying again switches it straight back on", async () => {
  subStatus = "active"; await F.billingTick(env);
  const b = S.fleet.items[0].billing; assert.equal(b.status, "paid"); assert.equal(b.paused, false);
  assert.ok(/has paid again/.test(tg.at(-1))); assert.ok(fleetCalls.some(([p, x]) => p === "billing" && x.status === "paid" && x.paused === false));
});
await t("Client side: owner hears about a missed payment, a pause and the fix, and the pause gates background work", async () => {
  custom = true; delete S.billing;
  await F.billingFleet({}, { status: "overdue", paused: false, pay_url: "https://invoice.stripe.com/i/abc" });
  assert.ok(/didn't go through/.test(ownerTg.at(-1)) && ownerTg.at(-1).includes("https://invoice.stripe.com/i/abc"));
  assert.equal(await F.billingPaused({}), false);
  await F.billingFleet({}, { status: "overdue", paused: true, pay_url: "https://invoice.stripe.com/i/abc" });
  assert.ok(/paused/.test(ownerTg.at(-1))); assert.equal(await F.billingPaused({}), true);
  await F.billingFleet({}, { status: "paid", paused: false });
  assert.ok(/payment has come through/.test(ownerTg.at(-1))); assert.equal(await F.billingPaused({}), false);
  assert.equal((await F.billingFleet({}, { status: "paid", pay_url: "javascript:x" })).billing.pay_url, null);
});
await t("Studio's own Command never has a plan; client copies never run the Stripe watcher", async () => {
  custom = false; assert.equal((await F.billingFleet({}, { status: "paid" })).ok, false);
  custom = true; assert.equal(await F.billingTick(env), "not-due");
});
await t("Wired in: fleet route, client link, hourly run, trial pause and the console card", async () => {
  assert.ok(src.includes('["Monthly billing", () => billingTick(e)]'));
  assert.ok(src.includes('p === "/fleet-billing"')); assert.ok(src.includes('"/api/v1/team/fleet-billing"'));
  assert.ok(/if \(t\.status === "ended"\) return true;\s*return await billingPaused/.test(src));
  assert.ok(src.includes("Set up monthly billing"));
});
console.log(ok + " passed, 0 failed");
