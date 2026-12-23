// v463 (SHOULD 98) GoHighLevel care: undo of a tag change checks each person first. Before v463, undo took the tags a
// card added off everyone on it (or put removed ones back) without looking: an opt-out tag like do-not-contact came off
// again, and a customer who had opted out since, or whose tags someone changed by hand, was changed anyway. Now undo
// re-reads each person, leaves anyone whose tags changed since (named), never takes an opt-out tag off (named), says
// who it couldn't read, and still puts back the rest. Cards approved before v463 (no saved "after") use a fallback check.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-ac.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const ppl = (id, first, tags) => ({ id, firstName: first, email: id + "@x.test", tags });
const GHL = { contacts: { jess: ppl("jess", "Jess", ["student"]), bo: ppl("bo", "Bo", []), cy: ppl("cy", "Cy", ["student"]), hal: ppl("hal", "Hal", []), eve: ppl("eve", "Eve", ["vip", "student"]), fay: ppl("fay", "Fay", ["vip"]), gus: ppl("gus", "Gus", []) } };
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
    if ((mm = p.match(/^\/contacts\/([a-z]+)\/tags$/))) { const c = GHL.contacts[mm[1]]; if (!c) return Response.json({ message: "Not found" }, { status: 404 }); for (const t of body.tags) { if (m === "POST" && !c.tags.includes(t)) c.tags.push(t); if (m === "DELETE") c.tags = c.tags.filter((x) => x !== t); } return Response.json({ tags: c.tags }); }
    if ((mm = p.match(/^\/contacts\/([a-z]+)$/))) { const c = GHL.contacts[mm[1]]; if (!c) return Response.json({ message: "Not found" }, { status: 404 }); return Response.json({ contact: JSON.parse(JSON.stringify(c)) }); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const ac = (await import(W + "?gc-tag-undo")).default;
const envA = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", STUDIO_TEST_KEY: "ac-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-ac.test", TELEGRAM_BOT_TOKEN: "fake-tg-a", GHL_LOCATION_ID: "loc-ac", PUBLIC_ORIGIN: "https://test-academy.test" };
const go = async (path, b) => { waits.length = 0; const r = await ac.fetch(new Request(envA.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + envA.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envA, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const cards = () => (DBS["sb-ac.test"].team_actions || []).filter((a) => a.type === "ghl_change");
const tagsOf = (id) => GHL.contacts[id].tags;
const has = (id, t) => tagsOf(id).includes(t);
const careLog = () => (DBS["sb-ac.test"].team_settings.find((x) => x.key === "ghl_care") || {}).value;
const propose = async (summary, change, msg) => {
  const n = cards().length;
  script = [[tu("propose_ghl_change", { summary, changes: [change] })], [{ type: "text", text: "It's on a card for you to approve." }]];
  await go("/api/v1/operator/chat", { message: msg });
  const card = cards()[n];
  assert(card && card.status === "pending" && cards().length === n + 1, "A GoHighLevel card waits for the owner: " + summary);
  const r = await go("/api/v1/team/actions/" + card.id + "/approve", {});
  assert(r.s === 200, "The owner approves it (" + r.t.slice(0, 120) + ")");
  const l = await go("/api/v1/team/ghl-care");
  return l.j.changes[0];
};

await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });

// 1. The owner tags four people do-not-contact and summer-camp in one go.
const ch1 = await propose("Tag the camp group do-not-contact and summer-camp", { op: "tags", action: "add", tags: ["do-not-contact", "Summer Camp"], contact_ids: ["jess", "bo", "cy", "hal"] }, "tag Jess Bo Cy and Hal with the two camp tags");
assert(["jess", "bo", "cy", "hal"].every((id) => has(id, "do-not-contact") && has(id, "summer-camp")), "All four now have both tags");

// Since then: Bo opts out himself (GoHighLevel adds unsubscribed); Hal's contact is deleted; Jess and Cy unchanged.
GHL.contacts.bo.tags.push("unsubscribed");
delete GHL.contacts.hal;
writes.length = 0;
let r = await go("/api/v1/team/ghl-care/" + ch1.id + "/undo", {});
assert(r.j.ok, "Undo runs (" + r.t.slice(0, 160) + ")");
assert(!has("jess", "summer-camp") && !has("cy", "summer-camp"), "summer-camp comes off Jess and Cy");
assert(has("jess", "do-not-contact") && has("cy", "do-not-contact"), "do-not-contact stays on Jess and Cy: undo never takes an opt-out tag off");
assert(r.j.skipped.some((s) => /Jess.*do-not-contact.*opt-out/.test(s)) && r.j.skipped.some((s) => /Cy.*do-not-contact.*opt-out/.test(s)), "Undo names the opt-out tags it left on (" + JSON.stringify(r.j.skipped) + ")");
assert(has("bo", "do-not-contact") && has("bo", "summer-camp") && has("bo", "unsubscribed"), "Bo, who opted out since, is left exactly as he is");
assert(r.j.skipped.some((s) => /^Bo tags \(changed since\)/.test(s)), "Undo names Bo as changed since");
assert(r.j.skipped.some((s) => /^Hal tags \(couldn't read them\)/.test(s)), "Undo says it couldn't read Hal");
assert(!writes.some((w) => /\/contacts\/(bo|hal)\/tags/.test(w)) && !writes.some((w) => /do-not-contact/.test(w)), "Nothing was sent to GoHighLevel for Bo or Hal, and no opt-out tag was removed");
assert(writes.filter((w) => /^DELETE \/contacts\/(jess|cy)\/tags \{"tags":\["summer-camp"\]\}$/.test(w)).length === 2, "Exactly two tag removals were sent, summer-camp only");
r = await go("/api/v1/team/ghl-care/" + ch1.id + "/undo", {});
assert(r.j.already, "Undo twice does nothing more");

// 2. The owner takes vip off Eve and Fay; someone then adds a tag to Fay by hand.
const ch2 = await propose("Take vip off Eve and Fay", { op: "tags", action: "remove", tags: ["vip"], contact_ids: ["eve", "fay"] }, "take vip off Eve and Fay");
assert(!has("eve", "vip") && !has("fay", "vip"), "vip is off both");
GHL.contacts.fay.tags.push("birthday-club");
writes.length = 0;
r = await go("/api/v1/team/ghl-care/" + ch2.id + "/undo", {});
assert(has("eve", "vip") && r.j.undone === 1, "Undo puts vip back on Eve");
assert(!has("fay", "vip") && r.j.skipped.some((s) => /^Fay tags \(changed since\)/.test(s)), "Fay, whose tags changed since, doesn't get vip back (adding it could start a workflow), and is named");
assert(!writes.some((w) => /\/contacts\/fay\//.test(w)), "Nothing was sent to GoHighLevel for Fay");

// 3. A change approved before v463 has no saved "after": undo still checks the tag is there before taking it off.
const ch3 = await propose("Tag Gus and Cy beach", { op: "tags", action: "add", tags: ["beach"], contact_ids: ["gus", "cy"] }, "tag Gus and Cy beach");
const rec = careLog().changes.find((x) => x.id === ch3.id);
for (const w of rec.applied[0].people) delete w.after;
GHL.contacts.cy.tags = GHL.contacts.cy.tags.filter((t) => t !== "beach");
writes.length = 0;
r = await go("/api/v1/team/ghl-care/" + ch3.id + "/undo", {});
assert(!has("gus", "beach"), "An older record: beach still comes off Gus");
assert(r.j.skipped.some((s) => /^Cy tags \(changed since\)/.test(s)) && !writes.some((w) => /\/contacts\/cy\//.test(w)), "...and Cy, whose beach tag was already taken off by hand, is left alone and named");
console.log("ghl-care-tag-undo-should98-v463 OK");
