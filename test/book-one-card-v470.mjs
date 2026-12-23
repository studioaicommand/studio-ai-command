// v470: a client added by hand who also has an AI receptionist (Karinya: Core plan by hand, Chat Receptionist record)
// shows as ONE card on Clients, carrying the receptionist link, and monthly revenue counts what they really pay once.
// Before v470 the same business showed twice and its receptionist plan was added to monthly revenue on top.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = new Date().toISOString();
const DB = { team_settings: [{ key: "client_book", value: { items: { "b-kar0000001": { name: "Karinya Montessori Children's House", website: "https://karinyamontessori.com.au/", industry: "general", status: "onboarding", products: [{ id: "web_voice", price: 397 }, { id: "website_growth", price: 4900 }] } } } }],
  agent_clients: [
    { id: "r1", business_name: "Karinya Montessori Children's House", website: "karinyamontessori.com.au", vertical: "coaching", status: "onboarding", plan_monthly: 297, pilot_price: 497, checklist: {} },
    { id: "r2", business_name: "Pure Life Force", website: "https://purelifeforce.com.au", vertical: "allied", status: "live", plan_monthly: 297, pilot_price: 497, paid_at: now, checklist: {} }
  ], client_conversations: [], team_audit: [] };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = init.method || "GET";
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const rows = init.body ? [].concat(JSON.parse(init.body)) : [];
    if (m === "GET") { const k = (qs.match(/key=eq\.([a-z_]+)/) || [])[1]; return Response.json(k ? t.filter((r) => r.key === k) : t); }
    if (path === "team_settings") for (const r of rows) { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } return Response.json(rows); }
  return Response.json({}); };
const mod = await import(W);
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a" };
const call = async (path, b) => (await mod.default.fetch(new Request("https://x.app/api/v1/team" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer k", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} })).json();
let d = await call("/book");
const kar = d.clients.filter((c) => /karinya/i.test(c.name));
assert(kar.length === 1, "Karinya shows once, not twice");
assert(kar[0].id === "b-kar0000001" && kar[0].receptionist_id === "r1" && kar[0].mrr === 397, "The one card is the hand-made entry ($397/mo) with the receptionist link");
assert(d.clients.some((c) => c.receptionist_id === "r2" && c.mrr === 297), "A receptionist client with no hand-made entry still shows on its own");
assert(d.totals.mrr === 397 + 297, "Monthly revenue counts Karinya once ($397), not $397 + $297");
let r = await call("/book", { client: { id: kar[0].id, receptionist_id: "r1", name: kar[0].name, website: kar[0].website, industry: "general", status: "onboarding", products: [{ id: "web_voice", price: 397 }, { id: "website_growth", price: 4900 }], notes: "edited" } });
assert(r.ok && r.id === "b-kar0000001", "Saving the merged card updates the hand-made entry, not a new receptionist copy");
d = await call("/book");
assert(d.clients.filter((c) => /karinya/i.test(c.name)).length === 1 && d.clients.find((c) => /karinya/i.test(c.name)).notes === "edited", "Still one Karinya card after saving, with the change kept");
r = await call("/book/delete", { id: "b-kar0000001" }); d = await call("/book");
assert(r.ok && d.clients.filter((c) => /karinya/i.test(c.name)).length === 1 && d.clients.find((c) => /karinya/i.test(c.name)).receptionist_id === "r1", "Removing the hand-made entry leaves the receptionist card (the receptionist itself is never deleted)");
