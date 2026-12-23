// v456 (NICE 15d2) GoHighLevel care: products and prices. The owner asks Command to rename a product and put its
// monthly price up. Command lists the products (ghl_list_products), then ONE card shows the product's name before ->
// after and each price that would change (a price already at that amount isn't on the card; a big jump is called out);
// nothing changes until the owner approves. Approved, GoHighLevel gets the new name and amount with the rest of the
// product and price kept as they were. Undo puts each back unless someone has changed it since (named). A price changed
// by hand between the card and the approval is never overwritten. A product it can't read, an amount that isn't a
// number, or a price from another product makes no card. Before v456, propose_ghl_change refused products entirely and
// there was no way to list them.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-ac.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const GHL = {
  products: {
    prodA: { _id: "prodA", name: "Kids Classes", description: "Weekly classes for 3-5s", productType: "SERVICE", locationId: "loc-ac", image: "https://img.test/a.png", availableInStore: true },
    prodB: { _id: "prodB", name: "Holiday Camp", description: "", productType: "SERVICE", locationId: "loc-ac" }
  },
  prices: {
    pr1: { _id: "pr1", product: "prodA", name: "Monthly", type: "recurring", currency: "AUD", amount: 99, recurring: { interval: "month", intervalCount: 1 }, locationId: "loc-ac" },
    pr2: { _id: "pr2", product: "prodA", name: "Term pass", type: "one_time", currency: "AUD", amount: 450, compareAtPrice: 520, locationId: "loc-ac" },
    pr3: { _id: "pr3", product: "prodB", name: "Day", type: "one_time", currency: "AUD", amount: 50, locationId: "loc-ac" }
  }
};
const writes = [], asks = []; let seq = 0, script = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const copy = (x) => JSON.parse(JSON.stringify(x));
const replace = (x, body, keep) => { for (const k of Object.keys(x)) if (!keep.includes(k)) delete x[k]; Object.assign(x, body); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = u.replace("https://services.leadconnectorhq.com", "").split("?")[0];
    if (m !== "GET") writes.push(m + " " + p + " " + JSON.stringify(body || {}));
    let mm;
    // a PUT replaces the record, like GoHighLevel: anything the request leaves out is gone
    if (p === "/products/") return Response.json({ products: Object.values(GHL.products).map(copy), total: 2 });
    if ((mm = p.match(/^\/products\/([A-Za-z0-9]+)\/price$/))) return Response.json({ prices: Object.values(GHL.prices).filter((x) => x.product === mm[1]).map(copy), total: 1 });
    if ((mm = p.match(/^\/products\/([A-Za-z0-9]+)\/price\/([A-Za-z0-9]+)$/))) { const x = GHL.prices[mm[2]]; if (!x || x.product !== mm[1]) return Response.json({ message: "Not found" }, { status: 404 }); if (m === "PUT") replace(x, body, ["_id", "product"]); return Response.json(copy(x)); }
    if ((mm = p.match(/^\/products\/([A-Za-z0-9]+)$/))) { const x = GHL.products[mm[1]]; if (!x) return Response.json({ message: "Not found" }, { status: 404 }); if (m === "PUT") replace(x, body, ["_id"]); return Response.json(copy(x)); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { asks.push(body); const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const ac = (await import(W + "?gc-products")).default;
const envA = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", STUDIO_TEST_KEY: "ac-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-ac.test", TELEGRAM_BOT_TOKEN: "fake-tg-a", GHL_LOCATION_ID: "loc-ac", PUBLIC_ORIGIN: "https://test-academy.test" };
const go = async (path, b) => { waits.length = 0; const r = await ac.fetch(new Request(envA.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + envA.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envA, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const cards = () => (DBS["sb-ac.test"].team_actions || []).filter((a) => a.type === "ghl_change");
const price = (id) => GHL.prices[id];

await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });

// 1. The owner asks; the AI lists the products, then proposes: rename Kids Classes, Monthly 99 -> 119, Term pass
//    already 450 (not on the card) with compare-at 520 -> 560, and Holiday Camp's day 50 -> 500 (a big jump).
script = [[tu("ghl_list_products", {})], [tu("propose_ghl_change", { summary: "New prices for 2027", changes: [
  { op: "product", product_id: "prodA", name: "Kids Classes 2027", prices: [{ price_id: "pr1", amount: 119 }, { price_id: "pr2", amount: 450, compare_at_amount: 560 }] },
  { op: "product", product_id: "prodB", prices: [{ price_id: "pr3", amount: 500 }] }
] })], [{ type: "text", text: "It's on a card for you to approve." }]];
let r = await go("/api/v1/operator/chat", { message: "put kids classes up to 119 a month for 2027, rename it, and holiday camp days to 500" });
assert(r.s === 200, "Command chat answers (" + r.s + ")");
const listed = JSON.stringify(asks[1] || {});
assert(/prodA/.test(listed) && /pr1/.test(listed) && /A\$99\.00\/month/.test(listed) && /Holiday Camp/.test(listed), "ghl_list_products gives the AI each product with its prices and ids");
const card = cards()[0];
assert(card && card.status === "pending" && cards().length === 1, "One GoHighLevel card waits for the owner");
assert(!writes.length && price("pr1").amount === 99 && GHL.products.prodA.name === "Kids Classes", "Nothing changed in GoHighLevel before approval");
const n = card.params.note;
assert(/^Kids Classes: name “Kids Classes” → “Kids Classes 2027”/.test(n), "The card shows the product's name before -> after (" + n.slice(0, 400) + ")");
assert(/price “Monthly” A\$99\.00\/month → A\$119\.00\/month/.test(n), "The card shows the monthly price before -> after");
assert(/“Term pass” compare-at price A\$520\.00 → A\$560\.00/.test(n) && !/Term pass” A\$450/.test(n), "The term pass shows only its compare-at change (its amount is already 450)");
assert(/price “Day” A\$50\.00 → A\$500\.00 \(a big change: check the amount before you approve\)/.test(n), "A 10x jump is called out on the card");
assert(!/Monthly[^\n]*big change/.test(n), "An ordinary rise isn't called out");

// 2. Approve: GoHighLevel gets the new name and amounts, and everything else on the product and price is kept.
r = await go("/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "The owner approves (" + r.t.slice(0, 160) + ")");
const pa = GHL.products.prodA, p1 = price("pr1");
assert(pa.name === "Kids Classes 2027" && pa.description === "Weekly classes for 3-5s" && pa.productType === "SERVICE" && pa.image === "https://img.test/a.png" && pa.availableInStore === true && pa.locationId === "loc-ac", "The product is renamed and keeps its description, type, image and store setting");
assert(p1.amount === 119 && p1.currency === "AUD" && p1.type === "recurring" && p1.name === "Monthly" && p1.recurring && p1.recurring.interval === "month" && p1.locationId === "loc-ac", "The monthly price is 119 and keeps its name, currency and monthly billing");
assert(price("pr2").amount === 450 && price("pr2").compareAtPrice === 560 && price("pr3").amount === 500, "The term pass compare-at and the camp day changed as shown");
assert(writes.filter((w) => /^PUT \/products\//.test(w)).length === 4, "Exactly four writes in GoHighLevel (one product, three prices)");
r = await go("/api/v1/team/ghl-care");
const ch = r.j.changes[0];
assert(r.s === 200 && ch && ch.steps === 2 && !ch.undone, "The change is listed in Settings, ready to undo");

// 3. Someone changes the camp day by hand to 480; undo puts the rest back and leaves that one, naming it.
price("pr3").amount = 480;
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.ok && price("pr1").amount === 99 && price("pr2").compareAtPrice === 520 && GHL.products.prodA.name === "Kids Classes", "Undo puts the name, the monthly price and the compare-at price back");
assert(price("pr1").recurring.interval === "month" && GHL.products.prodA.image === "https://img.test/a.png" && GHL.products.prodA.description === "Weekly classes for 3-5s", "Undo keeps the rest of the product and price as they were");
assert(price("pr3").amount === 480 && r.j.skipped.some((s) => /Holiday Camp price “Day” \(changed since\)/.test(s)), "The camp day changed by hand stays at 480 and undo names it");
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.already, "Undo twice does nothing more");

// 4. A price changed by hand between the card and the approval is never overwritten.
script = [[tu("propose_ghl_change", { summary: "Monthly to 129", changes: [{ op: "product", product_id: "prodA", prices: [{ price_id: "pr1", amount: 129 }] }] })], [{ type: "text", text: "On a card." }]];
await go("/api/v1/operator/chat", { message: "monthly to 129" });
const card2 = cards().find((c) => c.id !== card.id);
assert(card2 && card2.status === "pending" && /A\$99\.00\/month → A\$129\.00\/month/.test(card2.params.note), "A second card shows 99 -> 129");
price("pr1").amount = 105;
const before4 = writes.length;
r = await go("/api/v1/team/actions/" + card2.id + "/approve", {});
assert(price("pr1").amount === 105 && writes.length === before4, "The price changed by hand to 105 is left alone on approval (nothing written)");
assert(/then stopped: the price “Monthly” of Kids Classes has changed since this card was made \(now A\$105\.00\/month\)/.test(r.t) && !/GoHighLevel said/.test(r.t), "The owner is told the price changed since the card was made (" + r.t.slice(0, 200) + ")");

// 5. A product it can't read, an amount that isn't a number, or a price from another product makes no card.
const nCards = cards().length;
script = [[tu("propose_ghl_change", { summary: "Gone", changes: [{ op: "product", product_id: "prodGone", prices: [{ price_id: "pr1", amount: 10 }] }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "change the gone product" });
script = [[tu("propose_ghl_change", { summary: "Abc", changes: [{ op: "product", product_id: "prodA", prices: [{ price_id: "pr1", amount: "abc" }] }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "make it abc" });
script = [[tu("propose_ghl_change", { summary: "Wrong product", changes: [{ op: "product", product_id: "prodB", prices: [{ price_id: "pr1", amount: 10 }] }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "camp monthly 10" });
assert(cards().length === nCards, "No card for a product it can't read, a price that isn't a number, or a price from another product");
console.log("ghl-care-products-nice15d2-v456 OK");
