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
  /\b(we('ve| have| are)|we're) (currently )?(received|receiving|experiencing) (a (very )?((large|high|great|significant|higher than (usual|normal)) )?(number|volume|amount) of|an? (influx|high volume) of|many|lots of)\s+(new )?(enquiries|inquiries|emails|messages|requests|calls)\b/i
];
function isAutoReply(text, subject = "") {
  const t = String(subject || "") + "\n" + String(text || "");
  if (!t.trim()) return false;
  if (/^\s*(automatic reply|auto(matic)?[- ]?reply|out of office|autoreply)\b/i.test(String(subject || ""))) return true;
  const head = t.slice(0, 3000);
  if (AUTO_REPLY_RES.some((re, i) => (i === 0 || (i >= 3 && i <= 7) || i === 9) && re.test(head))) return true;
  // Softer signs ("thanks, we'll get back to you within 24 hours") only count when the person isn't actually engaging.
  if (/\?|\binterested\b|call me|give me a (call|ring)|\bbook\b|sounds (good|great)|let'?s (chat|talk)|tell me more|\bdemo\b/i.test(String(text || ""))) return false;
  return [...AUTO_REPLY_RES.slice(1, 3), AUTO_REPLY_RES[8]].some((re) => re.test(head));
}
