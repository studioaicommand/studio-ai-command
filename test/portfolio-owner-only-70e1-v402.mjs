// v402 (SHOULD 70e1) Only the portfolio owner sees and decides the portfolio's monthly report. On a portfolio Command
// ("Coast Group", a real client build, everything mocked) a manager, staff member or support person never sees the
// portfolio_report card (Approvals list and history, the chat and voice list, the chat's snapshot) or the report itself
// (Reports list and page, read_report), and can't approve, skip or clear it: the card stays waiting for the owner. Their
// ordinary cards and reports are unchanged, and the owner still sees and decides everything.
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DB = { team_settings: [], team_actions: [], team_reports: [], team_memory: [] };
let seq = 0; const mails = [], ai = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|neq|in|is)\.(.*)$/); if (!m) return true; if (m[1] === "is") return m[2] === "null" ? r[k] == null : String(r[k]) === m[2]; const val = String(r[k] ?? ""); if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "gte") return val >= m[2]; return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); });
const order = (rows, qs) => { const o = new URLSearchParams(qs).get("order"); if (!o) return rows; const [k, dir] = o.split("."); return rows.slice().sort((a, b) => (String(a[k] ?? "") < String(b[k] ?? "") ? -1 : String(a[k] ?? "") > String(b[k] ?? "") ? 1 : 0) * (dir === "desc" ? -1 : 1)); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.startsWith("https://sb-hub.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") { const lim = +new URLSearchParams(qq).get("limit") || 1e9; return Response.json(order(t.filter((r) => match(r, qq)), qq).slice(0, lim)); }
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com") && /email|conversations\/messages/.test(u)) mails.push(u);
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { ai.push(String(init.body || "")); return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  if (false) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const W_ = (await import(WC + "?pfo-owner")).default; const ctx = { waitUntil() {} };
const ENV = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", STUDIO_TEST_KEY: "hub-key", FLEET_TOKEN: "7".repeat(48), SEAL_KEY: "7".repeat(64), SUPABASE_URL: "https://sb-hub.test", PUBLIC_ORIGIN: "https://hub.test" };
const go = async (path, b, key) => { const r = await W_.fetch(new Request("https://hub.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: key || "Bearer hub-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV, ctx); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const tool = async (name, args, key) => { const r = await go("/api/v1/operator/tool", { name, arguments: args || {} }, key); return (r.j && r.j.result) || {}; };
const put = (key, value) => { const i = DB.team_settings.findIndex((r) => r.key === key); if (i >= 0) DB.team_settings[i] = { key, value }; else DB.team_settings.push({ key, value }); };
const IDS = { manager: "0123456789abcdef", staff: "1123456789abcdef", support: "2123456789abcdef" };
put("members", { users: Object.entries(IDS).map(([role, uid]) => ({ id: uid, name: role + " person", role, gen: 1, creds: [] })), invites: [], used: [] });
const exp = Date.now() + 36e5;
const sess = (uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", "hub-key|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);
await go("/api/v1/team/instance", { business_name: "Coast Group", owner_name: "Tess Tester", industry: "Investment group", template: "courses_coaching", apply_template: true, modules: {} });
const pl = await W_.fetch(new Request("https://hub.test/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer " + ENV.FLEET_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ tier: "multi", addons: [], portfolio: true }) }), ENV, ctx).then((r) => r.json());
assert(pl.portfolio === true, "Coast Group is a portfolio Command");

// the November report, its waiting email card, last month's sent card, and the team's ordinary card and report
const PFR = "11111111-1111-4111-a111-111111111111", OLD = "22222222-2222-4222-a222-222222222222", TASK = "33333333-3333-4333-a333-333333333333";
const RPT = "44444444-4444-4444-a444-444444444444", OTHER = "55555555-5555-4555-a555-555555555555";
const body = "Test Academy Noosa: worth about $20,417 · 40 bookings. Test Academy Byron: worth about $5,093.";
DB.team_actions.push(
  { id: PFR, department: "chief_of_staff", type: "portfolio_report", title: "Email the November 2026 portfolio report to 2 people", reason: "To: inv@fund.test, lp@fund.test. Every business's numbers for November 2026.", params: { month: "2026-11", label: "November 2026", report_id: RPT, recipients: ["inv@fund.test", "lp@fund.test"], subject: "Coast Group: portfolio report for November 2026", body }, status: "pending", created_at: "2026-12-01T00:00:00.000Z" },
  { id: TASK, department: "chief_of_staff", type: "owner_task", title: "Ring the Noosa landlord about the lease", reason: "Asked on Monday.", params: {}, status: "pending", created_at: "2026-12-02T00:00:00.000Z" },
  { id: OLD, department: "chief_of_staff", type: "portfolio_report", title: "Email the October 2026 portfolio report to 2 people", reason: "To: inv@fund.test", params: { month: "2026-10", body: "Test Academy Noosa: worth about $18,902." }, status: "done", result: { sent: ["inv@fund.test"] }, created_at: "2026-11-01T00:00:00.000Z", decided_at: "2026-11-01T02:00:00.000Z" });
DB.team_reports.push(
  { id: OTHER, department: "chief_of_staff", kind: "shift", subkind: "daily_review", title: "Daily review", body: "Two enquiries waiting, all calls answered.", created_at: "2026-12-01T01:00:00.000Z" },
  { id: RPT, department: "chief_of_staff", kind: "shift", subkind: "portfolio_report", title: "Portfolio report · November 2026", body: "**Coast Group: portfolio report for November 2026**\n\n" + body, created_at: "2026-12-01T02:00:00.000Z" });
const pending = () => (DB.team_actions.find((a) => a.id === PFR) || {}).status;
const has = (x, s) => JSON.stringify(x || {}).includes(s);

for (const [role, uid] of Object.entries(IDS)) {
  const K = sess(uid);
  // 1. Approvals: the list and the history leave the portfolio report out; the team's own card is still there
  const a = await go("/api/v1/team/actions?status=pending", null, K);
  assert(a.s === 200 && (a.j.actions || []).some((x) => x.id === TASK), "A " + role + " still sees the team's own waiting card");
  assert(!(a.j.actions || []).some((x) => x.id === PFR) && !has(a.j, "20,417") && !has(a.j, "inv@fund.test"), "...but not the portfolio report's card, its numbers or who it goes to (" + role + ")");
  const h = await go("/api/v1/team/actions?status=history", null, K);
  assert(h.s === 200 && !(h.j.actions || []).some((x) => x.id === OLD) && !has(h.j, "18,902"), "...nor last month's sent report in the history (" + role + ")");
  // 2. Reports: the portfolio report isn't listed and its page can't be opened; the team's own report still is
  const r = await go("/api/v1/team/reports", null, K);
  assert(r.s === 200 && (r.j.reports || []).some((x) => x.id === OTHER) && !(r.j.reports || []).some((x) => x.id === RPT), "A " + role + " sees the team's own reports but not the portfolio report");
  const rp = await go("/api/v1/team/reports/" + RPT, null, K), ro = await go("/api/v1/team/reports/" + OTHER, null, K);
  assert(rp.s === 404 && !has(rp.j, "20,417") && ro.s === 200, "...and the portfolio report's page is Not found to them, their own report opens (" + role + ")");
  // 3. Deciding: approve and skip are refused and the card keeps waiting, nothing is emailed
  const ap = await go("/api/v1/team/actions/" + PFR + "/approve", {}, K), rj = await go("/api/v1/team/actions/" + PFR + "/reject", { note: "not now" }, K);
  assert(ap.s === 403 && rj.s === 403 && pending() === "pending" && !mails.length, "A " + role + " can't approve or skip the portfolio report: it's still waiting for the owner, nothing emailed");
  // 4. Chat and voice: the list, the snapshot and the latest report leave it out
  const la = await tool("list_approvals", {}, K);
  assert(la.ok && (la.items || []).some((x) => x.id === TASK) && !(la.items || []).some((x) => x.id === PFR) && la.count === 1 && !has(la, "20,417"), "In chat a " + role + "'s approvals list leaves the portfolio report out (1 waiting, the team's own)");
  const rr = await tool("read_report", {}, K);
  assert(!has(rr, "20,417") && !has(rr, "Portfolio report"), "In chat a " + role + "'s latest report isn't the portfolio report");
}
// a manager may decide cards, so the chat's other ways in are checked for them
const MK = sess(IDS.manager);
const cs = await tool("command_status", {}, MK);
assert(cs.ok && Array.isArray(cs.approvals_waiting) && cs.approvals_waiting.length === 1 && cs.approvals_waiting[0].id === TASK && cs.approvals_waiting[0].n === 1, "A manager's Command snapshot lists only the team's own card, as number 1");
const d1 = await tool("decide_approval", { id: PFR, decision: "approve" }, MK), d2 = await tool("decide_approval", { id: PFR, decision: "reject", reason: "skip it" }, MK);
assert(!d1.ok && !d2.ok && /Only the owner/.test(d1.error || "") && !d1.confirm_code && pending() === "pending", "In chat a manager can't approve or skip the portfolio report by its id (refused, no read-back, still waiting)");
const cl = await tool("clear_approvals", { type: "portfolio_report", reason: "tidy" }, MK);
assert(cl.matched === 0 && !cl.confirm_code && pending() === "pending", "...nor clear it in bulk (nothing matches for them)");
// the chat's own snapshot of what's waiting (what the AI is told) leaves it out for a manager, keeps it for the owner
ai.length = 0; const ch402 = await go("/api/v1/operator/chat", { message: "what's waiting for me?" }, MK);
assert(ai.length && ai.some((b) => b.includes("landlord")) && !ai.some((b) => b.includes("November 2026 portfolio report")), "A manager's chat is told about the team's own card, never the portfolio report");
ai.length = 0; await go("/api/v1/operator/chat", { message: "what's waiting for me?" });
assert(ai.some((b) => b.includes("November 2026 portfolio report")), "...while the owner's chat is told about it");
const d3 = await tool("decide_approval", { id: "1", decision: "reject", reason: "done already" }, MK);
assert(d3.ok && d3.done === "rejected" && /landlord/.test(d3.title || "") && pending() === "pending" && (DB.team_actions.find((a) => a.id === TASK) || {}).status === "rejected", "\"Number 1\" for a manager is their own list's first card (the landlord call), never the portfolio report");

// 5. The owner still sees and decides everything
const oa = await go("/api/v1/team/actions?status=pending");
assert(oa.s === 200 && (oa.j.actions || []).some((x) => x.id === PFR), "The owner sees the portfolio report's card");
const oh = await go("/api/v1/team/actions?status=history");
assert((oh.j.actions || []).some((x) => x.id === OLD), "...and last month's in the history");
const or = await go("/api/v1/team/reports"), orp = await go("/api/v1/team/reports/" + RPT);
assert((or.j.reports || []).some((x) => x.id === RPT) && orp.s === 200 && has(orp.j, "20,417"), "...and the report itself in Reports");
const ol = await tool("list_approvals", {});
assert((ol.items || []).some((x) => x.id === PFR), "...and in the chat's approvals list");
const orr = await tool("read_report", {});
assert(has(orr, "Portfolio report"), "...and the chat's latest report is the portfolio report");
const os = await go("/api/v1/team/actions/" + PFR + "/reject", { note: "next month" });
assert(os.s === 200 && pending() === "rejected", "The owner can skip it");
if (bad) { console.error(bad + " check(s) failed"); process.exit(1); }
console.log("v402 portfolio report owner only (SHOULD 70e1): all " + n + " checks passed");
