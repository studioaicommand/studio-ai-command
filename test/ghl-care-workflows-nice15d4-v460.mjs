// v460 (NICE 15d4) GoHighLevel care: workflows, only where HighLevel's Workflows API is switched on. The owner asks
// Command to put four people into their published "Welcome series" workflow. Command lists the workflows
// (ghl_list_workflows), then ONE card names the people it would start the workflow for, says it starts the workflow's
// own texts and emails now and that undo stops the rest but can't take back what was sent, and leaves out the one who
// asked not to be contacted and the one it couldn't read (counted). Nothing happens until the owner approves; approved,
// only those two are added; undo takes them out again. A draft workflow gets no card. Stopping a workflow for someone
// is a card too, and its undo never adds them back (that would restart it). A workflow taken back to draft between
// the card and the approval gets nobody added. Where GoHighLevel answers WORKFLOW_API_NOT_ENABLED_FOR_LOCATION the
// owner is told plainly and no card is made. Before v460 there was no ghl_list_workflows and propose_ghl_change
// refused op workflow.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-ac.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const GHL = {
  workflows: { wf1: { id: "wf1", name: "Welcome series", status: "published", locationId: "loc-ac" }, wf2: { id: "wf2", name: "Spring promo", status: "draft", locationId: "loc-ac" } },
  contacts: { c1: { id: "c1", firstName: "Ann", lastName: "Lee" }, c2: { id: "c2", firstName: "Ben", lastName: "Moss" }, c3: { id: "c3", firstName: "Cat", lastName: "Ng", dnd: true } },
  enrolled: new Set(["wf1:c9"]), apiOff: false
};
const writes = [], asks = []; let seq = 0, script = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const copy = (x) => JSON.parse(JSON.stringify(x));
const OFF = { statusCode: 403, message: "Workflow API is not enabled for this location", code: "WORKFLOW_API_NOT_ENABLED_FOR_LOCATION" };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = u.replace("https://services.leadconnectorhq.com", "").split("?")[0];
    if (m !== "GET") writes.push(m + " " + p);
    let mm;
    if (p === "/workflows/") return GHL.apiOff ? Response.json(OFF, { status: 403 }) : Response.json({ workflows: Object.values(GHL.workflows).map(copy) });
    if ((mm = p.match(/^\/contacts\/([A-Za-z0-9]+)\/workflow\/([A-Za-z0-9]+)$/))) {
      if (GHL.apiOff) return Response.json(OFF, { status: 403 });
      const k = mm[2] + ":" + mm[1];
      if (m === "POST") GHL.enrolled.add(k); else if (m === "DELETE") GHL.enrolled.delete(k);
      return Response.json({ succeded: true });
    }
    if ((mm = p.match(/^\/contacts\/([A-Za-z0-9]+)$/))) { const c = GHL.contacts[mm[1]]; return c ? Response.json({ contact: copy(c) }) : Response.json({ message: "Contact not found" }, { status: 404 }); }
    return Response.json({ conversations: [], contacts: [], messages: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { asks.push(body); const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const ac = (await import(W + "?gc-workflows")).default;
const envA = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", STUDIO_TEST_KEY: "ac-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-ac.test", TELEGRAM_BOT_TOKEN: "fake-tg-a", GHL_LOCATION_ID: "loc-ac", PUBLIC_ORIGIN: "https://test-academy.test" };
const go = async (path, b) => { waits.length = 0; const r = await ac.fetch(new Request(envA.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + envA.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envA, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const cards = () => (DBS["sb-ac.test"].team_actions || []).filter((a) => a.type === "ghl_change");
const inWf = (w, c) => GHL.enrolled.has(w + ":" + c);
const toolText = (i) => JSON.stringify((asks[i] || {}).messages || []);

await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });

// 1. The owner asks; the AI lists the workflows, then proposes four people for the published Welcome series.
script = [[tu("ghl_list_workflows", {})], [tu("propose_ghl_change", { summary: "Welcome series for the new sign-ups", changes: [
  { op: "workflow", action: "add", workflow_id: "wf1", contact_ids: ["c1", "c2", "c3", "cGone"] }
] })], [{ type: "text", text: "It's on a card for you to approve." }]];
let r = await go("/api/v1/operator/chat", { message: "put Ann, Ben, Cat and Dee into the welcome series" });
assert(r.s === 200, "Command chat answers (" + r.s + ")");
const listed = toolText(1);
assert(/wf1/.test(listed) && /Welcome series/.test(listed) && /\\"status\\":\\"published\\"/.test(listed) && /\\"status\\":\\"draft\\"/.test(listed), "ghl_list_workflows gives the AI each workflow's id, name and whether it's published");
const card = cards()[0];
assert(card && card.status === "pending" && cards().length === 1, "One GoHighLevel card waits for the owner");
assert(!writes.length && !inWf("wf1", "c1"), "Nothing changed in GoHighLevel before approval");
const n = card.params.note;
assert(/^Start the “Welcome series” workflow for 2 contacts: Ann Lee, Ben Moss/.test(n), "The card names the two people it would start the workflow for (" + n.slice(0, 400) + ")");
assert(/including any texts or emails it sends\. Undo stops the rest of its steps; anything already sent stays sent\./.test(n), "The card says it starts the workflow's texts and emails now, and what undo can't take back");
assert(/Left out 1 who asked not to be contacted\./.test(n) && !/Cat Ng/.test(n), "The person who asked not to be contacted is left out and counted");
assert(/Left out 1 contact I couldn't read in GoHighLevel just now\./.test(n), "The contact it couldn't read is left out and counted");

// 2. Approve: only Ann and Ben are added.
r = await go("/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "The owner approves (" + r.t.slice(0, 160) + ")");
assert(inWf("wf1", "c1") && inWf("wf1", "c2") && !inWf("wf1", "c3"), "Ann and Ben are in the Welcome series, Cat is not");
assert(writes.filter((w) => /^POST \/contacts\/c[0-9A-Za-z]+\/workflow\/wf1$/.test(w)).length === 2 && writes.length === 2, "Exactly two writes in GoHighLevel (" + writes.join(" | ") + ")");
r = await go("/api/v1/team/ghl-care");
const ch = r.j.changes[0];
assert(r.s === 200 && ch && ch.steps === 1 && !ch.undone, "The change is listed in Settings, ready to undo");

// 3. Undo takes them out again; someone who was already in the workflow before stays.
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.ok && !inWf("wf1", "c1") && !inWf("wf1", "c2") && inWf("wf1", "c9"), "Undo takes Ann and Ben out of the workflow and leaves everyone else");
r = await go("/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.already, "Undo twice does nothing more");

// 4. A draft workflow gets no card.
let nCards = cards().length;
script = [[tu("propose_ghl_change", { summary: "Spring promo", changes: [{ op: "workflow", action: "add", workflow_id: "wf2", contact_ids: ["c1"] }] })], [{ type: "text", text: "Hmm." }]];
await go("/api/v1/operator/chat", { message: "put Ann in the spring promo" });
assert(cards().length === nCards && /“Spring promo” is a draft in GoHighLevel, so adding people to it does nothing/.test(toolText(asks.length - 1)), "A draft workflow gets no card, and the AI is told why");

// 5. Stopping the workflow for someone: a card, then undo never adds them back.
GHL.enrolled.add("wf1:c2");
script = [[tu("propose_ghl_change", { summary: "Take Ben out of the welcome series", changes: [{ op: "workflow", action: "remove", workflow_id: "wf1", contact_ids: ["c2"] }] })], [{ type: "text", text: "On a card." }]];
await go("/api/v1/operator/chat", { message: "take Ben out of the welcome series" });
const card2 = cards().find((c) => c.id !== card.id);
assert(card2 && /^Stop the “Welcome series” workflow for 1 contact: Ben Moss/.test(card2.params.note) && /Undo can't put them back: adding them again would start “Welcome series” from its first step\./.test(card2.params.note), "Stopping shows one card that says undo can't put Ben back");
r = await go("/api/v1/team/actions/" + card2.id + "/approve", {});
assert(r.s === 200 && !inWf("wf1", "c2"), "Approved, Ben is out of the workflow");
r = await go("/api/v1/team/ghl-care");
const ch2 = r.j.changes[0];
const w5 = writes.length;
r = await go("/api/v1/team/ghl-care/" + ch2.id + "/undo", {});
assert(r.j.ok && !inWf("wf1", "c2") && writes.length === w5 && r.j.skipped.some((s) => /would start it again from its first step/.test(s)), "Undo doesn't add Ben back and says why");

// 6. A workflow taken back to draft between the card and the approval gets nobody added.
script = [[tu("propose_ghl_change", { summary: "Welcome series for Ann", changes: [{ op: "workflow", action: "add", workflow_id: "wf1", contact_ids: ["c1"] }] })], [{ type: "text", text: "On a card." }]];
await go("/api/v1/operator/chat", { message: "welcome series for Ann" });
const card3 = cards().find((c) => c.id !== card.id && c.id !== card2.id);
assert(card3 && card3.status === "pending", "A third card waits");
GHL.workflows.wf1.status = "draft";
const w6 = writes.length;
r = await go("/api/v1/team/actions/" + card3.id + "/approve", {});
assert(!inWf("wf1", "c1") && writes.length === w6, "Nobody is added to a workflow that went back to draft");
assert(/then stopped: the “Welcome series” workflow isn't published any more, so I didn't add anyone/.test(r.t), "The owner is told the workflow isn't published any more (" + r.t.slice(0, 200) + ")");
GHL.workflows.wf1.status = "published";

// 7. Workflows API not switched on for this sub-account: said plainly, no card.
GHL.apiOff = true;
nCards = cards().length;
script = [[tu("ghl_list_workflows", {})], [tu("propose_ghl_change", { summary: "Welcome series", changes: [{ op: "workflow", action: "add", workflow_id: "wf1", contact_ids: ["c1"] }] })], [{ type: "text", text: "Hmm." }]];
const a7 = asks.length;
await go("/api/v1/operator/chat", { message: "welcome series for Ann" });
assert(/Workflows API isn't switched on for this business's account/.test(toolText(a7 + 1)), "ghl_list_workflows says plainly that the Workflows API isn't switched on");
assert(/Workflows API isn't switched on for this business's account/.test(toolText(a7 + 2)) && cards().length === nCards, "propose_ghl_change says the same and makes no card");
assert(!inWf("wf1", "c1"), "Nothing changed in GoHighLevel");
console.log("ghl-care-workflows-nice15d4-v460 OK");
