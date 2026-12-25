// v481 (red team R46) An approval that GoHighLevel couldn't check is kept, not thrown away. On a client Command (Test
// Academy, Sydney, Growth) the owner approves a customer message while GoHighLevel is down. Nothing is sent and they're
// told to try again, so the card must still be there: before v481 an invoice reminder (and a quote check-in, a
// next-visit nudge, a freed-spot text, a "mark it won" card, and any reply or follow-up whose contact couldn't be read)
// was marked failed, could never be approved again, and the hourly job never made that day's reminder a second time.
// Now the card waits with the reason on it, on Telegram its buttons come back, and approving again once GoHighLevel is
// back sends once. Paid, closed, changed or deleted is still final, and a send that was tried is never tried twice. An
// Auto-send reply held this way asks the owner. Everything mocked in memory. Fails on v480.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const D = 864e5;
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", quotes: "on", invoices: "on", invoice_days: [1, 7, 14] } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|like|in|lt)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const sydDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const inv = (id, cid, number, daysLate, due, extra = {}) => ({ _id: id, invoiceNumber: number, name: "Bathroom work", status: "sent", total: due, amountDue: due, currency: "AUD", dueDate: sydDay(Date.now() - daysLate * D) + "T00:00:00.000Z", contactDetails: { id: cid }, ...extra });
const INVOICES = [inv("inv1", "ct1", "INV-0012", 1, 250), inv("inv2", "ct2", "INV-0013", 7, 480), inv("inv3", "ct3", "INV-0014", 14, 90), inv("inv4", "ct4", "INV-0015", 2, 70), inv("inv5", "ct5", "INV-0016", 3, 65)];
const CONTACTS = {};
["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000004" + i, tags: [] }; });
const DEALS = { opp1: { id: "opp1", status: "open", updatedAt: new Date(Date.now() - 9 * D).toISOString() } };
const tg = [], sent = []; let LAST = null;
// what GoHighLevel does: down.<thing> is a status code (or "junk" for an answer with nothing usable in it)
const down = {};
const bust = (what) => down[what] ? (down[what] === "junk" ? Response.json({}) : new Response('{"message":"' + (down[what] === 400 ? "Contact not found" : "no") + '"}', { status: down[what] })) : null;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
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
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { if (LAST && LAST.breakAfter) down.contacts = 503; // GoHighLevel goes down between the draft and the send
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r46")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 7000;
const hook = async (u) => { tg.length = 0; waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, ...u }) }), env, ctx); await drain(); return r.status; };
const tap = (data) => hook({ callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message: { message_id: 77, chat: { id: 7 }, text: "Invoice reminder" } } });
const card = (id) => DB.team_actions.find((a) => a.id === id);
const mk = (type, params, title = "Card") => { const id = "r46-" + (++seq); DB.team_actions.push({ id, type, status: "pending", department: "head_of_sales", title, params, created_at: new Date().toISOString() }); return id; };
const approve = (id, params) => team("/actions/" + id + "/approve", params ? { params } : {});
const to = (cid) => sent.filter((x) => x.contactId === cid);
const said = (r) => String((r.j && r.j.error) || "");
const waiting = (id, re) => { const c = card(id); return !!c && c.status === "pending" && re.test(String(c.result?.held || "")) && !c.decided_at; };

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
r = await team("/invoice-reminders/scan", {});
const rem = (inv) => DB.team_actions.find((a) => a.params?.source === "invoice_reminders" && a.params.invoice_id === inv);
assert(r.j && r.j.queued === 5, "five overdue invoices get a reminder card each (" + JSON.stringify(r.j) + ")");

// 1. The red team's case: approved while GoHighLevel is down, then again once it's back
const CHECK = /Couldn't check the invoice in GoHighLevel just now, so nothing was sent\. Try again in a minute\./;
const ava = rem("inv1").id;
down.invoices = 503; r = await approve(ava);
assert(!sent.length && CHECK.test(said(r)), "GoHighLevel answers 503: nothing is sent and the owner is told to try again (" + said(r) + ")");
assert(waiting(ava, CHECK), "...and the reminder is still waiting, with the reason on the card (" + JSON.stringify({ s: card(ava).status, r: card(ava).result }) + ")");
r = await team("/actions?status=pending");
assert(((r.j && r.j.actions) || []).some((a) => a.id === ava), "...and it's still in Approvals");
down.invoices = "junk"; r = await approve(ava);
assert(!sent.length && CHECK.test(said(r)) && waiting(ava, CHECK), "an answer with nothing usable in it: still waiting (" + said(r) + ")");
delete down.invoices;
r = await team("/invoice-reminders/scan", {});
assert(DB.team_actions.filter((a) => a.params?.invoice_id === "inv1").length === 1, "the hourly job makes no second reminder while that one waits");
r = await approve(ava);
assert(r.s === 200 && to("ct1").length === 1 && to("ct1")[0].message === card(ava).params.message && card(ava).status === "done", "approving again once GoHighLevel is back sends that reminder, once (" + r.s + " " + said(r) + ")");
r = await approve(ava);
assert(to("ct1").length === 1 && /isn't pending any more/.test(said(r)), "a further tap sends nothing more (" + said(r) + ")");

// 2. The contact can't be read right before the send (the check every customer message gets)
const ben = rem("inv2").id;
down.contacts = 503; r = await approve(ben);
assert(!to("ct2").length && /couldn't read this contact/.test(said(r)) && waiting(ben, /couldn't read this contact/), "the invoice is fine but the contact can't be read: nothing sent, still waiting (" + said(r) + " / " + card(ben).status + ")");
delete down.contacts;

// 3. While it waited the invoice was paid: final, nothing sent
Object.assign(INVOICES[1], { status: "paid", amountDue: 0 });
r = await approve(ben);
assert(!to("ct2").length && /already been paid or closed/.test(said(r)) && card(ben).status === "failed", "paid while the card waited: nothing goes, and that's final (" + said(r) + " / " + card(ben).status + ")");

// 4. Changed amount, deleted invoice, deleted contact: final, and never "try again"
const cleo = rem("inv3").id; INVOICES[2].amountDue = 40;
r = await approve(cleo);
assert(/has changed since/.test(said(r)) && card(cleo).status === "failed", "a changed amount is still final (" + said(r) + ")");
const dev = rem("inv4").id; down.invoices = 404;
r = await approve(dev); delete down.invoices;
assert(/isn't in GoHighLevel any more/.test(said(r)) && !/try again/i.test(said(r)) && card(dev).status === "failed", "a deleted invoice is final and doesn't say try again (" + said(r) + " / " + card(dev).status + ")");
const gone = mk("ghl_sms", { contact_id: "ct4", message: "Hi Dev." }); down.contacts = 400;
r = await approve(gone); delete down.contacts;
assert(/isn't in GoHighLevel any more/.test(said(r)) && card(gone).status === "failed" && !to("ct4").length, "a deleted contact is final too (" + said(r) + ")");

// 5. A send that was tried and failed might have gone, so it is never put back
const eli = rem("inv5").id; down.send = 503;
r = await approve(eli); delete down.send;
assert(card(eli).status === "failed", "GoHighLevel failing on the send itself is not put back for a second go (" + card(eli).status + ")");
r = await approve(eli);
assert(!to("ct5").length, "...and approving it again sends nothing");

// 6. On Telegram the buttons come back, so "try again" can be done right there
const fay = mk("ghl_followup", { source: "invoice_reminders", kind: "invoice", invoice_id: "inv1", amount_due: 250, contact_id: "ct6", contact_name: "Fay", send_type: "SMS", message: "Hi Fay, invoice INV-0012 is overdue." }, "Invoice reminder: Fay Lane");
const lastEdit = () => tg.filter((t) => t.method === "editMessageText").at(-1);
const keys = (t) => JSON.stringify(t?.reply_markup?.inline_keyboard || []);
down.invoices = 503; await tap("ap:" + fay); delete down.invoices;
assert(!to("ct6").length && waiting(fay, CHECK) && CHECK.test(String(lastEdit()?.text || "")), "approved on Telegram while GoHighLevel is down: nothing sent, still waiting, and Telegram says why (" + String(lastEdit()?.text || "") + ")");
assert(keys(lastEdit()).includes('"ap:' + fay + '"') && keys(lastEdit()).includes('"rj:' + fay + '"'), "...with Approve and Reject back on the message (" + keys(lastEdit()) + ")");
await tap("ap:" + fay);
assert(to("ct6").length === 1 && /Approved: Invoice reminder: Fay Lane/.test(String(lastEdit()?.text || "")) && !keys(lastEdit()).includes("ap:"), "tapping Approve again sends it once and the buttons go (" + to("ct6").length + ")");
const fin = mk("ghl_followup", { source: "invoice_reminders", invoice_id: "inv2", amount_due: 480, contact_id: "ct6", send_type: "SMS", message: "Hi" }, "Paid one");
await tap("ap:" + fin);
assert(/already been paid/.test(String(lastEdit()?.text || "")) && !keys(lastEdit()).includes("ap:"), "a final no on Telegram brings no buttons back");

// 7. The other cards that said "try again" and were thrown away
const st = new Date(Date.now() + 2 * D).toISOString();
const others = [
  ["quote check-in", "deals", mk("ghl_followup", { kind: "quote", opportunity_id: "opp1", contact_id: "ct7", quiet_since: new Date().toISOString(), send_type: "SMS", message: "Hi Gus, any questions on the quote?" }), /Couldn't check the quote/],
  ["quote check-in (bookings unreadable)", "calendar", mk("ghl_followup", { kind: "quote", opportunity_id: "opp1", contact_id: "ct7", quiet_since: new Date().toISOString(), send_type: "SMS", message: "Hi Gus, any questions?" }), /Couldn't check your calendar/],
  ["next-visit nudge", "calendar", mk("ghl_followup", { kind: "due", contact_id: "ct7", last_visit_at: new Date(Date.now() - 200 * D).toISOString(), send_type: "SMS", message: "Hi Gus, you're due." }), /Couldn't check your calendar/],
  ["freed-spot text", "calendar", mk("ghl_followup", { kind: "spot", contact_id: "ct7", calendar_id: "cal1", start: st, send_type: "SMS", message: "Hi Gus, a spot opened up." }), /Couldn't check the spot/],
  ["reply", "contacts", mk("ghl_reply", { contact_id: "ct7", send_type: "SMS", message: "Hi Gus, Friday works." }), /couldn't read this contact/],
  ["drafted email", "contacts", mk("ghl_email", { contact_id: "ct7", subject: "Friday", body: "Hi Gus, Friday works." }), /couldn't read this contact/],
  ["mark-it-won card", "deals", mk("ghl_opportunity_status", { source: "quote_reply", opportunity_id: "opp1", status: "won" }), /Couldn't check the deal/]
];
for (const [what, thing, id, re] of others) { down[thing] = 503; r = await approve(id); delete down[thing];
  assert(!to("ct7").length && !DEALS.won && re.test(said(r)) && waiting(id, re), "a " + what + " GoHighLevel couldn't check is still waiting (" + said(r) + " / " + card(id).status + ")"); }
r = await approve(others[4][2]);
assert(r.s === 200 && to("ct7").length === 1, "...and the reply goes once when it's approved again");
r = await approve(others[6][2]);
assert(r.s === 200 && DEALS.won === 1, "...and the deal is marked won when it's approved again (" + said(r) + ")");

// 8. The owner's own words are kept, and a "send:" on Telegram that couldn't be checked never turns the card down
const own = mk("ghl_reply", { contact_id: "ct8", contact_name: "Hal", channel: "sms", send_type: "SMS", message: "Draft words", tg_msg: 555 });
down.contacts = 503; await hook({ message: { message_id: 900, chat: { id: 7 }, from: { username: "owner" }, text: "send: See you at 4, Hal.", reply_to_message: { message_id: 555 } } }); delete down.contacts;
assert(!to("ct8").length && waiting(own, /couldn't read this contact/) && card(own).params.message === "See you at 4, Hal.", "\"send: ...\" while GoHighLevel is down: not sent, still waiting, with the owner's words kept (" + card(own).status + " " + card(own).params.message + ")");
assert(tg.some((t) => t.method === "sendMessage" && /couldn't read this contact/.test(String(t.text || ""))) && !tg.some((t) => /Sent to/.test(String(t.text || ""))), "...and Telegram says why instead of \"Sent\"");

// 9. A reply on Auto-send that couldn't be checked: the owner is asked, and nothing sends by itself
LAST = { cid: "ct3", breakAfter: true, msg: { id: "m-ct3-1", direction: "inbound", messageType: "TYPE_SMS", body: "Can I move my Tuesday job to Thursday?", dateAdded: new Date(Date.now() - 5 * 6e4).toISOString() } };
tg.length = 0; await team("/inbox-sweep", {}); LAST.breakAfter = false; delete down.contacts;
const auto = DB.team_actions.find((a) => a.type === "ghl_reply" && a.params?.contact_id === "ct3");
assert(auto && auto.status === "pending" && auto.auto === false && !to("ct3").length, "an Auto-send reply that couldn't be checked waits for the owner (" + JSON.stringify(auto && { s: auto.status, a: auto.auto }) + ")");
assert(tg.some((t) => /was on Auto-send but has not gone/.test(String(t.text || "")) && keys(t).includes("ap:" + (auto && auto.id))), "...and they're asked on Telegram, with the reason");
await team("/inbox-sweep", {});
assert(DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params?.contact_id === "ct3").length === 1 && !to("ct3").length, "the next sweep drafts and sends nothing more for it");
r = await approve(auto && auto.id);
assert(r.s === 200 && to("ct3").length === 1, "the owner's yes sends it once (" + said(r) + ")");

// 10. The same for a message autopilot was due to send in the hourly run
await team("/autopilot", { on: true, kind: "ghl_sms:general", level: "auto" });
const pilot = mk("ghl_sms", { contact_id: "ct4", contact_name: "Dev Lane", message: "Hi Dev, Friday at 9 is free." }, "Text to Dev Lane");
card(pilot).result = { auto_at: new Date(Date.now() - 6e4).toISOString() }; LAST = null;
const hourly = async () => { waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, ctx); await drain(); };
tg.length = 0; down.contacts = 503; await hourly(); delete down.contacts;
const asks = () => tg.filter((t) => keys(t).includes('"ap:' + pilot + '"')).length;
assert(!to("ct4").length && card(pilot).status === "pending" && card(pilot).auto === false && asks() === 1, "an autopilot text that couldn't be checked waits and the owner is asked (" + card(pilot).status + ", asked " + asks() + ")");
await hourly();
assert(!to("ct4").length && asks() === 1, "the next hourly run neither sends it nor asks again (" + to("ct4").length + ", asked " + asks() + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
