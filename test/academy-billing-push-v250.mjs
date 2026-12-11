// v250 Test Academy: monthly billing changes reach the client's Command even when it is down at that hour.
// Studio's hourly billing check (real billingTick, billingFlush and fleetCall from the built worker) talks over a mocked
// network to Test Academy's own Command (real billingFleet, in client mode, with its own store). A change the client
// doesn't confirm (503, timeout, network error, ok:false) is kept and sent again next hour, in order, and the hourly
// step reports an error so the runner's streak alerts Ty. A Stripe error fails the step too. Another client's Command
// only ever gets its own changes with its own token.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const grab = (re) => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
const code = [/var BILLING_GRACE_DAYS = \d+;/, /function billingMoney\([\s\S]*?\n}/, /function billingPublic\([\s\S]*?\n}/, /async function billingSetup\([\s\S]*?\n}/,
  /var BILLING_MAX_PUSHES = \d+;/, /async function billingSend\([\s\S]*?\n}/, /function billingQueue\([^\n]*\n/, /async function billingFlush\([\s\S]*?\n}/,
  /async function billingTick\([\s\S]*?\n}/, /async function billingFleet\([\s\S]*?\n}/, /async function billingPaused\([\s\S]*?\n}/, /async function fleetCall\([\s\S]*?\n}/].map(grab).join("\n");
const NAMES = "billingSetup, billingTick, billingFleet, billingPaused, billingPublic";
let now = Date.parse("2026-12-11T00:00:00Z");
const D = class extends Date { static now() { return now; } constructor(...a) { if (a.length) super(...a); else super(now); } };
// One copy of the code per Command, each with its own store, as on two separate workers.
function command({ custom, product }) {
  const S = {}, tg = [], ownerTg = [], logs = [];
  const deps = {
    CRON_NOT_DUE: "not-due", Date: D,
    req2: async (env, m, path, p) => stripeCall(m, path, p),
    secGet: async (env, k) => (S[k] === undefined ? null : JSON.parse(JSON.stringify(S[k]))), secPut: async (env, k, v) => { S[k] = JSON.parse(JSON.stringify(v)); },
    secLog: async (env, x) => logs.push(x), secTg: async (env, t) => ownerTg.push(t), memEsc: (s) => String(s), notify: async (env, t) => tg.push(t),
    instGet: async () => (custom ? { custom: true, product_name: product } : {}),
    fleetList: async () => (S.fleet && S.fleet.items) || [],
    unseal: async (env, sealed) => "tok-" + sealed // test token only
  };
  const F = new Function(...Object.keys(deps), code + "\nreturn { " + NAMES + " };")(...Object.values(deps));
  return { S, tg, ownerTg, logs, F };
}
const studio = command({ custom: false });
const academy = command({ custom: true, product: "Test Academy Command" });
const other = command({ custom: true, product: "Harbour Yoga Command" });
// Stripe (mocked)
let subStatus = "active", stripeDown = false, pid = 0;
async function stripeCall(m, path, p) {
  if (stripeDown) throw new Error("Stripe " + m + " " + path + " 500: api_error");
  if (m === "POST" && path === "/prices") return { id: "price_" + (++pid) };
  if (m === "POST" && path === "/payment_links") return { id: "plink_" + pid, url: "https://buy.stripe.com/test_" + pid };
  if (m === "GET" && path === "/checkout/sessions") return { data: p.payment_link === "plink_paid" ? [{ status: "complete", subscription: "sub_ta", customer: "cus_ta" }] : [] };
  if (m === "GET" && path.startsWith("/subscriptions/")) return { status: path.endsWith("/sub_ta") ? subStatus : "active", latest_invoice: { hosted_invoice_url: "https://invoice.stripe.com/i/test_ta" } };
  throw new Error("Stripe " + m + " " + path + " 404");
}
// The network between Studio and each client's Command (mocked)
const hosts = { "https://test-academy.example": { cmd: academy, token: "tok-seal-ta", mode: "up", got: [] }, "https://harbour-yoga.example": { cmd: other, token: "tok-seal-hy", mode: "up", got: [] } };
globalThis.fetch = async (u, init = {}) => {
  u = String(u); const h = Object.keys(hosts).find((x) => u.startsWith(x + "/")); assert.ok(h, "only client Commands are called: " + u);
  const H = hosts[h], path = u.slice(h.length);
  assert.equal(init.headers.Authorization, "Bearer " + H.token, "each Command only ever gets its own token");
  const body = JSON.parse(init.body || "{}");
  if (H.mode === "503") return new Response("Service Unavailable", { status: 503 });
  if (H.mode === "timeout") { const e = new Error("The operation was aborted due to timeout"); e.name = "TimeoutError"; throw e; }
  if (H.mode === "network") throw new TypeError("fetch failed");
  if (H.mode === "refuses") return Response.json({ ok: false, error: "Not ready" }, { status: 200 });
  H.got.push([path.replace("/api/v1/fleet/", ""), body]);
  if (path === "/api/v1/fleet/billing") return Response.json(await H.cmd.F.billingFleet({}, body));
  if (path === "/api/v1/fleet/trial") return Response.json({ ok: true, trial: { status: "converted" } });
  if (path === "/api/v1/fleet/plan") return Response.json({ ok: true });
  return Response.json({ ok: false, error: "Not found." }, { status: 404 });
};
const env = { STRIPE_SECRET_KEY: "sk_test_fake" };
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log("  ✓ " + n); };
const ta = () => studio.S.fleet.items.find((x) => x.id === "ta").billing, hy = () => studio.S.fleet.items.find((x) => x.id === "hy").billing;
const hour = () => { now += 36e5; };

studio.S.fleet = { items: [
  { id: "ta", business: "Test Academy", host: "https://test-academy.example", token: "seal-ta", billing: { status: "overdue", link_id: "plink_paid", sub_id: "sub_ta", monthly_aud: 997, overdue_since: "2026-12-01T00:00:00Z", was_overdue: true, paused: true, welcomed: "2026-11-01T00:00:00Z" } },
  { id: "hy", business: "Harbour Yoga", host: "https://harbour-yoga.example", token: "seal-hy", billing: { status: "paid", link_id: "plink_hy", sub_id: "sub_hy", monthly_aud: 497, welcomed: "2026-11-01T00:00:00Z" } }
] };
academy.S.billing = { status: "overdue", paused: true, pay_url: "https://invoice.stripe.com/i/test_ta" };

await t("Test Academy pays while its Command is down (503): Studio keeps the change, reports the step failed, Ty told once", async () => {
  hosts["https://test-academy.example"].mode = "503";
  const r = await studio.F.billingTick(env);
  assert.equal(typeof r.error, "string", "the hourly runner sees an error (builds a streak, alerts after 3)");
  assert.ok(/Test Academy/.test(r.error) && /didn't confirm/.test(r.error), r.error);
  assert.equal(ta().status, "paid");
  assert.deepEqual(ta().pushes, [{ path: "billing", body: { status: "paid", paused: false } }]);
  assert.equal(ta().push_tries, 1);
  assert.equal(await academy.F.billingPaused({}), true, "nothing reached the client yet");
  assert.equal(studio.tg.filter((x) => /has paid again/.test(x)).length, 1);
  assert.equal(studio.F.billingPublic(ta()).push_waiting.length > 0, true, "the console card can show it's waiting");
});
await t("Next hour the Command times out: still kept, still an error, Ty not told twice", async () => {
  hour(); hosts["https://test-academy.example"].mode = "timeout";
  const r = await studio.F.billingTick(env);
  assert.ok(r.error && /timeout/i.test(r.error)); assert.equal(ta().push_tries, 2); assert.equal(ta().pushes.length, 1);
  assert.equal(studio.tg.filter((x) => /has paid again/.test(x)).length, 1);
});
await t("A network error and an ok:false answer don't count as delivered either", async () => {
  hour(); hosts["https://test-academy.example"].mode = "network";
  assert.ok((await studio.F.billingTick(env)).error); assert.equal(ta().pushes.length, 1);
  hour(); hosts["https://test-academy.example"].mode = "refuses";
  const r = await studio.F.billingTick(env); assert.ok(/Not ready/.test(r.error)); assert.equal(ta().pushes.length, 1);
});
await t("Command back: the change lands, Test Academy's background work switches back on, owner thanked, queue cleared", async () => {
  hour(); hosts["https://test-academy.example"].mode = "up";
  const r = await studio.F.billingTick(env);
  assert.equal(r, "not-due", "nothing new changed, nothing failed");
  assert.equal(await academy.F.billingPaused({}), false);
  assert.ok(/payment has come through/.test(academy.ownerTg.at(-1)));
  assert.equal(ta().pushes, undefined); assert.equal(ta().push_error, undefined); assert.equal(studio.F.billingPublic(ta()).push_waiting, null);
  const n = hosts["https://test-academy.example"].got.length; hour(); await studio.F.billingTick(env);
  assert.equal(hosts["https://test-academy.example"].got.length, n, "a delivered change is never sent twice");
});
await t("Missed payment then pause while the Command is down: both arrive in order once it's back", async () => {
  hosts["https://test-academy.example"].got.length = 0; academy.ownerTg.length = 0;
  hosts["https://test-academy.example"].mode = "503"; subStatus = "past_due";
  hour(); assert.ok((await studio.F.billingTick(env)).error); assert.equal(ta().status, "overdue");
  now += 8 * 864e5; assert.ok((await studio.F.billingTick(env)).error); assert.equal(ta().paused, true);
  assert.deepEqual(ta().pushes.map((p) => [p.path, p.body.paused]), [["billing", false], ["billing", true]]);
  hour(); hosts["https://test-academy.example"].mode = "up";
  await studio.F.billingTick(env);
  assert.deepEqual(hosts["https://test-academy.example"].got.map((g) => g[1].paused), [false, true]);
  assert.ok(/didn't go through/.test(academy.ownerTg[0]) && /paused/.test(academy.ownerTg[1]), "owner hears it in the right order");
  assert.equal(await academy.F.billingPaused({}), true); assert.equal(ta().pushes, undefined);
});
await t("Data separation: Harbour Yoga's Command never gets Test Academy's changes, and Test Academy's outage never touches Harbour Yoga's record", async () => {
  assert.ok(hosts["https://harbour-yoga.example"].got.every(([, b]) => b.status !== "overdue"));
  assert.equal(hy().pushes, undefined); assert.equal(hy().status, "paid");
  assert.equal(other.S.billing, undefined, "nothing changed for Harbour Yoga, so nothing was sent");
  assert.equal(academy.S.fleet, undefined, "a client Command never holds Studio's client list");
});
await t("Stripe error: the step fails (Ty alerted by the streak), nothing changes, picks up next hour", async () => {
  hour(); stripeDown = true; subStatus = "active";
  const before = ta().status, r = await studio.F.billingTick(env);
  assert.ok(r.error && /Stripe/.test(r.error) && /api_error/.test(r.error)); assert.equal(ta().status, before); assert.ok(ta().last_error);
  hour(); stripeDown = false;
  await studio.F.billingTick(env);
  assert.equal(ta().status, "paid"); assert.equal(ta().last_error, undefined); assert.equal(await academy.F.billingPaused({}), false);
});
await t("New plan: if the client's Command doesn't confirm the price, the hourly check sends it until it does", async () => {
  const it = { id: "n1", business: "Test Academy Two", host: "https://test-academy.example", token: "seal-ta" };
  studio.S.fleet.items.push(it); hosts["https://test-academy.example"].mode = "503";
  const r = await studio.F.billingSetup(env, it, studio.S.fleet.items, { monthly_aud: 297 });
  assert.equal(r.ok, true);
  const b = () => studio.S.fleet.items.find((x) => x.id === "n1").billing;
  assert.deepEqual(b().pushes, [{ path: "plan", body: { plan_aud: 297 } }]);
  hour(); hosts["https://test-academy.example"].mode = "up"; hosts["https://test-academy.example"].got.length = 0;
  await studio.F.billingTick(env);
  assert.deepEqual(hosts["https://test-academy.example"].got.filter((g) => g[0] === "plan"), [["plan", { plan_aud: 297 }]]); assert.equal(b().pushes, undefined);
});
await t("The waiting list is capped, newest kept", async () => {
  const b = { pushes: [] };
  const fill = new Function("BILLING_MAX_PUSHES", grab(/function billingQueue\([^\n]*\n/) + "return billingQueue;")(Number(src.match(/var BILLING_MAX_PUSHES = (\d+);/)[1]));
  for (let i = 0; i < 25; i++) fill(b, "billing", { n: i });
  assert.ok(b.pushes.length <= 10); assert.equal(b.pushes.at(-1).body.n, 24);
});
await t("Wired in: no fire-and-forget billing push left, hourly step still registered", async () => {
  const tick = grab(/async function billingTick\([\s\S]*?\n}/), setup = grab(/async function billingSetup\([\s\S]*?\n}/);
  assert.ok(!/fleetCall\(/.test(tick) && !/fleetCall\(/.test(setup), "pushes go through billingSend/billingFlush");
  assert.ok(src.includes('["Monthly billing", () => billingTick(e)]'));
});
console.log(ok + " passed, 0 failed");
