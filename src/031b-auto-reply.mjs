// v331 (58b2) The automatic-reply check is shared: the client inbox uses it (never draft an answer to an out-of-office
// or a "we got your message") and so does Studio's prospect reply watch. It lived in the acquisition module (032),
// which Studio keeps to itself; it lives here so that module can leave a client's build.
// v138: automatic replies (out of office, "thanks, we'll get back to you", ticket receipts, unmonitored inbox) are not
// real replies: no draft, no "replied" status, the follow-up sequence carries on until a person writes back.
var AUTO_REPLY_RES = [
  /\b(out of (the )?office|automatic reply|auto[- ]?reply|autoreply|auto[- ]?response|automated (response|reply|message)|away from (the|my) (office|desk)|on (annual |parental |maternity |sick )?leave|currently (away|out of the office|unavailable|on leave))\b/i,
  /\bthank(s| you)( so much)? for (taking the time to )?(your (email|message|enquiry|inquiry|e-mail)|contact(ing)?|getting in touch|reaching out|emailing|writing)\b[\s\S]{0,400}\b(we|i|our team|someone)(\s+\w+){0,3}\s+(will|'ll|aim to|endeavou?r to|try to)\b[\s\S]{0,80}\b(respond|reply|get back|be in touch|contact you|answer)\b[\s\S]{0,80}\b(as soon as (possible|we can)|within \d+|(business|working) (day|hour)s?|shortly|in due course|no longer than)/i,
  /\bwe('ve| have) received your (email|message|enquiry|inquiry)\b[\s\S]{0,200}\b(will|shortly|as soon as|within)\b/i,
  /\b(this|the) (mailbox|inbox|email address) is (not monitored|unmonitored|no longer (in use|monitored|active))\b/i,
  /\b(ticket|case|reference|request) (number|no\.?|#|id)\b[\s\S]{0,120}\b(received|created|logged|assigned)\b|\b(received|created|logged)\b[\s\S]{0,80}\b(ticket|case) (number|no\.?|#)/i,
  /\b(i('m| am)|we('re| are)) (currently )?(out|away|travelling|traveling)\b[\s\S]{0,120}\b(return|back)\b/i,
  // v179 bounces, no-reply robots and holiday closures are not people writing back either
  /\b(delivery status notification|delivery has failed|mail delivery (failed|subsystem)|undeliverable|could not be delivered|message (was )?not delivered|address not found|recipient address rejected|mailbox (unavailable|full|not found))\b/i,
  /\b(please )?do not reply to this (email|message|e-?mail)\b|\bthis is an? (automated|automatic|auto-generated|system[- ]generated) (email|message|notification|response)\b|\bthis (email|message) was (sent|generated) automatically\b/i,
  /\b(our )?(office|clinic|practice|salon|studio|business|we)( will be| is| are| 're)? (closed|closing)\b[\s\S]{0,160}\b(christmas|holiday|holidays|festive|new year|summer|break|public holiday|reopen|re-open|return)\b/i,
  // v285 bulk acknowledgements ("we have received a number of enquiries and will respond within 24 hours") are automatic
  // even when the template also has a question or a "book a tour" link, which used to make them count as real replies.
  /\b(we('ve| have| are)|we're) (currently )?(received|receiving|experiencing) (a (very )?((large|high|great|significant|higher than (usual|normal)) )?(number|volume|amount) of|an? (influx|high volume) of|many|lots of)\s+(new )?(enquiries|inquiries|emails|messages|requests|calls)\b/i,
  // v391 (SHOULD 83) business-hours notices: "emails received outside business hours are answered the next business day"
  // (index 10, always automatic) and "our office hours are 9 to 5, we'll respond during those hours" (index 11, only
  // when the person isn't engaging)
  /\b(emails?|messages?|enquiries|inquiries|e-mails?)( (received|sent))? (after|outside( of)?|out of|after our) (our |normal |usual )?(business|office|opening|working|trading) hours\b[\s\S]{0,200}\b(next|following) (business|working|trading) day\b/i,
  /\b(our|the) (office|business|opening|working|trading|reception) hours are\b[\s\S]{0,240}\b(we|i|our team|someone)( will|'ll| aim to)\b[\s\S]{0,80}\b(respond|reply|get back|be in touch|answer|return)\b/i
];
function isAutoReply(text, subject = "") {
  const t = String(subject || "") + "\n" + String(text || "");
  if (!t.trim()) return false;
  if (/^\s*(automatic reply|auto(matic)?[- ]?reply|out of office|autoreply)\b/i.test(String(subject || ""))) return true;
  const head = t.slice(0, 3000);
  if (AUTO_REPLY_RES.some((re, i) => (i === 0 || (i >= 3 && i <= 7) || i === 9 || i === 10) && re.test(head))) return true;
  // Softer signs ("thanks, we'll get back to you within 24 hours") only count when the person isn't actually engaging.
  if (/\?|\binterested\b|call me|give me a (call|ring)|\bbook\b|sounds (good|great)|let'?s (chat|talk)|tell me more|\bdemo\b/i.test(String(text || ""))) return false;
  return [...AUTO_REPLY_RES.slice(1, 3), AUTO_REPLY_RES[8], AUTO_REPLY_RES[11]].some((re) => re.test(head));
}
// v391 (SHOULD 83, Ty 18 Dec) Only a person writing back is a reply. A GoHighLevel message counts only when it came in
// (direction inbound) on a channel a person writes on (email, text, Facebook, Instagram, WhatsApp, Google, live chat),
// has something in it, and isn't an automatic reply (checked on the email's subject too, where GoHighLevel keeps it in
// meta.email.subject). Opens, link clicks, bounces, call logs, notes, workflow and other activity entries never count.
var REPLY_NOT_TYPE = /ACTIVITY|CALL|VOICEMAIL|NOTE|COMMENT|INTERNAL|INFO|CAMPAIGN|REVIEW|PAYMENT|INVOICE|APPOINTMENT|OPPORTUNITY|EVENT|OPEN|CLICK|BOUNCE|UNSUBSCRIB|DELIVER|SYSTEM|WORKFLOW|TASK/i;
function replyMsgType(m) { const t = m && (m.messageType ?? m.type ?? m.channel); return typeof t === "string" ? t : ""; }
function replyMsgSubject(m) { return String((m && m.meta && m.meta.email && m.meta.email.subject) || (m && m.subject) || ""); }
// "real" (a person wrote back), "auto" (an automatic reply: out of office, "we got your message", a bounce, a
// business-hours notice) or "not_message" (an open, a click, activity, or nothing in it)
function replyKind(m) {
  if (!m || typeof m !== "object" || m.direction !== "inbound") return "not_message";
  const ty = replyMsgType(m);
  if (ty && REPLY_NOT_TYPE.test(ty)) return "not_message";
  if (m.meta && m.meta.email && m.meta.email.event) return "not_message";
  const text = String(m.body ?? m.text ?? "").trim(), subject = replyMsgSubject(m);
  if (!text && !subject.trim()) return "not_message";
  return isAutoReply(text, subject) ? "auto" : "real";
}
function isRealReplyMsg(m) { return replyKind(m) === "real"; }
// true when one of the contact's recent GoHighLevel messages is a person writing back, false when none is, null when
// GoHighLevel couldn't be read (so a caller never decides on a guess)
async function contactHasRealReply(env, contactId, { convLimit = 3, msgLimit = 20 } = {}) {
  if (!contactId) return false;
  const conv = await req(env, "GET", "/conversations/search?" + q({ locationId: env.GHL_LOCATION_ID, contactId, limit: convLimit }), void 0, "2021-04-15").catch(() => null);
  if (!conv || typeof conv !== "object") return null;
  for (const c of conv.conversations || []) {
    if (!c || !c.id) continue;
    const m = await getMessages(env, c.id, msgLimit).catch(() => null);
    if (!m || typeof m !== "object") return null;
    const list = (m.messages && m.messages.messages) || m.messages || [];
    if (Array.isArray(list) && list.some((x) => isRealReplyMsg(x))) return true;
  }
  return false;
}
// Command's own tools may only mark a prospect "replied" when a person really wrote back (an open or a pack view is
// interest, not a reply). Returns null when it's fine, or the reason it isn't.
async function replyStatusRefusal(env, prospect) {
  if (!prospect || prospect.status === "replied") return null;
  const real = prospect.ghl_contact_id ? await contactHasRealReply(env, prospect.ghl_contact_id).catch(() => null) : false;
  if (real === true) return null;
  if (real === null) return "Couldn't check GoHighLevel for a reply from them just now, so the status stays " + (prospect.status || "as it is") + ". Try again later.";
  return "Only a person writing back counts as replied. Nothing from them in GoHighLevel is a real reply (an email open, a link click, a pack or demo view or an automatic reply doesn't count), so the status stays " + (prospect.status || "as it is") + ". The owner can mark it on the Prospects screen if they replied another way (a call or a DM).";
}
