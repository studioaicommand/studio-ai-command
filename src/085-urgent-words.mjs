// v423 (PREMIUM 4a) Urgent words that reach the owner straight away (seen in Jobber's AI receptionist). The owner
// lists the words that mean "now" for their business (burst pipe, flooded, no power, locked out) in Settings › Brand &
// features › Urgent words, saved by POST /settings { urgent_words: { words } } (owner only, like every setting).
// - Any SMS, Instagram or Facebook DM, email or GoHighLevel website chat the inbox handles that contains one of them
//   sends ONE urgent alert to the owner: Telegram any hour (quiet hours and "away" holds don't apply), and email to
//   the alert address when Telegram can't be reached. It says who, the channel, what they wrote (links made harmless),
//   which word matched and the number to ring them on. Nothing is sent to the customer by this, and the inbox goes on
//   to draft its reply exactly as it would have.
// - Once per conversation: a second message in the same conversation doesn't alert again for 3 days. If the alert
//   couldn't reach the owner at all, the next run tries again. If the list of earlier alerts can't be read, the alert
//   still goes (a repeat is better than a missed emergency), and it isn't saved over the list.
// - Words match whole words or phrases, any case ("flooded" matches "Flooded!" but not "unflooded").
// - v424 (4b) A phone call the phone receptionist took whose summary, or what the caller said on it, has one of them
//   sends the same alert ("on a phone call", what was said, the word, the number to ring), once per caller (the same
//   key the call is filed under) for 3 days. The very first quiet sync, which only files old calls, never alerts.
// - v425 (4c) A chat with the Command's own website receptionist where the visitor writes one of them sends the same
//   alert ("on your website chat", what they wrote, the word, their number if they've left one), once per chat for 3
//   days. Only the visitor's own words count, never the receptionist's; a preview chat never alerts. Receptionists Studio
//   runs for its clients aren't covered (those words belong to each client's own Command).
var UW_KEY = "urgent_alerts", UW_MAX = 30, UW_QUIET_MS = 3 * 864e5, UW_KEEP = 300;
var UW_CH_WORD = { sms: "SMS", ig: "Instagram", fb: "Facebook", chat: "website chat", email: "email", phone: "a phone call", site: "your website chat" };
function urgentWordsClean(list) {
  const raw = Array.isArray(list) ? list : String(list || "").split(/[\n,;]+/);
  const out = [];
  for (const w of raw) {
    const t = String(w || "").normalize("NFKC").replace(/<[^>]*>/g, " ").replace(/[^\p{L}\p{N}\s'\-]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40);
    if (t.length >= 2 && !out.includes(t)) out.push(t);
    if (out.length >= UW_MAX) break;
  }
  return out;
}
function urgentWordsFor(settings) { const u = settings && settings.urgent_words; return urgentWordsClean(u && typeof u === "object" ? u.words : []); }
function urgentMatch(text, words) {
  const t = " " + String(text || "").normalize("NFKC").toLowerCase().replace(/[\u2019\u2018]/g, "'") + " ";
  for (const w of words || []) {
    const re = new RegExp("(^|[^\\p{L}\\p{N}])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "($|[^\\p{L}\\p{N}])", "iu");
    if (re.test(t)) return w;
  }
  return null;
}
function urgentText({ who, channel, text, word, phone }) {
  const clean = typeof leadDefang === "function" ? leadDefang(text) : String(text || "").replace(/https?:\/\//gi, "hxxp://");
  const said = clean.replace(/\s+/g, " ").trim();
  return "\u{1F6A8} <b>Urgent: " + esc(who) + " on " + esc(UW_CH_WORD[channel] || channel) + "</b>\n" + (channel === "phone" ? "On the call" : "They wrote") + ": \u201C" + esc(said.slice(0, 400)) + (said.length > 400 ? "\u2026" : "") + "\u201D\n\nUrgent word: " + esc(word) + "\n" + (phone ? "Ring them: " + esc(phone) : channel === "site" ? "No phone number yet. If they leave one, it comes to you as a website enquiry." : "No phone number on their contact; reply in the conversation.") + (channel === "phone" ? "\n\nThe call is filed in Phone calls as normal. You won't get this again for this caller for 3 days." : channel === "site" ? "\n\nYour website receptionist is still answering them as normal. You won't get this again for this chat for 3 days." : "\n\nCommand is still answering them as normal. You won't get this again for this conversation for 3 days.");
}
async function urgentInbox(env, { settings, channel, contactId, conversationId, text, msgId }) {
  const words = urgentWordsFor(settings);
  if (!words.length) return null;
  const word = urgentMatch(text, words);
  if (!word) return null;
  return urgentSend(env, { settings, key: "c:" + String(conversationId || contactId || msgId), channel, contactId, text, word, msgId });
}
// v424 (4b) a phone call: the summary and the caller's own words (never the receptionist's) are checked; the alert
// shows the summary (or the caller's words when there is no summary) and goes once per caller for 3 days.
var UW_BOT_ROLES = /^(bot|agent|assistant|ai|system|receptionist|voice ?ai)$/i;
function urgentCallerWords(transcript) {
  if (!Array.isArray(transcript)) return "";
  return transcript.filter((x) => x && typeof x === "object" && !UW_BOT_ROLES.test(String(x.role || x.speaker || x.type || "").trim())).map((x) => String(x.content || x.text || x.message || "")).join(" ").slice(0, 4000);
}
async function urgentCall(env, { settings, log, c, who }) {
  if (!log) return null;
  const words = urgentWordsFor(settings);
  if (!words.length) return null;
  const summary = String(log.summary || "").trim(), caller = urgentCallerWords(log.transcript);
  const word = urgentMatch(summary, words) || urgentMatch(caller, words);
  if (!word) return null;
  return urgentSend(env, { settings, key: "phone:" + String(log.contactId || log.fromNumber || log.id), channel: "phone", contact: c || null, who, phone: (c && c.phone) || log.fromNumber || "", text: summary || caller, word, msgId: "call:" + log.id });
}
// v425 (4c) the Command's own website receptionist (agent_clients mode "self"): the visitor's newest message is checked;
// who they are and their number come from the details they've left in the chat (none yet: "A website visitor").
async function urgentSiteChat(env, { c, session, text, lead, preview }) {
  if (!c || c.mode !== "self" || preview || !session) return null;
  const settings = await getSettings(env).catch(() => null);
  const words = urgentWordsFor(settings);
  if (!words.length) return null;
  const word = urgentMatch(text, words);
  if (!word) return null;
  const nm = String((lead && lead.name) || "").replace(/\s+/g, " ").trim();
  const who = (nm && typeof leadDefang === "function" ? leadDefang(nm) : nm).slice(0, 80) || "A website visitor";
  return urgentSend(env, { settings, key: "w:" + String(c.id || "none").slice(0, 60) + ":" + String(session).slice(0, 40), channel: "site", who, phone: (lead && lead.phone) || "", text, word, msgId: "wchat:" + String(session).slice(0, 40) });
}
async function urgentSend(env, { settings, key, channel, contactId, contact, who, phone, text, word, msgId }) {
  const cur = await secGetStrict(env, UW_KEY);
  const list = cur.ok && cur.value && typeof cur.value === "object" && cur.value.items && typeof cur.value.items === "object" ? cur.value.items : {};
  const prev = list[key];
  if (prev && Date.now() - Date.parse(prev.at || 0) < UW_QUIET_MS) return { skipped: "already alerted for this conversation" };
  let c = contact || null;
  if (!c && contactId) { try { c = (await getContact(env, contactId)); c = c && (c.contact || c); } catch (e) {} }
  who = who || (c && (c.contactName || [c.firstName, c.lastName].filter(Boolean).join(" ") || c.phone || c.email)) || "Someone";
  phone = String(phone || (c && c.phone) || "").replace(/[^\d+ ]/g, "").slice(0, 20);
  const r = await notify(env, urgentText({ who, channel, text, word, phone }), { urgent: true, alert: true, settings }).catch((e) => ({ sent: false, reason: String((e && e.message) || e).slice(0, 150) }));
  if (!r || !r.sent) return { error: "urgent alert didn't reach the owner (" + String((r && r.reason) || "no answer").slice(0, 120) + "); tried again on the next message" };
  if (cur.ok) {
    const cut = Date.now() - 30 * 864e5;
    const items = Object.fromEntries(Object.entries(list).filter(([, v]) => Date.parse((v && v.at) || 0) > cut).slice(-(UW_KEEP - 1)));
    items[key] = { at: new Date().toISOString(), word, channel, message_id: String(msgId || "").slice(0, 120) };
    await secPut(env, UW_KEY, { items }).catch(() => false);
  }
  return { alerted: true, word, via: r.via || "telegram" };
}
