// v491 (Head of Systems proposal, 25 Dec) a prospect email copied with junk on the end (a trailing \ or /, %20, mailto:,
// http://) is cleaned where it enters Command, not only at the final send:
//  - save_prospect saves the cleaned address (and an unusable one is not saved as an email)
//  - propose_campaign_enrol / propose_outreach_email cards carry the cleaned address; one that can't be cleaned is not queued
//  - the one-email-a-day check finds the business by the cleaned address, so an older card with a trailing \ waits
//    instead of sending a second email the same day
//  - a clean address is unchanged
// Studio's own build, everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import { readFileSync, writeFileSync, mkdtempSync } from "node:fs"; import os from "node:os";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.error("FAIL:", m); } else console.log("✓", m); };

let DB, seq = 0;
const fresh = () => { DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], agent_prospects: [] }; };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|in|is)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val);
  if (m[1] === "is") return m[2] === "null" ? r[k] == null : true;
  return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const ctx = { waitUntil() {}, passThroughOnException() {} };
const sentMail = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-491.test/rest/v1/")) { const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" || m === "HEAD") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body || []).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r }));
      for (const r of rows) { const key = p === "team_settings" ? "key" : p === "agent_prospects" ? "website" : null; const i = key ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { r.id = t[i].id; t[i] = { ...t[i], ...r }; } else t.push(r); }
      return Response.json(rows.map((r) => t.find((x) => x.id === r.id) || r)); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) { if (/\/conversations\/messages$/.test(u) && m === "POST") sentMail.push(body); return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [], contact: { id: "c1" } }); }
  if (u.includes("dns.google") || u.includes("cloudflare-dns")) return Response.json({ Status: 0, Answer: [{ type: 15, data: "10 mx.example.com." }] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 + seq++ } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "OK" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); };

const studio = (await import(path.join(ROOT, "worker.mjs") + "?v491")).default;
const env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-491.test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-491", STUDIO_TEST_KEY: "fake-491-key", TELEGRAM_BOT_TOKEN: "fake-tg", TELEGRAM_CHAT_ID: "7", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (p, b) => { const r = await studio.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : void 0 }), env, ctx); return { status: r.status, j: await r.json().catch(() => ({})) }; };
// the AI team's own tool runner (save_prospect, propose_*), from a copy of the built worker that exports it
const tmp = path.join(mkdtempSync(path.join(os.tmpdir(), "v491-")), "w.mjs");
const wsrc = readFileSync(path.join(ROOT, "worker.mjs"), "utf8"), hook = "async function runTool(name, input, ctx) {";
if (wsrc.split(hook).length !== 2) throw new Error("runTool not found once in worker.mjs");
writeFileSync(tmp, wsrc.replace(hook, "globalThis.__runTool491 = runTool;\n" + hook));
await import(tmp); const runTool = globalThis.__runTool491;
const tool = async (name, args) => { let res; try { res = await runTool(name, args, { env, dept: "head_of_sales", run: { prospects: [], scans: {} } }); } catch (e) { res = { error: String(e.message || e) }; } return { res, raw: JSON.stringify(res) }; };
const base = { leak: "No online booking", evidence: "Home page has a phone number only", opener: "Saw your clinic", score: 7, vertical: "allied", email_source_url: "https://abcair.com.au/contact", consent_basis: "Published on their contact page" };

// 1. save_prospect cleans the address it saves
fresh();
let r = await tool("save_prospect", { ...base, business_name: "ABC Air", website: "abcair.com.au", email: "Info@ABCair.com.au\\" });
if (process.env.DBG) console.log(r.raw.slice(0, 600));
let pr = DB.agent_prospects.find((x) => x.website === "https://abcair.com.au");
ok(pr && pr.email === "info@abcair.com.au", "save_prospect saves info@abcair.com.au, not the address with a trailing backslash (" + (pr && pr.email) + ")");
r = await tool("save_prospect", { ...base, business_name: "Network Plumbing", website: "networktradies.com.au", email: "mailto:service@networktradies.com.au%20/", email_source_url: "https://networktradies.com.au/" });
pr = DB.agent_prospects.find((x) => x.website === "https://networktradies.com.au");
ok(pr && pr.email === "service@networktradies.com.au", "mailto:, %20 and a trailing / are taken off too (" + (pr && pr.email) + ")");
r = await tool("save_prospect", { ...base, business_name: "Clean Dental", website: "cleandental.com.au", email: "hello@cleandental.com.au", email_source_url: "https://cleandental.com.au/" });
pr = DB.agent_prospects.find((x) => x.website === "https://cleandental.com.au");
ok(pr && pr.email === "hello@cleandental.com.au", "a clean address is saved unchanged");
r = await tool("save_prospect", { ...base, business_name: "No Email Co", website: "noemail.com.au", email: "contact us\\", phone: "07 3000 0000", email_source_url: "https://noemail.com.au/" });
pr = DB.agent_prospects.find((x) => x.website === "https://noemail.com.au");
ok(pr && pr.email == null, "something that isn't an email after cleaning isn't saved as one (" + (pr && pr.email) + ")");

// 2. the approval card carries the cleaned address, and an unusable one isn't queued
const card = { reason: "Fits", business_name: "ABC Air", website: "https://abcair.com.au", vertical: "allied", subject: "Your after-hours enquiries", body: "Hi there, I noticed your booking is by phone only, and enquiries after 5pm go to voicemail." };
r = await tool("propose_campaign_enrol", { ...card, email: "info@abcair.com.au\\" });
let a = DB.team_actions.filter((x) => x.type === "campaign_enrol").pop();
ok(a && a.params.email === "info@abcair.com.au", "the campaign card shows info@abcair.com.au (" + (a && a.params.email) + ")");
r = await tool("propose_outreach_email", { reason: "Warm", business_name: "ABC Air", email: "http://info@abcair.com.au/", subject: "Quick one", body: "Hi there, a short note about your after-hours enquiries and how they could be answered." });
a = DB.team_actions.filter((x) => x.type === "outreach_email").pop();
ok(a && a.params.email === "info@abcair.com.au", "the outreach email card shows info@abcair.com.au (" + (a && a.params.email) + ")");
const before = DB.team_actions.length;
r = await tool("propose_campaign_enrol", { ...card, email: "see website\\" });
ok(DB.team_actions.length === before && /isn't a usable email address/.test(r.raw), "an address that can't be cleaned into an email is not queued, and the team is told why");

// 3. the one-email-a-day check finds the business by the cleaned address
fresh();
DB.agent_prospects.push({ id: "p1", website: "https://abcair.com.au", business_name: "ABC Air", email: "info@abcair.com.au", status: "queued", leak_report: { last_mail_at: new Date(Date.now() - 2 * 36e5).toISOString() } });
DB.team_actions.push({ id: "old1", department: "head_of_sales", type: "outreach_email", title: "Email ABC Air", reason: "older card", status: "pending", created_at: new Date(Date.now() - 864e5).toISOString(), params: { email: "info@abcair.com.au\\", business_name: "ABC Air", subject: "Quick one", body: "Hi there, a short note about your after-hours enquiries and how they could be answered." } });
r = await go("/api/v1/team/actions/old1/approve", {});
const txt = JSON.stringify(r.j) + JSON.stringify(DB.team_actions.find((x) => x.id === "old1"));
ok(/last 20 hours/.test(txt), "an older card with a trailing backslash waits: ABC Air already got an email in the last 20 hours");
ok(sentMail.length === 0, "and no second email goes out the same day");

if (fails.length) { ce(fails.length + " failed"); process.exit(1); }
console.log("all passed");
