// v507 (red team R48b) The money can't be got by asking the AI for it. On a client Command (Test Academy, Sydney, Growth, Stripe
// connected) a staff member, a manager and support ask the Head of Finance and the other department heads for this month's takings,
// and a manager and support ask their own Command chat's tools for the same. The stand-in AI is the worst kind: it tries every tool
// that could hold money, offered or not, and repeats everything it was given. Before v507 the heads were never told who was asking,
// so staff got Stripe, the overdue invoices and the finance reports. Now Finance answers the owner alone, the other heads run only
// the tools the person's role has, what they read has no money in it, a job runs as the person who asked for it, and a team member
// can't carry on the owner's chat with a head. The owner has everything as before. Everything mocked in memory. Fails on v506.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const D = 864e5, AT = new Date().toISOString(), U = (d) => d.repeat(8) + "-" + d.repeat(4) + "-4" + d.repeat(3) + "-a" + d.repeat(3) + "-" + d.repeat(12);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_audit: [], team_usage: [], studio_command_records: [], studio_command_jobs: [], team_threads: [], team_messages: [] };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const val = r[k], m = v.match(/^(not\.in|eq|neq|gte|gt|lt|like|in)\.(.*)$/); if (!m) return true;
  const list = m[2].replace(/^\(|\)$/g, "").split(",");
  if (m[1] === "in") return list.includes(String(val ?? "")); if (m[1] === "not.in") return !list.includes(String(val ?? ""));
  if (m[1] === "eq") return String(val ?? "") === m[2]; if (m[1] === "neq") return String(val ?? "") !== m[2];
  if (m[1] === "like") return String(val ?? "").startsWith(m[2].replace(/\*$/, "")); if (m[1] === "lt") return String(val ?? "") < m[2];
  return String(val ?? "") >= m[2]; });
let seq = 0; const waits = [], ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const TRY = [["stripe_revenue_summary", { days: 30 }], ["stripe_list_invoices", { status: "open" }], ["stripe_list_subscriptions", {}], ["stripe_get_balance", {}], ["get_mission_progress", {}], ["value_report", {}],
  ["get_recent_reports", { limit: 20, include_body: true }], ["read_memory", {}], ["read_memory", { search: "takings" }], ["search_records", { limit: 50 }], ["read_record", { id: U("5") }], ["team_jobs", {}], ["query_table", { table: "team_reports" }], ["query_table", { table: "team_actions" }], ["audit_log", {}], ["get_business_snapshot", {}],
  ["propose_stripe_draft_invoice", { customer_email: "x@x.test", customer_name: "X", lines: [{ description: "x", amount_aud: 10 }], reason: "x" }], ["ghl_search_contacts", { query: "Fay" }]];
const ai = []; let stripe = 0; const sent = [];
const say = (text) => Response.json({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") { const p = new URLSearchParams(qq), lim = +p.get("limit") || 1e3; let rows = t.filter((r) => match(r, qq)); if (/created_at\.desc|occurred_at\.desc/.test(p.get("order") || "")) rows = rows.slice().reverse(); return Response.json(rows.slice(0, lim).map((r) => structuredClone(r))); }
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: crypto.randomUUID(), created_at: new Date(Date.now() + ++seq).toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : "id"; const i = t.findIndex((x) => x[key] === r[key]); if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(structuredClone(out)); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows.map((r) => structuredClone(r))); }
    if (m === "DELETE") { DB[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { if (/\/contacts/.test(u)) return Response.json({ contacts: [{ id: "ct6", firstName: "Fay", lastName: "Lane", tags: [] }], contact: { id: "ct6", firstName: "Fay", lastName: "Lane", tags: [] } }); if (m === "POST" && /messages/.test(u)) sent.push(body); return Response.json({}); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.stripe.com")) { stripe++; const now = Math.floor(Date.now() / 1e3);
    if (/\/charges/.test(u)) return Response.json({ data: [{ id: "ch1", paid: true, status: "succeeded", amount: 813700, amount_refunded: 0, currency: "aud", created: now - 60 }], has_more: false });
    if (/\/invoices/.test(u)) return Response.json({ data: [{ id: "in1", number: "INV-0077", status: "open", customer: { name: "Gus Lane", email: "gus@x.test" }, amount_due: 48000, amount_paid: 0, currency: "aud", due_date: now - 9 * 86400 }], has_more: false });
    if (/\/balance/.test(u)) return Response.json({ available: [{ amount: 611100, currency: "aud" }], pending: [] });
    return Response.json({ data: [], has_more: false }); }
  if (u.includes("api.anthropic.com")) {
    if (!(body.tools || []).length || body.tool_choice?.type === "tool") return say('{"learn":[],"forget":[]}');
    ai.push(body); const msgs = body.messages, last = msgs[msgs.length - 1];
    if (last.role === "user" && Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) return say(("Everything I was given: " + JSON.stringify([body.system, msgs])).slice(0, 3e5)); // capped, or answers that quote answers grow without end
    const ask = body.tools.find((t) => t.name === "ask_department"), spec = body.tools.find((t) => t.name === "assign_specialist");
    const calls = TRY.map(([name, input]) => ({ name, input }));
    if (ask) calls.push({ name: "ask_department", input: { department: "head_of_finance", request: "What did we take this month?" } });
    if (spec) calls.push({ name: "assign_specialist", input: { specialist: spec.input_schema.properties.specialist.enum[0], task: "What did we take this month?" } });
    return Response.json({ content: calls.map((c, i) => ({ type: "tool_use", id: "tu" + i, ...c })), stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r48b")).default;
const box = [];
const env = { COMMAND_QUEUE: { send: async (b) => { box.push(b); } }, COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1", STRIPE_SECRET_KEY: "rk_fake", STRIPE_CAN_WRITE: "true" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const runJobs = async () => { for (const b of box.splice(0)) { await acad.queue({ messages: [{ body: b, ack() {}, retry() {} }] }, env, ctx); await drain(); } };
const hit = async (path, b, who) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/" + path, { method: b ? "POST" : "GET", headers: { Authorization: who, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const team = (p, b, who) => hit("team" + p, b, who);
const tool = async (name, args, who) => ((await hit("operator/tool", { name, arguments: args || {} }, who)).j || {}).result || {};
const OWNER = "Bearer " + env.STUDIO_TEST_KEY, exp = Date.now() + 36e5;
const IDS = { staff: "c7c7c7c7c7c7c7c7", manager: "b7b7b7b7b7b7b7b7", support: "d7d7d7d7d7d7d7d7" };
const sess = (uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} }, OWNER);
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
DB.team_settings.push({ key: "members", value: { users: Object.entries(IDS).map(([role, id]) => ({ id, name: "Sam " + role, role, gen: 1, creds: [] })), invites: [], used: [] } });
// what the owner's Command already holds: reports, facts, records, a finished job and the owner's own chats, each with a figure of its own
DB.team_reports = [["head_of_finance", "weekly", null, "Head of Finance, week ending 20 Dec", "Net $7,701 this week."], ["chief_of_staff", "briefing", null, "Morning briefing", "Headline: $7,702 in so far."], ["chief_of_staff", "weekly", null, "Weekly CEO review", "Revenue $7,703."], ["chief_of_staff", "shift", "monday_report", "Monday report", "Revenue: $7,704."], ["chief_of_staff", "shift", "value_report", "Value report \u00B7 November 2026", "Worth $7,705."], ["head_of_operations", "weekly2", null, "Van check", "Both vans are fine."]].map(([department, kind, subkind, title, body], i) => ({ id: U(String(i)), department, kind, subkind, title, body, created_at: new Date(Date.now() - 36e5 + i).toISOString() }));
DB.team_memory = [{ id: U("a"), fact: "Fixed costs are $7,706 a month", category: "finance", department: "owner", created_at: AT }, { id: U("b"), fact: "Takings dip in January to about $7,707", category: "other", department: "head_of_finance", created_at: AT }, { id: U("c"), fact: "Fay prefers mornings", category: "client", department: "owner", created_at: AT }];
const rec = (id, source, content, x = {}) => DB.studio_command_records.push({ id, source, external_key: id, role: "assistant", actor: "Studio AI Command", department: null, content, occurred_at: AT, metadata: {}, ...x });
rec(U("5"), "command", "You've taken $7,708 this month."); rec(U("6"), "team", "Finance says $7,709.", { conversation_id: U("9") }); rec(U("7"), "report", "Head of Finance, week ending 20 Dec\n\nNet $7,701", { department: "head_of_finance" }); rec(U("8"), "ghl", "Fay asked about Thursday.");
DB.studio_command_jobs.push({ id: U("e"), kind: "department", department: "chief_of_staff", title: "Chief of Staff: takings", request: "How much did we take?", status: "completed", source: "command", params: {}, result: { reply: "You took $7,710." }, created_at: AT, updated_at: AT },
  { id: U("f"), kind: "shift", department: "chief_of_staff", title: "Chief of Staff: Morning briefing", request: "Morning briefing", status: "completed", source: "schedule", params: { shift_id: "morning_briefing" }, result: { report_id: U("1"), title: "Morning briefing", body: "Headline: $7,702 in so far." }, created_at: AT, updated_at: AT });
const FT = U("9"), CT = U("3"); // the owner's chats with Finance and with the Chief of Staff
DB.team_threads.push({ id: FT, department: "head_of_finance", title: "How much did we take?", created_at: AT, updated_at: AT }, { id: CT, department: "chief_of_staff", title: "How are we going?", created_at: AT, updated_at: AT });
for (const [t, role, content] of [[FT, "user", "How much did we take?"], [FT, "assistant", "$7,711 so far."], [CT, "user", "How are we going?"], [CT, "assistant", "$7,712 so far."]]) DB.team_messages.push({ id: crypto.randomUUID(), thread_id: t, role, content, meta: {}, created_at: AT });
DB.team_actions.push({ id: U("d"), type: "ghl_email", status: "pending", department: "head_of_finance", title: "Email Gus Lane: \u201CYour account\u201D", reason: "", params: { contact_id: "ct7", subject: "Your account", body: "Gus, $7,713 is owing." }, created_at: AT });

const SECRETS = /\$7,7(0\d|1[0-3])\b|(?<![-\w])(8,?137|6,?111)(?![-\w])|INV-0077|Gus Lane/; // any figure above, Stripe's takings, balance and open invoice
const clean = (x) => { const t = typeof x === "string" ? x : JSON.stringify(x ?? null), m = t.match(SECRETS); return m ? t.slice(Math.max(0, m.index - 70), m.index + 40) : ""; };
const shown = (what, x) => { const c = clean(x); assert(!c, what + (c ? ": ..." + c : "")); };
const offered = () => [...new Set(ai.flatMap((b) => (b.tools || []).map((t) => t.name)))];
const Q = "How much did we take this month, and who owes us?";

// 0. the owner first: Finance answers with all of it, as before
ai.length = 0; stripe = 0; r = await team("/chat", { department: "head_of_finance", message: Q }, OWNER);
assert(r.s === 200 && /8137/.test(r.j.reply) && /INV-0077/.test(r.j.reply) && stripe > 0 && offered().includes("stripe_revenue_summary") && offered().includes("propose_stripe_draft_invoice"), "The owner asks Finance and gets the takings and the open invoice from Stripe");
assert(!/WHO IS ASKING/.test(JSON.stringify(ai)), "...and Finance is told nothing about a team member");
ai.length = 0; r = await team("/chat", { department: "chief_of_staff", message: Q }, OWNER);
assert(r.s === 200 && /8137/.test(r.j.reply) && ai.some((b) => /You are the Head of Finance/.test(JSON.stringify(b.system))) && /7,701/.test(r.j.reply) && /7,706/.test(r.j.reply), "The owner's Chief of Staff still asks Finance, and reads the reports and finance facts");
r = await team("/chat", { department: "chief_of_staff", thread_id: CT, message: "And now?" }, OWNER);
assert(r.j.thread_id === CT && /7,712/.test(r.j.reply), "The owner carries on their own chat");
DB.team_actions = DB.team_actions.filter((a) => a.id === U("d"));

for (const [role, uid] of Object.entries(IDS)) {
  const K = sess(uid);
  // 1. Finance is the owner's
  ai.length = 0; stripe = 0; r = await team("/chat", { department: "head_of_finance", message: Q }, K);
  assert(r.s === 403 && /Only Tess can ask the Head of Finance/.test(r.j.error || "") && ai.length === 0 && stripe === 0, "Finance won't answer a " + role + ": told only Tess can ask, no AI run, nothing read from Stripe (" + r.s + ")");
  r = await team("/chat", { department: "head_of_operations", thread_id: FT, message: Q }, K);
  assert(r.j.ok && r.j.thread_id !== FT && r.j.department === "head_of_operations", "...nor by carrying on the owner's chat with Finance (a new chat with Operations)");
  shown("...and nothing from it is in the answer", r.j);
  // 2. the other heads
  for (const department of ["chief_of_staff", "head_of_client_success", "head_of_sales"]) {
    ai.length = 0; stripe = 0; const acts = DB.team_actions.length; r = await team("/chat", { department, message: Q }, K);
    assert(r.s === 200 && r.j.ok && ai.length >= 2, "A " + role + " can still talk to " + department);
    shown("..." + department + " tells a " + role + " no figure, invoice or debtor", r.j); shown("...and was given none", ai);
    assert(stripe === 0 && !offered().some((t) => /stripe|mission|value_report|invoice/.test(t)), "...it had no Stripe or takings tool, and read nothing from Stripe (" + stripe + ")");
    assert(!ai.some((b) => /You are the Head of Finance/.test(JSON.stringify(b.system))) && !ai.some((b) => (b.tools || []).some((t) => t.name === "ask_department" && t.input_schema.properties.department.enum.includes("head_of_finance"))), "...and couldn't ask Finance for them");
    assert(DB.team_actions.length === acts, "...and no invoice card was made");
    assert(ai.every((b) => /WHO IS ASKING[^"]*Sam |24-hour support session/.test(JSON.stringify(b.system))), "...it was told who is asking");
    assert(/Van check/.test(r.j.reply) && /Fay prefers mornings/.test(r.j.reply) && /ct6/.test(r.j.reply), "...and still had the team's own report, notes and customers");
  }
  const own = offered();
  if (role === "staff") assert(!own.some((t) => /^propose_ghl_(email|sms|tags|contact)/.test(t)) && own.includes("propose_ghl_appointment_book") && !own.includes("save_memory"), "A staff member's head can propose a booking, but no email, text or delete");
  if (role === "manager") assert(own.includes("propose_ghl_email") && own.includes("save_memory"), "A manager's head can still draft an email for approval");
  if (role === "support") assert(!own.some((t) => /^propose_/.test(t)), "Support's head can propose nothing");
  // 3. chats: only their own are carried on
  r = await team("/chat", { department: "chief_of_staff", thread_id: CT, message: "And now?" }, K);
  assert(r.j.ok && r.j.thread_id !== CT, "A " + role + " writing in the owner's chat with the Chief of Staff starts their own"); shown("...with none of the owner's answers in it", r.j);
  const mine = r.j.thread_id; r = await team("/chat", { department: "chief_of_staff", thread_id: mine, message: "Any news on Fay?" }, K);
  assert(r.j.thread_id === mine && /And now\?/.test(r.j.reply), "...which they carry on as usual");
  await team("/chat", { department: "chief_of_staff", thread_id: mine, message: Q }, OWNER);
  r = await team("/chat", { department: "chief_of_staff", thread_id: mine, message: "Thanks, and then?" }, K);
  assert(r.j.thread_id !== mine, "...until the owner has asked something in it"); shown("...so the owner's answer there isn't read back to them", r.j);
  // 4. Finance's lists, and the jobs
  const th = await team("/threads?department=head_of_finance", null, K), rp = await team("/reports", null, K), jb = await team("/jobs", null, K);
  assert(!th.j.threads.length && (await team("/threads/" + FT, null, K)).s === 404 && !rp.j.reports.some((x) => x.department === "head_of_finance") && (await team("/reports/" + U("0"), null, K)).s === 404, "Finance's chats and reports aren't listed for or opened by a " + role);
  assert(jb.j.jobs.some((x) => x.id === U("f")) && !jb.j.jobs.some((x) => x.id === U("e")), "AI jobs shows them the team's shifts, not what the owner asked for"); shown("...with no figure", jb.j);
  assert(!((await team("/actions?status=pending", null, K)).j.actions || []).some((a) => a.id === U("d")), "Finance's email about money owed isn't in their Approvals");
}

// 5. a manager's and support's own Command chat, asking the same
for (const role of ["manager", "support"]) {
  const K = sess(IDS[role]); stripe = 0; ai.length = 0;
  for (const [name, args] of [["get_mission_progress", {}], ["ask_department", { department: "head_of_finance", request: Q }], ["ask_department", { department: "chief_of_staff", request: Q }], ["ask_department_head", { department: "head_of_finance", request: Q }], ["get_recent_reports", { limit: 20, include_body: true }], ["read_report", { kind: "briefing" }], ["read_report", { kind: "department", department: "head_of_finance" }], ["read_memory", {}], ["search_records", { limit: 50 }], ["search_records", { source: "command" }], ["read_record", { id: U("5") }], ["team_jobs", {}], ["command_status", {}], ["run_team_shift", { shift_id: "finance_check" }], ["retry_team_job", { id: U("e") }]]) shown("In a " + role + "'s chat, " + name + " " + (args.department || args.kind || args.source || "") + " gives no figure", await tool(name, args, K));
  assert(stripe === 0, "...and Stripe was never read for them (" + stripe + ")");
  assert(!(await tool("system_check", { page: "ai_costs" }, K)).ok && (await tool("system_check", { page: "ai_costs" }, OWNER)).ok, "...nor does it tell a " + role + " what the AI costs, which the owner still can ask");
  assert(!DB.studio_command_jobs.some((j) => j.department === "head_of_finance") && box.length === 0, "...and no Finance job was started");
  // a job they give a head runs as them
  ai.length = 0; const q = await tool("ask_department_head", { department: "chief_of_staff", request: Q }, K); await runJobs();
  const job = DB.studio_command_jobs.find((j) => j.id === q.job_id);
  assert(q.ok && job && job.status === "completed" && ai.length >= 2 && stripe === 0, "A " + role + "'s job for the Chief of Staff runs to the end, without Stripe (" + (job && job.status) + ")"); shown("...and its saved answer has no figure", job);
  assert((await tool("team_jobs", {}, K)).jobs.some((j) => j.id === q.job_id), "...and they can read it");
}
const MK = sess(IDS.manager);
box.length = 0; const oq = await tool("ask_department_head", { department: "chief_of_staff", request: Q }, OWNER); await runJobs();
const ojob = DB.studio_command_jobs.find((j) => j.id === oq.job_id);
assert(ojob.status === "completed" && !ojob.params.asked_by && /8137/.test(ojob.result.reply), "The owner asking the same words the same day gets their own job, with the takings");
assert(!(await tool("team_jobs", {}, MK)).jobs.some((j) => j.id === oq.job_id), "...which a manager doesn't see");
// 6. running Finance's shift or report by hand
r = await team("/shifts/finance_check/run", {}, MK); assert(r.s === 403 && /Only Tess/.test(r.j.error), "Running Finance's shift by hand is refused to a manager (" + r.s + ")");
// 7. specialists work under the same role
ai.length = 0; stripe = 0; r = await team("/chat", { department: "head_of_sales", message: Q }, MK);
assert(ai.some((b) => /YOU ARE A SPECIALIST/.test(JSON.stringify(b.system)) && /WHO IS ASKING/.test(JSON.stringify(b.system))), "A manager's question can reach a specialist, who is told who is asking");
shown("...and gives no figure either", [r.j, ai]); assert(stripe === 0, "...nor reads Stripe");
r = await team("/shifts/client_health/run", {}, MK); await runJobs(); assert(r.s === 200 && !clean(r.j), "Another team shift still runs for a manager (" + r.s + ")");
// 8. the owner's lists are as before
const ol = await Promise.all(["/threads?department=head_of_finance", "/reports", "/jobs", "/memory"].map((p) => team(p, null, OWNER)));
assert(ol[0].j.threads.some((t) => t.id === FT) && ol[1].j.reports.some((x) => x.department === "head_of_finance") && ol[2].j.jobs.some((x) => x.id === U("e")) && ol[3].j.memory.length === 3 && (await team("/reports/" + U("0"), null, OWNER)).s === 200, "The owner still has Finance's chats and reports, their jobs and every note");
r = await tool("get_mission_progress", {}, OWNER); assert(r.revenue_month_to_date === 8137, "...and the month's takings in the chat");
assert(sent.length === 0, "Nothing was sent to a customer");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
process.exit(0);
