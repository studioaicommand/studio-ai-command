// v428 (PREMIUM 6a) Fill a freed spot fast: who to offer it to. Client Commands on Growth and up only.
// When a booking in the client's own GoHighLevel calendars that starts in the next 72 hours is cancelled, and that time
// is free again on the calendar (GoHighLevel's own free times say so; a class with one place freed counts too),
// Command picks up to 5 customers who are likely to take it, in this order:
//   1. anyone tagged waitlist (or wait-list / wait list) in GoHighLevel,
//   2. anyone whose message the inbox answered in the last 30 days asked for an earlier or sooner time, a cancellation
//      spot or to go on a waitlist (what they wrote is kept on the reply card),
//   3. regulars of that service: two or more bookings on that calendar in the last 6 months, most bookings first.
// Never: the person who cancelled, anyone already booked at that time on that calendar, anyone who asked not to be
// contacted (opted out, do-not-disturb, bounced) or who can't be reached, or anyone offered a spot or sent a
// rebooking text in the last 7 days. 6a only picks the people: it drafts nothing and sends nothing (6b makes one
// approval card per person, nothing goes until the owner approves). GET /team/spot shows the open spots and the picks.
// If GoHighLevel's free times for a calendar, the reply cards or the last week's cards can't be read, that spot is
// left out rather than guessed.
var SPOT_KEY = "spot_fill";
var SPOT_MAX = 5, SPOT_AHEAD_H = 72, SPOT_SOON_H = 2;
var SPOT_ASK_RE = /\b(earlier|sooner|sooner time|cancellations?|wait ?list|wait-list|squeeze (me|us) in|(if|when) (a |any )?(spot|space|place|time) (comes up|opens( up)?|frees up)|(any|a) (spots?|spaces?|places?) (come|comes|open|opens|free|frees) up)\b/i;
var SPOT_NOT_ASK_RE = /\bcancellation (policy|fee|charge)s?\b/i;
var SPOT_TAGS = ["waitlist", "wait-list", "wait list"];
async function spotState(env) {
  const [row] = await select(env, "team_settings", `key=eq.${SPOT_KEY}&select=value&limit=1`);
  const s = (row && row.value) || {};
  s.people = s.people && typeof s.people === "object" ? s.people : {};
  return s;
}
const spotLive = (e) => !!e && !/cancel|noshow|no_show|no-show|invalid/i.test(String(e.appointmentStatus || e.status || ""));
const spotCancelled = (e) => /cancel/i.test(String((e && (e.appointmentStatus || e.status)) || ""));
const spotStart = (e) => Date.parse((e && (e.startTime || e.start)) || 0) || 0;
const spotAsked = (t) => { t = String(t || ""); return SPOT_ASK_RE.test(t.replace(SPOT_NOT_ASK_RE, " ")); };
async function spotPlanOk(env) {
  if (typeof planRec !== "function") return true;
  const r = await planRec(env).catch(() => null);
  return !!r && PLAN_RANK[r.plan] >= PLAN_RANK.growth;
}
// The calendar's free start times in the window, as ms. Throws when GoHighLevel can't be asked.
async function spotFree(env, calId, from, to, tz) {
  const d = await req(env, "GET", `/calendars/${encodeURIComponent(calId)}/free-slots?${q({ startDate: from, endDate: to, timezone: tz })}`, void 0, "2021-04-15");
  if (!d || typeof d !== "object") throw new Error("free times couldn't be read");
  const out = new Set();
  for (const v of Object.values(d)) if (v && Array.isArray(v.slots)) for (const sl of v.slots) { const t = Date.parse(sl); if (t) out.add(t); }
  return out;
}
// Who was offered a spot or sent a rebooking text in the last 7 days. Throws when the cards can't be read.
async function spotRecent(env, s) {
  const T = Date.now(), WEEK = 7 * 864e5, out = new Set();
  for (const [cid, at] of Object.entries(s.people || {})) if (T - Date.parse(at) < WEEK) out.add(cid);
  if (typeof rbState === "function") { const r = await rbState(env).catch(() => null); for (const [cid, at] of Object.entries((r && r.people) || {})) if (T - Date.parse(at) < WEEK) out.add(cid); }
  const cards = await select(env, "team_actions", "type=eq.ghl_followup&created_at=gte." + encodeURIComponent(new Date(T - WEEK).toISOString()) + "&select=params,status&limit=1000");
  if (!Array.isArray(cards)) throw new Error("last week's cards couldn't be read");
  for (const a of cards) { const p = (a && a.params) || {}; if ((p.kind === "spot" || p.kind === "rebook") && p.contact_id && !["rejected", "skipped", "expired", "cancelled"].includes(String(a.status || ""))) out.add(String(p.contact_id)); }
  return out;
}
// People who asked for an earlier time or a cancellation spot in the last 30 days, newest first.
async function spotAskers(env) {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const cards = await select(env, "team_actions", "type=eq.ghl_reply&created_at=gte." + encodeURIComponent(since) + "&select=params,created_at&order=created_at.desc&limit=400");
  if (!Array.isArray(cards)) throw new Error("reply cards couldn't be read");
  const out = new Map();
  for (const a of cards.sort((x, y) => (Date.parse(y.created_at || 0) || 0) - (Date.parse(x.created_at || 0) || 0))) {
    const p = (a && a.params) || {};
    if (!p.contact_id || out.has(String(p.contact_id)) || !spotAsked(p.inbound)) continue;
    out.set(String(p.contact_id), { at: a.created_at, name: String(p.contact_name || "") });
  }
  return out;
}
// The open spots: cancelled bookings starting 2 to 72 hours from now whose time is free again on that calendar.
// One spot per calendar and start time.
async function spotOpenings(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!(await spotPlanOk(env))) return { skipped: "Growth plan" };
  const tz = (await localNow(env).catch(() => ({}))).tz || (await localTz(env));
  const cals = (await calendarsFor(env)).slice(0, 8);
  if (!cals.length) return { skipped: "no booking calendars" };
  const T = Date.now(), H = 36e5, from = T + SPOT_SOON_H * H, to = T + SPOT_AHEAD_H * H;
  const s = await spotState(env).catch(() => ({ people: {} }));
  let recent, askers;
  try { recent = await spotRecent(env, s); askers = await spotAskers(env); } catch (err) { return { error: "couldn't check who was asked lately (" + String(err && err.message || err).slice(0, 120) + ")" }; }
  const out = { ok: true, tz, spots: [], left_out: 0 };
  const tagCache = {}, ctCache = {};
  const contact = async (cid) => { if (!(cid in ctCache)) { try { ctCache[cid] = (await getContact(env, cid))?.contact || null; } catch { ctCache[cid] = null; } } return ctCache[cid]; };
  const inboxCfg = inboxSettings(await getSettings(env).catch(() => ({})));
  const smsOk = !!(inboxCfg.sms_live && inboxCfg.sms !== "off");
  const reach = (ct) => !!ct && !ct.dnd && ((ct.phone && smsOk && wbCanContact(ct, "sms")) || (ct.email && wbCanContact(ct, "email")));
  for (const c of cals) {
    let d;
    try { d = await listEvents(env, from, to, c.id); } catch { out.left_out++; continue; }
    const evs = ((d && d.events) || []).filter((e) => (e.calendarId || c.id) === c.id);
    const freed = evs.filter((e) => spotCancelled(e) && e.id && spotStart(e) >= from && spotStart(e) < to);
    if (!freed.length) continue;
    let free;
    try { free = await spotFree(env, c.id, from, to, tz); } catch { out.left_out += freed.length; continue; }
    const byStart = new Map();
    for (const e of freed.sort((a, b) => spotStart(a) - spotStart(b))) { const st = spotStart(e); if (!free.has(st)) continue; if (!byStart.has(st)) byStart.set(st, []); byStart.get(st).push(e); }
    if (!byStart.size) continue;
    // regulars of this service: 2+ live bookings on this calendar in the last 6 months
    const reg = {};
    try {
      for (let a = T - 182 * 864e5; a < T; a += 30 * 864e5) {
        const h = await listEvents(env, a, Math.min(T, a + 30 * 864e5), c.id);
        for (const e of (h && h.events) || []) if (e.contactId && spotLive(e)) reg[e.contactId] = (reg[e.contactId] || 0) + 1;
      }
    } catch { out.left_out += byStart.size; continue; }
    const regulars = Object.entries(reg).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
    for (const [st, gone] of byStart) {
      const booked = new Set(evs.filter((e) => spotLive(e) && spotStart(e) === st && e.contactId).map((e) => String(e.contactId)));
      const not = new Set([...gone.map((e) => String(e.contactId || "")), ...booked]);
      const people = [], used = new Set();
      const tryAdd = async (cid, why, ct0) => {
        cid = String(cid || "");
        if (!cid || people.length >= SPOT_MAX || used.has(cid) || not.has(cid) || recent.has(cid)) return;
        used.add(cid);
        const ct = ct0 && ct0.id ? ct0 : await contact(cid);
        if (!reach(ct)) return;
        const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ") || String(ct.contactName || ct.name || "A customer");
        people.push({ contact_id: cid, name, why });
      };
      for (const tag of SPOT_TAGS) {
        if (people.length >= SPOT_MAX) break;
        if (!(tag in tagCache)) { try { tagCache[tag] = await searchByTag(env, tag, 20); } catch { tagCache[tag] = []; } }
        for (const ct of tagCache[tag] || []) { if (!(ct.tags || []).some((t) => SPOT_TAGS.includes(String(t).toLowerCase()))) continue; await tryAdd(ct.id, "on your waitlist", null); }
      }
      for (const [cid, a] of askers) await tryAdd(cid, "asked for an earlier time on " + rbWhen(a.at, tz, false));
      for (const [cid, n] of regulars) await tryAdd(cid, "comes to " + (/^(calendar|bookings?|appointments?)$/i.test(String(c.name || "").trim()) ? "appointments" : String(c.name || "this").trim().slice(0, 40)) + " often (" + n + " bookings in 6 months)");
      out.spots.push({ event_id: gone[0].id, calendar_id: c.id, calendar: String(c.name || "").slice(0, 60), start: new Date(st).toISOString(), when: rbWhen(new Date(st).toISOString(), tz), places: gone.length, people });
    }
  }
  out.spots.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return out;
}
// v429 (PREMIUM 6b1) Offer the freed spot: one approval card per picked person. Every hour from 8am to 8pm on the
// client's own clock (and POST /team/spot/scan), each open spot from spotOpenings gets ONE card per picked person: a
// short text (email when texts aren't switched on or there's no mobile) in the owner's name that names the time and
// asks them to reply if they'd like it. A spot gets its cards once (remembered, and the cards themselves are checked);
// a person is offered one spot at a time and remembered in spot_fill people (6a leaves them out for 7 days).
// Nothing is sent by itself: never on autopilot, never in Approve all; on approval nothing goes if the time is no
// longer free on that calendar, has passed, or they're booked into it. 6b2 books the first yes.
var SPOT_WORDS = 45, SPOT_MAX_RUN = 10;
async function spotSave(env, s) {
  s.spots = s.spots && typeof s.spots === "object" ? s.spots : {};
  for (const [k, v] of Object.entries(s.people)) if (Date.now() - Date.parse(v) > 30 * 864e5) delete s.people[k];
  for (const [k, v] of Object.entries(s.spots)) if (Date.now() - Date.parse(v) > 14 * 864e5) delete s.spots[k];
  await upsert(env, "team_settings", [{ key: SPOT_KEY, value: s, updated_at: new Date().toISOString() }], "key");
}
const spotCount = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
function spotMessage({ first, owner, biz, svc, when }) {
  const hi = "Hi " + (first || "there") + ",";
  const me = owner ? " it's " + owner + " from " + biz + "." : " it's " + biz + ".";
  const make = (withMe, withSvc) => hi + (withMe ? me : "") + " A spot just opened " + (withSvc && svc ? "in " + svc + " " : "") + "on " + when + ". Would you like it? Just reply yes and I'll book you in.";
  for (const [a, b] of [[true, true], [true, false], [false, true], [false, false]]) { const m = make(a, b); if (spotCount(m) < SPOT_WORDS) return m; }
  return make(false, false).split(/\s+/).slice(0, SPOT_WORDS - 1).join(" ");
}
// v475 (SHOULD 101) the owner's ticks in Settings › Autopilot › Message replies: "Fill freed spots" (inbox.spots) and
// "Next-visit nudges" (inbox.due), on unless switched off. Read straight from the saved row, so a database that can't
// answer throws (no cards this time) instead of looking like "on". Cards already waiting stay, but
// approving one sends nothing until the switch is back on (v488, stillSwitchedOn in 031);
// a customer's yes to a spot they were already offered still gets its booking card.
// v493 (SHOULD 115) every switch from one read, for the cards waiting in Approvals (switchNotes in 031)
async function inboxSwitches(env) {
  const rows = await select(env, "team_settings", "key=eq.inbox&select=value&limit=1");
  if (!Array.isArray(rows)) throw new Error("no answer");
  return inboxSettings({ inbox: (rows[0] && rows[0].value) || {} });
}
async function inboxSwitchOff(env, key) {
  const rows = await select(env, "team_settings", "key=eq.inbox&select=value&limit=1");
  if (!Array.isArray(rows)) throw new Error("no answer");
  return inboxSettings({ inbox: (rows[0] && rows[0].value) || {} })[key] === "off";
}
async function spotScan(env, { force = false } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!(await spotPlanOk(env))) return { skipped: "Growth plan" };
  const now = await localNow(env).catch(() => ({ hour: 12 }));
  if (!force && (now.hour < 8 || now.hour >= 20)) return { skipped: "outside working hours" };
  try { if (await inboxSwitchOff(env, "spots")) return { skipped: "switched off in Settings" }; } catch (err) { return { error: "couldn't read your settings (" + String(err && err.message || err).slice(0, 100) + "); no spots offered, tried again next hour" }; }
  const o = await spotOpenings(env);
  if (!o || !o.ok) return o || { error: "couldn't read the open spots" };
  const tz = o.tz;
  let s;
  try { s = await spotState(env); } catch (err) { return { error: "couldn't read who was offered a spot (" + String(err && err.message || err).slice(0, 120) + "); tried again next hour" }; }
  s.spots = s.spots && typeof s.spots === "object" ? s.spots : {};
  const settings = await getSettings(env).catch(() => ({}));
  const cfg = inboxSettings(settings);
  const smsOk = !!(cfg.sms_live && cfg.sms !== "off");
  const owner = String(inst.owner_first || String(inst.owner_name || "").split(" ")[0] || "").trim();
  const biz = String(inst.business_name || "us").trim();
  const out = { ok: true, spots: o.spots.length, queued: 0, skipped: {} };
  const skip = (why) => { out.skipped[why] = (out.skipped[why] || 0) + 1; };
  const usedNow = new Set();
  for (const sp of o.spots) {
    if (out.queued >= SPOT_MAX_RUN) break;
    if (s.spots[sp.event_id]) { skip("already offered"); continue; }
    let dupe;
    try { dupe = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.spot&params->>event_id=eq." + encodeURIComponent(sp.event_id) + "&select=id&limit=1"); } catch { continue; }
    if (!Array.isArray(dupe)) continue;
    if (dupe.length) { s.spots[sp.event_id] = new Date().toISOString(); skip("already offered"); continue; }
    if (!sp.people.length) { skip("nobody to offer it to"); continue; }
    const svc = /^(calendar|bookings?|appointments?)$/i.test(String(sp.calendar || "").trim()) ? "" : String(sp.calendar || "").trim().slice(0, 40);
    let made = 0;
    for (const pk of sp.people) {
      if (out.queued >= SPOT_MAX_RUN) break;
      if (usedNow.has(pk.contact_id)) { skip("offered another spot"); continue; }
      let ct = null; try { ct = (await getContact(env, pk.contact_id))?.contact || null; } catch { continue; }
      if (!ct) { skip("no contact"); continue; }
      const canSms = ct.phone && smsOk && wbCanContact(ct, "sms"), canEmail = ct.email && wbCanContact(ct, "email");
      const channel = canSms ? "sms" : canEmail ? "email" : null;
      if (!channel) { skip("can't be contacted"); continue; }
      const first = String(ct.firstName || String(pk.name || "").split(" ")[0] || "").slice(0, 40);
      const message = spotMessage({ first, owner, biz, svc, when: sp.when });
      const subject = ("A spot just opened, " + (first || "there")).slice(0, 120);
      const reason = ("A spot opened " + (svc ? "in " + svc + " " : "") + "on " + sp.when + " (" + tzPlace(tz) + " time) after a cancellation, and the time is free on your calendar again. " + pk.name + " " + pk.why + ". You may get up to " + sp.people.length + " of these for this spot, one per person.\n\nNothing is sent until you approve it.").slice(0, 600);
      const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Offer " + pk.name + " the spot " + sp.when).slice(0, 200), reason, params: { kind: "spot", source: "spot_fill", event_id: sp.event_id, calendar_id: sp.calendar_id, calendar_name: String(sp.calendar || "").slice(0, 60), start: sp.start, when: sp.when, why: pk.why, contact_id: pk.contact_id, contact_name: pk.name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message, drafted_at: new Date().toISOString() }, status: "pending" }]).catch(() => []);
      if (!row) continue;
      usedNow.add(pk.contact_id); s.people[pk.contact_id] = new Date().toISOString(); out.queued++; made++;
      const sent = await askTy(env, row, { settings }).catch(() => null);
      if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
    }
    if (made) s.spots[sp.event_id] = new Date().toISOString();
  }
  await spotSave(env, s).catch(() => {});
  return out;
}
// Approving a spot card: only while the time is still free on that calendar, hasn't passed, and they aren't booked
// into it. When the calendar can't be asked, nothing is sent (a spot that's gone would be a broken promise).
async function spotStillOpen(env, p) {
  if (!p || p.kind !== "spot") return;
  const st = Date.parse(p.start || 0) || 0;
  if (!st || st < Date.now() + 30 * 6e4) throw new Error("That spot's time has passed (or starts in under 30 minutes), so nothing was sent.");
  let free, evs;
  try {
    const tz = (await localNow(env).catch(() => ({}))).tz || (await localTz(env));
    free = await spotFree(env, p.calendar_id, st - 36e5, st + 36e5, tz);
    evs = ((await listEvents(env, st - 6e4, st + 6e4, p.calendar_id)) || {}).events || [];
  } catch { throw checkLater("Couldn't check the spot is still free on your calendar, so nothing was sent. Try again in a minute."); }
  if (!free.has(st)) throw new Error("That spot has been taken since, so nothing was sent.");
  if (evs.some((e) => spotLive(e) && spotStart(e) === st && String(e.contactId || "") === String(p.contact_id))) throw new Error("They're already booked into that time, so nothing was sent.");
}
// v430 (PREMIUM 6b2) A reply that says yes to a spot. When someone whose spot text went (an approved spot card, the
// spot still ahead) replies with a plain yes, the FIRST yes gets ONE booking card (ghl_appointment_book, source
// spot_fill) for that exact calendar, time and length, asked on the owner's Telegram; nothing is booked until the
// owner approves, and then only while the time is still free on the calendar (when it can't be asked, the card waits).
// A yes after someone else's yes, or after the time was taken on the calendar, gets a polite "sorry, it's gone" text
// drafted for approval instead. Once a booking is approved, everyone else offered that spot who replied (anything)
// gets the same "it's gone" draft, once each. These replies don't get the inbox's usual AI draft, so nobody is told
// "you're booked" before they are (a yes with a question still gets the usual draft beside the booking card).
// Never on autopilot or in Approve all; nothing is sent or booked without the owner.
var SPOT_YES_RE = /^\W*(yes|yess+|yep|yeah|yea|yup|ya|sure|ok|okay|please|definitely|absolutely|of course|i'?d love (it|that|to)|i'?ll take it|i'?ll have it|book me( in)?|count me in|sounds (good|great)|perfect|great|lovely|that works|works for me)\b/i;
var SPOT_NO_RE = /\b(no|nope|not|can'?t|cannot|won'?t|unable|busy|don'?t|doesn'?t|isn'?t|wasn'?t|sorry)\b/i;
var SPOT_DEAD = ["rejected", "failed", "skipped", "expired", "cancelled"];
function spotSaysYes(t) { t = String(t || "").trim(); return !!t && t.length <= 300 && SPOT_YES_RE.test(t) && !SPOT_NO_RE.test(t); }
const spotSvc = (cal) => (/^(calendar|bookings?|appointments?)$/i.test(String(cal || "").trim()) ? "" : String(cal || "").trim().slice(0, 40));
const spotNorm = (x) => String(x || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 1000);
function spotGoneMessage(first, when) {
  const m = "Hi " + (first || "there") + ", thanks for getting back to me. Sorry, that spot on " + when + " has just been taken. Hope to see you again soon.";
  return spotCount(m) < SPOT_WORDS ? m : m.split(/\s+/).slice(0, SPOT_WORDS - 1).join(" ");
}
async function spotEventCards(env, eventId) {
  const rows = await select(env, "team_actions", "params->>source=eq.spot_fill&params->>event_id=eq." + encodeURIComponent(eventId) + "&select=id,type,status,params,created_at,decided_at&limit=200");
  if (!Array.isArray(rows)) throw new Error("the spot's cards couldn't be read");
  return rows;
}
// A "sorry, it's gone" draft for one person, on the channel they used (or the one their offer went on).
async function spotGoneCard(env, { offer, contactId, name, channel, text, msgId, why, settings }) {
  const op = offer.params || {};
  const ch = channel && INBOX_CHANNELS[channel] ? channel : op.channel && INBOX_CHANNELS[op.channel] ? op.channel : "sms";
  const first = String(name || op.contact_name || "").split(" ")[0].slice(0, 40);
  const message = spotGoneMessage(first, op.when);
  const subject = ("Re: " + String(op.subject || "A spot just opened").replace(/^(re:\s*)+/i, "")).slice(0, 120);
  const reason = (why + " This is a short, polite \"sorry, it's gone\" for them.\n\nNothing is sent until you approve it.").slice(0, 600);
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Tell " + (name || op.contact_name || "them") + " the spot " + op.when + " has gone").slice(0, 200), reason, params: { kind: "spot_gone", source: "spot_fill", event_id: op.event_id, calendar_id: op.calendar_id, start: op.start, when: op.when, contact_id: String(contactId), contact_name: name || op.contact_name || "", channel: ch, send_type: INBOX_CHANNELS[ch].send, subject, message, ...(msgId ? { message_id: msgId } : {}), ...(text ? { inbound: String(text).slice(0, 1000) } : {}), offer_id: offer.id, drafted_at: new Date().toISOString() }, status: "pending" }]).catch(() => []);
  if (!row) return null;
  const sent = await askTy(env, row, { settings }).catch(() => null);
  if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
  return row;
}
// Called by the inbox for each message a person writes. Returns null when it isn't a reply to a spot (the inbox then
// carries on as usual); { handled, spot } when it made a card; { handled, keep_drafting } when the inbox should still
// draft its usual reply too (a yes that also asks something).
async function spotReply(env, { contactId, text, channel, msgId, settings }) {
  const cid = String(contactId || "");
  if (!cid || !spotSaysYes(text)) return null;
  const offers = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.spot&params->>contact_id=eq." + encodeURIComponent(cid) + "&status=eq.done&select=id,params,created_at,decided_at&limit=20").catch(() => null);
  if (!Array.isArray(offers) || !offers.length) return null;
  const T = Date.now(), at = (a) => Date.parse(a.decided_at || a.created_at || 0) || 0;
  const offer = offers.filter((a) => a && a.params && a.params.source === "spot_fill" && (Date.parse(a.params.start || 0) || 0) > T + 15 * 6e4 && T - at(a) < 4 * 864e5).sort((a, b) => at(b) - at(a))[0];
  if (!offer) return null;
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom || !(await spotPlanOk(env))) return null;
  const op = offer.params;
  let cards;
  try { cards = await spotEventCards(env, op.event_id); } catch (err) { return { error: String((err && err.message) || err).slice(0, 160) }; }
  if (msgId && cards.some((a) => a.params && a.params.message_id === msgId)) return { handled: true, skipped: "duplicate" };
  const mine = cards.filter((a) => a.params && String(a.params.contact_id) === cid && (a.type === "ghl_appointment_book" || a.params.kind === "spot_gone") && !SPOT_DEAD.includes(String(a.status || "")));
  if (mine.length) return mine.some((a) => spotNorm(a.params.inbound) === spotNorm(text)) ? { handled: true, skipped: "duplicate" } : null;
  let ct = null; try { ct = (await getContact(env, cid))?.contact || null; } catch {}
  const name = (ct && ([ct.firstName, ct.lastName].filter(Boolean).join(" ") || ct.contactName)) || op.contact_name || "They";
  if (!op.calendar_name) { try { const c = (await calendarsFor(env)).find((x) => x && x.id === op.calendar_id); if (c && c.name) op.calendar_name = String(c.name).slice(0, 60); } catch {} } // cards made by v429 don't carry the calendar's name
  const svc = spotSvc(op.calendar_name || "");
  const tz = (await localNow(env).catch(() => ({}))).tz || (await localTz(env));
  const claim = cards.filter((a) => a.type === "ghl_appointment_book" && !SPOT_DEAD.includes(String(a.status || "")) && String(a.params && a.params.contact_id) !== cid).sort((a, b) => (Date.parse(a.created_at || 0) || 0) - (Date.parse(b.created_at || 0) || 0))[0];
  const st = Date.parse(op.start);
  let taken = false;
  if (!claim) { try { taken = !(await spotFree(env, op.calendar_id, st - 36e5, st + 36e5, tz)).has(st); } catch { taken = false; } } // can't ask: the booking card checks again when approved
  if (claim || taken) {
    const cn = String((claim && claim.params && claim.params.contact_name) || "Someone else");
    const why = name + " replied yes to the spot " + (svc ? "in " + svc + " " : "") + "on " + op.when + " (" + tzPlace(tz) + " time), but " + (claim ? cn + " said yes first" + (claim.status === "pending" ? " (that booking is waiting for your OK; if you turn it down, you could book " + name + " instead)" : " and is booked in") : "the time has been taken on your calendar since") + ".";
    const row = await spotGoneCard(env, { offer, contactId: cid, name, channel, text, msgId, why, settings });
    return row ? { handled: true, spot: "gone", keep_drafting: /\?/.test(text) } : { error: "couldn't save the card" };
  }
  let mins = 0;
  try { const evs = ((await listEvents(env, st - 6e4, st + 6e4, op.calendar_id)) || {}).events || []; const ev = evs.find((e) => e && e.id === op.event_id); const d = ev ? (Date.parse(ev.endTime || ev.end || 0) - Date.parse(ev.startTime || ev.start || 0)) / 6e4 : 0; if (d >= 10 && d <= 240) mins = Math.round(d); } catch {}
  const reason = (name + " was the first to reply yes to the spot " + (svc ? "in " + svc + " " : "") + "on " + op.when + " (" + tzPlace(tz) + " time). They wrote: \"" + String(text).slice(0, 200) + "\"\n\nApprove to book them in; GoHighLevel sends them the calendar's booking confirmation. Anyone else you offered it to who replies gets a polite \"it's gone\" message for you to approve.\n\nNothing is booked until you approve it.").slice(0, 700);
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_appointment_book", title: ("Book " + name + " into the spot " + op.when).slice(0, 200), reason, params: { kind: "spot_book", source: "spot_fill", event_id: op.event_id, calendar_id: op.calendar_id, calendar_name: String(op.calendar_name || svc || "").slice(0, 60), start: op.start, when: op.when, biz_tz: tz, ...(mins ? { duration_minutes: mins } : {}), title: (svc || "Appointment").slice(0, 120), contact_id: cid, contact_name: name, ...(msgId ? { message_id: msgId } : {}), inbound: String(text).slice(0, 1000), offer_id: offer.id }, status: "pending" }]).catch(() => []);
  if (!row) return { error: "couldn't save the card" };
  const sent = await askTy(env, row, { settings }).catch(() => null);
  if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
  return { handled: true, spot: "book", keep_drafting: /\?/.test(text) };
}
// Approving a spot booking: only while the time is still free on that calendar and ahead; when the calendar can't be
// asked, the card waits (it's held, not lost) so the owner can try again.
async function spotBookOk(env, p) {
  if (!p || p.source !== "spot_fill") return;
  const st = Date.parse(p.start || 0) || 0;
  if (!st || st < Date.now() + 15 * 6e4) throw new Error("That spot's time has passed (or starts in under 15 minutes), so nobody was booked.");
  let free, evs;
  try {
    const tz = (await localNow(env).catch(() => ({}))).tz || (await localTz(env));
    free = await spotFree(env, p.calendar_id, st - 36e5, st + 36e5, tz);
    evs = ((await listEvents(env, st - 6e4, st + 6e4, p.calendar_id)) || {}).events || [];
  } catch { const e = new Error("Couldn't check the spot is still free on your calendar, so nobody was booked yet. Try again in a minute."); e.retryable = true; throw e; }
  if (evs.some((e) => spotLive(e) && spotStart(e) === st && String(e.contactId || "") === String(p.contact_id))) throw new Error("They're already booked into that time, so nothing was changed.");
  if (!free.has(st)) throw new Error("That spot has been taken since, so nobody was booked.");
}
// After a spot booking goes through: everyone else offered that spot who replied since their text went, and hasn't
// had one yet, gets a "sorry, it's gone" draft.
async function spotAfterBook(env, p) {
  if (!p || p.source !== "spot_fill" || !p.event_id) return { skipped: "not a spot" };
  const cards = await spotEventCards(env, p.event_id);
  const settings = await getSettings(env).catch(() => ({}));
  const tz = (await localNow(env).catch(() => ({}))).tz || (await localTz(env));
  const at = (a) => Date.parse(a.decided_at || a.created_at || 0) || 0;
  const told = new Set(cards.filter((a) => a.params && (a.params.kind === "spot_gone" || a.type === "ghl_appointment_book") && !SPOT_DEAD.includes(String(a.status || ""))).map((a) => String(a.params.contact_id)));
  const svc = spotSvc(p.calendar_name || "");
  let made = 0;
  for (const offer of cards.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "spot" && a.status === "done")) {
    const cid = String(offer.params.contact_id || "");
    if (!cid || cid === String(p.contact_id) || told.has(cid)) continue;
    const replies = await select(env, "team_actions", "type=eq.ghl_reply&params->>contact_id=eq." + encodeURIComponent(cid) + "&created_at=gte." + encodeURIComponent(new Date(at(offer)).toISOString()) + "&select=id,params,created_at&limit=5").catch(() => null);
    if (!Array.isArray(replies) || !replies.length) continue;
    const last = replies.sort((a, b) => (Date.parse(b.created_at || 0) || 0) - (Date.parse(a.created_at || 0) || 0))[0];
    const name = String(offer.params.contact_name || "");
    const why = name + " replied to your text about the spot " + (svc ? "in " + svc + " " : "") + "on " + offer.params.when + " (" + tzPlace(tz) + " time), and " + (p.contact_name || "someone else") + " has now been booked into it.";
    const row = await spotGoneCard(env, { offer, contactId: cid, name, channel: (last.params && last.params.channel) || offer.params.channel, text: "", msgId: "", why, settings });
    if (row) { told.add(cid); made++; }
  }
  return { ok: true, gone: made };
}
