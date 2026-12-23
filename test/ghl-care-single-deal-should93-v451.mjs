// v451 (SHOULD 93) GoHighLevel care: on a client's Command, the AI's quick "move this deal" tool (ghl_move_opportunity)
// no longer moves the deal straight away. It puts ONE GoHighLevel care card up showing the deal and the stage it's in
// now, moves it only when the owner approves, and the move can be undone (from Settings or Telegram). A pipeline the
// AI left out is found from the stage. Studio's own Command still moves the deal straight away (Ty's own sales work).
// Before v451 a client's deal moved with no card and no undo.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-ac.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-st.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }] } };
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
const ac = (await import(W + "?gc-one")).default, st = (await import(W + "?gc-one-s")).default;
const envA = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", STUDIO_TEST_KEY: "ac-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-ac.test", TELEGRAM_BOT_TOKEN: "fake-tg-a", GHL_LOCATION_ID: "loc-ac", PUBLIC_ORIGIN: "https://test-academy.test" };
const { FLEET_TOKEN: _ft, ...envA0 } = envA;
const envS = { ...envA0, STUDIO_TEST_KEY: "st-key", SUPABASE_URL: "https://sb-st.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", GHL_LOCATION_ID: "loc-st", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const goW = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const go = (path, b) => goW(ac, envA, path, b);
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const cards = () => (DBS["sb-ac.test"].team_actions || []).filter((a) => a.type === "ghl_change");
const stageOf = (id) => GHL.opps[id].pipelineStageId;

await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });

// 1. Client copy: "move Jess to quote sent" puts a card up and moves nothing (no pipeline given: found from the stage).
script = [[tu("ghl_move_opportunity", { opportunity_id: "oppa", stage_id: "stQuote", opportunity_name: "Jess" })], [{ type: "text", text: "It's on a card for you." }]];
let r = await go("/api/v1/operator/chat", { message: "move Jess's deal to quote sent" });
assert(r.s === 200, "Command chat answers (" + r.s + ")");
const card = cards()[0];
assert(card && card.status === "pending" && cards().length === 1, "Client copy: one GoHighLevel care card waits for the owner");
assert(!writes.some((w) => /^PUT \/opportunities\//.test(w)) && stageOf("oppa") === "stNew", "The deal didn't move before approval");
assert(/Jess Smith \| Bathroom \(now New lead\)/.test(card.params.note) && /Quote sent/.test(card.params.note), "The card shows the deal, the stage it's in now and the new stage (" + String(card.params.note).slice(0, 160) + ")");
assert(/Jess Smith \| Bathroom/.test(card.title) && /Quote sent/.test(card.title), "The card's title names the deal and the new stage (" + card.title + ")");

// 2. Approve: the deal moves, once; it's listed in Settings and undo puts it back.
r = await go("/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200 && stageOf("oppa") === "stQuote", "Approved: Jess's deal is now in Quote sent (" + r.t.slice(0, 120) + ")");
assert(writes.filter((w) => /^PUT \/opportunities\//.test(w)).length === 1, "Exactly one deal was changed in GoHighLevel");
r = await go("/api/v1/team/ghl-care");
const ch = r.j.changes[0];
assert(ch && !ch.undone && /Jess Smith/.test(ch.summary), "The change is listed in Settings with the deal's name");
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.ok && stageOf("oppa") === "stNew", "Undo puts Jess's deal back in New lead");

// 3. A deal already in that stage makes no card; a stage that's in no pipeline makes no card.
script = [[tu("ghl_move_opportunity", { opportunity_id: "oppc", stage_id: "stQuote", pipeline_id: "pipeS" })], [{ type: "text", text: "It's already there." }]];
await go("/api/v1/operator/chat", { message: "move Cy to quote sent" });
script = [[tu("ghl_move_opportunity", { opportunity_id: "oppb", stage_id: "stNowhere" })], [{ type: "text", text: "Let me check." }]];
await go("/api/v1/operator/chat", { message: "move Bo to nowhere" });
assert(cards().length === 1 && stageOf("oppb") === "stNew" && stageOf("oppc") === "stQuote", "A deal already there, or a stage in no pipeline, makes no card and moves nothing");

// 4. Studio's own Command: the quick move still happens straight away.
script = [[tu("ghl_move_opportunity", { opportunity_id: "oppb", stage_id: "stWon", pipeline_id: "pipeS" })], [{ type: "text", text: "Done." }]];
await goW(st, envS, "/api/v1/operator/chat", { message: "move Bo to booked" });
assert(stageOf("oppb") === "stWon" && !(DBS["sb-st.test"].team_actions || []).some((a) => a.type === "ghl_change"), "Studio's own Command: the quick move applies as before");
console.log("ghl-care-single-deal-should93-v451 OK");
