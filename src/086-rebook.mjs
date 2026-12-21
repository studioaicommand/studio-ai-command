// v426 (PREMIUM 5a) Rebook a client's own missed and cancelled appointments. Client Commands only (Studio's own
// no-show rebooker in 034 and its GoHighLevel no-show workflow rule are unchanged). Every hour from 8am to 7pm on the
// client's own clock, Command reads the client's own GoHighLevel calendars for the last 3 days. Each booking marked
// no-show or cancelled gets ONE approval card: a kind rebooking text (email when texts aren't switched on, or there's no
// mobile) in the owner's name, under 45 words, with two real free times from that calendar in the client's time.
// A no-show gets "we missed you, no worries"; a cancellation gets "sorry we missed you".
// - The same booking never gets a second card (remembered, and the cards themselves are checked).
// - Nobody who already has another booking since (a later or future live booking), nobody who asked not to be contacted,
//   and at most one card per person a week.
// - Nothing is ever sent by itself: never on autopilot, never in Approve all. If they have booked by the time the owner
//   approves, nothing is sent.
// - Growth plan and up (5b adds the owner's on/off switch and the count in the value report).
var RB_KEY = "rebook";
var RB_MAX_RUN = 6;
var RB_WORDS = 45;
async function rbState(env) {
  const [row] = await select(env, "team_settings", `key=eq.${RB_KEY}&select=value&limit=1`);
  const s = (row && row.value) || {};
  s.seen = Array.isArray(s.seen) ? s.seen : []; s.people = s.people && typeof s.people === "object" ? s.people : {};
  return s;
}
async function rbSave(env, s) {
  s.seen = s.seen.slice(-500);
  for (const [k, v] of Object.entries(s.people)) if (Date.now() - Date.parse(v) > 30 * 864e5) delete s.people[k];
  await upsert(env, "team_settings", [{ key: RB_KEY, value: s, updated_at: new Date().toISOString() }], "key");
}
const rbMissedStatus = (e) => { const st = String((e && (e.appointmentStatus || e.status)) || "").toLowerCase(); return /noshow|no_show|no-show/.test(st) ? "noshow" : /cancel/.test(st) ? "cancelled" : null; };
const rbStart = (e) => Date.parse((e && (e.startTime || e.start)) || 0) || 0;
// "Thu 24 Dec at 10am" on the client's clock
function rbWhen(iso, tz, withTime = true) {
  try {
    const d = new Date(iso);
    const day = d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).replace(/,/g, "");
    if (!withTime) return day;
    const t = d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", timeZone: tz }).replace(/[\s\u202f]+/g, "").replace(/:00/, "").toLowerCase();
    return day + " at " + t;
  } catch { return String(iso || "").slice(0, 16); }
}
async function rbPlanOk(env) {
  if (typeof planRec !== "function") return true;
  const r = await planRec(env).catch(() => null);
  return !!r && PLAN_RANK[r.plan] >= PLAN_RANK.growth;
}
// Live bookings (not cancelled or no-show) by contact, between two times.
async function rbLive(env, cals, from, to) {
  const by = {};
  for (const c of cals) for (let s = from; s < to; s += 30 * 864e5) {
    const d = await listEvents(env, s, Math.min(to, s + 30 * 864e5), c.id);
    for (const e of (d && d.events) || []) {
      if (!e.contactId || rbMissedStatus(e) || /invalid/i.test(String(e.appointmentStatus || ""))) continue;
      (by[e.contactId] = by[e.contactId] || []).push({ st: rbStart(e), added: Date.parse(e.dateAdded || e.createdAt || 0) || 0 });
    }
  }
  return by;
}
// Has this person booked again since the missed appointment (a later live booking, or one made since `madeAt`)?
async function rbBookedSince(env, contactId, missedAt, madeAt = 0) {
  const cals = (await calendarsFor(env)).slice(0, 8);
  const by = await rbLive(env, cals, Math.max(0, (missedAt || Date.now()) - 864e5), Date.now() + 90 * 864e5);
  return (by[contactId] || []).some((b) => b.st > (missedAt || 0) || (madeAt && b.added > madeAt));
}
// Two free times on that calendar, at least 2 hours away, on different days where possible.
async function rbSlots(env, calId, tz) {
  const from = Date.now();
  const d = await req(env, "GET", `/calendars/${encodeURIComponent(calId)}/free-slots?${q({ startDate: from, endDate: from + 14 * 864e5, timezone: tz })}`, void 0, "2021-04-15");
  const all = [];
  for (const v of Object.values(d || {})) if (v && Array.isArray(v.slots)) for (const sl of v.slots) { const t = Date.parse(sl); if (t > Date.now() + 2 * 36e5) all.push(sl); }
  const sorted = [...new Set(all)].sort((a, b) => Date.parse(a) - Date.parse(b));
  if (!sorted.length) return [];
  const first = sorted[0], day1 = rbWhen(first, tz, false);
  const second = sorted.find((s) => rbWhen(s, tz, false) !== day1) || sorted[1];
  return second ? [first, second] : [first];
}
const rbCount = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
// The message: under RB_WORDS words, in the owner's name, two free times. Shorter when the long version runs over.
function rbMessage({ kind, first, owner, biz, svc, day, slots, tz }) {
  const hi = "Hi " + (first || "there") + ",";
  const me = owner ? "it's " + owner + " from " + biz + ". " : "it's " + biz + ". ";
  const times = slots.length >= 2 ? rbWhen(slots[0], tz) + " or " + rbWhen(slots[1], tz) : slots.length ? rbWhen(slots[0], tz) : "";
  const make = (withMe, withSvc) => {
    const what = withSvc && svc ? "your " + svc : "your appointment";
    const ask = times ? (kind === "noshow" ? "Would " + times + " suit to rebook? Just reply and I'll book you in." : "If you'd like to rebook, " + times + " " + (slots.length >= 2 ? "are" : "is") + " free. Just reply and I'll book you in.") : "Just reply and we'll find a new time that suits.";
    return hi + " " + (withMe ? me : "") + (kind === "noshow" ? "We missed you at " + what + " on " + day + ", no worries at all. " : "Sorry we missed you at " + what + " on " + day + ". ") + ask;
  };
  for (const [a, b] of [[true, true], [true, false], [false, true], [false, false]]) { const m = make(a, b); if (rbCount(m) < RB_WORDS) return m; }
  return make(false, false).split(/\s+/).slice(0, RB_WORDS - 1).join(" ");
}
async function rebookScan(env, { force = false } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!(await rbPlanOk(env))) return { skipped: "Growth plan" };
  // v427 (PREMIUM 5b) the owner's switch: Settings › Message replies › Rebook missed appointments (on unless switched off)
  if (inboxSettings(await getSettings(env).catch(() => ({}))).rebook === "off") return { skipped: "switched off in Settings" };
  const now = await localNow(env);
  if (!force && (now.hour < 8 || now.hour >= 19)) return { skipped: "outside working hours" };
  const tz = now.tz || (await localTz(env));
  const cals = (await calendarsFor(env)).slice(0, 8);
  if (!cals.length) return { skipped: "no booking calendars" };
  const s = await rbState(env);
  const T = Date.now(), DAY = 864e5;
  const missed = [];
  try {
    for (const c of cals) {
      const d = await listEvents(env, T - 3 * DAY, T, c.id);
      for (const e of (d && d.events) || []) {
        const kind = rbMissedStatus(e), st = rbStart(e);
        if (!kind || !e.id || !e.contactId || !st || st > T || st < T - 3 * DAY || s.seen.includes(e.id)) continue;
        missed.push({ e, kind, st, cal: c });
      }
    }
  } catch (err) { return { error: "couldn't read your bookings in GoHighLevel to rebook missed ones (" + String(err && err.message || err).slice(0, 120) + "); tried again next hour" }; }
  if (!missed.length) return { ok: true, found: 0, queued: 0 };
  missed.sort((a, b) => b.st - a.st);
  let live;
  try { live = await rbLive(env, cals, T - 3 * DAY, T + 90 * DAY); } catch (err) { return { error: "couldn't check who has booked again (" + String(err && err.message || err).slice(0, 120) + "); tried again next hour" }; }
  const settings = await getSettings(env).catch(() => ({}));
  const cfg = inboxSettings(settings);
  const smsOk = !!(cfg.sms_live && cfg.sms !== "off");
  const owner = String(inst.owner_first || String(inst.owner_name || "").split(" ")[0] || "").trim();
  const biz = String(inst.business_name || "us").trim();
  const slotCache = {};
  const out = { ok: true, found: missed.length, queued: 0, skipped: {} };
  const skip = (m, why) => { s.seen.push(m.e.id); out.skipped[why] = (out.skipped[why] || 0) + 1; };
  for (const m of missed) {
    if (out.queued >= RB_MAX_RUN) break;
    const cid = m.e.contactId;
    if ((live[cid] || []).some((b) => b.st > m.st)) { skip(m, "booked again"); continue; }
    if (s.people[cid] && T - Date.parse(s.people[cid]) < 7 * DAY) { skip(m, "asked this week"); continue; }
    let dupe;
    try { dupe = await select(env, "team_actions", "type=eq.ghl_followup&params->>event_id=eq." + encodeURIComponent(m.e.id) + "&select=id&limit=1"); } catch { continue; }
    if (!Array.isArray(dupe)) continue;
    if (dupe.length) { skip(m, "already drafted"); continue; }
    let ct = null; try { ct = (await getContact(env, cid))?.contact || null; } catch { continue; }
    if (!ct) { skip(m, "no contact"); continue; }
    const canSms = ct.phone && smsOk && wbCanContact(ct, "sms"), canEmail = ct.email && wbCanContact(ct, "email");
    const channel = canSms ? "sms" : canEmail ? "email" : null;
    if (!channel) { skip(m, "can't be contacted"); continue; }
    let slots = slotCache[m.cal.id];
    if (!slots) { try { slots = slotCache[m.cal.id] = await rbSlots(env, m.cal.id, tz); } catch { continue; } }
    const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ") || String(ct.contactName || "a customer");
    const first = String(ct.firstName || name.split(" ")[0] || "").slice(0, 40);
    const svc = /^(calendar|bookings?|appointments?)$/i.test(String(m.cal.name || "").trim()) ? "" : String(m.cal.name || "").trim().slice(0, 40);
    const day = rbWhen(new Date(m.st).toISOString(), tz, false);
    const message = rbMessage({ kind: m.kind, first, owner, biz, svc, day, slots, tz });
    const subject = (m.kind === "noshow" ? "We missed you, " + (first || "there") : "Sorry we missed you, " + (first || "there")).slice(0, 120);
    const whenFull = rbWhen(new Date(m.st).toISOString(), tz);
    const reason = (name + (m.kind === "noshow" ? " didn't come to " : " cancelled ") + (svc ? "their " + svc : "their appointment") + " on " + whenFull + " and has nothing else booked. " + (slots.length ? "The message offers " + (slots.length >= 2 ? "two free times" : "the next free time") + " from your calendar (" + tzPlace(tz) + " time)." : "Your calendar has no free times in the next two weeks, so it asks them to reply.") + "\n\nNothing is sent until you approve it.").slice(0, 600);
    const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Rebook " + name + " (" + (m.kind === "noshow" ? "missed " : "cancelled ") + day + ")").slice(0, 200), reason, params: { kind: "rebook", source: "rebook", event_id: m.e.id, calendar_id: m.cal.id, missed: m.kind, missed_at: new Date(m.st).toISOString(), slots, contact_id: cid, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message }, status: "pending" }]).catch(() => []);
    if (!row) continue;
    s.seen.push(m.e.id); s.people[cid] = new Date().toISOString(); out.queued++;
    const sent = await askTy(env, row, { settings }).catch(() => null);
    if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
  }
  await rbSave(env, s).catch(() => {});
  return out;
}
// Approving a rebook card: if they've booked since it was drafted, nothing is sent.
async function rebookStillWanted(env, p) {
  if (!p || p.kind !== "rebook" || !p.contact_id) return;
  let booked = false;
  try { booked = await rbBookedSince(env, p.contact_id, Date.parse(p.missed_at || 0) || 0, Date.parse(p.drafted_at || 0) || 0); } catch { return; }
  if (booked) throw new Error("They've booked again since, so nothing was sent.");
}
// v427 (PREMIUM 5b) The month's rebooking texts for the value report (Value, the report on the 1st and its email):
// how many rebooking texts went (cards made that month and approved, so sent; waiting or turned down don't count)
// and how many of those people booked again after the missed or cancelled appointment (a live booking that starts
// after it, or one made since the text was drafted; the newest RB_MONTH_CHECK people are checked). rebooked is null
// when GoHighLevel couldn't be asked, so the report never says "0 booked again" by mistake. Client Commands on Growth
// and up only. Reads only: drafts nothing, sends nothing, asks no AI. Throws when the cards can't be read.
var RB_MONTH_CHECK = 30;
async function rbBookedAgain(env, contactId, missedAt, draftedAt) {
  const ap = await req(env, "GET", "/contacts/" + encodeURIComponent(contactId) + "/appointments", null, "2021-04-15");
  if (!ap || typeof ap !== "object") return null;
  return (ap.events || ap.appointments || []).some((x) => x && !/cancel|invalid|no.?show/i.test(String(x.appointmentStatus || x.status || "")) && ((Date.parse(x.startTime || 0) || 0) > missedAt || (draftedAt && (Date.parse(x.dateAdded || x.createdAt || 0) || 0) >= draftedAt - 36e5)));
}
async function rebookMonth(env, { from, to } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  if (!(await rbPlanOk(env))) return null;
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.rebook&created_at=gte." + encodeURIComponent(new Date(f).toISOString()) + "&select=id,status,params,created_at&order=created_at.desc&limit=1000");
  if (!Array.isArray(cards)) throw new Error("rebooking cards couldn't be read");
  const t = (a) => Date.parse(a.created_at || 0) || 0;
  const done = cards.filter((a) => a && a.params && a.params.kind === "rebook" && (a.status === "done" || a.status === "sent") && t(a) >= f && t(a) < e).sort((a, b) => t(b) - t(a));
  if (!done.length) return { sent: 0, rebooked: 0 };
  if (typeof enabled === "function" && !enabled(env)) return { sent: done.length, rebooked: null };
  const people = new Map();
  for (const a of done) { const cid = String(a.params.contact_id || ""); if (cid && !people.has(cid)) people.set(cid, a); }
  const check = [...people.values()].slice(0, RB_MONTH_CHECK);
  const res = await Promise.all(check.map((a) => rbBookedAgain(env, a.params.contact_id, Date.parse(a.params.missed_at || 0) || t(a), t(a)).catch(() => null)));
  if (res.some((x) => x === null)) return { sent: done.length, rebooked: null };
  return { sent: done.length, rebooked: res.filter(Boolean).length };
}
function rebookMonthLine(rb) {
  if (!rb || !(rb.sent > 0)) return "";
  return rb.sent + " rebooking text" + (rb.sent === 1 ? "" : "s") + " sent for missed or cancelled appointments" + (rb.rebooked == null ? "" : ", " + rb.rebooked + " booked again");
}
