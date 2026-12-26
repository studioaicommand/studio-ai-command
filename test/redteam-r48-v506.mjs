// v506 (red team R48) Customers' overdue invoices and amounts are the owner's alone, in Approvals too. On a client Command (Test
// Academy, Sydney, Growth) five overdue invoices have a reminder card each, the owner approves one and turns one down. Before v506
// a manager, a staff member and support read every name and amount in Approvals (and a manager could approve one), and again in the
// chat, the activity record, Records, what Command has learned and the home counts, though the reminder list itself was refused.
// Now none of those shows them one, deciding one by its id is refused and leaves it as it was, their counts leave them out, and the
// home screen, the reports and the chat no longer carry the month's money. The owner sees and decides all of it as before, and the
// team still has its own cards. Everything mocked in memory. Fails on v505.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const D = 864e5;
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", quotes: "on", invoices: "on", invoice_days: [1, 7, 14] } }], team_actions: [] };
let seq = 0, NOREAD = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|neq|gte|like|in|lt)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "neq") return String(val ?? "") !== m[2];
  if (m[1] === "lt") return String(val ?? "") < m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const sydDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const inv = (id, cid, number, daysLate, due, extra = {}) => ({ _id: id, invoiceNumber: number, name: "Bathroom work", status: "sent", total: due, amountDue: due, currency: "AUD", dueDate: sydDay(Date.now() - daysLate * D) + "T00:00:00.000Z", contactDetails: { id: cid }, ...extra });
const INVOICES = [inv("inv1", "ct1", "INV-0012", 1, 250), inv("inv2", "ct2", "INV-0013", 7, 480), inv("inv3", "ct3", "INV-0014", 14, 90), inv("inv4", "ct4", "INV-0015", 2, 70), inv("inv5", "ct5", "INV-0016", 3, 65)];
const CONTACTS = {};
["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000004" + i, tags: [] }; });
const DEALS = { opp1: { id: "opp1", status: "open", updatedAt: new Date(Date.now() - 9 * D).toISOString() } };
const tg = [], sent = [], tagged = []; const ai = []; let LAST = null;
// what GoHighLevel does: down.<thing> is a status code (or "junk" for an answer with nothing usable in it)
const down = {};
const bust = (what) => down[what] ? (down[what] === "junk" ? Response.json({}) : new Response('{"message":"' + (down[what] === 400 ? "Contact not found" : "no") + '"}', { status: down[what] })) : null;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && NOREAD && path === "team_actions") return new Response("{}", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map((r) => structuredClone(r)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows.map((r) => structuredClone(r))); }
    if (m === "DELETE") { DB[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u), p = url.pathname; let mm;
    if (p === "/invoices/" || p === "/invoices") return bust("invoices") || Response.json({ invoices: INVOICES });
    if ((mm = p.match(/^\/invoices\/(inv\d+)$/))) return bust("invoices") || Response.json(INVOICES.find((x) => x._id === mm[1]) || {});
    if ((mm = p.match(/^\/opportunities\/(opp\d+)$/)) && m === "GET") return bust("deals") || Response.json({ opportunity: DEALS[mm[1]] });
    if (/^\/opportunities\/opp\d+\/status$/.test(p)) { DEALS.won = (DEALS.won || 0) + 1; return Response.json({}); }
    if (p === "/calendars/" || p === "/calendars") return Response.json({ calendars: [{ id: "cal1", name: "Jobs", isActive: true }] });
    if (/^\/calendars\/|\/appointments$/.test(p)) return bust("calendar") || Response.json({ events: [] });
    if (p === "/conversations/search") return Response.json({ conversations: LAST ? [{ id: "cv1", contactId: LAST.cid, lastMessageDate: Date.now() - 6e5, lastMessageDirection: "inbound" }] : [] });
    if (p === "/conversations/cv1/messages") return Response.json({ messages: { messages: LAST ? [LAST.msg] : [] } });
    if (p === "/conversations/messages" && m === "POST") { const b = bust("send"); if (b) return b; sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return bust("contacts") || Response.json({ contact: CONTACTS[mm[1]] });
    if (/^\/contacts\/ct\d+\/tags$/.test(p)) { tagged.push({ m, p, body }); return Response.json({}); }
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.stripe.com")) return Response.json(/\/charges/.test(u) ? { data: [{ id: "ch1", paid: true, status: "succeeded", amount: 813700, amount_refunded: 0, currency: "aud", created: Math.floor(Date.now() / 1000) - 60 }], has_more: false } : { data: [], has_more: false });
  if (u.includes("api.anthropic.com")) { ai.push(String(init.body || ""));
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r48")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1", STRIPE_SECRET_KEY: "rk_fake" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b, who) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: who || "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
const card = (id) => DB.team_actions.find((a) => a.id === id);
const OWNER = "Bearer " + env.STUDIO_TEST_KEY, exp = Date.now() + 36e5;
const IDS = { manager: "b7b7b7b7b7b7b7b7", staff: "c7c7c7c7c7c7c7c7", support: "d7d7d7d7d7d7d7d7" };
const sess = (uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);
const op = async (path, b, who) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/operator/" + path, { method: "POST", headers: { Authorization: who, "Content-Type": "application/json" }, body: JSON.stringify(b) }), env, ctx); await drain(); return r.json().catch(() => null); };
const tool = async (name, args, who) => ((await op("tool", { name, arguments: args || {} }, who)) || {}).result || {};

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
r = await team("/invoice-reminders/scan", {});
const rem = (inv) => DB.team_actions.find((a) => a.params?.source === "invoice_reminders" && a.params.invoice_id === inv);
assert(r.j && r.j.queued === 5, "five overdue invoices get a reminder card each (" + JSON.stringify(r.j) + ")");
DB.team_settings.push({ key: "members", value: { users: Object.entries(IDS).map(([role, id]) => ({ id, name: role + " person", role, gen: 1, creds: [] })), invites: [], used: [] } });

// the owner approves Ben's and turns Cleo's down with a reason (activity record, Records and what Command learns)
r = await team("/actions/" + rem("inv2").id + "/approve", {}); const went = sent.length;
const no = await team("/actions/" + rem("inv3").id + "/reject", { note: "She rang, leave it" });
assert(r.s === 200 && went === 1 && sent[0].contactId === "ct2" && no.s === 200 && rem("inv3").status === "rejected", "the owner approves Ben's reminder (it goes, once) and turns Cleo's down");
// other money cards: Claude's suggestion about a reminder, a monthly invoice, a draft invoice with a title of its own, a Stripe chase
const AT = new Date().toISOString(), U = (d) => d.repeat(8) + "-" + d.repeat(4) + "-4" + d.repeat(3) + "-a" + d.repeat(3) + "-" + d.repeat(12);
const NOTE = U("1"), SUGG = U("2"), GINV = U("3"), DRAFT = U("4"), CHASE = U("5"), RPT = U("6"), OWN = U("7");
const add = (id, type, title, params, department = "head_of_finance") => DB.team_actions.push({ id, type, status: "pending", department, title, reason: "", params, created_at: AT });
add(SUGG, "claude_decide", "Claude suggests approving: " + rem("inv4").title, { target_id: rem("inv4").id, target_type: "ghl_followup", target_title: rem("inv4").title, decision: "approve", details: rem("inv4").params.message, source: "claude_link" });
add(GINV, "ghl_invoice", "Invoice Fay Lane for November 2026: $1,234", { name: "Fay Lane", email: "fay@x.test", total: 1234, items: [] });
add(DRAFT, "stripe_draft_invoice", "Retainer top-up for Gus", { customer_name: "Gus Lane", customer_email: "gus@x.test", lines: [{ description: "Top-up", amount_aud: 1234 }] });
add(CHASE, "ghl_followup", "Payment reminder 1 of 3 to Hal Lane ($1,234)", { kind: "billing_chase", contact_id: "ct8", message: "Hal, $1,234 is owing." });
const MONEY = [rem("inv1").id, rem("inv4").id, rem("inv5").id, SUGG, GINV, DRAFT, CHASE], DECIDED = [rem("inv2").id, rem("inv3").id];
add(NOTE, "ghl_note", "Note on Fay Lane: prefers mornings", { contact_id: "ct6", note: "Prefers mornings." }, "head_of_sales");
DB.team_reports = [{ id: OWN, department: "chief_of_staff", kind: "shift", subkind: "daily_review", title: "Daily review", body: "All calls answered.", created_at: AT },
  { id: RPT, department: "chief_of_staff", kind: "shift", subkind: "value_report", title: "Value report \u00B7 November 2026", body: "Test Academy: worth about $20,417.", created_at: AT }];
// anything only the owner should read: a reminder's title, an amount owing, an invoice number, the month's money, the Value report
const SECRETS = /Invoice reminder: |\$(65|70|90|250|480|1,?234)(\.00)?\b|INV-00|Retainer top-up|8,?137|20,417|Value report/;
const clean = (x) => { const t = JSON.stringify(x ?? null), m = t.match(SECRETS); return m ? t.slice(Math.max(0, m.index - 50), m.index + 70) : ""; };
const shown = (what, x, role) => { const c = clean(x); assert(!c, what + " shows a " + role + " no invoice, amount or takings" + (c ? ": ..." + c : "")); };
const list = (j) => ((j && j.actions) || []).map((a) => a.id);

const lists = {};
for (const [k, who] of [["owner", OWNER], ...Object.entries(IDS).map(([a, b]) => [a, sess(b)])]) lists[k] = { a: await team("/actions?status=pending", null, who), h: await team("/actions?status=history", null, who) };
assert(MONEY.every((id) => list(lists.owner.a.j).includes(id)) && DECIDED.every((id) => list(lists.owner.h.j).includes(id)), "the owner sees all seven waiting money cards and the two decided ones");

for (const [role, uid] of Object.entries(IDS)) {
  const K = sess(uid), { a, h } = lists[role];
  // 1. Approvals, waiting and past
  assert(a.s === 200 && list(a.j).join() === NOTE, "A " + role + "'s Approvals has the team's own card and no money card (" + list(a.j).length + " shown)");
  assert(h.s === 200 && !list(h.j).some((id) => DECIDED.includes(id)), "...nor the decided reminders in Past decisions (" + list(h.j).length + " shown)");
  shown("Approvals", [a.j, h.j], role);
  // 2. deciding one by its id
  for (const id of [...MONEY, DECIDED[0]]) {
    const was = JSON.stringify(card(id)), n0 = sent.length;
    const x = [await team("/actions/" + id + "/approve", { params: { message: "Pay now or we send it to collections." } }, K), await team("/actions/" + id + "/reject", { note: "no" }, K), await team("/actions/" + id + "/put-back", {}, K)];
    assert(x.every((y) => y.s === 403) && sent.length === n0 && JSON.stringify(card(id)) === was, "A " + role + " can't approve, reject or put back \"" + card(id).title.slice(0, 40) + "\": refused, nothing sent, the card is as it was (" + x.map((y) => y.s).join() + ")");
  }
  // 3. the same cards in the activity record, Records and what Command has learned
  for (const path of ["/audit", "/memory", "/brain", "/brain/examples", "/records", "/records?source=action", "/records?source=audit", "/records?source=telegram"]) { const x = await team(path, null, K); assert(x.s === 200, path + " still opens for a " + role + " (" + x.s + ")"); shown(path, x.j, role); }
  const rec = DB.studio_command_records.find((x) => x.source === "action" && /Invoice reminder: Ben/.test(x.content)), tgr = DB.studio_command_records.find((x) => x.source === "telegram");
  for (const x of [rec, tgr]) assert(x && (await team("/records/" + x.id, null, K)).s === 404 && (await team("/records/" + x.id, null, OWNER)).s === 200, "...and a saved " + (x && x.source) + " record about one is Not found to a " + role + ", but opens for the owner");
  // 4. the counts and the home screen
  const s = await team("/summary", null, K), c = await team("/ceo-home", null, K);
  assert(s.j && s.j.pending_approvals === 1 && (s.j.departments.find((d) => d.id === "head_of_finance") || {}).pending_approvals === 0 && c.j && c.j.waiting.total === 1, "A " + role + " is told 1 thing is waiting, not 8 (" + (s.j && s.j.pending_approvals) + ", home " + (c.j && c.j.waiting.total) + ")");
  assert(c.j && c.j.money === null && c.j.value === null, "...and the home screen has no takings or value for them");
  shown("The home screen", [s.j, c.j], role);
  // 5. Reports, and the lists behind them
  const rp = await team("/reports", null, K);
  assert(rp.s === 200 && (rp.j.reports || []).some((x) => x.id === OWN) && !(rp.j.reports || []).some((x) => x.id === RPT) && (await team("/reports/" + RPT, null, K)).s === 404, "A " + role + " has the team's reports, but not the monthly Value report");
  assert((await team("/invoice-reminders", null, K)).s === 403 && (await team("/billing", null, K)).s === 403, "The overdue invoice lists are refused, as before for reminders (" + role + ")");
  // 6. the chat
  const la = await tool("list_approvals", {}, K);
  assert(la.ok && la.count === 1 && la.items[0].id === NOTE, "In chat a " + role + "'s list has the one card (" + la.count + ")");
  shown("The chat's list", la, role);
  ai.length = 0; await op("chat", { message: "what's waiting?" }, K);
  assert(ai.length > 0 && ai.some((b) => b.includes("prefers mornings")), "A " + role + "'s chat is told about the team's own card"); shown("What the chat's AI is told", ai, role);
}

// 7. a manager can decide cards, so the chat's other ways in are checked for them
const MK = sess(IDS.manager);
for (const [name, args] of [["command_status", {}], ["executive_team_status", {}], ["search_records", { query: "invoice" }], ["todays_priorities", {}], ["read_report", {}]]) { const x = await tool(name, args, MK); assert(x.ok, name + " still answers a manager"); shown("In chat " + name, x, "manager"); }
for (const id of MONEY) { const was = JSON.stringify(card(id)), x = await tool("decide_approval", { id, decision: "approve" }, MK), y = await tool("decide_approval", { id, decision: "reject", reason: "no" }, MK); assert(!x.ok && !y.ok && /Only the owner/.test(x.error || "") && !x.confirm_code && !clean([x, y]) && JSON.stringify(card(id)) === was, "In chat a manager can't decide \"" + card(id).title.slice(0, 40) + "\" (no read-back, still waiting)"); }
const cl = await tool("clear_approvals", { department: "head_of_finance", reason: "tidy" }, MK);
assert(cl.matched === 0 && !cl.confirm_code, "...nor clear them in bulk (nothing matches for them)");
const first = await tool("decide_approval", { id: "1", decision: "reject" }, MK);
assert(first.ok && card(NOTE).status === "rejected" && MONEY.every((id) => card(id).status === "pending"), "\"Number 1\" for a manager is their own list's first card (" + (first.title || first.error) + ")");
NOREAD = true; const blind = await team("/actions/" + rem("inv5").id + "/approve", {}, MK); NOREAD = false;
assert(blind.s === 503 && rem("inv5").status === "pending" && sent.length === 1, "When the card can't be read, a manager's approve does nothing (" + blind.s + ")");

// 8. the owner has everything, as before
const oc = await team("/ceo-home"), os = await team("/summary");
assert(oc.j.waiting.total === 7 && os.j.pending_approvals === 7 && oc.j.money && oc.j.money.mtd === 8137, "The owner's counts have all seven, and the month's takings (" + oc.j.waiting.total + ", $" + (oc.j.money && oc.j.money.mtd) + ")");
for (const path of ["/audit", "/memory", "/brain", "/records", "/records?source=telegram", "/reports"]) assert(clean((await team(path)).j), "The owner still has them in " + path);
const ol = await tool("list_approvals", {}, OWNER); assert(ol.count === 7 && (await tool("command_status", {}, OWNER)).approvals_waiting.length === 7, "...and in the chat (" + ol.count + ")");
r = await team("/actions/" + rem("inv4").id + "/approve", { params: { message: "Hi Dev, could you look at INV-0015 when you can?" } });
assert(r.s === 200 && sent.length === 2 && sent[1].contactId === "ct4" && sent[1].message.startsWith("Hi Dev, could you") && card(rem("inv4").id).status === "done", "...and approves Dev's reminder in their own words: it goes to Dev, once (" + r.s + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
process.exit(0);
