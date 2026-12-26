// v505 (red team R47) Approving a card can change its words and nothing else. On a client Command (Test Academy, Sydney,
// Growth) a manager calls the app's approve with other fields of the card changed. Before v505 any field was taken, so with
// source changed an invoice reminder went for a bill already paid, or with reminders switched off by the owner, and with
// contact_id changed one customer's debt was texted to another while the card still named the first. Now nothing is sent, the
// card keeps waiting exactly as it was, and the reason is given in plain words; a change to the words alone still goes, to the
// card's own contact, with every check made. Owner and manager alike. Everything mocked in memory. Fails on v504.
// Since v506 (R48) invoice reminders are the owner's alone, so here the owner decides those, after Sam (a manager) is refused
// with the same change; Sam still decides the other cards. Every check on what goes is as it was.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const D = 864e5;
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", quotes: "on", invoices: "on", invoice_days: [1, 7, 14] } }], team_actions: [] };
let seq = 0, NOBACK = false;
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
const tg = [], sent = [], tagged = []; let LAST = null;
// what GoHighLevel does: down.<thing> is a status code (or "junk" for an answer with nothing usable in it)
const down = {};
const bust = (what) => down[what] ? (down[what] === "junk" ? Response.json({}) : new Response('{"message":"' + (down[what] === 400 ? "Contact not found" : "no") + '"}', { status: down[what] })) : null;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map((r) => structuredClone(r)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { if (NOBACK && path === "team_actions" && body.status === "pending") return new Response("{}", { status: 503 }); const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows.map((r) => structuredClone(r))); }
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
  if (u.includes("api.anthropic.com")) { if (LAST && LAST.breakAfter) down.contacts = 503; // GoHighLevel goes down between the draft and the send
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r47")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b, who) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: who || "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 7000;
const hook = async (u) => { tg.length = 0; waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, ...u }) }), env, ctx); await drain(); return r.status; };
const tap = (data) => hook({ callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message: { message_id: 77, chat: { id: 7 }, text: "Invoice reminder" } } });
const card = (id) => DB.team_actions.find((a) => a.id === id);
const mk = (type, params, title = "Card") => { const id = "r47-" + (++seq); DB.team_actions.push({ id, type, status: "pending", department: "head_of_sales", title, params, created_at: new Date().toISOString() }); return id; };
const MID = "b7b7b7b7b7b7b7b7", exp = Date.now() + 36e5;
const SAM = "Bearer m1." + MID + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(MID + "|" + exp + "|1").digest("hex").slice(0, 40);
const OWNER = "Bearer " + env.STUDIO_TEST_KEY, put = (id, params, extra, who) => team("/actions/" + id + "/approve", { ...(params ? { params } : {}), ...extra }, who);
const approve = async (id, params, extra = {}, who) => {
  if (who || (card(id).params || {}).source !== "invoice_reminders") return put(id, params, extra, who || SAM);
  const was = JSON.stringify(card(id)), n0 = sent.length, x = await put(id, params, extra, SAM);
  assert(x.s === 403 && sent.length === n0 && JSON.stringify(card(id)) === was, "(Sam can't decide " + card(id).params.contact_name + "'s invoice reminder: " + x.s + ", nothing sent, the card is as it was)");
  return put(id, params, extra, OWNER);
};
const to = (cid) => sent.filter((x) => x.contactId === cid);
const said = (r) => String((r.j && r.j.error) || "");
const waiting = (id, re) => { const c = card(id); return !!c && c.status === "pending" && re.test(String(c.result?.held || "")) && !c.decided_at; };

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
r = await team("/invoice-reminders/scan", {});
const rem = (inv) => DB.team_actions.find((a) => a.params?.source === "invoice_reminders" && a.params.invoice_id === inv);
assert(r.j && r.j.queued === 5, "five overdue invoices get a reminder card each (" + JSON.stringify(r.j) + ")");

DB.team_settings.push({ key: "members", value: { users: [{ id: MID, name: "Sam", role: "manager", gen: 1, creds: [] }], invites: [], used: [] } });
const WORDS_ONLY = /Only the words on a card can be changed when it's approved, not who it goes to or what it's for\. Nothing was sent, and the card is still waiting\./;
// tries a change that isn't the words: nothing sent or done, the card waits exactly as it was, and the reason is plain
const refused = async (id, params, what, who) => {
  const was = JSON.stringify(card(id).params), n0 = sent.length, won = DEALS.won || 0, t0 = tagged.length;
  const x = await approve(id, params, {}, who);
  assert(x.s === 400 && WORDS_ONLY.test(said(x)) && sent.length === n0 && (DEALS.won || 0) === won && tagged.length === t0, what + ": nothing goes, and it says why (" + x.s + " " + said(x) + ", " + (sent.length - n0) + " sent)");
  assert(card(id).status === "pending" && !card(id).decided_at && JSON.stringify(card(id).params) === was, "...and the card is still waiting, as it was (" + card(id).status + ")");
};

// 1. A bill that's been paid, with the field that brings on the "already paid" check changed
const ava = rem("inv1").id; Object.assign(INVOICES[0], { status: "paid", amountDue: 0 });
await refused(ava, { source: "x" }, "Ava's paid invoice approved with source changed");
r = await approve(ava);
assert(!sent.length && /already been paid or closed/.test(said(r)) && card(ava).status === "failed", "approved as it is, the paid check answers as before (" + said(r) + ")");

// 2. Invoice reminders switched off by the owner
const inbox = DB.team_settings.find((x) => x.key === "inbox"); inbox.value = { ...inbox.value, invoices: "off" };
const eli = rem("inv5").id;
await refused(eli, { source: "x" }, "Reminders switched off, Eli's approved with source changed");
await refused(eli, { kind: "x", message: "Hi Eli, just checking in." }, "...or with kind changed beside new words");
r = await approve(eli);
assert(!sent.length && /Invoice reminders are switched off/.test(said(r)) && card(eli).status === "pending", "approved as it is, it says they're switched off and waits (" + said(r) + ")");
inbox.value = { ...inbox.value, invoices: "on" };

// 3. One customer's debt to another customer
const dev = rem("inv4").id;
await refused(dev, { contact_id: "ct8", message: "Hal, your neighbour Dev owes us $70." }, "Dev's reminder pointed at Hal");
await refused(dev, { contact_id: "ct8" }, "the owner pointing Dev's reminder at Hal", OWNER);
await refused(dev, { send_type: "Email" }, "Dev's reminder sent another way");
await refused(dev, { invoice_id: "inv3" }, "Dev's reminder checked against another invoice");
await refused(dev, { message: { a: 1 } }, "words that aren't words");
r = await team("/actions?status=pending");
assert(((r.j && r.j.actions) || []).some((a) => a.id === dev && !(a.result && a.result.held)), "Dev's card is in Approvals with nothing added to it");
assert((DB.team_audit || []).some((a) => /tried to change contact_id/.test(String(a.summary))), "...and the try is in the activity record");
assert(!(DB.team_memory || []).some((x) => /edited a/.test(String(x.fact))), "...and isn't learned from as an edit");

// 4. The other cards: who, what for, a deal, a tag, and a type with no words
await refused(mk("ghl_sms", { contact_id: "ct6", message: "Hi Fay." }), { contact_id: "ct8" }, "A text pointed at someone else");
await refused(mk("ghl_email", { contact_id: "ct6", subject: "Hi", body: "Hi Fay." }), { source: "demo_followup" }, "An email turned into another kind");
await refused(mk("ghl_followup", { contact_id: "ct6", kind: "rebook", message: "Hi Fay, new time?" }), { kind: "followup" }, "A rebooking text made to skip the rebooked check");
await refused(mk("ghl_tags", { contact_id: "ct6", kind: "review_tag", add: ["review-please"] }), { kind: "x" }, "A review request made to skip its switch");
await refused(mk("ghl_tags", { contact_id: "ct6", add: ["vip"] }), { add: ["workflow-start"] }, "A tag card's tag changed");
await refused(mk("ghl_opportunity_status", { opportunity_id: "opp1", status: "lost" }), { status: "won" }, "A deal marked won instead of lost");
await refused(mk("made_up_later", { contact_id: "ct6", message: "x" }), { message: "y" }, "A type nobody has listed yet");

// 5. The words alone still change, to the card's own contact, and the checks still run
INVOICES[3].amountDue = 70;
r = await approve(dev, { subject: "", message: "Hi Dev, could you look at INV-0015 when you can?" });
assert(r.s === 200 && sent.length === 1 && to("ct4").length === 1 && sent[0].message === "Hi Dev, could you look at INV-0015 when you can?" && card(dev).status === "done", "the new words go to Dev, once (" + r.s + " " + said(r) + ")");
const cleo = rem("inv3");
r = await approve(cleo.id, { message: "Hi Cleo, a quick nudge.", contact_id: "ct3", source: "invoice_reminders" });
assert(r.s === 200 && to("ct3").length === 1 && card(cleo.id).status === "done", "fields sent back just as they were are no change (" + r.s + " " + said(r) + ")");
const ben = rem("inv2").id; Object.assign(INVOICES[1], { status: "paid", amountDue: 0 });
r = await approve(ben, { message: "Hi Ben, a quick nudge." });
assert(!to("ct2").length && /already been paid or closed/.test(said(r)), "new words on a paid invoice still don't go (" + said(r) + ")");
r = await approve(eli); // as it is
assert(r.s === 200 && to("ct5").length === 1, "and a card approved as it is goes as before (" + r.s + " " + said(r) + ")");

// 6. The database goes down just as the card is put back to waiting: the next tap carries on with it, once
const gus = mk("ghl_sms", { contact_id: "ct7", message: "Hi Gus." });
NOBACK = true; r = await approve(gus, { contact_id: "ct8" }); NOBACK = false;
assert(r.s === 400 && /Nothing was sent\. Try again in a minute\./.test(said(r)) && r.j.again && !to("ct7").length && !to("ct8").length, "The card can't be put back: nothing goes and the buttons keep their place (" + said(r) + ")");
r = await approve(gus, null, { again: r.j.again });
assert(r.s === 200 && to("ct7").length === 1 && !to("ct8").length, "...and the next tap sends it to Gus, once (" + r.s + " " + said(r) + ")");
assert(!to("ct8").length && !to("ct6").length, "Hal and Fay were never sent anything");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
