// v450 (NICE 15d1) GoHighLevel care: move many deals to one pipeline stage at once. The owner asks Command to move
// several deals (GoHighLevel opportunities) to "Quote sent". ONE card lists only the deals that would actually move,
// each with the stage it's in now, and leaves out a deal it couldn't read; nothing moves until the owner approves.
// Approved, the deals move; undo puts each back where it was, except one someone has moved again since (named).
// A stage that isn't in that pipeline makes no card. Before v450, propose_ghl_change refused deal stages entirely.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-ac.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const GHL = {
  pipes: [{ id: "pipeS", name: "Sales", stages: [{ id: "stNew", name: "New lead" }, { id: "stQuote", name: "Quote sent" }, { id: "stWon", name: "Booked" }] }, { id: "pipeO", name: "Other", stages: [{ id: "stOther", name: "Elsewhere" }] }],
  opps: {
    oppa: { id: "oppa", name: "Jess Smith | Bathroom", pipelineId: "pipeS", pipelineStageId: "stNew", status: "open" },
    oppb: { id: "oppb", name: "Bo Lee | Shower", pipelineId: "pipeS", pipelineStageId: "stNew", status: "open" },
    oppc: { id: "oppc", name: "Cy Tran | Tiles", pipelineId: "pipeS", pipelineStageId: "stQuote", status: "open" }
  }
};
const writes = []; let seq = 0, script = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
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
    if (p === "/opportunities/pipelines") return Response.json({ pipelines: JSON.parse(JSON.stringify(GHL.pipes)) });
    if ((mm = p.match(/^\/opportunities\/([a-z0-9]+)$/))) { const o = GHL.opps[mm[1]]; if (!o) return Response.json({ message: "Not found" }, { status: 404 }); if (m === "PUT") Object.assign(o, body); return Response.json({ opportunity: JSON.parse(JSON.stringify(o)) }); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const ac = (await import(W + "?gc-deals")).default;
const envA = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", STUDIO_TEST_KEY: "ac-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-ac.test", TELEGRAM_BOT_TOKEN: "fake-tg-a", GHL_LOCATION_ID: "loc-ac", PUBLIC_ORIGIN: "https://test-academy.test" };
const go = async (path, b) => { waits.length = 0; const r = await ac.fetch(new Request(envA.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + envA.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envA, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const cards = () => (DBS["sb-ac.test"].team_actions || []).filter((a) => a.type === "ghl_change");
const stageOf = (id) => GHL.opps[id].pipelineStageId;

await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });

// 1. The owner asks to move four deals to Quote sent: two are in New lead, one is already there, one can't be read.
script = [[tu("propose_ghl_change", { summary: "Move this week's quotes to Quote sent", changes: [
  { op: "deal_stage", opportunity_ids: ["oppa", "oppb", "oppc", "oppgone"], pipeline_id: "pipeS", stage_id: "stQuote" }
] })], [{ type: "text", text: "It's on a card for you to approve." }]];
let r = await go("/api/v1/operator/chat", { message: "move Jess, Bo, Cy and Dan's deals to quote sent" });
assert(r.s === 200, "Command chat answers (" + r.s + ")");
const card = cards()[0];
assert(card && card.status === "pending" && cards().length === 1, "One GoHighLevel card waits for the owner");
assert(!writes.length && stageOf("oppa") === "stNew" && stageOf("oppb") === "stNew", "No deal moved before approval");
const n = card.params.note;
assert(/Move 2 deals to Quote sent \(Sales\)/.test(n), "The card says it moves 2 deals to Quote sent in the Sales pipeline (" + n.slice(0, 200) + ")");
assert(/Jess Smith \| Bathroom \(now New lead\)/.test(n) && /Bo Lee \| Shower \(now New lead\)/.test(n), "Each deal on the card shows the stage it's in now");
assert(!/Cy Tran/.test(n), "Cy's deal, already in Quote sent, isn't on the card");
assert(/Left out 1 deal I couldn't read/.test(n), "The card says one deal couldn't be read and was left out");

// 2. Approve: both deals move.
r = await go("/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "The owner approves (" + r.t.slice(0, 120) + ")");
assert(stageOf("oppa") === "stQuote" && stageOf("oppb") === "stQuote" && stageOf("oppc") === "stQuote", "Jess's and Bo's deals are now in Quote sent");
assert(writes.filter((w) => /^PUT \/opportunities\//.test(w)).length === 2, "Exactly two deals were changed in GoHighLevel");
r = await go("/api/v1/team/ghl-care");
const ch = r.j.changes[0];
assert(r.s === 200 && ch && ch.steps === 1 && !ch.undone, "The change is listed in Settings, ready to undo");

// 3. Bo's deal is moved on by hand to Booked; undo puts Jess back in New lead and leaves Bo's alone, saying so.
GHL.opps.oppb.pipelineStageId = "stWon";
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.ok && stageOf("oppa") === "stNew", "Undo puts Jess's deal back in New lead");
assert(stageOf("oppb") === "stWon" && r.j.skipped.some((s) => /Bo Lee.*moved since/.test(s)), "Bo's deal stays in Booked and undo names it as moved since");
assert(stageOf("oppc") === "stQuote", "Cy's deal (never on the card) is untouched");
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.already, "Undo twice does nothing more");

// 4. A stage that isn't in that pipeline makes no card.
script = [[tu("propose_ghl_change", { summary: "Move Jess", changes: [{ op: "deal_stage", opportunity_ids: ["oppa"], pipeline_id: "pipeS", stage_id: "stOther" }] })], [{ type: "text", text: "Let me check the stages." }]];
await go("/api/v1/operator/chat", { message: "move Jess to elsewhere" });
assert(cards().length === 1, "A stage from another pipeline makes no card");
console.log("ghl-care-deal-stages-nice15d1-v450 OK");
