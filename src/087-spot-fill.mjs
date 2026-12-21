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
