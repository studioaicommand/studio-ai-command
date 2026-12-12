// v270 Test Academy: GoHighLevel care, on every plan (Core here). The owner asks Command to change things in their
// GoHighLevel: a contact's details, a tag on several people, and the Saturday opening hours of a calendar. Command
// reads what's there now and puts ONE card up showing before -> after; nothing changes until the owner approves;
// once approved, every step is remembered and can be undone; undo skips anything someone changed since. A page or
// funnel change is refused plainly (no API). Another client's Command never sees this one's changes.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-ac.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-ot.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }] } };
const GHL = {
  contacts: { jess: { id: "jess", firstName: "Jess", lastName: "Smith", email: "jess@old.test", tags: ["student"], customFields: [{ id: "cfLevel", value: "Beginner" }] }, bo: { id: "bo", firstName: "Bo", email: "bo@x.test", tags: [] }, cy: { id: "cy", firstName: "Cy", email: "cy@x.test", tags: ["winter-workshop"] } },
  cal: { id: "cal1", name: "Classes", openHours: [{ daysOfTheWeek: [1, 2, 3, 4, 5], hours: [{ openHour: 9, openMinute: 0, closeHour: 17, closeMinute: 0 }] }, { daysOfTheWeek: [6], hours: [{ openHour: 8, openMinute: 0, closeHour: 12, closeMinute: 0 }] }] }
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
    if ((mm = p.match(/^\/contacts\/([a-z]+)\/tags$/))) { const c = GHL.contacts[mm[1]]; for (const t of body.tags) { if (m === "POST" && !c.tags.includes(t)) c.tags.push(t); if (m === "DELETE") c.tags = c.tags.filter((x) => x !== t); } return Response.json({ tags: c.tags }); }
    if ((mm = p.match(/^\/contacts\/([a-z]+)$/))) { const c = GHL.contacts[mm[1]]; if (m === "PUT") { const { customFields, ...rest } = body; Object.assign(c, rest); for (const f of customFields || []) { const x = c.customFields.find((y) => y.id === f.id); if (x) x.value = f.field_value; else c.customFields.push({ id: f.id, value: f.field_value }); } } return Response.json({ contact: JSON.parse(JSON.stringify(c)) }); }
    if (p === "/calendars/cal1") { if (m === "PUT") GHL.cal.openHours = body.openHours; return Response.json({ calendar: JSON.parse(JSON.stringify(GHL.cal)) }); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const ac = (await import(W + "?gc-a")).default, ot = (await import(W + "?gc-o")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envA = { ...base, STUDIO_TEST_KEY: "ac-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-ac.test", TELEGRAM_BOT_TOKEN: "fake-tg-a", GHL_LOCATION_ID: "loc-ac", PUBLIC_ORIGIN: "https://test-academy.test" };
const envO = { ...base, STUDIO_TEST_KEY: "ot-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-ot.test", TELEGRAM_BOT_TOKEN: "fake-tg-o", GHL_LOCATION_ID: "loc-ot", PUBLIC_ORIGIN: "https://other.test" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
const cards = () => (DBS["sb-ac.test"].team_actions || []).filter((a) => a.type === "ghl_change");

await go(ac, envA, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });
await go(ot, envO, "/api/v1/team/instance", { business_name: "Other School", owner_name: "Olly", modules: {} });
const before = JSON.stringify(GHL);

// 1. The owner asks for three changes at once (Core plan: no plan set).
script = [[tu("propose_ghl_change", { summary: "Fix Jess's email, tag the winter workshop group, Saturdays 9 to 1", changes: [
  { op: "contact", contact_id: "jess", email: "jess@new.test", custom_fields: { cfLevel: "Intermediate" } },
  { op: "tags", action: "add", tags: ["Winter Workshop"], contact_ids: ["jess", "bo", "cy"] },
  { op: "calendar_hours", calendar_id: "cal1", hours: [{ days: [6], open: "09:00", close: "13:00" }] }
] })], [{ type: "text", text: "It's on a card for you to approve." }]];
let r = await go(ac, envA, "/api/v1/operator/chat", { message: "fix Jess's email to jess@new.test, she's intermediate now, tag Jess Bo and Cy winter workshop, and Saturdays are 9 to 1 now" });
assert(r.s === 200, "Command chat answers (" + r.s + ")");
const card = cards()[0];
assert(card && card.status === "pending" && cards().length === 1, "One GoHighLevel card waits for the owner (Core plan, so this is in every plan)");
assert(JSON.stringify(GHL) === before && !writes.length, "Nothing in GoHighLevel changed before approval");
const n = card.params.note;
assert(/jess@old\.test/.test(n) && /jess@new\.test/.test(n) && /Beginner/.test(n) && /Intermediate/.test(n), "The card shows Jess's email and level before and after");
assert(/Add winter-workshop to 2 contacts: Jess Smith, Bo/.test(n), "Tags: it only lists the two who don't have it yet (Cy already does)");
assert(/Sat 08:00-12:00/.test(n) && /Sat 09:00-13:00/.test(n) && /Mon 09:00-17:00.*Mon 09:00-17:00/.test(n), "Hours: Saturday before and after, weekdays untouched");
assert(/^GoHighLevel: Fix Jess/.test(card.title), "The card title says what it is (" + card.title + ")");

// 2. Approve: all three applied.
r = await go(ac, envA, "/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200, "The owner approves (" + r.t.slice(0, 100) + ")");
assert(GHL.contacts.jess.email === "jess@new.test" && GHL.contacts.jess.customFields[0].value === "Intermediate", "Jess's email and level are changed");
assert(GHL.contacts.jess.tags.includes("winter-workshop") && GHL.contacts.bo.tags.includes("winter-workshop"), "Jess and Bo are tagged");
assert(JSON.stringify(GHL.cal.openHours).includes('"daysOfTheWeek":[6],"hours":[{"openHour":9,"openMinute":0,"closeHour":13') && JSON.stringify(GHL.cal.openHours).includes('[1,2,3,4,5]'), "Saturday is 9 to 1, weekdays as they were");
r = await go(ac, envA, "/api/v1/team/ghl-care");
const ch = r.j.changes[0];
assert(r.s === 200 && ch && ch.steps === 3 && !ch.undone, "The change is listed with its 3 steps, ready to undo");

// 3. Someone changes Jess's email by hand afterwards; undo puts the rest back and leaves her new email alone.
GHL.contacts.jess.email = "jess@handmade.test";
r = await go(ac, envA, "/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.ok && r.j.skipped.some((s) => /email/.test(s)), "Undo reports it left Jess's email because it changed since");
assert(GHL.contacts.jess.email === "jess@handmade.test" && GHL.contacts.jess.customFields[0].value === "Beginner", "Her hand-made email stays; her level goes back to Beginner");
assert(!GHL.contacts.jess.tags.includes("winter-workshop") && !GHL.contacts.bo.tags.includes("winter-workshop") && GHL.contacts.cy.tags.includes("winter-workshop"), "The tag comes off Jess and Bo only; Cy keeps the one she already had");
assert(JSON.stringify(GHL.cal.openHours).includes('"openHour":8,"openMinute":0,"closeHour":12'), "Saturday is back to 8 to 12");
r = await go(ac, envA, "/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.already, "Undo twice does nothing more");

// 4. A page edit is refused plainly; nothing is queued.
script = [[tu("propose_ghl_change", { summary: "Change the homepage headline", changes: [{ op: "page", page_id: "p1" }] })], [{ type: "text", text: "Studio Flow handles pages." }]];
await go(ac, envA, "/api/v1/operator/chat", { message: "change my homepage headline" });
assert(cards().length === 1, "A page change makes no card (GoHighLevel has no way to edit pages from outside)");

// 5. Another client's Command never sees these changes.
r = await go(ot, envO, "/api/v1/team/ghl-care");
assert(r.s === 200 && r.j.changes.length === 0, "Other School's Command has no GoHighLevel changes listed");
r = await go(ot, envO, "/api/v1/team/ghl-care/" + ch.id + "/undo", {});
assert(r.j.ok === false, "...and can't undo Test Academy's change");
console.log("academy-ghl-care-v270 OK");
