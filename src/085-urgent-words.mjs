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
// - Next: phone call summaries (4b) and the website receptionist's own chats (4c).
var UW_KEY = "urgent_alerts", UW_MAX = 30, UW_QUIET_MS = 3 * 864e5, UW_KEEP = 300;
var UW_CH_WORD = { sms: "SMS", ig: "Instagram", fb: "Facebook", chat: "website chat", email: "email" };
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
  return "\u{1F6A8} <b>Urgent: " + esc(who) + " on " + esc(UW_CH_WORD[channel] || channel) + "</b>\nThey wrote: \u201C" + esc(said.slice(0, 400)) + (said.length > 400 ? "\u2026" : "") + "\u201D\n\nUrgent word: " + esc(word) + "\n" + (phone ? "Ring them: " + esc(phone) : "No phone number on their contact; reply in the conversation.") + "\n\nCommand is still answering them as normal. You won't get this again for this conversation for 3 days.";
}
async function urgentInbox(env, { settings, channel, contactId, conversationId, text, msgId }) {
  const words = urgentWordsFor(settings);
  if (!words.length) return null;
  const word = urgentMatch(text, words);
  if (!word) return null;
  const key = "c:" + String(conversationId || contactId || msgId);
  const cur = await secGetStrict(env, UW_KEY);
  const list = cur.ok && cur.value && typeof cur.value === "object" && cur.value.items && typeof cur.value.items === "object" ? cur.value.items : {};
  const prev = list[key];
  if (prev && Date.now() - Date.parse(prev.at || 0) < UW_QUIET_MS) return { skipped: "already alerted for this conversation" };
  let c = null;
  try { c = (await getContact(env, contactId)); c = c && (c.contact || c); } catch (e) {}
  const who = (c && (c.contactName || [c.firstName, c.lastName].filter(Boolean).join(" ") || c.phone || c.email)) || "Someone";
  const phone = c && c.phone ? String(c.phone).replace(/[^\d+ ]/g, "").slice(0, 20) : "";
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
