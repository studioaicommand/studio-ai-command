// v237 Sub-account care step 3: safe, reversible fixes (reply task + needs-reply tag) with an undo record.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const blk = src.match(/var SC_FIX_TAG[\s\S]*?\nasync function scUndo\([\s\S]*?\n}/)[0];
let calls = [], deny = false, saved = 0, audits = [];
globalThis.fetch = async (u, init = {}) => { calls.push({ u: String(u), m: init.method, b: init.body ? JSON.parse(init.body) : null }); if (deny) return new Response("{}", { status: 403 }); return new Response(JSON.stringify(/tasks$/.test(String(u)) ? { task: { id: "t" + calls.length } } : { ok: true }), { status: 200 }); };
const acct = { id: "sc1", name: "Karinya", location_id: "LOC1234567890" };
const F = new Function("audit", "scSave", "scAccounts", "scToken", blk + ";return { scAutoFix, scUndo };")(async (e, x) => audits.push(x), async () => { saved++; }, () => [acct], async () => "pit-x");
const now = Date.now(), res = () => ({ issues: [{ code: "waiting", level: "bad", text: "2 enquiries waiting", fix: "Reply", data: [{ contact_id: "c1", name: "Jess", last: now - 5 * 36e5 }, { contact_id: "c2", name: "Ben", last: now - 30 * 36e5 }] }], info: [] });
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
const s = { fixes: [] };
await t("Each waiting enquiry gets a reply task due within the hour and a needs-reply tag, and nothing is sent", async () => {
  const d = await F.scAutoFix({}, acct, "pit-x", res(), s);
  assert.equal(d.length, 2); assert.ok(/Reply to Jess \(waiting 5 hours\)/.test(calls[0].b.title)); assert.deepEqual(calls[1].b, { tags: ["needs-reply"] });
  assert.ok(calls.every((c) => /\/contacts\/c[12]\/(tasks|tags)$/.test(new URL(c.u).pathname) && c.m === "POST"));
  assert.ok(!calls.some((c) => /conversations\/messages|\/messages/.test(c.u))); assert.equal(audits[0].action, "subcare_fix");
});
await t("The same waiting enquiry isn't fixed twice", async () => { calls = []; assert.equal((await F.scAutoFix({}, acct, "pit-x", res(), s)).length, 0); assert.equal(calls.length, 0); });
await t("Undo removes exactly that task and tag and records it", async () => {
  calls = []; const f = s.fixes[0]; const r = await F.scUndo({}, s, f.id);
  assert.ok(r.ok && f.undone); assert.deepEqual(calls.map((c) => c.m), ["DELETE", "DELETE"]); assert.ok(calls[0].u.endsWith("/contacts/" + f.contact_id + "/tasks/" + f.task_id)); assert.deepEqual(calls[1].b, { tags: ["needs-reply"] }); assert.ok(saved >= 1);
  assert.ok((await F.scUndo({}, s, f.id)).already); assert.equal((await F.scUndo({}, s, "nope")).ok, false);
});
await t("Without write permission it stops and says so, changing nothing", async () => { deny = true; calls = []; const r = res(); r.issues[0].data = [{ contact_id: "c9", name: "Kim", last: now - 3 * 36e5 }]; const d = await F.scAutoFix({}, acct, "pit-x", r, { fixes: [] }); assert.equal(d.length, 0); assert.ok(r.info.some((x) => /contacts\.write/.test(x))); assert.equal(calls.length, 1); deny = false; });
await t("Studio's own account is never auto-fixed; the screen shows fixes with Undo; owner is told", async () => {
  assert.ok(src.includes('tok && a.id !== "self" ? await scAutoFix(env, a, tok, r, s)') && src.includes("data-sc-undo") && src.includes('p === "/subcare/undo" && m === "POST"') && src.includes("Sub-account care fixed this for you"));
});
console.log(n + " passed, 0 failed");
