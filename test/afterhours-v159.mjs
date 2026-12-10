// v159: after-hours check. GHL rings each new lead once (Voice AI Outbound Call on a tag); Command reads the result back
// and saves it on the lead as a confirmed finding the first message can use. Off until Ty switches it on.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const old = new Date(Date.now() - 30 * 6e4).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }], team_actions: [], team_audit: [],
  agent_prospects: [
    { id: "p1", business_name: "Ananda Yoga", phone: "07 5441 1234", status: "to_send", created_at: new Date().toISOString(), leak_report: { checks: [] } },
    { id: "p2", business_name: "Glow Pilates", phone: "0412 345 678", status: "to_send", ghl_contact_id: "c-glow", created_at: new Date().toISOString(), leak_report: {} },
    { id: "p3", business_name: "No Phone Spa", phone: "", status: "to_send", created_at: new Date().toISOString() },
    { id: "p4", business_name: "Already Emailed", phone: "07 5000 0000", status: "enrolled", created_at: new Date().toISOString() }
  ] };
const ghl = [], tg = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq)\.(.*)$/); return !m || String(r[k] ?? "") === m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("leadconnectorhq.com")) { ghl.push({ m, u, body });
    if (u.includes("/contacts/upsert")) return Response.json({ contact: { id: "c-ananda" } });
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: u.includes("c-ananda") ? "conv-a" : "conv-g" }] });
    if (u.includes("/conversations/conv-a/messages")) return Response.json({ messages: { messages: [{ messageType: "TYPE_CALL", status: "voicemail", dateAdded: new Date().toISOString(), meta: { call: { duration: 0 } } }] } });
    if (u.includes("/conversations/conv-g/messages")) return Response.json({ messages: { messages: [] } });
    if (u.match(/\/contacts\/c-glow$/)) return Response.json({ contact: { id: "c-glow", tags: ["ah-answered"] } });
    if (u.match(/\/contacts\/c-ananda$/)) return Response.json({ contact: { id: "c-ananda", tags: [] } });
    return Response.json({}); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", PUBLIC_ORIGIN: O };
const call = (path, b) => w.fetch(new Request(O + "/api/v1/team" + path, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));

let x = await call("/afterhours");
assert(x.j.ok && x.j.on === false && x.j.tag === "sf-afterhours-check", "Off until Ty switches it on, and it names the GHL tag to build the workflow on");
x = await call("/afterhours/run", {});
assert(x.j.tagged === 2, "Only new leads with a real phone number get rung (not the one with no phone, not one already emailed)");
const up = ghl.find((g) => g.u.includes("/contacts/upsert"));
assert(up && up.body.phone === "+61754411234", "A lead not yet in GHL is added with the number in +61 format");
assert(ghl.some((g) => g.m === "POST" && g.u.includes("/contacts/c-glow/tags") && g.body.tags.includes("sf-afterhours-check")), "A lead already in GHL just gets the tag, which starts the GHL call workflow");
assert(DB.agent_prospects[0].ghl_contact_id === "c-ananda", "The new GHL contact is linked back to the lead");
x = await call("/afterhours/collect", {});
assert(x.j.done === 0 && x.j.waiting === 2, "Results aren't read until the calls have had time to happen");
const st = DB.team_settings.find((r) => r.key === "afterhours"); for (const k in st.value.pending) st.value.pending[k].at = old;
x = await call("/afterhours/collect", {});
assert(x.j.done === 2, "Both results are read back");
const a = DB.agent_prospects[0].leak_report, g = DB.agent_prospects[1].leak_report;
assert(a.after_hours.outcome === "voicemail" && a.checks.some((c) => c.key === "after_hours_call" && c.confidence === "confirmed" && /as a test and it went to voicemail/.test(c.finding)), "Voicemail becomes a confirmed finding that says plainly it was a test call");
assert(g.after_hours.outcome === "answered" && !(g.checks || []).some((c) => c.key === "after_hours_call"), "If they answered (agent's result tag), it's recorded but never claimed as a missed call");
assert(ghl.some((g) => g.m === "DELETE" && g.u.includes("/contacts/c-ananda/tags")), "The tag is taken off afterwards, so it can't ring them twice");
assert(tg.some((t) => /After-hours checks: 2 rang/.test(t) && /1 went to voicemail/.test(t) && /1 answered/.test(t)), "Ty gets a Telegram summary");
x = await call("/afterhours/run", {});
assert(x.j.tagged === 0, "A lead is only ever checked once");
x = await call("/afterhours", { on: true, max: 10 });
x = await call("/afterhours");
assert(x.j.on && x.j.max === 10 && x.j.results.length === 2, "Ty switches it on and sees the results");
const src = await (await import("fs")).promises.readFile(W, "utf8");
const CL = new Function(src.match(/var CLAIMS = \[[\s\S]*?\n\];/)[0] + "; return CLAIMS;")();
assert(CL.some(([re, k]) => k === "after_hours_call" && re.test("I rang last night and it went to voicemail")), "An email can only say it went to voicemail if the check confirmed it");
const app = await (await w.fetch(new Request(O + "/app/app.js"), env, { waitUntil() {} })).text();
assert(/AFTER-HOURS CHECK/.test(app) && /v159ah/.test(app), "The Outreach page has the After-hours check panel");
new Function(app);
console.log("v159 after-hours check: all passed");
process.exit(0);
