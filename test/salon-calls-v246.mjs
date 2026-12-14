// v246 Sydney salon call list: the 20 salons Ty is phoning are seeded once into the call list (Sales > Pipeline >
// Calls today), each with its call script, its hand-built demo link and salon questions. Never emailed, no AI demo
// built, no evening AI call, no DM draft, no prices in the close. Client builds carry none of it.
import { readFileSync } from "node:fs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [], team_audit: [], agent_prospects: [], agent_demos: [] }; let seq = 0, posts = 0, ai = 0;
const val = (r, k) => r[k] == null ? "" : String(r[k]);
const one = (r, part) => { const i = part.indexOf("="); if (i < 0) return true; const k = part.slice(0, i), v = part.slice(i + 1); if (["select", "limit", "order", "offset", "on_conflict"].includes(k)) return true; const m = v.match(/^eq\.(.*)$/); return m ? val(r, k) === m[1] : true; };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = JSON.parse(init.body); } catch {}
  if (u.includes("api.anthropic.com") || u.includes("api.openai.com")) { ai++; return Response.json({ content: [], usage: {} }); }
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const parts = decodeURIComponent(qs).split("&"); const ok = (r) => parts.every((p) => one(r, p));
    if (m === "GET") return Response.json(t.filter(ok));
    if (m === "POST") { if (path === "agent_prospects") posts++; const rows = [].concat(body || []).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { const key = path === "team_settings" ? "key" : path === "agent_prospects" ? "website" : null; const i = key ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const hit = t.filter(ok); for (const r of hit) Object.assign(r, body); return Response.json(hit); }
    return Response.json([]); }
  return Response.json({ ok: true }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const base = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const call = async (path) => { const r = await w.fetch(new Request("https://studioflowandsystems.app" + path, { headers: { Authorization: "Bearer k" } }), base, { waitUntil() {} }); return r.json(); };
const a = await call("/api/v1/team/calls?limit=40");
const calls = a.calls || [];
assert(DB.agent_prospects.length === 20 && calls.length === 20, "All 20 salons are on the call list (" + calls.length + ")");
assert(calls[0].business_name === "GD Hair Studio" && calls[2].business_name === "Midtown Barbershop", "In call order: dead websites first");
const mid = calls.find((c) => c.business_name === "Midtown Barbershop");
assert(mid.phone === "(02) 8021 7956" && mid.demo && mid.demo.site && mid.demo.url === "https://studioflowandsystems.app/demo/midtown-barbershop", "Each card has the phone number and its demo website link");
assert(/^1\. Hi/.test(mid.opener) && /Moonmane/.test(mid.opener) && /740 reviews/.test(mid.opener) && /15 minutes/.test(mid.opener), "The full call script, with their own opener and Moonmane, is on the card");
assert(calls.find((c) => c.business_name === "Citadel Hair Studio").opener.startsWith("1. Hi, is that Danny?"), "Asks for the owner by name where known");
assert(calls.every((c) => !/\$/.test(c.close + c.opener) && /No prices/.test(c.close)), "No prices anywhere on the call cards");
assert(calls.every((c) => c.questions.length === 3 && /new clients/.test(c.questions[0])), "Salon questions, not the trades ones");
assert(calls.every((c) => !c.email && !c.website && c.decision_maker), "No email on file (nothing is emailed), no rank button, someone to ask for");
const p = DB.agent_prospects[0];
assert(p.demo_token === "site:gd-hair-studio" && p.leak_report.after_hours && p.leak_report.no_answer_email && Date.parse(p.leak_report.dm_skip.at) > Date.now(), "Guarded from AI demo builds, evening AI calls, DM drafts and missed-call emails");
await call("/api/v1/team/calls?limit=40");
assert(posts === 1 && DB.agent_prospects.length === 20, "Seeded once only (ticked-off outcomes are never overwritten)");
assert(ai === 0, "No AI used");
const client = readFileSync(new URL("../worker-client.mjs", import.meta.url).pathname, "utf8");
assert(/^var SALON_CALLS = \[\];$/m.test(client) && !/Midtown Barbershop","location"/.test(client), "Client builds carry none of it");
// v259: five public emails show on their cards, never in the email field (nothing emails them)
const gd = (await call("/api/v1/team/calls?limit=40")).calls.find((c) => c.business_name === "GD Hair Studio");
assert(gd.public_email && gd.public_email.email === "georgedoumitranine@gmail.com" && !gd.email, "GD Hair Studio's public email shows on its card, not as an email address Command sends to");
assert(DB.agent_prospects.filter((r) => r.leak_report.public_email).length === 5 && DB.agent_prospects.every((r) => !r.email), "Exactly the 5 salons with public emails have one; no prospect has an email Command could send to");
// already-seeded Command (live): the one-off patch adds them once
for (const r of DB.agent_prospects) delete r.leak_report.public_email;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "salon_calls_sydney_emails_v1");
await call("/api/v1/team/calls?limit=40");
assert(DB.agent_prospects.filter((r) => r.leak_report.public_email).length === 5 && DB.agent_prospects.every((r) => !r.email) && posts === 1, "On the live Command (already seeded) the emails are added once, nothing re-seeded");
const before = JSON.stringify(DB.agent_prospects); await call("/api/v1/team/calls?limit=40");
assert(JSON.stringify(DB.agent_prospects) === before, "...and only once");
// v282 the "send while you talk" email box works for salons too: their demo website link, their public email, salon wording
{
  const gd = DB.agent_prospects.find((r) => r.business_name === "GD Hair Studio");
  const r = await w.fetch(new Request("https://studioflowandsystems.app/api/v1/team/prospects/" + gd.id + "/demo-email", { method: "POST", headers: { Authorization: "Bearer k", "Content-Type": "application/json" }, body: JSON.stringify({ mode: "draft", email: "georgedoumitranine@gmail.com", contact_name: "George", contact_role: "owner", consent: true }) }), { ...base, GHL_TOKEN: "g", GHL_LOCATION_ID: "l" }, { waitUntil() {} });
  const d = await r.json();
  assert(d.ok && d.body.includes("https://studioflowandsystems.app/demo/gd-hair-studio") && !d.body.includes("/pack") && /homepage/i.test(d.body) && /^Your new homepage/.test(d.subject) && !/front desk/i.test(d.body), "Salon cards can draft the email with their demo website link (" + (d.error || d.subject) + ")");
}
console.log("salon-calls-v246 OK");
