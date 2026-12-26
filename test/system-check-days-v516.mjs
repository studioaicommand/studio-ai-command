// v516 (daily review, 27 Dec): the Head of Systems' system_check and GET /api/v1/team/system-check answered
// "Pages: hourly_run, arena, ai_costs, inbox, health, updates." instead of their 7-day check. Command's own page reader
// (043, v112) was also called systemCheck, and in one worker the later of two same-named functions wins, so the weekly
// Systems Review had been reading an error since v112 (its 25 Dec change proposal says so). Command's reader is now
// commandSystemPage; Command's system_check pages are unchanged (test/syscheck-v112.mjs). On a client's Command the
// 7-day check leaves out Studio's outreach (campaign set-up, hunts, prospects) and reads nothing from its GoHighLevel.
// Everything is mocked: no real database, GoHighLevel or AI.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.log("FAIL:", m); } else console.log("✓", m); };
const now = Date.now(), iso = (h) => new Date(now - h * 36e5).toISOString();
const DB = () => ({
  team_settings: [],
  team_actions: [
    { id: "a1", type: "campaign_enrol", status: "done", department: "head_of_sales", title: "Enrol A", created_at: iso(30), decided_at: iso(28) },
    { id: "a2", type: "campaign_enrol", status: "failed", department: "head_of_sales", title: "Enrol B", created_at: iso(20), result: { error: "GHL 422 bad email" } },
    { id: "a3", type: "campaign_enrol", status: "pending", department: "head_of_sales", title: "Enrol C", created_at: iso(5) }
  ],
  agent_prospects: [{ id: "p1", business_name: "Acme Dental", status: "queued", vertical: "dental", updated_at: iso(100) }],
  team_reports: [], team_usage: [{ source: "x", cost_aud: 1.25, calls: 3, created_at: iso(2) }], team_audit: [{ id: "x" }]
});
let D = DB(); const ghl = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase();
  if (u.includes("leadconnectorhq.com")) { ghl.push(u); return Response.json({ workflows: [], customFields: [], tags: [] }); }
  if (u.includes("/rest/v1/")) { const [t] = u.split("/rest/v1/")[1].split("?"); if (m === "GET") return Response.json(D[t] || []);
    let b = []; try { b = [].concat(JSON.parse(init.body || "[]")); } catch {} return Response.json(b); }
  return Response.json({}); };
const run = async (file, env, origin, q = "") => { const w = (await import(path.join(ROOT, file) + "?" + Math.random())).default;
  const r = await w.fetch(new Request(origin + "/api/v1/team/system-check" + q, { headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY } }), env, { waitUntil() {}, passThroughOnException() {} });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j }; };

// 1. Studio's Command: the real 7-day check comes back.
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
let r = await run("worker.mjs", envS, "https://studioflowandsystems.app");
ok(r.s === 200 && r.j && r.j.ok === true && !/Pages: hourly_run/.test(r.t), "Studio's System check answers with its check, not the list of Command pages (" + r.t.slice(0, 90) + ")");
ok(r.j && r.j.days === 7 && r.j.integrations && r.j.actions && r.j.shifts, "It covers the last 7 days: integrations, shifts and actions");
ok(r.j && r.j.approval_flow && r.j.approval_flow.drafted === 3 && r.j.approval_flow.approved === 1 && r.j.approval_flow.refused_by_checks === 1 && r.j.approval_flow.waiting === 1, "Its campaign approval flow counts the enrol cards (" + JSON.stringify(r.j && r.j.approval_flow) + ")");
ok(r.j && r.j.actions && Object.keys(r.j.actions.failed_by_reason || {}).some((k) => /422/.test(k)) && r.j.cost_aud === 1.25, "and says why actions failed and what the AI cost");
ok(r.j && r.j.prospects_by_status && r.j.prospects_by_status.queued === 1 && "campaign" in r.j, "Studio still gets its prospects and campaign set-up");
r = await run("worker.mjs", envS, "https://studioflowandsystems.app", "?days=14");
ok(r.j && r.j.days === 14, "The number of days asked for is used (" + (r.j && r.j.days) + ")");

// 2. The Head of Systems' system_check tool calls the same 7-day check (a number of days), and the worker has one of it.
const W = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
ok((W.match(/^async function systemCheck\(/gm) || []).length === 1 && /async function systemCheck\(env, days = 7\)/.test(W), "The worker has exactly one systemCheck, the 7-day check");
ok(/case "system_check":\s*\n\s*return systemCheck\(env, clamp\(input\.days, 1, 60, 7\)\);/.test(W), "The Head of Systems' system_check tool still asks it for a number of days");
ok(/async function commandSystemPage\(env, page\)/.test(W) && /if \(name === "system_check"\) return commandSystemPage\(env, String\(args\.page \|\| ""\)\);/.test(W), "Command's own system_check opens its pages through commandSystemPage");

// 3. A client's Command: its own check, with none of Studio's outreach and no GoHighLevel reads.
D = DB(); D.team_settings.push({ key: "instance", value: { custom: true, business_name: "Test Academy", owner_first: "Tess" } }); ghl.length = 0;
const envC = { ...envS, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-academy.test", PUBLIC_ORIGIN: "https://academy.test" };
r = await run("worker-client.mjs", envC, "https://academy.test");
ok(r.s === 200 && r.j && r.j.ok === true && r.j.days === 7 && r.j.actions, "A client's System check answers with its own check (" + r.t.slice(0, 90) + ")");
ok(r.j && !("campaign" in r.j) && !("hunts" in r.j) && !("prospects_by_status" in r.j) && !("data_quality" in r.j) && !("approval_flow" in r.j), "and leaves out Studio's campaign, hunts and prospect checks (" + Object.keys(r.j || {}).join(",") + ")");
ok(!/Australia Campaign|sf-au-campaign|Studio Flow/.test(r.t) && ghl.length === 0, "with nothing of Studio's and no GoHighLevel reads (" + ghl.length + ")");

if (fails.length) { console.error(fails.length + " failed"); process.exit(1); }
console.log("system-check-days-v516: all passed");
