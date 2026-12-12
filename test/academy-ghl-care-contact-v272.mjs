// v272 (15c) Test Academy: on a client's Command, the AI's quick "update contact" tool no longer changes a contact
// straight away: it puts a GoHighLevel care card up (before -> after), changes it only when the owner approves, and
// the change can be undone. Studio's own Command keeps the quick update as before.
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
const st = (await import(W + "?gc-s")).default;
const envS = { ...base, STUDIO_TEST_KEY: "st-key", SUPABASE_URL: "https://sb-ot.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", GHL_LOCATION_ID: "loc-st", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
await go(ac, envA, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });

// Client copy: the quick tool makes a card instead of changing Jess.
script = [[tu("ghl_update_contact", { contact_id: "jess", email: "jess@fixed.test", first_name: "Jessica" })], [{ type: "text", text: "Card's up." }]];
let r = await go(ac, envA, "/api/v1/operator/chat", { message: "Jess's name is Jessica and her email is jess@fixed.test" });
assert(r.s === 200, "Command chat answers");
const c = cards()[0];
assert(c && c.status === "pending" && /jess@old\.test/.test(c.params.note) && /jess@fixed\.test/.test(c.params.note) && /Jessica/.test(c.params.note), "Client copy: a card shows Jess's email and name before -> after");
assert(GHL.contacts.jess.email === "jess@old.test" && !writes.some((w) => w.startsWith("PUT /contacts/jess")), "Nothing changed before approval");
r = await go(ac, envA, "/api/v1/team/actions/" + c.id + "/approve", {});
assert(r.s === 200 && GHL.contacts.jess.email === "jess@fixed.test" && GHL.contacts.jess.firstName === "Jessica", "Approved: Jess is updated");
r = await go(ac, envA, "/api/v1/team/ghl-care");
r = await go(ac, envA, "/api/v1/team/ghl-care/" + r.j.changes[0].id + "/undo", {});
assert(r.j.ok && GHL.contacts.jess.email === "jess@old.test" && GHL.contacts.jess.firstName === "Jess", "...and the owner can undo it");

// Studio's own Command: the quick update still applies straight away (Ty's own CRM work).
script = [[tu("ghl_update_contact", { contact_id: "bo", email: "bo@new.test" })], [{ type: "text", text: "Done." }]];
await go(st, envS, "/api/v1/operator/chat", { message: "Bo's email is bo@new.test" });
assert(GHL.contacts.bo.email === "bo@new.test", "Studio's own Command: the quick update applies as before");
console.log("academy-ghl-care-contact-v272 OK");
