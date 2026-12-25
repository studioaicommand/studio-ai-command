// v466 (PREMIUM 12a) Chase the client's own overdue invoices politely. Client Commands on Growth and up (like quote
// follow-ups and rebooking texts; never Studio's own Command, whose Stripe billing chase is separate). In Settings ›
// Message replies the owner switches "Invoice reminders" on (off until they do) and picks the days overdue to remind
// at (default 1, 7 and 14). An hourly job, 9am to 5pm on the client's own clock, reads the open invoices in their
// GoHighLevel and makes ONE approval card per open invoice per reminder day: a friendly note in the owner's name,
// under IR_WORDS words, with the invoice number, the amount owing and the invoice's pay link (when GoHighLevel gives
// one), by text (or email when texts are off or there's no mobile), asked on the owner's Telegram.
// - Never for a draft, void, paid or cancelled invoice, or one with nothing owing. Never twice for the same reminder
//   day (the cards themselves are checked as well as the memory). An invoice already past several reminder days when
//   the switch goes on gets only the latest. Invoices more than IR_MAX_DAYS days overdue are left to the owner.
// - Never: an invoice with a reminder still waiting, one the owner turned a reminder down for, or anyone who asked
//   not to be contacted or can't be reached.
// - Never on autopilot, never in Approve all. On approval nothing is sent if the invoice has been paid, closed or its
//   amount owing has changed since (or GoHighLevel can't be asked) (invoiceStillOwed below).
// - If the invoices or the waiting cards can't be read, no cards are made and it tries again next hour.
var IR_KEY = "invoice_reminders";
var IR_DAYS = [1, 7, 14];
var IR_WORDS = 50, IR_MAX_RUN = 10, IR_MAX_DAYS = 90, IR_CONTACT_READS = 40;
var IR_ID = /^[A-Za-z0-9_-]{2,64}$/;
var IR_CLOSED = /^(draft|void|voided|paid|cancel+ed|refunded|payment_processing|processing|deleted)$/i;
async function irPlanOk(env) {
  if (typeof planRec !== "function") return true;
  const r = await planRec(env).catch(() => null);
  return !!r && PLAN_RANK[r.plan] >= PLAN_RANK.growth;
}
// "1, 7, 14" or [1, 7, 14] -> [1, 7, 14] (whole days 1 to 60, at most 5, no repeats, in order); null when not valid
function irParseDays(v) {
  const parts = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[\s,;]+/).filter(Boolean);
  if (!parts.length || parts.length > 5) return null;
  const out = [];
  for (const x of parts) { const n = Number(x); if (!Number.isInteger(n) || n < 1 || n > 60) return null; if (!out.includes(n)) out.push(n); }
  return out.sort((a, b) => a - b);
}
const irDays = (cfg) => irParseDays(cfg && cfg.invoice_days) || IR_DAYS.slice();
async function irState(env) {
  const [row] = await select(env, "team_settings", `key=eq.${IR_KEY}&select=value&limit=1`);
  const s = (row && row.value) || {};
  s.inv = s.inv && typeof s.inv === "object" ? s.inv : {};
  return s;
}
async function irSave(env, s) {
  const cut = Date.now() - 200 * 864e5;
  for (const [k, v] of Object.entries(s.inv)) if (!v || (Date.parse(v.at || 0) || 0) < cut) delete s.inv[k];
  await upsert(env, "team_settings", [{ key: IR_KEY, value: s, updated_at: new Date().toISOString() }], "key");
}
// The reminder step an invoice `days` overdue has reached in `days` list: 1..n (0 = not yet)
const irStepFor = (days, list) => list.reduce((n, d, i) => (days >= d ? i + 1 : n), 0);
const irCount = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
function irMoney(n, cur) {
  const c = /^[A-Z]{3}$/.test(String(cur || "")) ? String(cur) : "AUD";
  try { return new Intl.NumberFormat("en-AU", { style: "currency", currency: c, currencyDisplay: c === "AUD" ? "narrowSymbol" : "symbol" }).format(+n || 0); } catch { return "$" + (+n || 0).toFixed(2); }
}
// The invoice's own number, only when it reads like one (letters, digits, dashes), so nothing odd lands in the message
function irNumber(x) { const t = String(x == null ? "" : x).trim(); return /^[A-Za-z0-9][A-Za-z0-9 #\/._-]{0,29}$/.test(t) ? t : ""; }
// The pay link GoHighLevel gives on the invoice, when it gives one (https only)
function irPayLink(i) {
  for (const k of ["invoiceUrl", "invoiceLink", "paymentLink", "payLink", "url", "liveUrl", "publicUrl"]) { const v = String((i && i[k]) || "").trim(); if (/^https:\/\/[^\s<>"']{8,300}$/.test(v)) return v; }
  return "";
}
// Calendar days between two YYYY-MM-DD dates (b - a)
function irDayGap(a, b) {
  const pa = String(a || "").slice(0, 10).split("-").map(Number), pb = String(b || "").slice(0, 10).split("-").map(Number);
  if (pa.length !== 3 || pb.length !== 3 || pa.some((x) => !Number.isFinite(x)) || pb.some((x) => !Number.isFinite(x))) return null;
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 864e5);
}
// An invoice's due date on the client's own calendar (YYYY-MM-DD), or "" when it has none
function irDueDay(due, tz) {
  const s = String(due || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s); if (!t) return "";
  return tz && typeof zoneNow === "function" ? zoneNow(tz, new Date(t)).date : new Date(t).toISOString().slice(0, 10);
}
function irMap(i) {
  const cd = (i && i.contactDetails) || {};
  return { id: String((i && (i._id || i.id)) || ""), number: irNumber(i && i.invoiceNumber), name: String((i && i.name) || "").slice(0, 120), contact_id: String(cd.id || (i && i.contactId) || ""), contact_name: String(cd.name || "").slice(0, 80), total: +(i && i.total) || 0, due: +(i && i.amountDue) || 0, status: String((i && i.status) || ""), due_date: String((i && i.dueDate) || ""), currency: String((i && i.currency) || "AUD"), link: irPayLink(i), updated: String((i && i.updatedAt) || "") };
}
async function irConfig(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!(await irPlanOk(env))) return { skipped: "Growth plan" };
  const settings = await getSettings(env).catch(() => ({}));
  const cfg = inboxSettings(settings);
  if (cfg.invoices !== "on") return { skipped: "switched off in Settings" };
  return { inst, settings, cfg };
}
// The open invoices that are overdue, with the reminder step each has reached (reads only). { error } when
// GoHighLevel can't be read.
async function irList(env) {
  const c = await irConfig(env);
  if (!c.cfg) return c;
  const days = irDays(c.cfg);
  const now = await localNow(env);
  const tz = now.tz || (await localTz(env).catch(() => "Australia/Brisbane"));
  const all = [];
  for (let page = 0; page < 5; page++) {
    let d;
    try { d = await req(env, "GET", "/invoices/?" + q({ altId: env.GHL_LOCATION_ID, altType: "location", limit: 100, offset: page * 100 }), null, "2021-07-28"); } catch (err) { return { error: /401|403|scope|authori/i.test(String(err && err.message || err)) ? "couldn't read your GoHighLevel invoices (add the invoice permissions to your GHL key)" : "couldn't read your GoHighLevel invoices (" + String(err && err.message || err).slice(0, 100) + ")" }; }
    if (!d || !Array.isArray(d.invoices)) return { error: "couldn't read your GoHighLevel invoices" };
    all.push(...d.invoices);
    if (d.invoices.length < 100) break;
  }
  const overdue = [];
  for (const raw of all) {
    const i = irMap(raw);
    if (!IR_ID.test(i.id) || !IR_ID.test(i.contact_id)) continue;
    if (!i.status || IR_CLOSED.test(i.status) || !(i.due > 0)) continue;
    const dueDay = irDueDay(i.due_date, tz); if (!dueDay) continue;
    const late = irDayGap(dueDay, now.date);
    if (late == null || late < 1 || late > IR_MAX_DAYS) continue;
    const step = irStepFor(late, days); if (!step) continue;
    overdue.push({ ...i, due_day: dueDay, days_overdue: late, step, reminder_day: days[step - 1] });
  }
  overdue.sort((a, b) => b.days_overdue - a.days_overdue || a.id.localeCompare(b.id));
  return { ok: true, days, overdue };
}
// The reminder: under IR_WORDS words, in the owner's name, friendly, with the number, amount owing and pay link.
function irMessage({ step, steps, first, owner, biz, number, amount, link }) {
  const hi = "Hi " + (first || "there") + ",";
  const me = owner ? " it's " + owner + " from " + biz + "." : " it's " + biz + ".";
  const inv = number ? "invoice " + number : "your invoice";
  const pay = link ? " You can pay here: " + link : " You can pay from the invoice we emailed you.";
  const make = (withMe, withEnd) => {
    const body = step >= steps && steps > 1 ? " Just checking in on " + inv + ", " + amount + " still owing. Could you take care of it when you can?" + pay + (withEnd ? " If something isn't right, just reply and we'll sort it out." : "")
      : step > 1 ? " Just a reminder that " + inv + " (" + amount + ") is still open." + pay + (withEnd ? " If you've already paid, thank you and please ignore this." : "")
      : " Just a friendly reminder that " + inv + " for " + amount + " is now overdue." + pay + (withEnd ? " If you've already paid, thank you and please ignore this." : "");
    return hi + (withMe ? me : "") + body;
  };
  for (const [a, b] of [[true, true], [false, true], [true, false], [false, false]]) { const m = make(a, b); if (irCount(m) < IR_WORDS) return m; }
  return make(false, false);
}
async function invoiceScan(env, { force = false } = {}) {
  const c = await irConfig(env);
  if (!c.cfg) return c;
  const { inst, settings, cfg } = c;
  const now = await localNow(env);
  if (!force && (now.hour < 9 || now.hour >= 17)) return { skipped: "not time yet (9am to 5pm)" };
  let s;
  try { s = await irState(env); } catch (err) { return { error: "couldn't read which invoices were reminded before (" + String(err && err.message || err).slice(0, 100) + "); tried again next hour" }; }
  const L = await irList(env).catch((err) => ({ error: String(err && err.message || err).slice(0, 140) }));
  if (L.error) return { error: L.error + "; no reminders made, tried again next hour" };
  if (!L.ok) return L;
  let cards;
  try { cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>source=eq.invoice_reminders&select=id,status,params&order=created_at.desc&limit=1000"); } catch { cards = null; }
  if (!Array.isArray(cards)) return { error: "couldn't check the invoice reminders still waiting for you; no reminders made, tried again next hour" };
  const tz = now.tz || (await localTz(env).catch(() => "Australia/Brisbane"));
  const smsOk = !!(cfg.sms_live && cfg.sms !== "off");
  const owner = String(inst.owner_first || String(inst.owner_name || "").split(" ")[0] || "").trim();
  const biz = String(inst.business_name || "us").trim();
  const out = { ok: true, overdue: L.overdue.length, queued: 0, skipped: {} };
  const skip = (why) => { out.skipped[why] = (out.skipped[why] || 0) + 1; };
  let reads = 0;
  for (const i of L.overdue) {
    if (out.queued >= IR_MAX_RUN) break;
    const mine = cards.filter((a) => a && a.params && String(a.params.invoice_id || "") === i.id && String(a.params.due_day || "") === i.due_day);
    if (mine.some((a) => a.status === "pending")) { skip("a reminder is still waiting"); continue; }
    if (mine.some((a) => a.status === "rejected")) { skip("you turned one down"); continue; }
    const mem = s.inv[i.id];
    const done = Math.max(0, ...mine.map((a) => +a.params.reminder_day || 0), mem && mem.due_day === i.due_day ? +mem.reminder_day || 0 : 0);
    if (i.reminder_day <= done) { skip("already reminded"); continue; }
    if (reads >= IR_CONTACT_READS) break;
    reads++;
    let ct = null; try { ct = (await getContact(env, i.contact_id))?.contact || null; } catch { ct = null; }
    if (!ct) { skip("couldn't read the contact"); continue; }
    if (ct.dnd) { skip("asked not to be contacted"); continue; }
    const channel = ct.phone && smsOk && wbCanContact(ct, "sms") ? "sms" : ct.email && wbCanContact(ct, "email") ? "email" : null;
    if (!channel) { skip("can't be contacted"); continue; }
    const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ") || String(ct.contactName || ct.name || i.contact_name || "A customer");
    const first = String(ct.firstName || name.split(" ")[0] || "").slice(0, 40);
    const amount = irMoney(i.due, i.currency);
    const message = irMessage({ step: i.step, steps: L.days.length, first, owner, biz, number: i.number, amount, link: i.link });
    const subject = ("Invoice" + (i.number ? " " + i.number : "") + ": " + amount + " owing").slice(0, 120);
    const drafted = new Date().toISOString();
    const dueWhen = typeof rbWhen === "function" ? rbWhen(i.due_day + "T12:00:00Z", tz, false) : i.due_day;
    const reason = (name + "'s invoice" + (i.number ? " " + i.number : "") + " has " + amount + " owing and was due " + dueWhen + " (" + i.days_overdue + " day" + (i.days_overdue === 1 ? "" : "s") + " overdue). This is reminder " + i.step + " of " + L.days.length + " (at " + L.days.join(", ").replace(/, (\d+)$/, " and $1") + " days overdue): " + (channel === "sms" ? "a text" : "an email") + " in your name" + (i.link ? " with the invoice's pay link" : "") + ".\n\nNothing is sent until you approve it, and nothing goes if the invoice is paid or changes first.").slice(0, 700);
    const [row] = await insert(env, "team_actions", [{ department: "head_of_finance", type: "ghl_followup", title: ("Invoice reminder: " + name + " (" + amount + ", " + i.days_overdue + " day" + (i.days_overdue === 1 ? "" : "s") + " overdue)").slice(0, 200), reason, params: { kind: "invoice", source: "invoice_reminders", invoice_id: i.id, invoice_number: i.number, amount_due: i.due, currency: i.currency, due_day: i.due_day, days_overdue: i.days_overdue, step: i.step, reminder_day: i.reminder_day, drafted_at: drafted, contact_id: i.contact_id, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message, ...(i.link ? { pay_link: i.link } : {}) }, status: "pending" }]).catch(() => []);
    if (!row) continue;
    s.inv[i.id] = { due_day: i.due_day, reminder_day: i.reminder_day, at: drafted };
    out.queued++;
    const sent = await askTy(env, row, { settings }).catch(() => null);
    if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
  }
  try { await irSave(env, s); } catch (err) { return { ...out, error: "the reminders were made but couldn't be remembered (" + String(err && err.message || err).slice(0, 100) + ")" }; }
  return out;
}
// Approving an invoice reminder: only while the invoice is still open and still owes the same amount.
// v481 (R46) when GoHighLevel can't be asked the card stays waiting (it was marked failed and lost, though the owner
// was told to try again); paid, closed, changed or deleted is still final.
async function invoiceStillOwed(env, p) {
  if (!p || p.source !== "invoice_reminders") return;
  const sorry = "Couldn't check the invoice in GoHighLevel just now, so nothing was sent. Try again in a minute.";
  if (!IR_ID.test(String(p.invoice_id || ""))) throw new Error("There's no invoice on this card, so nothing was sent.");
  let d;
  try { d = await req(env, "GET", "/invoices/" + encodeURIComponent(p.invoice_id) + "?" + q({ altId: env.GHL_LOCATION_ID, altType: "location" }), null, "2021-07-28"); } catch (err) { throw ghlGone(err) ? new Error("That invoice isn't in GoHighLevel any more, so nothing was sent.") : checkLater(sorry); }
  const raw = d && (d.invoice || d);
  const i = raw && typeof raw === "object" ? irMap(raw) : null;
  if (!i || i.id !== String(p.invoice_id)) throw checkLater(sorry);
  if (IR_CLOSED.test(i.status) || !(i.due > 0)) throw new Error("That invoice has already been paid or closed, so nothing was sent.");
  if (Math.abs(i.due - (+p.amount_due || 0)) >= 0.01) throw new Error("The amount owing on that invoice has changed since (" + irMoney(i.due, i.currency) + " now), so nothing was sent.");
}
// v467 (PREMIUM 12b) "Paid after a reminder" in Value, the report on the 1st and its email: the month's invoices that
// had a reminder go (an approved invoice reminder card, counted once however many went) and how many GoHighLevel now
// shows paid that month after a reminder went, with the amount that was owing when the last reminder before the
// payment went (reminders from up to IR_PAID_BACK days before the month count, so an invoice reminded late last month
// and paid this month is counted this month). Each invoice is read once from GoHighLevel, the newest IR_PAID_CHECK;
// paid is null when GoHighLevel can't be asked, so the report never says "0 paid" by mistake. The payment time is
// GoHighLevel's paid date when it gives one, else the invoice's last update. Client Commands on Growth and up only.
// Reads only: changes nothing in GoHighLevel, sends nothing, asks no AI. Not added to the dollar total (it is money
// the client was already owed, not work Command did). Throws when the reminder cards can't be read (the report then
// waits and tries again next hour).
var IR_PAID_BACK = 60, IR_PAID_CHECK = 40;
function irPaidAt(raw) {
  for (const k of ["paidAt", "paymentDate", "paidDate", "lastPaymentDate", "updatedAt"]) { const t = Date.parse((raw && raw[k]) || ""); if (t) return t; }
  return 0;
}
async function invoicePaidMonth(env, { from, to } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  if (!(await irPlanOk(env))) return null;
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const back = new Date(Math.max(0, f - IR_PAID_BACK * 864e5)).toISOString();
  const cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>source=eq.invoice_reminders&created_at=gte." + encodeURIComponent(back) + "&select=id,status,params,created_at,decided_at&order=created_at.desc&limit=1000");
  if (!Array.isArray(cards)) throw new Error("invoice reminder cards couldn't be read");
  const at = (a) => Date.parse(a.decided_at || a.created_at || 0) || 0;
  const went = cards.filter((a) => a && a.params && a.params.source === "invoice_reminders" && (a.status === "done" || a.status === "sent") && IR_ID.test(String(a.params.invoice_id || "")) && at(a) < e);
  const sends = new Map(), reminded = new Set();
  for (const a of went) {
    const id = String(a.params.invoice_id), t = at(a);
    if (!sends.has(id)) sends.set(id, []);
    sends.get(id).push({ t, due: +a.params.amount_due || 0, currency: /^[A-Z]{3}$/.test(String(a.params.currency || "")) ? String(a.params.currency) : "AUD" });
    if (t >= f) reminded.add(id);
  }
  if (!sends.size) return { reminded: 0, paid: 0, amount: 0, currency: "AUD" };
  if (typeof enabled === "function" && !enabled(env)) return { reminded: reminded.size, paid: null, amount: null, currency: "AUD" };
  const newest = (id) => Math.max(...sends.get(id).map((x) => x.t));
  const check = [...sends.keys()].sort((a, b) => newest(b) - newest(a)).slice(0, IR_PAID_CHECK);
  const res = await Promise.all(check.map(async (id) => {
    let d;
    try { d = await req(env, "GET", "/invoices/" + encodeURIComponent(id) + "?" + q({ altId: env.GHL_LOCATION_ID, altType: "location" }), null, "2021-07-28"); } catch { return null; }
    const raw = d && (d.invoice || d);
    const i = raw && typeof raw === "object" ? irMap(raw) : null;
    if (!i || i.id !== id) return null;
    if (!/^paid$/i.test(i.status)) return false;
    const w = irPaidAt(raw);
    if (!w || w < f || w >= e) return false;
    const before = sends.get(id).filter((x) => x.t <= w + 6e4).sort((a, b) => b.t - a.t);
    if (!before.length) return false;
    return { id, amount: before[0].due, currency: before[0].currency };
  }));
  if (res.some((x) => x === null)) return { reminded: reminded.size, paid: null, amount: null, currency: "AUD" };
  const paid = res.filter(Boolean);
  const cur = paid.length && paid.every((x) => x.currency === paid[0].currency) ? paid[0].currency : paid.length ? null : "AUD";
  const amount = Math.round(paid.reduce((s, x) => s + x.amount, 0) * 100) / 100;
  return { reminded: reminded.size, paid: paid.length, amount: cur ? amount : null, currency: cur || "mixed" };
}
function invoicePaidLine(d) {
  if (!d || !(d.reminded > 0 || d.paid > 0)) return "";
  const inv = (k) => k + " invoice" + (k === 1 ? "" : "s");
  const amt = d.paid > 0 && d.amount != null ? " (" + irMoney(d.amount, d.currency) + ")" : "";
  if (!(d.reminded > 0)) return inv(d.paid) + " paid after a reminder" + amt;
  return inv(d.reminded) + " sent a reminder" + (d.paid == null ? "" : ", " + d.paid + " paid after a reminder" + amt);
}
