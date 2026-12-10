// v216 When Stripe can't be read, the billing desk reports an error and changes nothing (it never marks open
// invoices as paid or stops chasing quietly), then picks up again once Stripe answers.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const code = src.match(/async function billingDesk\([\s\S]*?\n}/)[0];
let S = { billing_desk: { inv: { in_1: { name: "Harbour Physio", first_seen: new Date(Date.now() - 2 * 864e5).toISOString(), sent: [0] } } } }, tg = [], stripe = "down";
const deps = { enabled2: () => true, enabled: () => true, inboxSettings: () => ({}), getSettings: async () => ({}), brisbaneNow: () => ({ hour: 9, dow: 3, date: "2026-12-10" }),
  linkGet: async (e, k) => JSON.parse(JSON.stringify(S[k] || null)), saveSetting: async (e, k, v) => { S[k] = JSON.parse(JSON.stringify(v)); },
  listInvoices: async () => { if (stripe === "down") throw new Error("Stripe GET /invoices 401: Invalid API Key provided"); return { data: [] }; },
  notify: async (e, t) => tg.push(t), esc2: (s) => String(s), BILL_STAGES: [0, 3, 7], BILL_CALL_DAY: 10, billMoney: () => "$1,997.00", upsertContact: async () => null, billDraft: () => ({}), insert: async () => [] };
const F = new Function(...Object.keys(deps), code + ";return billingDesk")(...Object.values(deps));
const r1 = await F({}, { force: true });
assert.ok(r1.error && /Invalid API Key/.test(r1.error), "reports the Stripe error so the hourly run counts it");
assert.ok(!S.billing_desk.inv.in_1.closed && !tg.some((t) => /Paid/.test(t)), "the open invoice is not marked paid");
assert.ok(!S.billing_desk.last_run, "it tries again next hour");
stripe = "up";
const r2 = await F({}, { force: true });
assert.ok(r2.ok && S.billing_desk.inv.in_1.closed && tg.some((t) => /Paid/.test(t)), "once Stripe answers and the invoice is gone, it's marked paid as normal");
console.log("  ✓ Stripe down: error reported, nothing marked paid, retried; Stripe back: normal\n1 passed, 0 failed");
