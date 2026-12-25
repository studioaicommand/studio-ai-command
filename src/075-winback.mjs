// v266 Win back past customers (client Commands). Once a week, at 10am Monday in the client's own time zone, Command
// reads the client's own GoHighLevel calendars for the last 12 months and finds customers whose last visit was 3 to
// 12 months ago and who have nothing booked. It writes ONE personal "we'd love to see you again" message in the
// owner's name with their booking link and puts it, with the list of people, on ONE approval card. Nothing is sent
// until the owner approves that card on its own (never in Approve all or a decision list). After approval it sends a
// few each hour in business hours (email first, SMS only when texts are switched on), skips anyone who has booked,
// asked not to be contacted or was already asked in the last 4 months, and tags each person win-back-sent. When one
// of them books again, the owner hears about it and the card's results count them as won back.
// Studio's own Command doesn't run it (its calendars hold prospects' calls, not customers).
var WB_KEY = "winback";
var WB_TAG = "win-back-sent";
var WB_DEFAULTS = { on: true, days: 90, max: 40, per_hour: 15, cooldown_days: 120 };
// v461 (NICE 12a) the owner's own settings live in their own row (winback_cfg), apart from the win-back record (winback)
var WB_CFG_KEY = "winback_cfg";
function wbCfg(settings) {
  const w = (settings && settings.winback_cfg && typeof settings.winback_cfg === "object" ? settings.winback_cfg : settings && settings.winback) || {};
  const n = (v, d, lo, hi) => (Number.isFinite(+v) && +v >= lo && +v <= hi ? Math.round(+v) : d);
  return { on: w.on !== false, days: n(w.days, WB_DEFAULTS.days, 30, 300), max: n(w.max, WB_DEFAULTS.max, 1, 200), per_hour: n(w.per_hour, WB_DEFAULTS.per_hour, 1, 50), cooldown_days: n(w.cooldown_days, WB_DEFAULTS.cooldown_days, 30, 365) };
}
// v461 (NICE 12a) Settings › Brand & features › Win back past customers: on/off, months since the last visit (2 to 9),
// people on each weekly list (1 to 100). A checked save: when the database refuses it, nothing changes and the owner is
// told. Off means no new weekly list and nothing more is sent from a list already approved, until it's switched back on.
var WB_MONTHS = [2, 9], WB_PER_WEEK = [1, 100];
function wbCfgView(cfg) { return { on: cfg.on, months: Math.max(WB_MONTHS[0], Math.min(WB_MONTHS[1], Math.round(cfg.days / 30))), per_week: Math.max(WB_PER_WEEK[0], Math.min(WB_PER_WEEK[1], cfg.max)), months_range: WB_MONTHS, per_week_range: WB_PER_WEEK }; }
async function wbSettingsSave(env, body) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { status: 400, out: { ok: false, error: "Win-back runs on client Commands only." } };
  const b = body && typeof body === "object" ? body : {};
  const int = (v) => (typeof v === "number" || (typeof v === "string" && /^\s*\d+\s*$/.test(v))) && Number.isInteger(+v) ? +v : NaN;
  if (b.on !== undefined && typeof b.on !== "boolean") return { status: 400, out: { ok: false, error: "Choose on or off." } };
  let months = null, per = null;
  if (b.months !== undefined) { months = int(b.months); if (!(months >= WB_MONTHS[0] && months <= WB_MONTHS[1])) return { status: 400, out: { ok: false, error: "Choose between " + WB_MONTHS[0] + " and " + WB_MONTHS[1] + " months since their last visit." } }; }
  if (b.per_week !== undefined) { per = int(b.per_week); if (!(per >= WB_PER_WEEK[0] && per <= WB_PER_WEEK[1])) return { status: 400, out: { ok: false, error: "Choose between " + WB_PER_WEEK[0] + " and " + WB_PER_WEEK[1] + " people a week." } }; }
  if (b.on === undefined && months == null && per == null) return { status: 400, out: { ok: false, error: "Nothing to change." } };
  let cur;
  try { const [row] = await select(env, "team_settings", "key=eq." + WB_CFG_KEY + "&select=value&limit=1"); cur = (row && row.value && typeof row.value === "object") ? row.value : {}; }
  catch (e) { return { status: 503, out: { ok: false, error: "Couldn't read your win-back settings just now, so nothing changed. Try again in a minute." } }; }
  const next = { ...cur };
  if (b.on !== undefined) next.on = b.on;
  if (months != null) next.days = months * 30;
  if (per != null) next.max = per;
  next.updated_at = new Date().toISOString();
  try { await upsert(env, "team_settings", [{ key: WB_CFG_KEY, value: next, updated_at: next.updated_at }], "key"); }
  catch (e) { return { status: 503, out: { ok: false, error: "Couldn't save that just now, so your win-back settings are as they were. Try again in a minute." } }; }
  return { status: 200, out: { ok: true, settings: wbCfgView(wbCfg({ winback_cfg: next })) } };
}
// v488 (SHOULD 111) is win-back switched off? Read straight from the saved rows (the owner's own, else the older one), so a
// database that can't answer throws instead of looking like "on".
async function wbSwitchOff(env) {
  const rows = await select(env, "team_settings", "key=in.(" + WB_CFG_KEY + "," + WB_KEY + ")&select=key,value");
  if (!Array.isArray(rows)) throw new Error("no answer");
  const by = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return !wbCfg({ winback_cfg: by[WB_CFG_KEY], winback: by[WB_KEY] }).on;
}
async function wbState(env) {
  const [row] = await select(env, "team_settings", `key=eq.${WB_KEY}&select=value&limit=1`);
  const s = (row && row.value) || {};
  s.sent = s.sent || {}; s.campaigns = Array.isArray(s.campaigns) ? s.campaigns : [];
  return s;
}
async function wbSave(env, s) {
  s.campaigns = s.campaigns.slice(-12);
  const cut = Date.now() - 400 * 864e5;
  for (const [k, v] of Object.entries(s.sent)) if (Date.parse(v) < cut) delete s.sent[k];
  await upsert(env, "team_settings", [{ key: WB_KEY, value: s, updated_at: new Date().toISOString() }], "key");
}
// v268 (red team R1) one check, used when the list is made AND right before each send: never anyone who opted out,
// bounced, is on do-not-disturb (all channels or this channel) or is held from sending.
var WB_STOP_TAGS = ["outreach-opted-out", "hold-do-not-send", "do-not-contact", "dnd", "email-bounced", "unsubscribed", "opted-out"];
function wbCanContact(ct, channel) {
  if (!ct || ct.dnd) return false;
  const tags = (ct.tags || []).map((x) => String(x).toLowerCase());
  if (tags.some((t) => WB_STOP_TAGS.includes(t) || /unsubscrib|do.?not.?contact|opt.?out|bounced/.test(t))) return false;
  const d = ct.dndSettings || {};
  const key = channel === "sms" ? "SMS" : "Email";
  if (d[key] && String(d[key].status || "").toLowerCase() === "active") return false;
  return true;
}
const wbLive = (e) => !/cancel|noshow|no_show|invalid/i.test(String(e.appointmentStatus || e.status || ""));
// Every booking in the client's calendars from a year back to 3 months ahead, by contact.
async function wbBookings(env, from, to) {
  const cals = (await calendarsFor(env)).slice(0, 8);
  if (!cals.length) throw new Error("no booking calendars found in GoHighLevel");
  const by = {};
  for (const c of cals) {
    for (let s = from; s < to; s += 30 * 864e5) {
      const d = await listEvents(env, s, Math.min(to, s + 30 * 864e5), c.id);
      for (const e of (d && d.events) || []) {
        if (!e.contactId || !wbLive(e)) continue;
        const st = Date.parse(e.startTime || e.start || 0); if (!st) continue;
        const added = Date.parse(e.dateAdded || e.createdAt || 0) || 0;
        (by[e.contactId] = by[e.contactId] || []).push({ st, added, id: e.id });
      }
    }
  }
  return by;
}
async function wbScan(env, { force = false } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  const settings = await getSettings(env).catch(() => ({}));
  const cfg = wbCfg(settings);
  if (!cfg.on && !force) return { skipped: "win-back off" };
  const now = await localNow(env);
  const s = await wbState(env);
  const week = now.date.slice(0, 10);
  if (!force && (now.dow !== 1 || now.hour < 10 || s.last_scan_week === week)) return { skipped: "not time yet" };
  // v268 (red team R4) a card the owner rejected, or left unanswered for 3 weeks, closes, so next week's run goes ahead
  for (const c of s.campaigns.filter((x) => x.status === "waiting")) {
    let a = null;
    try { [a] = await select(env, "team_actions", "id=eq." + encodeURIComponent(c.action_id) + "&select=id,status&limit=1"); } catch (e) { return { error: "couldn't check last week's win-back card (" + String(e && e.message || e).slice(0, 100) + "); tried again next hour" }; }
    const st = String((a && a.status) || "missing");
    if (["rejected", "failed", "expired", "skipped", "cancelled", "missing"].includes(st)) { c.status = "closed"; c.closed = st; }
    else if (st === "pending" && Date.now() - Date.parse(c.created) > 21 * 864e5) { c.status = "closed"; c.closed = "unanswered"; await update(env, "team_actions", "id=eq." + encodeURIComponent(c.action_id) + "&status=eq.pending", { status: "expired" }).catch(() => {}); }
  }
  if (s.campaigns.some((c) => c.status === "waiting")) { if (!force) { s.last_scan_week = week; await wbSave(env, s); } return { skipped: "last week's win-back card is still waiting for approval" }; }
  const t = Date.now(), DAY = 864e5;
  let by;
  try { by = await wbBookings(env, t - 365 * DAY, t + 90 * DAY); } catch (e) { return { error: "couldn't read bookings from GoHighLevel for win-back (" + String(e && e.message || e).slice(0, 120) + "); tried again next hour" }; }
  const cand = [];
  for (const [id, list] of Object.entries(by)) {
    if (list.some((b) => b.st > t)) continue; // already booked
    const last = Math.max(...list.map((b) => b.st));
    if (t - last < cfg.days * DAY || t - last > 365 * DAY) continue;
    if (s.sent[id] && t - Date.parse(s.sent[id]) < cfg.cooldown_days * DAY) continue;
    cand.push({ id, last, visits: list.length });
  }
  cand.sort((a, b) => b.visits - a.visits || b.last - a.last); // regulars first
  const smsOk = (() => { const c = inboxSettings(settings); return !!(c.sms_live && c.sms !== "off"); })();
  const people = [];
  for (const c of cand) {
    if (people.length >= cfg.max) break;
    let ct = {}; try { ct = (await getContact(env, c.id))?.contact || {}; } catch { continue; }
    const tags = (ct.tags || []).map((x) => String(x).toLowerCase());
    if (tags.includes(WB_TAG) && !s.sent[c.id]) continue;
    const channel = ct.email && wbCanContact(ct, "email") ? "email" : ct.phone && smsOk && wbCanContact(ct, "sms") ? "sms" : null;
    if (!channel) continue;
    const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ") || ct.contactName || "";
    people.push({ id: c.id, name: name.slice(0, 80), first: String(ct.firstName || name.split(" ")[0] || "").slice(0, 40), channel, last: new Date(c.last).toISOString().slice(0, 10), visits: c.visits });
  }
  if (!force) s.last_scan_week = week;
  if (!people.length) { await wbSave(env, s); return { ok: true, found: 0 }; }
  const tpl = (typeof INDUSTRY_TEMPLATES !== "undefined" && INDUSTRY_TEMPLATES[inst.template]) || {};
  const owner = String(inst.owner_first || String(inst.owner_name || "").split(" ")[0] || "").trim();
  const biz = String(inst.business_name || "us").trim();
  const link = /^https:\/\//.test(String(inst.booking_link || "")) ? String(inst.booking_link) : "";
  const subject = "It's been a while, {first_name}";
  const message = "Hi {first_name},\n\n" + (owner ? "It's " + owner + " from " + biz + ". " : "It's the team at " + biz + ". ") + "It's been a little while since we last saw you, so I wanted to check in and see how you're going.\n\n" + (link ? "If you'd like to book your next visit, you can grab a time that suits you here: " + link + "\n\n" : "If you'd like to book your next visit, just reply to this message and we'll find a time that suits you.\n\n") + "No pressure at all. And if there's anything we could do better, I'd genuinely love to hear it.\n\n" + (owner || biz);
  const counts = people.reduce((a, p) => (a[p.channel]++, a), { email: 0, sms: 0 });
  const id = "wb" + t.toString(36);
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "winback_campaign", title: ("Win back " + people.length + " past " + (tpl.customers || "customers") + " (last visit " + Math.round(cfg.days / 30) + "+ months ago)").slice(0, 200), reason: ("They haven't been back in a while and have nothing booked: " + people.slice(0, 15).map((p) => p.name || "someone").join(", ") + (people.length > 15 ? " and " + (people.length - 15) + " more" : "") + ". One personal check-in from " + (owner || biz) + (link ? ", with your booking link" : "") + ". Sent a few an hour in business hours; anyone who books, opts out or was asked recently is skipped.").slice(0, 1500), status: "pending", params: { campaign_id: id, subject, message, booking_link: link, people, counts, preview: people.slice(0, 12).map((p) => p.name + " (last visit " + p.last + ")").join("\n") } }]);
  if (!row) return { error: "couldn't save the win-back card" };
  s.campaigns.push({ id, action_id: row.id, created: new Date().toISOString(), status: "waiting", total: people.length, sent: 0, won: 0, people: people.map((p) => ({ id: p.id, name: p.name })) });
  await wbSave(env, s);
  await askTy(env, row, { settings }).catch(() => null);
  return { ok: true, found: people.length, action_id: row.id };
}
// Approving the card queues the people; the hourly run sends them.
async function wbApprove(env, p) {
  if (!(await planHas(env, "winback"))) throw new Error(planNeedMsg("winback"));
  const s = await wbState(env);
  const c = s.campaigns.find((x) => x.id === p.campaign_id);
  if (!c) throw new Error("That win-back list has expired. Run a new one from Command.");
  if (c.status !== "waiting") return { ok: true, already: c.status };
  c.status = "sending"; c.approved = new Date().toISOString();
  c.subject = String(p.subject || "").slice(0, 150); c.message = String(p.message || "").slice(0, 3000); c.link = p.booking_link || "";
  const want = new Set((p.people || []).map((x) => x.id));
  c.queue = (p.people || []).filter((x) => want.has(x.id)).map((x) => ({ id: x.id, name: x.name, first: x.first, channel: x.channel, tries: 0 }));
  c.total = c.queue.length;
  await wbSave(env, s);
  return { ok: true, queued: c.queue.length };
}
function wbFill(text, first) { return String(text || "").replace(/\{first_name\}/g, first || "there").replace(/Hi there,/g, "Hi,"); }
async function wbSendTick(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  const s = await wbState(env);
  const c = s.campaigns.find((x) => x.status === "sending");
  if (!c) return { skipped: "nothing to send" };
  const now = await localNow(env);
  if (now.dow === 7 || now.hour < 9 || now.hour >= 18) return { skipped: "outside business hours" };
  const cfg = wbCfg(await getSettings(env).catch(() => ({})));
  if (!cfg.on) return { skipped: "win-back switched off" }; // v461 (NICE 12a) the list waits until it's switched back on
  let sent = 0, failed = 0;
  const T = Date.now(), DAY = 864e5;
  // anyone who has booked since the card was made is skipped
  let booked = {};
  try { const by = await wbBookings(env, Date.parse(c.created) - DAY, T + 90 * DAY); for (const [id, l] of Object.entries(by)) if (l.some((b) => b.st > T || (b.added && b.added > Date.parse(c.created)))) booked[id] = true; } catch (e) { return { error: "couldn't check bookings before sending win-back messages (" + String(e && e.message || e).slice(0, 100) + "); tried again next hour" }; }
  for (const q of c.queue) {
    if (sent >= cfg.per_hour) break;
    if (q.done) continue;
    if (booked[q.id]) { q.done = "booked"; continue; }
    if (s.sent[q.id] && T - Date.parse(s.sent[q.id]) < cfg.cooldown_days * DAY) { q.done = "asked recently"; continue; }
    // v268 (red team R2) a person whose send was claimed but never confirmed may already have it: never again
    if (q.claim) { q.done = "maybe sent (not confirmed)"; continue; }
    let ct = {}; try { ct = (await getContact(env, q.id))?.contact || {}; } catch { q.tries++; if (q.tries >= 3) q.done = "contact unreadable"; failed++; continue; }
    if (!wbCanContact(ct, q.channel)) { q.done = "do not contact"; continue; }
    // claim this send in the database first; if that can't be saved, send nothing this hour
    q.claim = new Date().toISOString();
    try { await wbSave(env, s); } catch (e) { delete q.claim; return { error: "couldn't save before sending win-back messages (" + String(e && e.message || e).slice(0, 100) + "); nothing sent, tried again next hour", sent }; }
    try {
      const body = wbFill(c.message, ct.firstName || q.first);
      if (q.channel === "email" && ct.email) await sendEmail(env, q.id, wbFill(c.subject, ct.firstName || q.first).slice(0, 150), brandedEmail({ body, origin: env.STUDIO_PUBLIC_ORIGIN, closing: "", kind: "message", ...(c.link ? { cta: { url: c.link, btn: "Book your next visit" } } : {}) }));
      else if (q.channel === "sms" && ct.phone) await sendSms(env, q.id, body.slice(0, 600));
      else { q.done = "no way to reach them"; continue; }
      q.done = "sent"; q.at = new Date().toISOString(); s.sent[q.id] = q.at; sent++; c.sent = (c.sent || 0) + 1; delete q.claim;
      await addTags(env, q.id, [WB_TAG]).catch(() => {});
      try { await wbSave(env, s); } catch (e) { return { error: "a win-back message went out but couldn't be recorded (" + String(e && e.message || e).slice(0, 100) + "); stopped for this hour, nobody gets it twice", sent }; }
    } catch (e) { delete q.claim; q.tries++; failed++; if (q.tries >= 3) q.done = "send failed"; }
  }
  if (c.queue.every((q) => q.done)) { c.status = "sent"; c.finished = new Date().toISOString(); }
  await wbSave(env, s);
  return failed && !sent ? { error: failed + " win-back message(s) couldn't be sent this hour; tried again next hour" } : { ok: true, sent, failed };
}
// Every 3 hours: who has booked again since their win-back message. Tells the owner once per person.
async function wbResults(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  const s = await wbState(env);
  const live = s.campaigns.filter((c) => c.status !== "waiting" && c.approved && Date.now() - Date.parse(c.approved) < 60 * 864e5);
  if (!live.length) return { skipped: "no recent win-back" };
  if (s.results_at && Date.now() - Date.parse(s.results_at) < 3 * 36e5 - 6e4) return { skipped: "checked recently" };
  const from = Math.min(...live.map((c) => Date.parse(c.approved))) - 864e5;
  let by;
  try { by = await wbBookings(env, from, Date.now() + 120 * 864e5); } catch (e) { return { error: "couldn't check win-back results in GoHighLevel (" + String(e && e.message || e).slice(0, 100) + ")" }; }
  const won = [];
  for (const c of live) for (const q of c.queue || []) {
    if (q.done !== "sent" || q.won) continue;
    const at = Date.parse(q.at);
    if ((by[q.id] || []).some((b) => (b.added || b.st) > at)) { q.won = new Date().toISOString(); c.won = (c.won || 0) + 1; won.push(q.name || "Someone"); }
  }
  s.results_at = new Date().toISOString();
  await wbSave(env, s);
  if (won.length) await notify(env, "🎉 <b>Won back</b>\n" + won.slice(0, 8).map((n) => esc2(n)).join(", ") + (won.length > 8 ? " and " + (won.length - 8) + " more" : "") + (won.length === 1 ? " has" : " have") + " booked again after your win-back message.").catch(() => {});
  return { ok: true, won: won.length };
}
async function wbSummary(env) {
  const s = await wbState(env);
  const cfg = wbCfg(await getSettings(env).catch(() => ({})));
  return { settings: wbCfgView(cfg), campaigns: s.campaigns.map((c) => ({ id: c.id, created: c.created, status: c.status, total: c.total || 0, sent: c.sent || 0, won: c.won || 0 })), won_total: s.campaigns.reduce((a, c) => a + (c.won || 0), 0), asked_total: Object.keys(s.sent).length };
}
async function wbHourly(env) {
  if (!(await planHas(env, "winback"))) return CRON_NOT_DUE; // v267 Growth and up
  const a = await wbScan(env).catch((e) => ({ error: String(e && e.message || e).slice(0, 160) }));
  const b = await wbSendTick(env).catch((e) => ({ error: String(e && e.message || e).slice(0, 160) }));
  const c = await wbResults(env).catch((e) => ({ error: String(e && e.message || e).slice(0, 160) }));
  const err = [a, b, c].map((x) => x && x.error).filter(Boolean);
  if (a && a.skipped === "Studio's own Command") return CRON_NOT_DUE;
  return err.length ? { error: err.join("; ") } : { scan: a, send: b, results: c };
}
// v462 (NICE 12b) Command chat: the owner asks "run a win-back now" or "how's win-back going". Running makes the
// week's list as ONE approval card, exactly like the Monday run (nothing is ever sent from the chat: the owner still
// approves the card on its own). It won't make a list while win-back is switched off, while last week's card still
// waits, or while an approved list is still going out. The status answer reads the settings and the latest lists:
// waiting, going out or finished, how many were sent and who has booked again.
var WB_STATUS_WORDS = { waiting: "waiting for your approval", sending: "going out now, a few an hour in business hours", sent: "all sent", closed: "closed" };
async function wbChatGate(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { ok: false, error: "Win-back runs on a client's Command only, so there's nothing to run or show here." };
  if (!(await planHas(env, "winback").catch(() => false))) return { ok: false, error: planNeedMsg("winback") };
  return null;
}
async function wbChatStatus(env) {
  const stop = await wbChatGate(env); if (stop) return stop;
  let s, cfg;
  try { s = await wbState(env); cfg = wbCfg(await getSettings(env)); } catch (e) { return { ok: false, error: "I couldn't read win-back just now. Try again in a minute." }; }
  const v = wbCfgView(cfg);
  const tz = await localTz(env).catch(() => "Australia/Brisbane");
  const day = (iso) => { try { return new Intl.DateTimeFormat("en-AU", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso)); } catch { return String(iso || "").slice(0, 10); } };
  const lists = s.campaigns.slice(-3).reverse().map((c) => {
    const q = Array.isArray(c.queue) ? c.queue : [];
    const won = q.filter((x) => x.won).map((x) => x.name || "Someone");
    return { made: day(c.created), status: WB_STATUS_WORDS[c.status] ? (c.status === "closed" && c.closed ? "closed (" + (c.closed === "unanswered" ? "not approved within 3 weeks" : c.closed) + ")" : WB_STATUS_WORDS[c.status]) : String(c.status || ""), people: c.total || 0, sent: c.sent || 0, still_to_send: c.status === "sending" ? q.filter((x) => !x.done).length : 0, won_back: c.won || 0, won_back_names: won.slice(0, 10), ...(c.status === "waiting" ? { approval_card_id: c.action_id } : {}) };
  });
  return {
    ok: true,
    on: v.on,
    settings: v.on ? "On: a list each Monday at 10am of people whose last visit was " + v.months + "+ months ago and who have nothing booked, up to " + v.per_week + " people, on one card for you to approve." : "Off: no new lists and nothing more sent until it's switched back on in Settings › Brand & features.",
    months: v.months, per_week: v.per_week,
    latest_lists: lists,
    won_back_total: s.campaigns.reduce((a, c) => a + (c.won || 0), 0),
    asked_in_last_year: Object.keys(s.sent || {}).length,
    note: lists.length ? "Won back means they booked again after their win-back message." : "No win-back lists yet."
  };
}
async function wbChatRun(env) {
  const stop = await wbChatGate(env); if (stop) return stop;
  if (!enabled(env)) return { ok: false, error: "GoHighLevel isn't connected, so I can't read your bookings to make a win-back list." };
  let s, cfg;
  try { s = await wbState(env); cfg = wbCfg(await getSettings(env)); } catch (e) { return { ok: false, error: "I couldn't read win-back just now, so no list was made. Try again in a minute." }; }
  if (!cfg.on) return { ok: false, made_card: false, error: "Win-back is switched off, so I haven't made a list. Switch it on in Settings › Brand & features › Win back past customers, then ask again." };
  const going = s.campaigns.find((c) => c.status === "sending");
  if (going) return { ok: false, made_card: false, error: "Your last win-back list is still going out (" + (going.sent || 0) + " of " + (going.total || 0) + " sent), so I haven't made another one. Ask again once it's finished." };
  const r = await wbScan(env, { force: true }).catch((e) => ({ error: String(e && e.message || e).slice(0, 160) }));
  if (r && r.error) return { ok: false, made_card: false, error: "I couldn't make the win-back list just now (" + r.error + "). Nothing was sent." };
  if (r && r.skipped) return { ok: true, made_card: false, note: /still waiting/.test(r.skipped) ? "Last win-back list is still waiting for your approval, so I haven't made another. Approve or skip that card first." : "No list made: " + r.skipped + "." };
  if (r && r.ok && !r.found) return { ok: true, made_card: false, found: 0, note: "Nobody to win back right now: no customer last seen " + Math.round(cfg.days / 30) + "+ months ago (within the last year) with nothing booked who hasn't been asked in the last " + Math.round(cfg.cooldown_days / 30) + " months and can be reached. Nothing was sent." };
  return { ok: true, made_card: true, found: r.found, approval_card_id: r.action_id, note: "One win-back card with " + r.found + " " + (r.found === 1 ? "person" : "people") + " is waiting for your approval. Nothing is sent until you approve that card." };
}
// v464 (NICE 12c) "Won back" for the value report (Value, the report on the 1st and its email). sent: how many win-back
// messages went out that month (each person on an approved list whose message was sent then). won: how many people
// booked again that month after their win-back message (the 3-hourly check marks them, so a message sent late last
// month and a booking this month counts this month). names: the first 10 won back, for the owner's own Value screen.
// Client Commands on Growth and up only (null otherwise). Reads only the win-back record: changes nothing in
// GoHighLevel, sends nothing, asks no AI. Throws when the record can't be read (the report then waits and tries again).
async function winBackMonth(env, { from, to } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  if (!(await planHas(env, "winback"))) return null;
  const [row] = await select(env, "team_settings", "key=eq." + WB_KEY + "&select=value&limit=1");
  const s = (row && row.value) || {};
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const inM = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) && t >= f && t < e; };
  let sent = 0;
  const won = [], seen = new Set();
  for (const c of Array.isArray(s.campaigns) ? s.campaigns : []) for (const q of Array.isArray(c && c.queue) ? c.queue : []) {
    if (!q || q.done !== "sent") continue;
    if (inM(q.at)) sent++;
    if (q.won && inM(q.won) && !seen.has(String(q.id))) { seen.add(String(q.id)); won.push(String(q.name || "Someone").slice(0, 80)); }
  }
  return { sent, won: won.length, names: won.slice(0, 10) };
}
function winBackMonthLine(d) {
  if (!d || !(d.sent > 0 || d.won > 0)) return "";
  const p = (k) => k + " past customer" + (k === 1 ? "" : "s");
  if (!(d.sent > 0)) return p(d.won) + " won back (booked again after a win-back message)";
  return p(d.sent) + " sent a win-back message, " + d.won + " won back (booked again)";
}
// v465 (NICE 12d) "Won back this month" on a client's home screen (Overview): the same count as Value (this month's
// win-back messages sent and the past customers who booked again after one, src/050-value-ledger.mjs valueMonth), the
// first 10 names, and whether win-back is switched on. show is false on Studio's own Command, below Growth, and when
// win-back is off with nothing sent or won this month (then the home screen draws nothing). An unreadable win-back
// record answers unread:true with a plain line (the card says so rather than show 0; ok stays true because the app
// treats ok:false as a failed request and would draw nothing). Reads only: changes nothing, sends nothing, asks no AI.
async function winBackHome(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { ok: true, show: false };
  if (!(await planHas(env, "winback").catch(() => false))) return { ok: true, show: false };
  const P = valueMonth(0, new Date());
  let m;
  try { m = await winBackMonth(env, { from: P.from, to: P.end }); } catch { return { ok: true, show: true, unread: true, error: "Couldn\u2019t read this month\u2019s win-back messages just now. Try again in a minute." }; }
  if (!m) return { ok: true, show: false };
  let on = true;
  try { on = wbCfg(await getSettings(env)).on; } catch {}
  return { ok: true, show: !!(on || m.sent > 0 || m.won > 0), on: !!on, sent: m.sent, won: m.won, names: m.names, month: P.label };
}
