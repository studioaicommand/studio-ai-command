// v467 (PREMIUM 12b) "Paid after a reminder" in Value, the report on the 1st and its email. Test Academy (a real
// client build, worker-client.mjs, Growth plan, Sydney time).
// - GET /value counts the month's invoices that had a reminder go (approved invoice reminder cards: Ava, Ben (two
//   reminders, counted once), Cleo, Eli and Jo in December; Hal's waiting card, Ivy's turned-down one and a quote
//   follow-up don't count) and how many GoHighLevel shows paid that month after a reminder went (Ava, Ben, plus Dev,
//   reminded in November and paid in December), with the amount that was owing ($670). Cleo is only part paid, Eli
//   paid before the reminder went, Jo's was voided. November: Dev and Gus reminded, Gus paid ($90).
// - The report on the 1st (Telegram, the saved report, Tess's email) says "Paid after a reminder: 5 invoices sent a
//   reminder, 3 paid after a reminder ($670.00)". When the reminder cards can't be read the report waits; when
//   GoHighLevel can't be asked the paid number is left out instead of saying 0. Core has none. The Value screen
//   shows it. Not added to the dollar total.
// Reading Value changes nothing in GoHighLevel, drafts nothing, sends nothing and asks no AI. No Studio words.
// Everything mocked in memory. Fails on v466: Value has no paid-after-a-reminder count and the report has no line.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve", invoices: "on" } }], team_actions: [], team_usage: [], studio_command_records: [] };
let seq = 0, FAIL_CARDS = false, FAIL_INV = false;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
// what GoHighLevel shows for each invoice now (read when the month is counted)
const inv = (id, status, updated, extra = {}) => ({ _id: id, invoiceNumber: "INV-" + id.slice(3), status, total: 300, amountDue: status === "paid" ? 0 : 300, currency: "AUD", dueDate: "2026-11-25", contactDetails: { id: "ct-" + id, name: "X" }, updatedAt: updated, ...extra });
const INV = {
  inv1: inv("inv1", "paid", "2026-12-10T01:00:00Z"),
  inv2: inv("inv2", "paid", "2026-12-16T01:00:00Z", { paidAt: "2026-12-12T01:00:00Z" }),
  inv3: inv("inv3", "partially_paid", "2026-12-11T01:00:00Z"),
  inv4: inv("inv4", "paid", "2027-01-02T01:00:00Z", { paidAt: "2026-12-04T01:00:00Z" }),
  inv5: inv("inv5", "paid", "2026-12-01T01:00:00Z"),
  inv6: inv("inv6", "paid", "2026-12-12T01:00:00Z"),
  inv7: inv("inv7", "paid", "2026-12-13T01:00:00Z"),
  inv8: inv("inv8", "paid", "2026-11-15T01:00:00Z"),
  inv9: inv("inv9", "void", "2026-12-08T01:00:00Z")
};
const tg = [], sent = [], invReads = [], ais = [], ghlWrites = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_CARDS && path === "team_actions" && /params->>source=eq\.invoice_reminders/.test(qq) && /created_at=gte/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    const url = new URL(u);
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const im = url.pathname.match(/^\/invoices\/(inv\d+)$/); if (im && m === "GET") { invReads.push(im[1]); if (FAIL_INV) return new Response("down", { status: 503 }); return Response.json(im[1] === "inv2" ? { invoice: INV[im[1]] } : INV[im[1]] || {}); }
    if (/^\/invoices/.test(url.pathname) && m !== "GET") { ghlWrites.push(u); return Response.json({}); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    const cm = url.pathname.match(/^\/contacts\/([\w-]+)$/); if (cm && m === "GET") return Response.json({ contact: { id: cm[1], firstName: "X", tags: [] } });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], events: [], pipelines: [], opportunities: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { ais.push(1); return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?invoices12b")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Bathroom and shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. GET /value: the month's invoices reminded, and how many were paid after a reminder went
const ir = (id, iid, name, status, at, amount, step = 1) => ({ id, type: "ghl_followup", status, created_at: at, ...(status === "done" || status === "rejected" ? { decided_at: at } : {}), title: "Invoice reminder: " + name, params: { kind: "invoice", source: "invoice_reminders", invoice_id: iid, invoice_number: "INV-" + iid.slice(3), amount_due: amount, currency: "AUD", due_day: "2026-11-25", step, reminder_day: step === 1 ? 1 : 7, contact_id: "ct-" + iid, contact_name: name, drafted_at: at, channel: "sms", send_type: "SMS", message: "Hi " + name + ", just a friendly reminder that your invoice is now overdue." } });
DB.team_actions.push(
  ir("ava", "inv1", "Ava", "done", "2026-12-03T23:00:00Z", 220),
  ir("ben1", "inv2", "Ben", "done", "2026-12-02T23:00:00Z", 300, 1),
  ir("ben2", "inv2", "Ben", "done", "2026-12-09T23:00:00Z", 300, 2),
  ir("cleo", "inv3", "Cleo", "done", "2026-12-05T23:00:00Z", 300),
  ir("dev", "inv4", "Dev", "done", "2026-11-20T23:00:00Z", 150),
  ir("eli", "inv5", "Eli", "done", "2026-12-06T23:00:00Z", 300),
  ir("hal", "inv6", "Hal", "pending", "2026-12-09T23:00:00Z", 300),
  ir("ivy", "inv7", "Ivy", "rejected", "2026-12-09T23:01:00Z", 300),
  ir("gus", "inv8", "Gus", "done", "2026-11-01T23:00:00Z", 90),
  ir("jo", "inv9", "Jo", "done", "2026-12-07T23:00:00Z", 300),
  { id: "quote-other", type: "ghl_followup", status: "done", created_at: "2026-12-08T01:00:00Z", decided_at: "2026-12-08T01:00:00Z", params: { kind: "quote", source: "quote_followups", contact_id: "ctO", contact_name: "Ola", opportunity_id: "oZ", invoice_id: "inv6", channel: "sms", send_type: "SMS", message: "Hi Ola!" } }
);
const cards0 = DB.team_actions.length, sent0 = sent.length, ais0 = ais.length;
r = await call("/value");
const v = r.j && r.j.invoices_paid;
assert(r.s === 200 && v && v.reminded === 5, "GET /value counts December's 5 invoices sent a reminder: Ava, Ben (two reminders, once), Cleo, Eli and Jo (Hal's waiting and Ivy's turned-down cards and a quote follow-up don't count) (" + JSON.stringify(v) + ")");
assert(v && v.paid === 3, "...and 3 paid after a reminder: Ava, Ben and Dev (reminded in November, paid in December); Cleo's is only part paid, Eli paid before the reminder went, Jo's was voided, Hal and Ivy paid with no reminder sent (" + (v && v.paid) + ")");
assert(v && v.amount === 670 && v.currency === "AUD", "...for $670, what was owing when the last reminder before each payment went (" + (v && v.amount) + " " + (v && v.currency) + ")");
assert(invReads.includes("inv1") && invReads.includes("inv4") && !invReads.includes("inv6") && !invReads.includes("inv7"), "GoHighLevel is asked about each reminded invoice, not the ones whose reminder never went");
assert(DB.team_actions.length === cards0 && sent.length === sent0 && ais.length === ais0 && !ghlWrites.length, "Reading Value changes nothing in GoHighLevel, drafts nothing, sends nothing and asks the AI nothing");
assert(r.j.total_value === r.j.booking_value + r.j.time_value && r.j.total_value < 670, "Paid invoices aren't added to the dollar total (money the client was already owed); the total is still bookings plus staff time (" + r.j.total_value + ")");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.invoices_paid && r.j.invoices_paid.reminded === 2 && r.j.invoices_paid.paid === 1 && r.j.invoices_paid.amount === 90, "November: Dev and Gus reminded, Gus paid in November for $90 (Dev's payment counts in December) (" + JSON.stringify(r.j && r.j.invoices_paid) + ")");
FAIL_INV = true;
r = await call("/value");
assert(r.j && r.j.invoices_paid && r.j.invoices_paid.reminded === 5 && r.j.invoices_paid.paid === null && r.j.invoices_paid.amount === null, "When GoHighLevel can't be asked, the paid number is unknown, not 0 (" + JSON.stringify(r.j && r.j.invoices_paid) + ")");
FAIL_INV = false;

// 2. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await call("/value/report", {});
assert(r.s === 200 && r.j && r.j.ok && !r.j.empty, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 120) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
const LINE = /Paid after a reminder: 5 invoices sent a reminder, 3 paid after a reminder \(\$670\.00\)/;
assert(LINE.test(rep), "The Telegram report says Paid after a reminder: 5 invoices sent a reminder, 3 paid after a reminder ($670.00)");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && LINE.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /5 invoices sent a reminder, 3 paid after a reminder/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");
assert(!ghlWrites.length, "The report changes nothing in GoHighLevel");

// 3. The reminder cards can't be read: the report waits rather than go without them
FAIL_CARDS = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await call("/value/report", {});
assert(!tg.slice(t1).some((t) => /What Command did for you/.test(t)), "With the invoice reminder cards unreadable, no report goes out (it tries again next hour)");
assert(!((DB.team_settings.find((x) => x.key === "value_ledger") || {}).value || {}).sent, "...and December isn't marked as sent");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.invoices_paid_error === true && r.j.invoices_paid == null && r.j.partial !== true, "Value still opens and says the invoice reminders couldn't be read");
FAIL_CARDS = false;
r = await call("/value/report", {});
assert(tg.slice(t1).some((t) => /What Command did for you in December 2026/.test(t) && LINE.test(t)), "Once they can be read the report goes, with the line");

// 4. Core: no paid-after-a-reminder count
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.invoices_paid == null && !r.j.invoices_paid_error, "On Core, Value has no paid-after-a-reminder count (" + JSON.stringify(r.j && r.j.invoices_paid) + ")");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 5. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), env, ctx)).text();
const a = js.indexOf("// v467 value invoices start"), b = js.indexOf("// v467 value invoices end");
assert(a > 0 && b > a && js.includes("+ v467invoices(d)") && js.indexOf("+ v467invoices(d)") > js.indexOf("+ v464winback(d)"), "A client's app ships the paid-after-a-reminder section on Value, under Won back");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v467invoices;")(esc)(d);
let T = tile({ invoices_paid: { reminded: 5, paid: 3, amount: 670, currency: "AUD" } });
assert(/PAID AFTER A REMINDER/.test(T) && /3 invoices paid after a reminder, \$670\.00/.test(T) && /5 invoices sent a reminder this month\./.test(T), "Value shows 3 invoices paid after a reminder, $670.00, and 5 sent a reminder");
T = tile({ invoices_paid: { reminded: 1, paid: 0, amount: 0, currency: "AUD" } });
assert(/1 invoice sent a reminder/.test(T) && /None paid after a reminder yet/.test(T), "One invoice reads as one invoice, and none paid says so");
T = tile({ invoices_paid: { reminded: 0, paid: 1, amount: 90, currency: "AUD" } });
assert(/1 invoice paid after a reminder, \$90\.00/.test(T) && /Reminded last month, paid this month/.test(T), "An invoice reminded last month and paid this month still shows");
T = tile({ invoices_paid: { reminded: 2, paid: null, amount: null, currency: "AUD" } });
assert(/Couldn\u2019t check how many were paid/.test(T), "An unknown paid number says so instead of 0");
assert(/Couldn\u2019t read this month\u2019s invoice reminders/.test(tile({ invoices_paid: null, invoices_paid_error: true })), "Unreadable reminders say so on Value");
assert(tile({ invoices_paid: { reminded: 0, paid: 0 } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when none went (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

console.log("invoices paid 12b: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
if (bad) console.log(errs.slice(0, 5).join("\n"));
process.exit(bad ? 1 : 0);
