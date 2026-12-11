// v240 (backlog 42) All locations: one owner sees every site's totals side by side, never their customers.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const blk = src.match(/async function locList\([\s\S]*?\nasync function locRoute\([\s\S]*?\n}/)[0], dec = src.match(/function fleetDecode\([\s\S]*?\n}/)[0];
let store = {}, statuses = {}, audits = [];
const st = (biz, total, extra = {}) => ({ ok: true, business: biz, approvals_waiting: 1, value: { month: "December 2026", total, bookings: Math.round(total / 100), hours: 6, after_hours: 3, roi: 4.1, last_month: { label: "November 2026", total: total * 0.8 } }, health: { failing: [], last_run_at: new Date().toISOString() }, setup: { channels: { inbox: true, email: true, instagram: true, phone: true } }, ...extra });
const L = new Function("secGet", "secPut", "fleetInfo", "instGet", "fleetCall", "seal", "audit", dec + "\n" + blk + ";return { locRoute, locNotes, locRow };")(
  async (e, k) => store[k] || null, async (e, k, v) => { store[k] = v; }, async () => st("ignored", 2400), async () => ({ custom: true, business_name: "Harbour Physio Noosa" }),
  async (e, it) => { const s = statuses[it.host]; if (s === "down") throw new Error("timeout"); return s || { ok: false }; }, async (e, t) => "sealed:" + t, async (e, a) => audits.push(a));
// v246: owners connect with read-only location codes (SFL1); Studio's connect codes (SFC1) are refused (test/locations-key-v246.mjs)
const code = (h, b) => "SFL1." + Buffer.from(JSON.stringify({ h, k: "a".repeat(64), b })).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const url = { origin: "https://harbour-noosa.studioflowandsystems.app" };
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };
await t("Before connecting: an invitation to connect, nothing else", async () => { const r = await L.locRoute("/locations", "GET", {}, {}, url); assert.ok(r.ok && r.empty && r.rows.length === 0); });
await t("Connecting checks the location answers, saves its key sealed, and records it", async () => {
  statuses["https://harbour-cooroy.studioflowandsystems.app"] = st("Harbour Physio Cooroy", 600, { approvals_waiting: 7, setup: { channels: { inbox: true, email: false, instagram: true, phone: false } } });
  const r = await L.locRoute("/locations/add", "POST", { code: code("https://harbour-cooroy.studioflowandsystems.app", "Cooroy") }, {}, url);
  assert.ok(r.ok && r.business === "Harbour Physio Cooroy"); assert.ok(store.locations.items[0].token.startsWith("sealed:")); assert.equal(audits[0].action, "location_added");
  assert.equal((await L.locRoute("/locations/add", "POST", { code: code("https://harbour-cooroy.studioflowandsystems.app", "x") }, {}, url)).ok, false, "no duplicates");
  assert.ok(/That's this Command/.test((await L.locRoute("/locations/add", "POST", { code: code(url.origin, "me") }, {}, url)).error));
  statuses["https://dead.example.com"] = "down"; assert.ok(/Couldn't reach/.test((await L.locRoute("/locations/add", "POST", { code: code("https://dead.example.com", "x") }, {}, url)).error));
  assert.ok(/isn't right/.test((await L.locRoute("/locations/add", "POST", { code: "nonsense" }, {}, url)).error));
  assert.ok(/private connect code/.test((await L.locRoute("/locations/add", "POST", { code: "SFC1." + Buffer.from(JSON.stringify({ h: "https://x.example.com", t: "a".repeat(40), b: "x" })).toString("base64url") }, {}, url)).error), "Studio's admin code is refused");
});
await t("The roll-up ranks sites, totals them and says what needs attention in plain words", async () => {
  const r = await L.locRoute("/locations", "GET", {}, {}, url);
  assert.equal(r.rows[0].business, "Harbour Physio Noosa"); assert.ok(r.rows[0].self); assert.equal(r.totals.value, 3000); assert.equal(r.totals.sites, 2); assert.equal(r.totals.approvals_waiting, 8);
  const notes = r.notes.join(" | ");
  assert.ok(/Harbour Physio Cooroy has 7 replies and tasks waiting/.test(notes) && /isn't connected to email and the phone receptionist/.test(notes) && /well behind the others/.test(notes));
  assert.ok(!JSON.stringify(r).includes("sealed:"), "keys never leave the server");
});
await t("A location that stops answering shows as not answering, the rest still show", async () => {
  statuses["https://harbour-cooroy.studioflowandsystems.app"] = "down";
  const r = await L.locRoute("/locations", "GET", {}, {}, url); const c = r.rows.find((x) => !x.self);
  assert.equal(c.online, false); assert.ok(r.notes.some((x) => /isn't answering/.test(x))); assert.equal(r.totals.online, 1);
});
await t("Disconnecting removes it and records it; Studio's own Command can't use this", async () => {
  const id = store.locations.items[0].id; assert.ok((await L.locRoute("/locations/remove", "POST", { id }, {}, url)).ok); assert.equal(store.locations.items.length, 0); assert.equal(audits.at(-1).action, "location_removed");
  const S = new Function("secGet", "secPut", "fleetInfo", "instGet", "fleetCall", "seal", "audit", dec + "\n" + blk + ";return { locRoute };")(async () => null, async () => {}, async () => null, async () => ({}), async () => null, async () => "", async () => {});
  assert.ok(/Client Commands/.test((await S.locRoute("/locations", "GET", {}, {}, url)).error));
});
await t("Wired in: owner-only route and the Money card on client copies", async () => { assert.ok(src.includes("client-offers|biz-updates|locations|sources") && src.includes('if (seg[0] === "locations")') && src.includes("if (INST && INST.custom) v240locations(el);")); });
console.log(n + " passed, 0 failed");
