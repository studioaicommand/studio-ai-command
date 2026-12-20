// v416 (PREMIUM 3b1) Calls that could have been money: the week's list. Built on the v415 call labels. A call counts
// when its label says "could have been money" (the caller asked about a service and wasn't booked in), it wasn't
// booked, and the same caller hasn't been booked on a later call since. For each one the list shows who rang, the
// service they asked about, when, their number to ring back (a tel: link) and where its text-back stands: the
// short text back the follow-up drafts after the call (v200), waiting in the owner's approvals, sent, or turned down.
// - Every Monday from 8am in the business's own time zone, the hourly job "Money calls" sends the owner ONE Telegram
//   with the week's list and the total, once a week; nothing when there were none.
// - A money call with no text-back card yet (for example filed on the very first quiet sync, or held by the daily cap)
//   gets one drafted then, as a normal approval card (the same v200 follow-up: client copies only, never anyone who
//   asked not to be contacted, one card per call ever). It is never sent by itself, never by autopilot and never as
//   part of this list: the owner approves each one on its own.
// - GET /phone/money returns the same list. Phone receptionist plans only (Growth), like phone sync.
var CM_KEY = "call_money";
var CM_MAX = 20;
function cmTel(n) { const t = String(n || "").replace(/[^\d+]/g, ""); return t.length >= 6 ? "tel:" + t : null; }
function cmState(card) {
  if (!card) return "none";
  const st = String(card.status || "");
  if (st === "done" || st === "sent") return "texted";
  if (st === "rejected" || st === "skipped" || st === "expired" || st === "cancelled") return "declined";
  if (st === "pending") return card.params && card.params.handoff ? "call_back" : "waiting";
  return "none";
}
var CM_STATE_WORDS = { waiting: "text-back waiting for your OK", call_back: "ring them back (no text drafted)", texted: "texted back", declined: "you chose not to text them", none: "no text-back yet" };
async function cmCard(env, callId) {
  const [a] = await select(env, "team_actions", "type=eq.ghl_reply&params->>message_id=eq." + encodeURIComponent("call:" + callId) + "&select=id,status,params&limit=1");
  return a || null;
}
// The money calls among these call rows, newest first: labelled money, not booked, and the same caller wasn't booked in
// on a later call among them.
function cmMoney(rows) {
  const all = (Array.isArray(rows) ? rows : []).filter((r) => r && r.metadata);
  const t = (r) => Date.parse(r.occurred_at || 0) || 0;
  // booked since: the same caller was booked in on a later call
  const bookedLater = (r) => !!r.contact_id && all.some((x) => x !== r && x.contact_id === r.contact_id && x.metadata.booked && t(x) > t(r));
  return all.filter((r) => r.metadata.label && r.metadata.label.money === true && !r.metadata.booked && !bookedLater(r)).sort((a, b) => t(b) - t(a));
}
// v418 (PREMIUM 3b2b) The month's calls that could have been money, for the value report (Value, the report on the 1st
// and its email): from the month's call rows the ledger has already read, how many there were and how many were
// followed up (their text-back was sent). Reads the text-back cards in batches and drafts nothing, sends nothing and
// asks no AI. followed_up is null when the cards couldn't be read, so the report never says "0 followed up" by mistake.
async function callMoneyMonth(env, rows) {
  const money = cmMoney(rows);
  if (!money.length) return { count: 0, followed_up: 0 };
  const ids = [...new Set(money.map((r) => String(r.metadata.call_id || "")).filter(Boolean))];
  const texted = new Set();
  try {
    const safe = ids.filter((id) => /^[A-Za-z0-9_.-]{1,80}$/.test(id)), odd = ids.filter((id) => !safe.includes(id));
    for (let i = 0; i < safe.length; i += 40) {
      const part = safe.slice(i, i + 40).map((id) => encodeURIComponent("call:" + id)).join(",");
      const got = await select(env, "team_actions", "type=eq.ghl_reply&params->>message_id=in.(" + part + ")&select=id,status,params&limit=200");
      if (!Array.isArray(got)) throw new Error("text-back cards couldn't be read");
      for (const a of got) if (cmState(a) === "texted") texted.add(String((a.params && a.params.message_id) || ""));
    }
    for (const id of odd) { const a = await cmCard(env, id); if (cmState(a) === "texted") texted.add("call:" + id); }
  } catch { return { count: money.length, followed_up: null }; }
  return { count: money.length, followed_up: money.filter((r) => texted.has("call:" + String(r.metadata.call_id || ""))).length };
}
function callMoneyLine(mc) {
  if (!mc || !(mc.count > 0)) return "";
  return mc.count + " call" + (mc.count === 1 ? "" : "s") + " could have been money (asked about something you sell, not booked)" + (mc.followed_up == null ? "" : ", " + mc.followed_up + " followed up");
}
// The list for the last `days` days, newest first. make: draft a text-back for a money call that has none yet.
async function callMoneyList(env, { days = 7, make = false } = {}) {
  days = Math.min(31, Math.max(1, Math.round(Number(days) || 7)));
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const rows = await select(env, "studio_command_records", `source=eq.call&external_key=like.voiceai*&occurred_at=gte.${encodeURIComponent(since)}&select=id,occurred_at,contact_id,content,metadata&order=occurred_at.desc&limit=200`);
  const money = cmMoney(rows);
  const settings = make ? await getSettings(env).catch(() => ({})) : null;
  const calls = [];
  for (const r of money.slice(0, CM_MAX)) {
    const m = r.metadata, l = m.label || {}, callId = String(m.call_id || "");
    let card = callId ? await cmCard(env, callId) : null;
    if (make && !card && callId && r.contact_id && typeof phoneFollowup === "function") {
      const c = (await getContact(env, r.contact_id).catch(() => null))?.contact || null;
      const transcript = String(r.content || "").split("\n\nTranscript:\n")[1] || "";
      const made = await phoneFollowup(env, { log: { id: callId, contactId: r.contact_id, fromNumber: m.from || null }, c, who: m.who || "a caller", summary: String(m.summary || ""), transcript, booked: false, urgent: !!m.urgent, settings }).catch(() => null);
      if (made && made.queued) card = await cmCard(env, callId).catch(() => null);
    }
    const state = cmState(card);
    calls.push({ id: r.id, call_id: callId, at: r.occurred_at, who: String(m.who || "Unknown caller"), from: m.from || null, service: String(l.service || ""), type: String(l.type || ""), word: String(l.word || ""), mood: String(l.mood || ""), summary: String(m.summary || "").slice(0, 300), call_back: cmTel(m.from), state, state_words: CM_STATE_WORDS[state], text_back: card ? { id: card.id, status: card.status, message: String((card.params && card.params.message) || ""), handoff: !!(card.params && card.params.handoff) } : null });
  }
  // v420 (PREMIUM 3c2a) messages that could have been money, beside the calls (nobody listed twice)
  let mm = { total: 0, open: 0, messages: [] }, mmErr = false;
  if (typeof moneyMessages === "function") { try { mm = await moneyMessages(env, { days, exclude: money.map((r) => r.contact_id), make }); } catch { mmErr = true; } }
  return { days, total: money.length, open: calls.filter((c) => c.state === "waiting" || c.state === "call_back" || c.state === "none").length, calls, messages: mm.messages, messages_total: mm.total, messages_open: mm.open, ...(mmErr ? { messages_error: true } : {}) };
}
function cmDay(iso, tz) {
  try { return new Date(iso).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: tz || "Australia/Brisbane" }); } catch { return String(iso || "").slice(0, 10); }
}
function callMoneyText(list, tz) {
  const n = list.total, parts = [];
  if (n > 0) {
    const lines = list.calls.slice(0, 12).map((c) => "\u2022 <b>" + esc(c.who) + "</b>" + (c.service ? " \xB7 " + esc(c.service) : "") + " \xB7 " + esc(cmDay(c.at, tz)) + "\n   " + (c.from ? esc(c.from) + " \xB7 " : "") + esc(c.state_words));
    const more = n > lines.length ? "\n\u2026and " + (n - lines.length) + " more in Phone calls." : "";
    parts.push("\u{1F4B8} <b>Calls that could have been money this week: " + n + "</b>\nThese people asked about something you sell and weren't booked in.\n\n" + lines.join("\n") + more);
  }
  const mt = typeof moneyMessagesText === "function" ? moneyMessagesText({ total: list.messages_total || 0, messages: list.messages || [] }, tz) : ""; // v420 (PREMIUM 3c2a)
  if (mt) parts.push(mt);
  return parts.join("\n\n") + "\n\n" + (n > 0 ? (mt ? "Ring them back, or approve their text-back and follow-up cards." : "Ring them back, or approve their text-back card.") : "Approve their follow-up cards, or message them yourself.") + " Nothing is sent without your OK.";
}
// The weekly Telegram: Monday from 8am local time, once a week.
async function callMoneyWeekly(env, { force = false } = {}) {
  if (!enabled(env)) return { skipped: "ghl not connected" };
  if (!(await planHas(env, "phone").catch(() => false))) return { skipped: "phone receptionist is part of the Growth plan" };
  const now = await localNow(env);
  const week = String(now.date || "").slice(0, 10);
  if (!force && (now.dow !== 1 || now.hour < 8)) return typeof CRON_NOT_DUE !== "undefined" ? CRON_NOT_DUE : { skipped: "not time yet" };
  const cur = await secGetStrict(env, CM_KEY);
  if (!cur.ok) return { error: "couldn't read when the money calls list last went out; tried again next hour" };
  const prev = (cur.value && typeof cur.value === "object") ? cur.value : {};
  if (!force && prev.week === week) return typeof CRON_NOT_DUE !== "undefined" ? CRON_NOT_DUE : { skipped: "already sent this week" };
  const list = await callMoneyList(env, { days: 7, make: true });
  // v420 never a list without the week's messages: wait an hour if they couldn't be read
  if (list.messages_error) return { error: "couldn't read this week's message replies, so the money list wasn't sent; tried again next hour" };
  // claimed before sending, so a second run this week never sends it twice
  if ((await secPut(env, CM_KEY, { ...prev, week, at: new Date().toISOString(), total: list.total, status: "sending" })) === false) return { error: "couldn't save this week's money calls list, so it wasn't sent; tried again next hour" };
  if (!list.total && !list.messages_total) { await secPut(env, CM_KEY, { ...prev, week, at: new Date().toISOString(), total: 0, status: "none" }); return { ok: true, total: 0 }; }
  const r = await notify(env, callMoneyText(list, now.tz)).catch((e) => ({ sent: false, reason: String((e && e.message) || e) }));
  if (!r.sent && !/quiet hours|away|not linked/.test(String(r.reason || ""))) {
    await secPut(env, CM_KEY, prev);
    return { error: "the money calls list didn't reach Telegram (" + String(r.reason || "no answer").slice(0, 120) + "); tried again next hour" };
  }
  await secPut(env, CM_KEY, { ...prev, week, at: new Date().toISOString(), total: list.total, open: list.open, messages: list.messages_total || 0, status: r.sent ? "sent" : String(r.reason || "") });
  return { ok: true, total: list.total, open: list.open, messages: list.messages_total || 0, sent: !!r.sent };
}
