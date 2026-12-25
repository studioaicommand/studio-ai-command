// v431 (PREMIUM 7a) "Due for your next visit": the usual gap per offer and the due list. Client Commands on Growth and up.
// Each line in Settings › Offers and prices can carry a usual gap between visits ("6 weeks"): the owner writes one,
// or leaves it blank and Command suggests one from the offer's name (haircut 6 weeks, physio 2 weeks, class pack
// 4 weeks; a word list, so no AI cost); "none" leaves that offer out. GET /team/due is the due list: customers whose
// newest visit (a live booking in the client's own GoHighLevel calendars, matched to an offer by the calendar's name
// or the booking's title) was at least that offer's usual gap ago, with nothing booked since. It fills the space
// between "just visited" and win-back: anyone whose last visit is already in win-back's range (90+ days unless the
// owner changed it), or who was sent win-back lately, is left to win-back. Never: anyone booked ahead on any calendar,
// anyone who asked not to be contacted or can't be reached, anyone sent a rebooking text or offered a spot in the last
// 7 days, or anyone already nudged since that visit (7b remembers them). Reads only: it drafts nothing and sends
// nothing (7b makes the weekly approval batch). If a calendar, win-back's memory or last week's cards can't be read,
// no list is made rather than a wrong one.
var DUE_KEY = "due_visits";
var DUE_LIST_MAX = 50, DUE_CONTACT_READS = 80;
// [pattern, weeks]: first match wins, so the more particular words come first.
var DUE_GAP_WORDS = [
  [/\b(colou?r|balayage|foils?|highlights?|toner|regrowth)\b/i, 8],
  [/\b(hair ?cuts?|cuts?|trims?|barber|fades?|blow ?dry|blowout)\b/i, 6],
  [/\b(lash(es)?|lash lift|lash refill|infills?)\b/i, 3],
  [/\b(nails?|manicure|pedicure|gel|shellac|acrylics?|sns)\b/i, 3],
  [/\b(brows?|wax(ing)?|threading|tint)\b/i, 4],
  [/\b(facials?|peels?|skin|microneedling|dermaplan\w*|hydrafacial)\b/i, 4],
  [/\b(massages?|remedial|myotherapy|reflexology)\b/i, 4],
  [/\b(physio\w*|chiro\w*|osteo\w*|rehab|acupuncture|podiatry)\b/i, 2],
  [/\b(dental|dentist|check-?ups?|hygien\w*|scale and clean)\b/i, 26],
  [/\b(dog|pet|grooming|groom)\b/i, 6],
  [/\b(class(es)?|packs?|pilates|reformer|yoga|barre|spin|memberships?|bootcamp|hiit)\b/i, 4],
  [/\b(personal training|pt session|coaching)\b/i, 2]
];
function dueSuggestGap(name) {
  const t = String(name || "");
  for (const [re, w] of DUE_GAP_WORDS) if (re.test(t)) return w;
  return null;
}
// What the owner wrote in the "usual gap" field: weeks 1 to 52, 0 for "none", null when blank or unreadable.
function dueParseGap(v) {
  if (v === 0) return 0;
  if (typeof v === "number") return Number.isFinite(v) && v >= 1 && v <= 52 ? Math.round(v) : null;
  const t = String(v == null ? "" : v).trim().toLowerCase();
  if (!t) return null;
  if (/^(none|no|off|never|n\/a|-|0)$/.test(t)) return 0;
  const m = t.match(/^(\d{1,3})\s*(w|wk|wks|week|weeks|m|mo|mth|mths|month|months|d|day|days)?$/);
  if (!m) return null;
  const n = +m[1], u = m[2] || "w";
  const w = /^d/.test(u) ? Math.round(n / 7) : /^m/.test(u) ? Math.round(n * 52 / 12) : n;
  return w >= 1 && w <= 52 ? w : null;
}
// The gap a saved offer uses: the owner's own, or the suggested one when they left it blank.
function dueGapOf(o) {
  if (!o) return { weeks: null, from: null };
  if (Number.isFinite(o.gap_weeks) && !o.gap_auto) return { weeks: o.gap_weeks, from: o.gap_weeks ? "you" : "off" };
  const s = Number.isFinite(o.gap_weeks) && o.gap_auto ? o.gap_weeks : dueSuggestGap(o.name);
  return { weeks: s || null, from: s ? "suggested" : null };
}
var DUE_STOP = new Set(["the", "and", "with", "for", "your", "our", "session", "sessions", "appointment", "appointments", "booking", "bookings", "calendar", "minute", "minutes", "min", "mins", "hour", "hours", "new", "first", "visit", "visits", "service", "services", "from", "per"]);
const dueWords = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !DUE_STOP.has(w)).map((w) => w.replace(/(es|s)$/, ""));
// Which offer a booking was for: the offer sharing the most words with the calendar's name and the booking's title.
function dueOfferFor(offers, text) {
  const have = new Set(dueWords(text));
  let best = null, score = 0;
  for (const o of offers) { const n = dueWords(o.name).filter((w) => have.has(w)).length; if (n > score) { best = o; score = n; } }
  return best;
}
async function duePlanOk(env) {
  if (typeof planRec !== "function") return true;
  const r = await planRec(env).catch(() => null);
  return !!r && PLAN_RANK[r.plan] >= PLAN_RANK.growth;
}
async function dueState(env) {
  const [row] = await select(env, "team_settings", `key=eq.${DUE_KEY}&select=value&limit=1`);
  const s = (row && row.value) || {};
  s.people = s.people && typeof s.people === "object" ? s.people : {};
  return s;
}
const dueLive = (e) => !!e && !/cancel|noshow|no_show|no-show|invalid/i.test(String(e.appointmentStatus || e.status || ""));
async function dueList(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!(await duePlanOk(env))) return { skipped: "Growth plan" };
  const tz = (await localNow(env).catch(() => ({}))).tz || (await localTz(env));
  const raw = ((await secGet(env, "client_offers").catch(() => null)) || {}).items || [];
  const offers = raw.map((o) => ({ ...o, gap: dueGapOf(o) })).filter((o) => o.name && o.gap.weeks);
  const offerList = raw.map((o) => { const g = dueGapOf(o); return { name: String(o.name || "").slice(0, 120), gap_weeks: g.weeks, gap_from: g.from }; });
  if (!offers.length) return { ok: true, tz, offers: offerList, due: [], total: 0, note: "None of your offers has a usual gap yet." };
  const settings = await getSettings(env).catch(() => ({}));
  const wb = typeof wbCfg === "function" ? wbCfg(settings) : { on: false, days: 90, cooldown_days: 120 };
  const T = Date.now(), DAY = 864e5;
  let s, wbs, recent;
  try {
    s = await dueState(env);
    wbs = typeof wbState === "function" ? await wbState(env) : { sent: {} };
    recent = typeof spotRecent === "function" ? await spotRecent(env, (typeof spotState === "function" ? await spotState(env) : { people: {} })) : new Set();
  } catch (err) { return { error: "couldn't check who was contacted lately (" + String(err && err.message || err).slice(0, 120) + ")" }; }
  const cals = (await calendarsFor(env)).slice(0, 8);
  if (!cals.length) return { skipped: "no booking calendars" };
  // The furthest back anyone can be due: win-back takes over from its own range, and a year at most.
  const back = Math.min(365, wb.on ? wb.days : 365);
  const from = T - back * DAY, to = T + 120 * DAY;
  const last = {}, ahead = new Set();
  for (const c of cals) {
    for (let a = from; a < to; a += 30 * DAY) {
      let d;
      try { d = await listEvents(env, a, Math.min(to, a + 30 * DAY), c.id); } catch (err) { return { error: "couldn't read the bookings in " + String(c.name || "a calendar").slice(0, 60) + " (" + String(err && err.message || err).slice(0, 100) + ")" }; }
      if (!d || !Array.isArray(d.events)) return { error: "couldn't read the bookings in " + String(c.name || "a calendar").slice(0, 60) };
      for (const e of d.events) {
        if ((e.calendarId || c.id) !== c.id || !e.contactId || !dueLive(e)) continue;
        const st = Date.parse(e.startTime || e.start || 0); if (!st) continue;
        const cid = String(e.contactId);
        if (st > T) { ahead.add(cid); continue; }
        if (!last[cid] || st > last[cid].st) last[cid] = { st, text: String(c.name || "") + " " + String(e.title || "") };
      }
    }
  }
  const cand = [];
  for (const [cid, v] of Object.entries(last)) {
    if (ahead.has(cid) || recent.has(cid)) continue;
    const o = dueOfferFor(offers, v.text); if (!o) continue;
    const since = T - v.st, gapMs = o.gap.weeks * 7 * DAY;
    if (since < gapMs) continue;
    if (wb.on && since >= wb.days * DAY) continue; // win-back's range
    const w = wbs.sent && wbs.sent[cid]; if (w && T - Date.parse(w) < wb.cooldown_days * DAY) continue;
    const nudged = s.people[cid]; if (nudged && Date.parse(nudged) > v.st) continue;
    cand.push({ cid, st: v.st, offer: o, over: since - gapMs });
  }
  cand.sort((a, b) => b.over - a.over || a.cid.localeCompare(b.cid));
  const inboxCfg = inboxSettings(settings);
  const smsOk = !!(inboxCfg.sms_live && inboxCfg.sms !== "off");
  const due = [];
  let reads = 0, total = 0;
  for (const c of cand) {
    if (reads >= DUE_CONTACT_READS) break;
    reads++;
    let ct = null; try { ct = (await getContact(env, c.cid))?.contact || null; } catch { ct = null; }
    if (!ct || ct.dnd) continue;
    if ((ct.tags || []).some((t) => String(t).toLowerCase() === WB_TAG) && !(wbs.sent && wbs.sent[c.cid])) continue;
    const channel = ct.phone && smsOk && wbCanContact(ct, "sms") ? "sms" : ct.email && wbCanContact(ct, "email") ? "email" : null;
    if (!channel) continue;
    total++;
    if (due.length >= DUE_LIST_MAX) continue;
    const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ") || String(ct.contactName || ct.name || "A customer");
    const weeks = Math.floor((T - c.st) / (7 * DAY));
    due.push({ contact_id: c.cid, name: name.slice(0, 80), first: String(ct.firstName || "").slice(0, 40), last_at: new Date(c.st).toISOString(), offer: String(c.offer.name).slice(0, 120), gap_weeks: c.offer.gap.weeks, gap_from: c.offer.gap.from, last_visit: rbWhen(new Date(c.st).toISOString(), tz, false), weeks_since: weeks, channel, why: "last came " + weeks + " week" + (weeks === 1 ? "" : "s") + " ago for " + String(c.offer.name).slice(0, 60) + " (usually every " + c.offer.gap.weeks + " week" + (c.offer.gap.weeks === 1 ? "" : "s") + "), nothing booked since" });
  }
  return { ok: true, tz, week_of: rbWhen(new Date(T).toISOString(), tz, false), offers: offerList, due, total, more: cand.length > reads };
}

// v432 (PREMIUM 7b1) The weekly batch. Once a week (Monday from 10am on the client's own clock) the top of the due list
// (most overdue first, up to DUE_BATCH people) each get ONE approval card: a friendly "due for your next visit" nudge
// in the owner's name, under DUE_WORDS words, with the client's booking link when there is one (a text, or an email
// when texts are off or there's no mobile), asked on the owner's Telegram. Each person is remembered (due_visits),
// so the due list leaves them out until they visit again; a person with a nudge card still waiting never gets a
// second one. Never on autopilot, never in Approve all. On approval nothing is sent if they've booked since (or the
// calendar can't be asked). If the due list or the waiting cards can't be read, no cards are made and it tries again
// next hour. 7b2 counts "came back when due" in the value report.
var DUE_BATCH = 10, DUE_WORDS = 45;
async function dueSave(env, s) {
  const cut = Date.now() - 400 * 864e5;
  for (const [k, v] of Object.entries(s.people)) if (Date.parse(v) < cut) delete s.people[k];
  await upsert(env, "team_settings", [{ key: DUE_KEY, value: s, updated_at: new Date().toISOString() }], "key");
}
const dueCount = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
// The nudge: under DUE_WORDS words, in the owner's name. Shorter versions when the long one runs over.
function dueMessage({ first, owner, biz, offer, weeks, link }) {
  const hi = "Hi " + (first || "there") + ",";
  const me = owner ? " it's " + owner + " from " + biz + "." : " it's " + biz + ".";
  const ago = weeks >= 2 ? "about " + weeks + " weeks" : "a little while";
  const make = (withMe, withOffer, withThought) => hi + (withMe ? me : "") + " It's been " + ago + " since your last " + (withOffer && offer ? offer : "visit") + (withThought ? ", so I thought I'd check in." : ".") + " Would you like to book your next one? " + (link ? "You can pick a time here: " + link + " or just reply and I'll find one for you." : "Just reply and I'll find a time that suits.");
  for (const v of [[true, true, true], [true, true, false], [true, false, false], [false, true, false], [false, false, false]]) { const m = make(...v); if (dueCount(m) < DUE_WORDS) return m; }
  return make(false, false, false).split(/\s+/).slice(0, DUE_WORDS - 1).join(" ");
}
async function dueScan(env, { force = false } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!(await duePlanOk(env))) return { skipped: "Growth plan" };
  const now = await localNow(env);
  let s;
  try { s = await dueState(env); } catch (err) { return { error: "couldn't read who was nudged before (" + String(err && err.message || err).slice(0, 100) + "); tried again next hour" }; }
  const week = String(now.date || "").slice(0, 10);
  if (!force && (now.dow !== 1 || now.hour < 10 || s.last_scan_week === week)) return { skipped: "not time yet" };
  // v475 (SHOULD 101) the owner's switch: Settings › Message replies › Next-visit nudges (on unless switched off)
  try { if (await inboxSwitchOff(env, "due")) return { skipped: "switched off in Settings" }; } catch (err) { return { error: "couldn't read your settings (" + String(err && err.message || err).slice(0, 100) + "); no nudges made, tried again next hour" }; }
  const L = await dueList(env).catch((err) => ({ error: String(err && err.message || err).slice(0, 140) }));
  if (L.error) return { error: "couldn't make the due list (" + String(L.error).slice(0, 160) + "); no nudges made, tried again next hour" };
  if (!L.ok) return L;
  let waiting;
  try { waiting = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.due&status=eq.pending&select=id,params&limit=500"); } catch (err) { waiting = null; }
  if (!Array.isArray(waiting)) return { error: "couldn't check the nudges still waiting for you; no nudges made, tried again next hour" };
  const busy = new Set(waiting.map((a) => String((a.params || {}).contact_id || "")));
  const settings = await getSettings(env).catch(() => ({}));
  const owner = String(inst.owner_first || String(inst.owner_name || "").split(" ")[0] || "").trim();
  const biz = String(inst.business_name || "us").trim();
  const link = /^https:\/\//.test(String(inst.booking_link || "")) ? String(inst.booking_link).slice(0, 300) : "";
  const out = { ok: true, due: L.total || 0, queued: 0 };
  for (const d of L.due) {
    if (out.queued >= DUE_BATCH) break;
    if (busy.has(d.contact_id)) continue;
    const first = d.first || String(d.name || "").split(" ")[0] || "";
    const message = dueMessage({ first, owner, biz, offer: d.offer, weeks: d.weeks_since, link });
    const subject = ("Time for your next visit, " + (first || "there")).slice(0, 120);
    const drafted = new Date().toISOString();
    const reason = (d.name + " " + d.why + ". " + (d.channel === "sms" ? "A text" : "An email") + " in your name" + (link ? " with your booking link" : "") + " asks if they'd like to book their next one.\n\nNothing is sent until you approve it, and nothing goes if they book before then.").slice(0, 600);
    const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Due back: " + d.name + " (" + d.offer + ", " + d.weeks_since + " weeks)").slice(0, 200), reason, params: { kind: "due", source: "due_visits", contact_id: d.contact_id, contact_name: d.name, offer: d.offer, gap_weeks: d.gap_weeks, last_visit_at: d.last_at, drafted_at: drafted, channel: d.channel, send_type: INBOX_CHANNELS[d.channel].send, subject, message }, status: "pending" }]).catch(() => []);
    if (!row) continue;
    s.people[d.contact_id] = drafted; busy.add(d.contact_id); out.queued++;
    const sent = await askTy(env, row, { settings }).catch(() => null);
    if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
  }
  if (!force) s.last_scan_week = week;
  try { await dueSave(env, s); } catch (err) { return { ...out, error: "the nudges were made but couldn't be remembered (" + String(err && err.message || err).slice(0, 100) + ")" }; }
  return out;
}
// Approving a nudge: only if they haven't booked since their last visit (or since it was drafted).
async function dueStillWanted(env, p) {
  if (!p || p.kind !== "due" || !p.contact_id) return;
  let booked;
  try { booked = await rbBookedSince(env, p.contact_id, Date.parse(p.last_visit_at || 0) || 0, Date.parse(p.drafted_at || 0) || 0); } catch { throw checkLater("Couldn't check your calendar just now, so nothing was sent. Try again in a minute."); }
  if (booked) throw new Error("They've booked since, so nothing was sent.");
}
// v433 (PREMIUM 7b2) "Came back when due" for the value report (Value, the report on the 1st and its email): how many
// next-visit nudges went that month (cards made that month and approved, so sent; waiting or turned down don't count)
// and how many of those people came back (GoHighLevel shows a live booking that starts after the visit they were due
// from, or one made since the nudge was drafted; the newest DUE_MONTH_CHECK people are checked). came_back is null when
// GoHighLevel couldn't be asked, so the report never says "0 came back" by mistake. Client Commands on Growth and up
// only. Reads only: drafts nothing, sends nothing, asks no AI. Throws when the nudge cards can't be read.
var DUE_MONTH_CHECK = 30;
async function dueCameBack(env, contactId, lastVisitAt, draftedAt) {
  const ap = await req(env, "GET", "/contacts/" + encodeURIComponent(contactId) + "/appointments", null, "2021-04-15");
  if (!ap || typeof ap !== "object" || !Array.isArray(ap.events || ap.appointments)) return null;
  return (ap.events || ap.appointments).some((x) => dueLive(x) && ((Date.parse(x.startTime || 0) || 0) > lastVisitAt + 6e4 || (draftedAt && (Date.parse(x.dateAdded || x.createdAt || 0) || 0) >= draftedAt - 36e5)));
}
async function dueMonth(env, { from, to } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  if (!(await duePlanOk(env))) return null;
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.due&created_at=gte." + encodeURIComponent(new Date(f).toISOString()) + "&select=id,status,params,created_at&order=created_at.desc&limit=1000");
  if (!Array.isArray(cards)) throw new Error("next-visit nudge cards couldn't be read");
  const t = (a) => Date.parse(a.created_at || 0) || 0;
  const done = cards.filter((a) => a && a.params && a.params.kind === "due" && (a.status === "done" || a.status === "sent") && t(a) >= f && t(a) < e).sort((a, b) => t(b) - t(a));
  if (!done.length) return { sent: 0, came_back: 0 };
  if (typeof enabled === "function" && !enabled(env)) return { sent: done.length, came_back: null };
  const people = new Map();
  for (const a of done) { const cid = String(a.params.contact_id || ""); if (cid && !people.has(cid)) people.set(cid, a); }
  const check = [...people.values()].slice(0, DUE_MONTH_CHECK);
  const res = await Promise.all(check.map((a) => dueCameBack(env, a.params.contact_id, Date.parse(a.params.last_visit_at || 0) || 0, Date.parse(a.params.drafted_at || 0) || t(a)).catch(() => null)));
  if (res.some((x) => x === null)) return { sent: done.length, came_back: null };
  return { sent: done.length, came_back: res.filter(Boolean).length };
}
function dueMonthLine(d) {
  if (!d || !(d.sent > 0)) return "";
  return d.sent + " next-visit nudge" + (d.sent === 1 ? "" : "s") + " sent to customers who were due" + (d.came_back == null ? "" : ", " + d.came_back + " came back");
}
