// v468 (PREMIUM 13a) Unhappy customer alert (seen in Numa's mood watch). Client Commands only, every plan.
// A message the inbox answers (SMS, Instagram or Facebook DM, email, GoHighLevel website chat) or a phone call the
// phone receptionist took, labelled a complaint (v415 call labels, v419 message labels) with an unhappy or angry mood:
// - ONE Telegram to the owner, any hour (urgent: quiet hours and "away" don't hold it; emailed to the alert address
//   when Telegram can't be reached): "Unhappy customer: Mia (SMS)", what they wrote or said (links made harmless,
//   short), the number to ring them on.
// - ONE calm make-it-right message as an approval card (ghl_followup kind make_it_right, source "unhappy"): for a
//   message it carries the reply the inbox drafted (in place of the usual reply card, so there is one card, not two),
//   or a short fixed "I'm so sorry, can we make it right?" note when the inbox handed it to the owner; for a call it is
//   that fixed note by text (or email), in place of the phone follow-up card. Never sent on its own, not even with
//   replies on Auto-send, and never in Approve all or Autopilot (kind make_it_right, src/063-autopilot.mjs).
// - Once per person per 3 days: a second unhappy message or call in that time is answered as usual, with no alert and
//   no card. An alert that couldn't reach the owner is tried again on their next message (the card isn't made twice).
//   v471 (red team R43) that holds when two arrive at once too: the person is claimed (uh_claim:<person>) before the
//   record is read, so only one of them alerts and makes the card; the other is their next message.
//   v472 (red team R44) a database blip never turns the alert off: a record that can't be read is tried once more, then
//   the owner is alerted anyway (an extra alert is better than none). The person's own card from the last 3 days, looked
//   up in the approvals, stops a second card. An unread record is never written over. When an alert was due but its card
//   wasn't made for this message, the inbox keeps its usual reply for the owner's OK, even on Auto-send.
// - Not when urgent words (v423/v424) or a low "how did we go?" answer (v445) already alerted for the same message.
// - A calm complaint, a price check, a happy or neutral customer, a label the AI didn't give: nothing changes.
// - Studio's own Command is unchanged. No extra AI ask: the label already comes back with the draft or the call label.
var UH_KEY = "unhappy_alerts", UH_QUIET_MS = 3 * 864e5, UH_KEEP = 300, UH_LOG_DAYS = 70, UH_LOG_KEEP = 500;
var UH_CH = { sms: "SMS", ig: "Instagram", fb: "Facebook", chat: "website chat", email: "email", phone: "phone call" };
function unhappyLabel(label) { return !!label && typeof label === "object" && label.type === "complaint" && (label.mood === "unhappy" || label.mood === "angry"); }
function unhappyPerson(contactId, phone) {
  if (contactId) return "p:" + String(contactId).slice(0, 80);
  const d = String(phone || "").replace(/\D/g, "");
  return d.length >= 6 ? "n:" + d.slice(-12) : null;
}
function unhappyFixed({ channel, first, owner, biz }) {
  if (channel === "email") return { subject: "I'm sorry" + (first ? ", " + first : ""), message: "Hi " + (first || "there") + ",\n\nThank you for telling us, and I'm so sorry about this. Would you be open to a quick chat so I can make it right? Just reply here, or let me know a good time to call." + (owner ? "\n\n" + owner : "") };
  const from = biz ? (owner ? " it's " + owner + " from " + biz + "." : " it's " + biz + ".") : "";
  return { subject: "", message: "Hi " + (first || "there") + "," + from + " I'm so sorry about this, and thank you for telling me. Would you be open to a quick chat so I can make it right?" };
}
function unhappyText({ who, channel, text, phone, card, why, earlier }) {
  const clean = (typeof leadDefang === "function" ? leadDefang(text) : String(text || "").replace(/https?:\/\//gi, "hxxp://")).replace(/\s+/g, " ").trim(), wait = channel === "phone" ? "" : " Any reply I write to this one waits for your OK.";
  return "\u{1F61F} <b>Unhappy customer: " + esc(who) + " (" + esc(UH_CH[channel] || channel) + ")</b>\n" + (channel === "phone" ? "On the call" : "They wrote") + ": \u201C" + esc(clean.slice(0, 300)) + (clean.length > 300 ? "\u2026" : "") + "\u201D\n\n" +
    (earlier ? (card ? "I made a make-it-right message for them earlier, so there isn't a second one." : "This is their second unhappy message in 3 days.") + wait : card ? "I've drafted a calm message to make it right. It's the next card: nothing is sent until you approve it." : "I couldn't draft a message this time (" + esc(why || "unknown") + ")." + wait) +
    "\n" + (phone ? "Ring them: " + esc(phone) : "No phone number on their contact.") + "\n\nYou won't get this again for them for 3 days.";
}
// Did urgent words or a low "how did we go?" answer already alert for this very message?
async function unhappyAlreadyAlerted(env, { contactId, msgId }) {
  if (!msgId) return false;
  const uw = typeof UW_KEY === "string" ? await secGetStrict(env, UW_KEY).catch(() => ({ ok: false })) : { ok: false };
  const items = uw && uw.ok && uw.value && uw.value.items && typeof uw.value.items === "object" ? uw.value.items : {};
  if (Object.values(items).some((v) => v && v.message_id === String(msgId).slice(0, 120))) return "urgent words already alerted";
  if (contactId && typeof rfState === "function") {
    const s = await rfState(env).catch(() => null);
    const low = s && s.people && s.people[contactId] && s.people[contactId].low;
    if (low && low.msg && low.msg === msgId) return "a low how-did-we-go answer already alerted";
  }
  return false;
}
// The alert and the card for one unhappy complaint. Returns null when it doesn't apply (the caller carries on as
// usual), or { handled, alerted, card } when it made the card (the caller then makes no other card for it). v472 anything
// else that isn't handled means the inbox's own reply must wait for the owner, never Auto-send.
async function unhappyAlert(env, o) {
  const { channel, contactId, contact, phone, msgId, label } = o;
  if (!unhappyLabel(label)) return null;
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  const person = unhappyPerson(contactId, phone || (contact && contact.phone));
  if (!person) return null;
  if (await unhappyAlreadyAlerted(env, { contactId, msgId })) return null;
  let claim = null;
  // a claim that can't be saved doesn't stop the alert: an extra one is better than an angry customer nobody hears about
  try { claim = await claimTake(env, "uh_claim:" + person); if (!claim) return { busy: true }; } // v472 another run has them: whether the owner was told isn't known yet, so this reply waits
  catch (e) { console.error("unhappy customer claim (alerting anyway):", String((e && e.message) || e).slice(0, 150)); }
  try { return await unhappyAlertOnce(env, { ...o, inst, person }); } finally { await claimFree(env, claim); }
}
// v472 (R44) the record of who was alerted, tried twice; { ok: false } when the database can't say.
async function unhappyRecord(env) {
  let cur = await secGetStrict(env, UH_KEY).catch(() => ({ ok: false, value: null }));
  if (cur && cur.ok) return cur;
  console.error("unhappy customer record: couldn't be read, trying again");
  await new Promise((ok) => setTimeout(ok, 250));
  cur = await secGetStrict(env, UH_KEY).catch(() => ({ ok: false, value: null }));
  if (cur && cur.ok) return cur;
  console.error("unhappy customer record: still can't be read, alerting the owner anyway");
  return { ok: false, value: null };
}
var unhappyItems = (cur) => cur && cur.value && typeof cur.value === "object" && cur.value.items && typeof cur.value.items === "object" ? cur.value.items : {};
// v472 (R44) no line for them in the record (or no record): their make-it-right card from the last 3 days, if there is one
async function unhappyCardFor(env, contactId) {
  if (!contactId) return null;
  const rows = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.make_it_right&params->>source=eq.unhappy&params->>contact_id=eq." + encodeURIComponent(contactId) + "&created_at=gte." + encodeURIComponent(new Date(Date.now() - UH_QUIET_MS).toISOString()) + "&select=id,created_at&order=created_at.desc&limit=1").catch((e) => { console.error("unhappy customer card check:", String((e && e.message) || e).slice(0, 150)); return []; });
  return (Array.isArray(rows) && rows[0]) || null;
}
async function unhappyAlertOnce(env, { settings, channel, contactId, contact, who, phone, text, msgId, label, draft, inst, person }) {
  const cur = await unhappyRecord(env);
  let prev = unhappyItems(cur)[person];
  let fresh = prev && Date.now() - Date.parse(prev.at || 0) < UH_QUIET_MS;
  if (!fresh) { const c = await unhappyCardFor(env, contactId); if (c) { prev = { at: c.created_at || new Date().toISOString(), alerted: null, card: c.id }; fresh = true; } }
  if (fresh && prev.alerted) return null;
  let ct = contact || null;
  if (!ct && contactId) { try { ct = (await getContact(env, contactId)); ct = ct && (ct.contact || ct); } catch { ct = null; } }
  who = String(who || (ct && (ct.contactName || [ct.firstName, ct.lastName].filter(Boolean).join(" ") || ct.phone || ct.email)) || "A customer").slice(0, 80);
  phone = String(phone || (ct && ct.phone) || "").replace(/[^\d+ ]/g, "").slice(0, 20);
  let card = fresh ? prev.card || null : null, why = "";
  if (!fresh) {
    const first = String((ct && (ct.firstName || String(ct.contactName || "").split(" ")[0])) || "").trim().slice(0, 40);
    const owner = String(inst.owner_first || String(inst.owner_name || "").split(" ")[0] || "").trim().slice(0, 40), biz = String(inst.business_name || "").trim().slice(0, 80);
    let ch = channel;
    if (channel === "phone") ch = typeof rfChannel === "function" ? rfChannel(ct, inboxSettings(settings || {})) : null;
    if (!contactId) why = "no contact to message";
    else if (!ch || !INBOX_CHANNELS[ch]) why = "they can't be messaged by text or email";
    else {
      const fixed = unhappyFixed({ channel: ch, first, owner, biz });
      const own = draft && !draft.handoff && String(draft.reply || "").trim();
      const message = own ? String(draft.reply).trim() : fixed.message;
      const subject = ch === "email" ? fixed.subject : "";
      const reason = (who + (channel === "phone" ? " was unhappy on a phone call" : " sent an unhappy complaint by " + (UH_CH[channel] || channel)) + ": \"" + String(text || "").replace(/\s+/g, " ").slice(0, 200) + "\". A calm message to make it right. It's never sent on its own: nothing goes until you approve it.").slice(0, 600);
      const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Make it right with " + who + " (unhappy " + (channel === "phone" ? "on a call" : "on " + (UH_CH[channel] || channel)) + ")").slice(0, 200), reason, params: { kind: "make_it_right", source: "unhappy", from: channel, contact_id: contactId, contact_name: who, channel: ch, send_type: INBOX_CHANNELS[ch].send, subject, message, inbound: String(text || "").slice(0, 1000), ...(msgId ? { message_id: String(msgId).slice(0, 120) } : {}), label }, status: "pending" }]).catch(() => []);
      if (row) card = row.id; else why = "it couldn't be saved";
    }
  }
  const r = await notify(env, unhappyText({ who, channel, text, phone, card: !!card, why, earlier: !!fresh }), { urgent: true, alert: true, settings }).catch((e) => ({ sent: false, reason: String((e && e.message) || e).slice(0, 150) }));
  const alerted = !!(r && r.sent);
  // v472 read again right before saving (drafting and Telegram take seconds, and others may have been added). A record
  // that was never read is left as it is: writing over it would forget everyone else in it.
  const again = await secGetStrict(env, UH_KEY).catch(() => ({ ok: false })), base = again && again.ok ? again : cur;
  const cut = Date.now() - 30 * 864e5;
  const items = Object.fromEntries(Object.entries(unhappyItems(base)).filter(([, v]) => Date.parse((v && v.at) || 0) > cut).slice(-(UH_KEEP - 1)));
  items[person] = { at: fresh ? prev.at : new Date().toISOString(), alerted: alerted ? new Date().toISOString() : null, card: card || null, channel, message_id: String(msgId || "").slice(0, 120) };
  // v469 (PREMIUM 13b) one line per alert, kept 70 days, so "Unhappy customers looked after" can count the month's alerts
  const lcut = Date.now() - UH_LOG_DAYS * 864e5;
  const log = (Array.isArray(base.value && base.value.log) ? base.value.log : []).filter((x) => x && Date.parse(x.at || 0) > lcut).slice(-(UH_LOG_KEEP - 1));
  if (!fresh) log.push({ at: new Date().toISOString(), card: card || null, channel });
  const put = () => secPut(env, UH_KEY, { items, log }).catch(() => false);
  if (!base.ok || ((await put()) === false && (await put()) === false)) console.error("unhappy customer record: this alert couldn't be saved, so their next message may alert again");
  if (card && !fresh && typeof askTy === "function") { const [row] = await select(env, "team_actions", "id=eq." + card + "&select=*&limit=1").catch(() => []); if (row) await inboxRemember(env, row, await askTy(env, row, { urgent: true, settings }).catch(() => null)).catch(() => {}); }
  if (!card && !fresh) return { alerted, card: null, none: why };
  return { handled: !!card && !fresh, alerted, card, ...(fresh ? { retried: true } : {}) };
}
// v469 (PREMIUM 13b) "Unhappy customers looked after" for the value report (Value, the report on the 1st and its email).
// alerts: the month's unhappy customer alerts (each make-it-right card the alert made that month, plus alerts that
// couldn't make a card, from the alert log). looked_after: how many of those cards the owner approved (so the message
// went); waiting or turned-down cards don't count. Client Commands only, every plan. Reads only: sends nothing, asks no
// AI. Throws when the cards can't be read (the report then waits); when only the alert log can't be read, alerts
// counts the cards alone and says so (log_unread).
async function unhappyMonth(env, { from, to } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.make_it_right&params->>source=eq.unhappy&created_at=gte." + encodeURIComponent(new Date(f).toISOString()) + "&select=id,status,params,created_at&order=created_at.desc&limit=1000");
  if (!Array.isArray(cards)) throw new Error("unhappy customer cards couldn't be read");
  const ids = new Set();
  let looked = 0;
  for (const a of cards) {
    if (!a || !a.params || a.params.kind !== "make_it_right" || a.params.source !== "unhappy") continue;
    const t = Date.parse(a.created_at || "") || 0;
    if (!(t >= f && t < e) || ids.has(String(a.id))) continue;
    ids.add(String(a.id));
    if (a.status === "done" || a.status === "sent") looked++;
  }
  let alerts = ids.size, logUnread = false;
  const cur = await secGetStrict(env, UH_KEY).catch(() => ({ ok: false }));
  if (cur && cur.ok) {
    const log = Array.isArray(cur.value && cur.value.log) ? cur.value.log : [];
    alerts += log.filter((x) => { const t = Date.parse((x && x.at) || "") || 0; return x && !x.card && t >= f && t < e; }).length;
  } else logUnread = true;
  return { alerts, looked_after: looked, ...(logUnread ? { log_unread: true } : {}) };
}
function unhappyMonthLine(d) {
  if (!d || !(d.alerts > 0)) return "";
  return d.looked_after + " of " + d.alerts + " got a make-it-right message";
}
