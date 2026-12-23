// v466 (PREMIUM 12a) Chase the client's own overdue invoices politely. On a client Command (Test Academy, Sydney,
// Growth) the owner switches "Invoice reminders" on in Settings › Message replies and picks the days overdue to remind
// at (default 1, 7 and 14). The hourly job (9am to 5pm on the client's clock) makes ONE approval card per open
// GoHighLevel invoice per reminder day: a friendly note in the owner's name, under 50 words, with the invoice number,
// the amount owing and the invoice's pay link. Never for draft, void or paid invoices, never twice for the same day;
// an invoice past several reminder days gets only the latest; a GoHighLevel read failure makes nothing. Never on
// autopilot or in Approve all. Approving sends exactly that text, unless the invoice has been paid, closed or its
// amount owing changed (or GoHighLevel can't be asked). Off, Core and Studio's own Command don't run it. Everything
// mocked in memory. Fails on v465: POST /team/invoice-reminders/scan doesn't exist and no reminder cards are made.
import { readFileSync } from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const D = 864e5;
const sydDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const dueAgo = (days) => sydDay(Date.now() - days * D);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const inv = (id, cid, number, daysLate, status, due, extra = {}) => ({ _id: id, invoiceNumber: number, name: "Bathroom work", status, total: due, amountDue: due, amountPaid: 0, currency: "AUD", dueDate: dueAgo(daysLate) + "T00:00:00.000Z", contactDetails: { id: cid, name: "Customer " + cid }, ...extra });
// The four from the build list: one 1 day overdue, one paid, one draft, one 7 days overdue already reminded
const INVOICES = [
  inv("inv1", "ct1", "INV-0012", 1, "sent", 250, { invoiceUrl: "https://link.testacademy.test/invoice/inv1" }),
  inv("inv2", "ct2", "INV-0013", 3, "paid", 0, { amountPaid: 480, total: 480 }),
  inv("inv3", "ct3", "INV-0014", 2, "draft", 300),
  inv("inv4", "ct4", "INV-0015", 7, "sent", 120)
];
const NAMES = ["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ivy"];
const CONTACTS = {};
NAMES.forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000002" + String(i).padStart(2, "0"), tags: [] }; });
const tg = [], sent = [];
let DOWN = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/invoices/" || url.pathname === "/invoices") { if (DOWN) return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json({ invoices: INVOICES, total: INVOICES.length }); }
    const im = url.pathname.match(/^\/invoices\/(inv\d+)$/); if (im && m === "GET") { if (DOWN) return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json(INVOICES.find((x) => x._id === im[1]) || {}); }
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?ir12a")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const inbox = () => (DB.team_settings.find((x) => x.key === "inbox") || {}).value || {};

let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const cards = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.source === "invoice_reminders");
const card = (id, day) => cards().find((a) => a.params.invoice_id === id && (day == null || a.params.reminder_day === day));
const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
// inv4 was already reminded at 7 days (a reminder the owner approved earlier)
DB.team_actions.push({ id: "old4", status: "done", type: "ghl_followup", title: "Invoice reminder: Dev Lane", params: { kind: "invoice", source: "invoice_reminders", invoice_id: "inv4", due_day: dueAgo(7), reminder_day: 7, step: 2, contact_id: "ct4", amount_due: 120 } });

// 1. Off until the owner switches it on
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(r.s === 200 && r.j && /switched off/.test(String(r.j.skipped || "")) && cards().length === 1, "invoice reminders are off until the owner switches them on (" + r.s + " " + JSON.stringify(r.j) + ")");
assert(inbox().invoices !== "on", "nothing in Settings turns them on by default");
r = await call(acad, env, "/settings", { inbox: { invoices: "on", invoice_days: "0, 99" } });
assert(r.s >= 400 && inbox().invoices !== "on", "reminder days outside 1 to 60 are refused (" + r.s + " " + JSON.stringify(r.j).slice(0, 140) + ")");
r = await call(acad, env, "/settings", { inbox: { invoices: "on" } });
assert(r.s === 200 && inbox().invoices === "on" && JSON.stringify(inbox().invoice_days) === "[1,7,14]" && inbox().sms_live === true, "the owner switches invoice reminders on, the days default to 1, 7 and 14, and the other message settings are kept (" + JSON.stringify(inbox()) + ")");
r = await call(acad, env, "/invoice-reminders");
const listed = ((r.j && r.j.overdue) || []).map((x) => x.id + ":" + x.reminder_day).join(",");
assert(r.j && r.j.ok && listed === "inv4:7,inv1:1", "the overdue list holds only the open invoices that owe something, longest overdue first, with the reminder each has reached (" + listed + ")");

// 2. The job: exactly one card from the four on the build list
const tgBefore = tg.length;
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(r.s === 200 && r.j && r.j.ok && r.j.queued === 1 && cards().filter((a) => a.status === "pending").length === 1, "the job makes exactly one reminder card (" + r.s + " " + JSON.stringify(r.j).slice(0, 240) + ")");
const ava = card("inv1", 1);
assert(!!ava, "the invoice 1 day overdue gets its day-1 reminder");
assert(!card("inv2") && !card("inv3"), "a paid invoice and a draft invoice get no reminder");
assert(!cards().some((a) => a.status === "pending" && a.params.invoice_id === "inv4"), "an invoice already reminded at 7 days gets no second day-7 reminder");
assert(ava && ava.status === "pending" && ava.params.channel === "sms" && ava.params.send_type === "SMS" && ava.params.contact_id === "ct1" && ava.params.amount_due === 250 && ava.params.invoice_number === "INV-0012", "Ava's card is a text about INV-0012 waiting for the owner's approval");
const msg = (ava && ava.params.message) || "";
assert(/^Hi Ava,/.test(msg) && /Tess from Test Academy/.test(msg) && /invoice INV-0012/.test(msg) && /\$250\.00/.test(msg) && /overdue/.test(msg), "the reminder is friendly, in the owner's name, with the invoice number and the amount owing (" + msg + ")");
assert(msg.includes("https://link.testacademy.test/invoice/inv1"), "the reminder carries the invoice's own pay link");
assert(words(msg) < 50, "the reminder is under 50 words (" + words(msg) + ")");
assert(ava && /Ava Lane/.test(ava.title) && /\$250\.00/.test(ava.title) && /1 day overdue/.test(ava.title) && /reminder 1 of 3/.test(ava.reason) && /Nothing is sent until you approve it/.test(ava.reason), "the card says who, how much, how overdue, which reminder it is, and that nothing goes without approval (" + (ava && ava.reason) + ")");
assert(!cards().some((a) => /Studio|\bTy\b|Brazel/.test(String(a.params.message) + " " + (a.reason || "") + " " + a.title)), "no Studio words on the cards");
const bh = +new Date().toLocaleString("en-AU", { hour: "numeric", hour12: false, timeZone: "Australia/Brisbane" });
if (bh >= 21 || bh < 7) assert(tg.length === tgBefore, "Telegram's quiet hours (9pm to 7am) hold the ask; the card waits in Approvals");
else assert(tg.length > tgBefore && tg.some((t) => String(t.chat_id) === "7" && /Invoice reminder: Ava Lane/.test(String(t.text || ""))), "the owner is asked on their own Telegram");
assert(!sent.length, "nothing is sent before the owner approves");

// 3. No second card while one waits, even with the memory wiped
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(r.j && r.j.ok && r.j.queued === 0 && cards().length === 2, "running it again (next hour) makes no second card (" + JSON.stringify(r.j).slice(0, 160) + ")");
const st = DB.team_settings.find((x) => x.key === "invoice_reminders"); if (st) st.value = {};
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(cards().length === 2, "with its memory wiped, the cards themselves stop a second reminder for the same day (" + cards().length + ")");

// 4. More invoices: only the latest reminder, opted out, not due yet, void, too old, email only
INVOICES.push(
  inv("inv5", "ct5", "INV-0016", 20, "sent", 600), // past 1, 7 and 14: only the day-14 reminder
  inv("inv6", "ct6", "INV-0017", 3, "sent", 90), // asked not to be contacted
  inv("inv7", "ct7", "INV-0018", 0, "sent", 70), // due today, not overdue yet
  inv("inv8", "ct8", "INV-0019", 5, "void", 50), // void
  inv("inv9", "ct9", "INV-0020", 120, "sent", 40), // left to the owner
  inv("inv10", "ct10", "INV-0021", 2, "partially_paid", 75.5)); // part paid, still owing; email only
CONTACTS.ct6.dnd = true;
CONTACTS.ct10 = { id: "ct10", firstName: "Jo", lastName: "Lane", email: "jo@example.com", tags: [] };
r = await call(acad, env, "/invoice-reminders/scan", {});
const now2 = cards().filter((a) => a.status === "pending").map((a) => a.params.invoice_id + ":" + a.params.reminder_day).sort().join(",");
assert(r.j && r.j.ok && r.j.queued === 2 && now2 === "inv10:1,inv1:1,inv5:14", "a 20-days-overdue invoice gets only its day-14 reminder and a part-paid one its first (" + now2 + " " + JSON.stringify(r.j).slice(0, 200) + ")");
assert(!card("inv6") && !card("inv7") && !card("inv8") && !card("inv9"), "no reminder for someone who opted out, an invoice not yet overdue, a void one, or one more than 90 days overdue");
const eli = card("inv5", 14), jo = card("inv10", 1);
assert(eli && /reminder 3 of 3/.test(eli.reason) && /\$600\.00 still owing/.test(eli.params.message) && /You can pay from the invoice we emailed you/.test(eli.params.message) && words(eli.params.message) < 50, "the last reminder asks kindly, and with no pay link from GoHighLevel it points to the invoice email (" + (eli && eli.params.message) + ")");
assert(jo && jo.params.channel === "email" && jo.params.send_type === "Email" && /^Invoice INV-0021: \$75\.50 owing$/.test(jo.params.subject) && /\$75\.50/.test(jo.params.message), "someone with only an email gets an email with a plain subject and the amount still owing (" + JSON.stringify(jo && { c: jo.params.channel, s: jo.params.subject }) + ")");

// 5. Never on autopilot, never in Approve all; hourly from 9am to 5pm; Settings has the switch and the days
const code = readFileSync(WC, "utf8");
const grab = (re) => { const m = code.match(re); return m ? m[0] : ""; };
const apSrc = [/var AP_TYPES = [^\n]*/, /var AP_COLD = [^\n]*/, /var AP_NEVER_BULK = [^\n]*/, /function apNeverBulk\(a\) \{[^\n]*/, /function apEligible\(a\) \{[^\n]*/].map(grab).join("\n");
const ap = new Function(apSrc + "\nreturn { apNeverBulk, apEligible };")();
assert(ava && ap.apNeverBulk(ava) && !ap.apEligible(ava), "an invoice reminder is never approved in bulk and never sent on autopilot");
assert(/\["Invoice reminders", inst\.custom && typeof invoiceScan === "function"/.test(code) && /now\.hour < 9 \|\| now\.hour >= 17/.test(code), "it runs by itself every hour from 9am to 5pm on the client's clock");
assert(/data-v466-invoices/.test(code) && /id="ib_invoices"/.test(code) && /id="ib_invdays"/.test(code), "Settings › Message replies has the Invoice reminders switch and the reminder days");
assert(/\/\^\\\/invoice-reminders\(\\\/\|\$\)\/\.test\(team\)\) return false/.test(code), "the overdue invoice list is the owner's alone");
r = await call(acad, env, "/settings", { inbox: { invoice_days: "3, 10" } });
assert(r.s === 200 && JSON.stringify(inbox().invoice_days) === "[3,10]" && inbox().invoices === "on", "the owner can pick their own reminder days (" + JSON.stringify(inbox().invoice_days) + ")");
await call(acad, env, "/settings", { inbox: { invoice_days: "1, 7, 14" } });

// 6. Approving sends exactly that text; nothing goes if it's been paid, changed, or GoHighLevel can't be asked
r = await call(acad, env, "/actions/" + ava.id + "/approve", {});
assert(r.s === 200 && sent.length === 1 && sent[0].contactId === "ct1" && sent[0].type === "SMS" && sent[0].message === ava.params.message, "approving Ava's card sends exactly that text to Ava (" + r.s + " " + JSON.stringify(r.j).slice(0, 140) + ")");
let before = sent.length;
const i10 = INVOICES.find((x) => x._id === "inv10"); i10.status = "paid"; i10.amountDue = 0;
r = await call(acad, env, "/actions/" + jo.id + "/approve", {});
assert(sent.length === before && /already been paid/.test(JSON.stringify(r.j || {})), "an invoice paid since gets nothing, and the owner is told why (" + JSON.stringify(r.j).slice(0, 140) + ")");
const i5 = INVOICES.find((x) => x._id === "inv5"); i5.amountDue = 300;
r = await call(acad, env, "/actions/" + eli.id + "/approve", {});
assert(sent.length === before && /amount owing on that invoice has changed/.test(JSON.stringify(r.j || {})), "an invoice whose amount owing changed since gets nothing (" + JSON.stringify(r.j).slice(0, 160) + ")");
i5.amountDue = 600; DOWN = true;
const eli2 = cards().find((a) => a.params.invoice_id === "inv5");
if (eli2) eli2.status = "pending";
r = await call(acad, env, "/actions/" + eli.id + "/approve", {});
assert(sent.length === before && /Couldn't check the invoice/.test(JSON.stringify(r.j || {})), "if GoHighLevel can't be asked, nothing is sent (" + JSON.stringify(r.j).slice(0, 140) + ")");

// 7. If the invoices can't be read, no cards are made
DB.team_actions = DB.team_actions.filter((a) => !(a.params && a.params.source === "invoice_reminders"));
DB.team_settings = DB.team_settings.filter((x) => x.key !== "invoice_reminders");
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(r.j && r.j.error && !cards().length, "if the invoices can't be read, no reminder cards are made (" + JSON.stringify(r.j).slice(0, 160) + ")");
DOWN = false;

// 8. A reminder the owner turns down stops more for that invoice
r = await call(acad, env, "/invoice-reminders/scan", {});
const fresh = card("inv1", 1);
r = await call(acad, env, "/actions/" + (fresh && fresh.id) + "/reject", { note: "I'll ring them" });
const realNow = Date.now; Date.now = () => realNow() + 7 * D;
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(fresh && card("inv1", 1).status === "rejected" && !card("inv1", 7), "a week on, an invoice whose reminder the owner turned down gets no day-7 reminder (" + JSON.stringify(r.j).slice(0, 160) + ")");
Date.now = realNow;

// 9. Off, Core and Studio's own Command don't run it
DB.team_actions = DB.team_actions.filter((a) => !(a.params && a.params.source === "invoice_reminders"));
DB.team_settings = DB.team_settings.filter((x) => x.key !== "invoice_reminders");
r = await call(acad, env, "/settings", { inbox: { invoices: "off" } });
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(r.j && /switched off/.test(String(r.j.skipped || "")) && !cards().length, "switched off, no reminder cards (" + JSON.stringify(r.j) + ")");
await call(acad, env, "/settings", { inbox: { invoices: "on" } });
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call(acad, env, "/invoice-reminders/scan", {});
assert(r.j && /Growth/.test(String(r.j.skipped || "")) && !cards().length, "a Core client gets no reminder cards (" + JSON.stringify(r.j) + ")");
const studio = (await import(W + "?ir12a-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-acad.test" };
DB.team_settings = DB.team_settings.filter((x) => !/^instance|plan/.test(x.key));
r = await call(studio, envS, "/invoice-reminders/scan", {});
assert(!cards().length && (r.s === 404 || (r.j && /Studio's own Command/.test(String(r.j.skipped || "")))), "Studio's own Command makes no invoice reminder cards (" + r.s + " " + JSON.stringify(r.j) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
