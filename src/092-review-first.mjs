// v444 (PREMIUM 11a) "How did we go?" before the review ask. Client Commands only (Studio's own review request is
// unchanged), every plan. In Settings › Message replies the owner has "Ask how it went first" (on unless switched off).
// When a job or visit is marked done in GoHighLevel (the inbox webhook with event = review), the first message is no
// longer the review ask: it is ONE short "how did we go? reply with a number from 1 to 5" text (or email when texts
// aren't switched on, or there's no mobile), in the owner's name, with no link. It goes through the review request
// setting as before: Approve first (an approval card on Telegram and in Command) or Auto-send.
// - The Google review link follows ONCE, for everyone, whatever they answer (no gating):
//   - a short answer ("5!", "4 thanks", "2, the wait was long") gets a thank-you with the link as its own card, and
//     no other reply is drafted for it;
//   - a longer answer or a question gets the inbox's usual reply draft with the link added at the end (a message
//     handed to the owner gets the thank-you card beside it);
//   - no answer 2 days after the question went: the thank-you with the link (9am to 6pm on the client's clock).
//   With the GoHighLevel review workflow (the default), the link step adds the "ask-for-review" tag instead, so the
//   client's own branded GoHighLevel ask goes out then (and Command's 9-day nudge still follows on from that).
//   v476 (SHOULD 102) that tag messages the customer, so with review requests on "Approve first" it is ONE approval
//   card (ghl_tags, kind review_tag) and the tag goes on only when the owner approves; also with this question switched
//   off (inboxReview). Auto-send tags straight away, as before. One card a person, ever: its id is made from the
//   contact, so two webhooks at once can't make two. Approving re-reads the person first (opted out, already asked or
//   already left a review: no tag; can't be read, or GoHighLevel down: the card stays waiting).
// - v485 (SHOULD 108) on Auto-send, a question or link that couldn't go because GoHighLevel couldn't be asked, or the
//   database couldn't save it, waits as a card and the owner is asked once on Telegram; nothing tries it again by itself.
// - v486 (SHOULD 109) a job marked done while GoHighLevel or the database can't answer is remembered and asked for in the
//   hourly run instead of being lost (reviewLater below).
// - v487 (SHOULD 110) on Auto-send, an answer whose link GoHighLevel didn't confirm (it may have gone) or turned down counts as
//   answered: the owner has the one note, and the inbox's usual reply doesn't go out as well. The same when GoHighLevel
//   didn't confirm the review tag: the hourly run tries the tag again, reading the contact first. The same answer coming
//   back under another id (the webhook's stand-in id, then the hourly sweep's real one) isn't a new message.
// - v489 (SHOULD 112) a tag GoHighLevel keeps refusing is tried for 2 days, then the owner is told once who wasn't asked
//   and nothing more is tried (rfTagTell below).
// - v490 (SHOULD 113) a short answer whose link can't be made just now (GoHighLevel can't be read, or the database can't be
//   read or can't save the card) counts as answered too: no usual reply, and the thank-you with the link goes in the hourly
//   run. When the database can't even say whether they were asked, or can't take the answer, the message is kept and the
//   next sweep looks again (rfHold), like any message that couldn't be handled. A long answer or a question still gets its reply.
// - v494 (SHOULD 116) review requests that couldn't be made are told to the owner in ONE note a day at most, at 5pm there,
//   with everyone named and why (rvNoteText below).
// - v495 (SHOULD 117) a link (or, on Approve first, the review tag's card) that can't be made because GoHighLevel can't read
//   the contact is tried for 2 days like a refused tag, then its customer is in that same note (rfWait below).
// - v501 (NICE 121) jobs marked done while Command's whole database is down are told in one note that people are added to
//   (reviewUntold below).
// - Still once per person: never a second question (the earlier review cards and the contact's review tags are
//   checked first; if they can't be read nothing is sent), never a second link (remembered, and the cards are checked).
// - Nobody who asked not to be contacted, or can't be reached; then it falls back to the old way.
// - v445 (11b1) A low answer, a score of 1 to 3 ("2, the wait was long"), or unhappy words with no score at all
//   ("pretty disappointed", "the staff were rude"; a 4 or 5 is never low, "not bad" isn't unhappy), reaches the owner
//   straight away: ONE urgent alert (Telegram any hour, emailed to the alert address when Telegram can't be reached)
//   with who, the score, what they wrote (links made harmless) and the number to ring, and ONE make-it-right message
//   in the owner's name as an approval card (sorry it wasn't what they hoped, thanks for telling us, open to a quick
//   chat; no offer, no link, never about reviews). That card is never sent on its own, not even with review requests
//   on Auto-send, and never goes through Approve all or Autopilot. The answer is handled there: no other reply is
//   drafted for it. The review link still goes ONCE, exactly as for everyone (no gating). Once per person: a second
//   message never alerts again, an earlier make-it-right card in the last 30 days stops a second (if those cards can't
//   be read, none is drafted and the alert says so), and an alert that couldn't reach the owner is tried again hourly.
//   v458 (red team R42) the first answer to a question claims it with one insert that does nothing if it's already there
//   (team_settings key rf_answer:<contact>:<question card>), before anything is drafted or sent. Two answers arriving
//   together used to both read the same review_first record and both run the low-answer path: two urgent alerts that
//   contradicted each other ("It's the next card" and "I couldn't draft a private message this time"), and with a busy
//   database two make-it-right cards and two review links. Only the claimer handles the answer; the other is the
//   person's next message, answered as usual, exactly as when it arrives a moment later. The claim row also keeps
//   whether the owner was told and which card was made, and the hourly retry reads it, so a later save of the
//   review_first record (by another person's answer) can't make it alert again.
var RF_KEY = "review_first", RF_CLAIM = "rf_answer:";
const rfClaimKey = (cid, askId) => RF_CLAIM + String(cid).slice(0, 80) + ":" + String(askId || "").slice(0, 80);
async function rfClaimRead(env, key) {
  const rows = await select(env, "team_settings", "key=eq." + encodeURIComponent(key) + "&select=value&limit=1");
  if (!Array.isArray(rows)) throw new Error("the answer claim couldn't be read");
  return (rows[0] && rows[0].value) || null;
}
// A card's id made from the contact: two runs at once, or a save that landed without answering, can't make a second one
async function reviewCardId(what, cid) {
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(what + ":" + cid)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return h.slice(0, 8) + "-" + h.slice(8, 12) + "-5" + h.slice(13, 16) + "-a" + h.slice(17, 20) + "-" + h.slice(20, 32);
}
const reviewTagId = (cid) => reviewCardId("review_tag", cid);
const reviewTags = (ct) => (ct.tags || []).map((x) => String(x).toLowerCase());
const reviewCanReach = (ct) => !!((ct.phone && wbCanContact(ct, "sms")) || (ct.email && wbCanContact(ct, "email")));
// The card. why(name) is what happened; retry: an unreadable contact is an error (the caller tries again) rather than a
// card with no name on it (approving checks the contact again either way).
async function reviewTagAsk(env, { cid, settings, why, retry = false, msgId = null, again = false }) {
  let ct = null, said = "";
  try { ct = (await getContact(env, cid))?.contact || null; } catch (e) { ct = null; if (retry && ghlGone(e)) return { skipped: "that contact isn't in GoHighLevel any more" }; said = rvWhy(e); }
  if (!ct && retry) return { error: "couldn't read the contact", said };
  if (ct) {
    const tags = reviewTags(ct);
    if (tags.includes(REVIEW_TAG) || tags.includes(REVIEW_LEFT)) return { skipped: "already asked for a review" };
    if (!reviewCanReach(ct)) return { skipped: "can't be contacted" };
  }
  const name = ct && rfName(ct) !== "them" ? rfName(ct) : "a customer";
  const reason = (why(name === "a customer" ? "This customer" : name) + " Approving adds the " + REVIEW_TAG + " tag, and your GoHighLevel review workflow then sends them the request in its own words. Everyone is asked once.\n\nNothing is sent until you approve it.").slice(0, 600);
  let row;
  try { [row] = await insertIgnore(env, "team_actions", [{ id: await reviewTagId(cid), department: "head_of_sales", type: "ghl_tags", title: ("Google review request to " + name).slice(0, 200), reason, params: { kind: "review_tag", add: [REVIEW_TAG], contact_id: cid, contact_name: name, ...(msgId ? { message_id: msgId } : {}) }, status: "pending" }], "id") || []; }
  catch { return { error: "could not save", retry: true, why: "db" }; }
  if (!row) return (again && await reviewLost(env, { type: "ghl_tags", id: await reviewTagId(cid), settings })) || { skipped: "their review request card was already made" };
  await askTy(env, row, { settings }).catch(() => null);
  return { queued: true, review: true };
}
// The owner approved it: the tag goes on, unless something changed while the card waited.
async function reviewTagSend(env, p) {
  const later = (m) => Object.assign(new Error(m), { retryable: true });
  if (!p.contact_id) throw new Error("There's no contact on this card, so nothing was sent.");
  let ct = null;
  try { ct = (await getContact(env, p.contact_id))?.contact || null; } catch { ct = null; }
  if (!ct || typeof ct !== "object") throw later("Couldn't read this contact in GoHighLevel, so no review request went. Approve it again in a minute.");
  const tags = reviewTags(ct);
  if (tags.includes(REVIEW_LEFT)) throw new Error("Not sent: they've already left a Google review.");
  if (tags.includes(REVIEW_TAG)) return { ok: true, note: "They already had the " + REVIEW_TAG + " tag, so nothing new was sent." };
  if (!reviewCanReach(ct)) throw new Error("Not sent: they've opted out, bounced or are on do-not-disturb since this was drafted. Nothing went to them.");
  try { await addTags(env, p.contact_id, [REVIEW_TAG]); } catch { throw later("GoHighLevel didn't take the " + REVIEW_TAG + " tag just now, so no review request went. Approve it again in a minute."); }
  return { ok: true, tagged: REVIEW_TAG };
}
var RF_WAIT_DAYS = 2, RF_ANSWER_DAYS = 14, RF_MAX_RUN = 10;
const rfOn = (cfg) => !cfg || cfg.review_first !== "off";
async function rfState(env) {
  const [row] = await select(env, "team_settings", `key=eq.${RF_KEY}&select=value&limit=1`);
  const s = (row && row.value) || {};
  s.people = s.people && typeof s.people === "object" ? s.people : {};
  return s;
}
async function rfSave(env, s) {
  const cut = Date.now() - 90 * 864e5;
  for (const [k, v] of Object.entries(s.people)) if (!v || (Date.parse(v.asked || v.linked || v.tag_first || v.wait_first || "") || 0) < cut) delete s.people[k];
  await upsert(env, "team_settings", [{ key: RF_KEY, value: s, updated_at: new Date().toISOString() }], "key");
}
function rfWho(inst) {
  const owner = String((inst && (inst.owner_first || String(inst.owner_name || "").split(" ")[0])) || "").trim().slice(0, 40);
  const biz = String((inst && inst.business_name) || "").trim().slice(0, 80);
  return { owner, biz };
}
function rfChannel(ct, cfg) {
  if (!ct) return null;
  if (ct.phone && cfg.sms_live && cfg.sms !== "off" && wbCanContact(ct, "sms")) return "sms";
  if (ct.email && wbCanContact(ct, "email")) return "email";
  return null;
}
const rfFirst = (ct) => String((ct && (ct.firstName || String(ct.contactName || "").split(" ")[0])) || "").trim().slice(0, 40);
const rfName = (ct) => ((ct && ([ct.firstName, ct.lastName].filter(Boolean).join(" ") || ct.contactName)) || "them").slice(0, 80);
function rfAskMessage({ channel, first, owner, biz }) {
  const hi = "Hi " + (first || "there") + ",";
  const from = biz ? (owner ? " it's " + owner + " from " + biz + "." : " it's " + biz + ".") : "";
  if (channel === "email") return { subject: "How did we go" + (first ? ", " + first : "") + "?", message: hi + "\n\nThanks for choosing " + (biz || "us") + ". How did we go? Just reply with a number from 1 to 5 (5 is great), and anything you'd like us to know." + (owner ? "\n\n" + owner : "") };
  return { subject: "", message: hi + from + " Thanks for choosing us! How did we go? Just reply with a number from 1 to 5 (5 is great)." };
}
const rfLinkLine = (link) => "If you have a minute, a quick Google review would really help us:\n" + link;
function rfLinkMessage({ channel, first, owner, biz, link, answered }) {
  const open = answered ? "Thanks so much for letting us know" + (first ? ", " + first : "") + "." : "Hi " + (first || "there") + ", thanks again for choosing " + (biz || "us") + ".";
  const body = open + " " + rfLinkLine(link);
  if (channel === "email") return { subject: "Thank you" + (first ? ", " + first : ""), message: body + (owner ? "\n\n" + owner : "") };
  return { subject: "", message: body + (owner ? "\n" + owner : "") };
}
// A short answer to the 1 to 5 question: no question mark and a few words at most ("5!", "4 thanks", "2, the wait was long")
function rfShortAnswer(text) {
  const t = String(text || "").trim();
  if (!t || /\?/.test(t)) return false;
  return t.split(/\s+/).length <= 8;
}
// v445 (11b1) the score in their answer (the first 1 to 5 on its own: "2, the wait was long", "4/5", "5!"; never part of
// 10, 30, 2pm or 3:30), and whether the answer is a low one: 1 to 3, or unhappy words when there's no score
function rfScore(text) {
  const m = String(text || "").match(/(?:^|[^\d.:\/])([1-5])(?:\s*(?:\/|out of)\s*5)?(?![\d.:,]\d|\d|\s*(?:am|pm|hours?|hrs?|mins?|minutes?|days?|weeks?)\b)/i);
  return m ? +m[1] : null;
}
var RF_UNHAPPY = /\b(disappoint(?:ed|ing)|unhappy|not (?:happy|great|good|impressed|satisfied)|terrible|awful|horrible|rude|worst|appalling|unacceptable|poor|upset|angry|furious|complain(?:t|ed)?|never again|waste of|let down|ruined)\b|(?<!not )\bbad\b/i;
function rfLow(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  const score = rfScore(t);
  if (score) return score <= 3 ? { score } : null;
  return RF_UNHAPPY.test(t) ? { score: null } : null;
}
function rfMakeRightMessage({ channel, first, owner, biz }) {
  if (channel === "email") return { subject: "I'm sorry" + (first ? ", " + first : ""), message: "Hi " + (first || "there") + ",\n\nThank you for telling us how it went. I'm so sorry it wasn't what you hoped. Would you be open to a quick chat so I can make it right? Just reply here, or let me know a good time to call." + (owner ? "\n\n" + owner : "") };
  const from = biz ? (owner ? " it's " + owner + " from " + biz + "." : " it's " + biz + ".") : "";
  return { subject: "", message: "Hi " + (first || "there") + "," + from + " I'm so sorry it wasn't what you hoped, and thank you for telling me. Would you be open to a quick chat so I can make it right?" };
}
function rfLowText({ name, score, text, phone, card, why }) {
  const clean = (typeof leadDefang === "function" ? leadDefang(text) : String(text || "").replace(/https?:\/\//gi, "hxxp://")).replace(/\s+/g, " ").trim();
  return "\u26A0\uFE0F <b>" + esc2(name) + (score ? " scored their visit " + score + " out of 5" : " wasn't happy with their visit") + "</b>\nThey wrote: \u201C" + esc2(clean.slice(0, 400)) + (clean.length > 400 ? "\u2026" : "") + "\u201D\n\n" +
    (card ? "I've drafted a private message to make it right. It's the next card: nothing is sent until you approve it." : "I couldn't draft a private message this time (" + esc2(why || "unknown") + ").") +
    "\n" + (phone ? "Ring them: " + esc2(phone) : "No phone number on their contact.") + "\n\nTheir Google review link still goes once, like everyone's. You won't get this alert again for them.";
}
async function rfMakeRight(env, { cid, cfg, inst, settings, text, msgId, s, score, claim }) {
  const me = s.people[cid] || (s.people[cid] = {});
  const low = me.low || (me.low = { at: new Date().toISOString(), score: score || null, text: String(text || "").slice(0, 500), ...(msgId ? { msg: msgId } : {}) });
  // v458 (R42) what the claim row says wins over this copy of the record: told once, and the card that was made
  let cv = null;
  if (claim) { try { cv = await rfClaimRead(env, claim); } catch { return { error: "couldn't read whether the owner was told" }; } }
  if (cv && cv.low) { if (cv.low.card && !low.card) low.card = cv.low.card; if (cv.low.alerted && !low.alerted) low.alerted = cv.low.alerted; if (cv.low.alerted) low.asked = true; }
  if (low.alerted) return { skipped: "the owner was already told" };
  let ct = null;
  try { ct = (await getContact(env, cid))?.contact || null; } catch { ct = null; }
  const name = ct ? rfName(ct) : "A customer", first = rfFirst(ct);
  const phone = String((ct && ct.phone) || "").replace(/[^\d+ ]/g, "").slice(0, 20);
  let row = null, why = "";
  if (low.card) row = { id: low.card };
  else if (low.none) why = low.none;
  else {
    const prior = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.make_it_right&params->>contact_id=eq." + encodeURIComponent(cid) + "&select=id,status,created_at&limit=10").catch(() => null);
    const channel = rfChannel(ct, cfg);
    if (!Array.isArray(prior)) why = "couldn't check for an earlier one, so none was drafted";
    else if (prior.some((a) => Date.now() - (Date.parse(a.created_at || "") || 0) < 30 * 864e5)) { why = "one was already drafted for them this month"; low.none = why; }
    else if (!ct) why = "couldn't read their contact";
    else if (!channel) { why = "they can't be messaged by text or email"; low.none = why; }
    else {
      const { owner, biz } = rfWho(inst);
      const { subject, message } = rfMakeRightMessage({ channel, first, owner, biz });
      const reason = (name + " answered how did we go" + (score ? " with a " + score + " out of 5" : "") + ": \"" + String(text || "").slice(0, 200) + "\". A private message to say sorry and offer a quick chat. It's never sent on its own, even with review requests on Auto-send: nothing goes until you approve it.").slice(0, 600);
      [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Make it right with " + name + (score ? " (scored " + score + " of 5)" : " (unhappy with their visit)")).slice(0, 200), reason, params: { kind: "make_it_right", source: "review_first", score: score || null, contact_id: cid, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message, inbound: String(text || "").slice(0, 1000), ...(msgId ? { message_id: msgId } : {}) }, status: "pending" }]).catch(() => []);
      if (row) low.card = row.id; else why = "it couldn't be saved";
    }
  }
  const r = await notify(env, rfLowText({ name, score: low.score, text: low.text || text, phone, card: !!row, why }), { urgent: true, alert: true, settings }).catch((e) => ({ sent: false, reason: String((e && e.message) || e).slice(0, 150) }));
  if (r && r.sent) low.alerted = new Date().toISOString();
  if (row && row.params && !low.asked) { low.asked = true; await inboxRemember(env, row, await askTy(env, row, { urgent: true, settings }).catch(() => null)).catch(() => {}); }
  if (claim) await upsert(env, "team_settings", [{ key: claim, value: { ...(cv || {}), cid, low: { at: low.at, card: low.card || null, alerted: low.alerted || null, ...(low.none ? { none: low.none } : {}) } }, updated_at: new Date().toISOString() }], "key").catch(() => {});
  return { alerted: !!(r && r.sent), card: low.card || null, ...(why ? { none: why } : {}) };
}
async function rfAskCards(env, cid) {
  const rows = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.review&params->>contact_id=eq." + encodeURIComponent(cid) + "&select=id,status,params,created_at,decided_at&limit=20");
  if (!Array.isArray(rows)) throw new Error("review cards couldn't be read");
  return rows;
}
async function rfLinkCards(env, cid) {
  const rows = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.review_link&params->>contact_id=eq." + encodeURIComponent(cid) + "&select=id,status,params&limit=20");
  if (!Array.isArray(rows)) throw new Error("review link cards couldn't be read");
  return rows;
}
// The job-done webhook on a client copy with "Ask how it went first" on: the 1 to 5 question instead of the review ask.
// Returns null to leave it to the old way (Studio's own Command, switched off, no link set, can't be reached).
async function reviewFirstAsk(env, contactId, settings, { again = false } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || inst.unread) return { error: "couldn't read this business's profile", retry: true, why: "db" }; // v486 never taken for Studio's own
  if (!inst.custom) return null;
  const cfg = inboxSettings(settings);
  if (!rfOn(cfg) || cfg.reviews === "off") return null;
  if (cfg.review_flow === "command" && !cfg.review_link) return null;
  const cid = String(contactId || "");
  if (!cid) return null;
  let prior;
  try { prior = await rfAskCards(env, cid); } catch { return { error: "couldn't check for an earlier review request, so none was sent (never ask twice)", retry: true, why: "db" }; }
  if (prior.length) return (again && await reviewLost(env, { type: "ghl_followup", id: await reviewCardId("review_ask", cid), settings })) || { skipped: "already asked for a review" };
  let ct = null, gone = false, said = "";
  try { ct = (await getContact(env, cid))?.contact || null; } catch (e) { ct = null; gone = ghlGone(e); said = rvWhy(e); }
  if (gone) return { skipped: "that contact isn't in GoHighLevel any more" };
  // v486 (SHOULD 109) with the tag card (GoHighLevel's review workflow on Approve first) the owner still gets a card now;
  // every other way needs the contact, so it's asked for later
  if (!ct) return cfg.review_flow !== "command" && cfg.reviews !== "auto" ? null : { error: "couldn't read the contact", retry: true, why: "contact", said };
  const tags = (ct.tags || []).map((x) => String(x).toLowerCase());
  if (tags.includes(REVIEW_TAG) || tags.includes(REVIEW_LEFT)) return { skipped: "already asked for a review" };
  const channel = rfChannel(ct, cfg);
  if (!channel) return null;
  const { owner, biz } = rfWho(inst);
  const first = rfFirst(ct), name = rfName(ct);
  const { subject, message } = rfAskMessage({ channel, first, owner, biz });
  const reason = ("Job or visit marked done in GoHighLevel. Ask how it went first is on, so this asks " + (first || "them") + " for a score from 1 to 5. The Google review " + (cfg.review_flow === "command" ? "link" : "request") + " follows once" + (cfg.review_flow === "command" || cfg.reviews === "auto" ? " in the reply to" : ", as its own card for you to approve, after") + " their answer, or after " + RF_WAIT_DAYS + " days if they don't answer." + (cfg.reviews === "auto" ? "" : "\n\nNothing is sent until you approve it.")).slice(0, 600);
  const { row, ...no } = await reviewAskSave(env, cid, { department: "head_of_sales", type: "ghl_followup", title: ("Ask " + name + " how it went (1 to 5)").slice(0, 200), reason, params: { kind: "review", ask_first: true, first, flow: cfg.review_flow, contact_id: cid, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message }, status: "pending" });
  if (!row) return no;
  const s = await rfState(env).catch(() => null);
  if (s) { s.people[cid] = { asked: new Date().toISOString(), card: row.id }; await rfSave(env, s).catch(() => {}); }
  if (cfg.reviews === "auto") return { ...(await inboxAutoReview(env, row, settings)), ask_first: true }; // v485 (SHOULD 108) held by a blip: the owner is asked, once
  await inboxRemember(env, row, await askTy(env, row, { settings }).catch(() => null));
  return { queued: true, review: true, ask_first: true };
}
// v486 (SHOULD 109) the first card for a person (the 1 to 5 question or the review request). Its id comes from the contact,
// so the webhook and the hourly run at the same moment make one card between them.
async function reviewAskSave(env, cid, card) {
  let made;
  try { made = await insertIgnore(env, "team_actions", [{ id: await reviewCardId("review_ask", cid), ...card }], "id"); }
  catch { return { error: "could not save", retry: true, why: "db" }; }
  return Array.isArray(made) && made[0] ? { row: made[0] } : { skipped: "already asked for a review" };
}
// A card whose save landed without answering: it's waiting, but the owner was never shown it. They're shown it now, also on
// Auto-send (nothing goes by itself from here). Null when there's no such card.
async function reviewLost(env, { type, id, settings }) {
  let a;
  try { [a] = await select(env, "team_actions", "id=eq." + id + "&type=eq." + type + "&status=eq.pending&limit=1"); } catch { return { error: "couldn't read their card", retry: true, why: "db" }; }
  if (!a || a.id !== id || a.status !== "pending" || (a.params && a.params.tg_msg)) return null;
  if (Date.now() - (Date.parse(a.created_at || "") || 0) < 12e4) return { error: "their card is being made right now", retry: true, why: "db" };
  if (type === "ghl_followup" && inboxSettings(settings).reviews === "auto") await inboxAutoHeld(env, a, new Error("Command's database didn't answer when this was made, so it's waiting for you."), settings);
  else { const sent = await askTy(env, a, { settings }).catch(() => null); if (type === "ghl_followup") await inboxRemember(env, a, sent); }
  return { queued: true, review: true };
}
// v486 (SHOULD 109) A job marked done at a moment when the review ask couldn't be made (the contact couldn't be read, the
// earlier review cards couldn't be read, the card couldn't be saved, the message couldn't be written, or GoHighLevel didn't
// take the review tag) used to be lost for good, because the webhook comes once. Now the contact is noted (one row a person,
// review_later:<contact>, no names or words in it) and the hourly run asks again, 9am to 6pm on the business's clock, for 2
// days. Every try goes through inboxReview from the start with the settings of the day, so opted out, already asked, already
// reviewed and switched off all still count, and it's one ask a person at most. A message that was tried is never noted
// here: the card exists by then. If it still can't be made after 2 days the owner is told once, and nothing more is tried.
// v494 (SHOULD 116) the 2 days end at 5pm there, with everyone else's that day, so there's one note (rvNote below).
var RL_KEY = "review_later:", RL_HOURS = 48, RL_MAX_RUN = 10;
const rlRow = (cid) => "key=eq." + encodeURIComponent(RL_KEY + String(cid).slice(0, 80));
async function reviewLater(env, cid, r, settings) {
  const at = new Date().toISOString();
  for (let n = 1; ; n++) {
    try {
      const won = await insertIgnore(env, "team_settings", [{ key: RL_KEY + String(cid).slice(0, 80), value: { cid: String(cid), at, why: r.why || "", ...(r.said || r.why === "db" ? { said: r.said || "db" } : {}), ...(r.why === "tag" ? { tag: true } : {}) }, updated_at: at }], "key");
      // already noted for an earlier job: the first time counts, but remember that a tag may have been taken
      if (Array.isArray(won) && !won.length && r.why === "tag") { const [o] = await select(env, "team_settings", rlRow(cid) + "&select=value&limit=1"); if (o && o.value && !o.value.tag) await update(env, "team_settings", rlRow(cid), { value: { ...o.value, tag: true }, updated_at: at }); }
      return true;
    } catch (e) {
      console.error("review ask not noted (try " + n + "):", String((e && e.message) || e).slice(0, 150));
      if (n >= 3) break;
      await dbWait(n === 1 ? 300 : 900);
    }
  }
  await reviewUntold(env, { cid, tag: r.why === "tag", settings }).catch((e) => console.error("review ask not told:", String((e && e.message) || e).slice(0, 150))); // it can't even be noted: say so now
  return false;
}
const reviewWho = (env, p) => "\u2022 " + esc2(String(p.name || "A customer").slice(0, 60)) + (typeof qfGhlLink === "function" && qfGhlLink(env, p.cid) ? ": " + qfGhlLink(env, p.cid) : "");
const RV_LOOK = "GoHighLevel may still have sent its own review request, so look in Conversations before you ask ";
// The first `links` people with a link each, then the names of the rest on one line
function reviewWhoAll(env, people, links) {
  const shown = people.slice(0, Math.max(0, links)), rest = people.slice(shown.length);
  return { shown: shown.length, text: [...shown.map((p) => reviewWho(env, p)), ...(rest.length ? ["\u2022 " + (shown.length ? "and " + rest.length + " more: " : "") + esc2(rest.map((p) => String(p.name || "a customer").slice(0, 30)).join(", "))] : [])].join("\n") };
}
// The database is down, so nothing can be noted to try later. adds: the note is one Command can add people to (Telegram).
function reviewLaterText(env, people, adds) {
  const one = people.length === 1;
  return "\u2B50 <b>" + (one ? "A review request" : people.length + " review requests") + " couldn't be made</b>\n" + (one ? "A job was" : "Jobs were") + " marked done, but Command's database isn't answering, so it can't ask them how it went or try again later.\n\n" + reviewWhoAll(env, people, RV_NOTE_LINKS).text + "\n\n" +
    (people.some((p) => p.tag) ? RV_LOOK + "them yourself." : "Nothing was sent. If you'd like a review from " + (one ? "them" : "any of them") + ", ask them yourself.") +
    (adds ? "\n\nLook here again before you do: anyone else whose job is marked done in the next hour while it's down is added to this note, without another ping." : "");
}
// v501 (NICE 121) One note for everyone, not one a job. With the whole database down nothing can be kept there, and Cloudflare
// ends a webhook's work 30 seconds after its answer, so people can't be held for minutes without risking that nobody ever
// hears. So: each job marked done waits a few seconds (never past RL_GATHER_END_MS of its own webhook), the first to finish
// waiting takes everyone who came in meanwhile, and they go in ONE note. For the next hour anyone else is added to that same
// Telegram message, and the note says so. Someone already told isn't told again. When the note can't be changed (deleted, or it
// went by email) the new ones get a note of their own; when nothing gets through they're kept and are in the next one.
// Each webhook only uses its own timers and its own calls (Cloudflare lets no request wait on another's): what they share is
// this list. It lives in one running copy of the Command, so jobs that land on another copy get that copy's own note.
var RL_DOWN = {}, RL_GATHER_MS = 12e3, RL_GATHER_END_MS = 16e3, RL_ADD_MS = 36e5;
async function reviewUntold(env, { cid, tag, settings }) {
  const k = tgAlertKey(env), D = RL_DOWN[k] || (RL_DOWN[k] = { held: new Map(), told: new Map(), note: null, busy: null });
  const id = String(cid), T = Date.now();
  for (const [c, x] of D.told) if (T - x.at >= RL_ADD_MS) D.told.delete(c);
  if (D.told.has(id) && (!tag || D.told.get(id).tag)) return;
  const me = D.held.get(id) || { cid: id };
  if (tag) me.tag = true;
  D.held.set(id, me);
  // who it is, from GoHighLevel; asked already, reviewed, can't be messaged or deleted: not in the note, as in rlOver
  const look = (async () => {
    if (!enabled(env)) return; // v504 the keys couldn't be read either: told without the name
    let ct = null;
    try { ct = (await getContact(env, id))?.contact || null; } catch (e) { if (ghlGone(e)) D.held.delete(id); }
    if (!ct) return;
    if (reviewTags(ct).includes(REVIEW_TAG) || reviewTags(ct).includes(REVIEW_LEFT) || !reviewCanReach(ct)) D.held.delete(id);
    else if (rfName(ct) !== "them") me.name = rfName(ct);
  })().catch(() => {});
  await dbWait(Math.max(0, Math.min(+env.REVIEW_GATHER_MS || RL_GATHER_MS, (env.__at || T) + RL_GATHER_END_MS - T)));
  await Promise.race([look, dbWait(1500)]);
  for (let i = 0; D.busy && i < 40; i++) await dbWait(250); // one note at a time, so two can't change the same message out of order
  if (D.busy) for (const p of D.busy.people) if (!D.told.has(p.cid) && !D.held.has(p.cid)) D.held.set(p.cid, p); // whoever was sending was cut off: theirs go with mine
  while (D.held.size) {
    const people = [...D.held.values()].slice(0, RV_NOTE_MAX), busy = D.busy = { people };
    for (const p of people) D.held.delete(p.cid);
    const ok = await reviewUntoldSend(env, D, people, settings).catch(() => false);
    for (const p of people) if (ok) D.told.set(p.cid, { at: Date.now(), tag: !!p.tag }); else if (!D.held.has(p.cid)) D.held.set(p.cid, p);
    if (D.busy === busy) D.busy = null;
    if (!ok) return;
  }
}
// true: the owner has it
async function reviewUntoldSend(env, D, people, settings) {
  const note = D.note && Date.now() - D.note.at < RL_ADD_MS ? D.note : null;
  if (note) {
    const all = [...note.people.map((o) => ({ ...o, tag: o.tag || people.some((p) => p.cid === o.cid && p.tag) })), ...people.filter((p) => !note.people.some((o) => o.cid === p.cid))];
    if (all.length <= RV_NOTE_MAX) {
      const text = reviewLaterText(env, all, true);
      try {
        if (text !== note.text) await tg(env, "editMessageText", { chat_id: note.chat, message_id: note.id, text: tgPlain(text).slice(0, 3900), parse_mode: "HTML", disable_web_page_preview: true });
        Object.assign(note, { people: all, text });
        return true;
      } catch (e) { console.error("review note not added to:", String((e && e.message) || e).slice(0, 150)); }
    }
  }
  D.note = null;
  const text = reviewLaterText(env, people, true);
  const r = await notify(env, text, { urgent: true, alert: true, settings, email: reviewLaterText(env, people) });
  if (!r || !r.sent) return false;
  const chat = r.message_id ? await tgAlertChat(env).catch(() => null) : null;
  if (chat) D.note = { id: r.message_id, chat, at: Date.now(), people, text };
  return true;
}
// v494 (SHOULD 116) One note a day at most. Each person's 2 days used to end at their own hour, so when GoHighLevel refused
// everyone the owner got a note an hour, and none said why. Now both kinds (a job marked done that couldn't be asked about,
// and the review tag after "how did we go?") go on being tried until 5pm there on the day their 2 days are up, end together,
// and the owner gets one note that names everyone, under the reason GoHighLevel gave. The day of the last note is kept
// (rv_note), so there's never a second that day: a note that couldn't reach the owner goes in the next working hour, and
// anyone who ends on a day that already had one goes on being tried and is in the next day's.
var RV_NOTE_KEY = "rv_note", RV_NOTE_HOUR = 17, RV_NOTE_MAX = 40, RV_NOTE_LINKS = 12;
// What GoHighLevel (or the network) said, kept as one word: "perm" the key isn't allowed to, "key" the key itself isn't taken,
// "msg" this person can't be messaged, "busy", "down" (no answer, or GoHighLevel's own trouble), "" it gave no reason we know.
function rvWhy(err) {
  const m = String((err && err.message) || err || ""), st = +(m.match(/^GHL \S+ \S+ (\d{3}): /) || [])[1] || 0, said = m.slice(m.indexOf(": ") + 2);
  if (st === 401) return /scope|permission|this resource/i.test(said) ? "perm" : "key";
  if (st === 403) return /this location/i.test(said) ? "key" : "perm";
  if (st === 429) return "busy";
  if (!st || st >= 500) return "down";
  return /\bdnd\b|do not disturb|unsubscribed|opted[ -]?out|(?:can(?:'t|not)|not allowed to) (?:be )?(?:messag|contact)/i.test(said) ? "msg" : "";
}
// A clear no is kept when a later try only finds GoHighLevel down or busy: the no is what the owner can do something about
const rvKeep = (was, now) => (["perm", "key", "msg"].includes(was) && !["perm", "key", "msg"].includes(now) ? was : now || "");
const RV_WHY = {
  perm: "GoHighLevel says the key Command uses isn't allowed to do this. In GoHighLevel, open Settings \u203A Private Integrations, edit that key, tick Contacts (view and edit) and save.",
  key: "GoHighLevel doesn't accept the key Command uses any more. Check it in GoHighLevel under Settings \u203A Private Integrations, then paste a working one in Command's Get set up.",
  msg: "GoHighLevel says they can't be messaged.",
  busy: "GoHighLevel was too busy each time.",
  down: "GoHighLevel wasn't answering.",
  db: "Command's own database wasn't answering."
};
// late: people whose job was marked done and couldn't be asked about; tags: people whose review tag was refused, or (link)
// whose review link couldn't be made
function rvNoteText(env, late, tags) {
  const all = [...tags.map((p) => ({ ...p, tag: !p.link })), ...late], one = all.length === 1, says = late.map((p) => p.said || "");
  const what = late.length && tags.length ? "These customers were due a Google review request or a \"how did we go?\", but it couldn't be made."
    : tags.some((p) => p.link) ? (one ? "This customer was" : "These customers were") + (tags.some((p) => p.instead) ? " due a Google review request, but it" : " asked how it went, but the Google review request that follows") + " couldn't be made."
    : tags.length ? (one ? "This customer was" : "These customers were") + (tags.some((p) => p.instead) ? " due a Google review request" : " asked how it went") + ", but GoHighLevel wouldn't take the " + REVIEW_TAG + " tag that starts your Google review request."
    : (one ? "A job was" : "Jobs were") + " marked done, but " + (says.every((x) => x === "perm" || x === "key") ? "GoHighLevel wouldn't let Command ask how it went." : "GoHighLevel or Command's database didn't answer when it was time to ask how it went.");
  const by = new Map(); for (const p of all) { const k = RV_WHY[p.said] ? p.said : ""; by.set(k, [...(by.get(k) || []), p]); }
  let links = RV_NOTE_LINKS;
  const list = [...by].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1)).map(([k, people]) => {
    const who = reviewWhoAll(env, people, links); links -= who.shown;
    return (k ? "<b>Why:</b> " + RV_WHY[k] + "\n" : by.size > 1 ? "<b>No reason given:</b>\n" : "") + who.text;
  }).join("\n\n");
  return "\u2B50 <b>" + (one ? "A review request" : all.length + " review requests") + " couldn't be made</b>\n" + what + " Command tried for 2 days and has stopped.\n\n" + list + "\n\n" +
    (all.some((p) => p.tag) ? RV_LOOK + "them yourself." : (tags.length ? "No review request was sent." : "Nothing was sent.") + " If you'd like a review from " + (one ? "them" : "any of them") + ", ask them yourself.");
}
// open: no note has gone today. ends(first): the 2 days that began then are over now (at 5pm; or a day later at any working
// hour, when that run was missed). Can't be read: nothing ends this hour.
async function rvNoteDay(env) {
  const now = await localNow(env);
  let v; try { v = await select(env, "team_settings", "key=eq." + RV_NOTE_KEY + "&select=value&limit=1"); } catch { v = null; }
  const open = Array.isArray(v) && ((v[0] && v[0].value) || {}).day !== now.date;
  return { date: now.date, open, ends: (first) => { const h = (Date.now() - (Date.parse(first || "") || 0)) / 36e5; return open && h >= (now.hour === RV_NOTE_HOUR ? RL_HOURS : RL_HOURS + 24); } };
}
// Sends it, and remembers the day. true: it reached the owner.
async function rvNoteSend(env, { day, late, tags, settings }) {
  const r = await notify(env, rvNoteText(env, late, tags), { alert: true, settings }).catch(() => null);
  if (!r || !r.sent) return false;
  const at = new Date().toISOString(), save = () => upsert(env, "team_settings", [{ key: RV_NOTE_KEY, value: { day: day.date, at }, updated_at: at }], "key");
  await save().catch(() => dbWait(300).then(save)).catch((e) => console.error("review note's day not saved:", String((e && e.message) || e).slice(0, 150)));
  return true;
}
// Hourly, on every Command. Nothing noted: not due.
async function reviewLaterTick(env) {
  if (!enabled(env)) return CRON_NOT_DUE;
  const now = await localNow(env);
  if (now.hour < 9 || now.hour >= 18) return CRON_NOT_DUE;
  const rows = await select(env, "team_settings", "key=like." + RL_KEY + "*&select=key,value&limit=300");
  if (!Array.isArray(rows)) throw new Error("the review asks to try again couldn't be read");
  const mine = rows.filter((r) => r && String(r.key).startsWith(RL_KEY) && r.value && r.value.cid).map((r) => r.value).sort((a, b) => String(a.last || a.at).localeCompare(String(b.last || b.at)));
  if (!mine.length) return CRON_NOT_DUE;
  // the owner's real settings or nothing: a failed read must never turn "Off" or "Auto-send" into the defaults
  const rd = await secGetStrict(env, "inbox");
  if (!rd.ok) throw new Error("the review settings couldn't be read");
  const settings = { ...(await getSettings(env)), inbox: rd.value || {} };
  const off = inboxSettings(settings).reviews === "off", T = Date.now(), out = { ok: true, waiting: mine.length, asked: 0 };
  const drop = (v) => rlDrop(env, v);
  let tried = 0, missed = 0;
  for (const v of mine) {
    if (off || v.told) { await drop(v); continue; }
    if (v.over) continue; // v494 stopped: the owner is still to be told
    if (tried >= RL_MAX_RUN || missed >= 2) continue; // GoHighLevel or the database is still down: the rest wait for the next hour
    tried++;
    const r = (await inboxReview(env, v.cid, settings, { again: true }).catch((e) => ({ error: String((e && e.message) || e), retry: true, why: v.why }))) || {};
    if (!r.retry) { missed = 0; if (r.queued || r.sent || r.tagged) out.asked++; await drop(v); continue; }
    missed++;
    await update(env, "team_settings", rlRow(v.cid), { value: { ...v, last: new Date().toISOString(), why: r.why || v.why, said: rvKeep(v.said, r.said || (r.why === "db" ? "db" : "")), ...(r.why === "tag" ? { tag: true } : {}) }, updated_at: new Date().toISOString() }).catch(() => {});
  }
  // v494 on a client's Command the note is made by reviewFirstTick, right after this, with the refused review tags in it
  const inst = await instGet(env).catch(() => null);
  if (!inst || inst.unread || inst.custom) return out;
  const day = await rvNoteDay(env), late = await rlOver(env, { settings, day });
  if (late.length) { const ok = await rvNoteSend(env, { day, late, tags: [], settings }); await rlTold(env, late, ok); if (ok) out.told = late.length; }
  return out;
}
const rlDrop = (env, v) => remove(env, "team_settings", rlRow(v.cid)).catch((e) => console.error("review note not cleared:", String((e && e.message) || e).slice(0, 150)));
// v494 the people noted above whose 2 days are over, for today's note: each checked first (asked after all, opted out,
// already reviewed or deleted: not in it) and marked as told before it's said, so it's never said twice.
async function rlOver(env, { settings, day, max = RV_NOTE_MAX }) {
  if (!day.open) return [];
  const rows = await select(env, "team_settings", "key=like." + RL_KEY + "*&select=key,value&limit=300");
  if (!Array.isArray(rows)) return [];
  const late = rows.filter((r) => r && String(r.key).startsWith(RL_KEY) && r.value && r.value.cid && !r.value.told && (r.value.over || day.ends(r.value.at))).map((r) => r.value).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const drop = (v) => rlDrop(env, v), tell = [];
  let named = true;
  for (const v of late) {
    if (tell.length >= max) break; // the rest are in the next day's note
    const cards = await rfAskCards(env, v.cid).catch(() => []), tagId = await reviewTagId(v.cid);
    const tagCard = await select(env, "team_actions", "id=eq." + tagId + "&select=id&limit=1").catch(() => []);
    if (cards.length || tagCard.length) { // asked after all, or a card the owner never saw
      const r = await reviewLost(env, { settings, ...(cards.length ? { type: "ghl_followup", id: await reviewCardId("review_ask", v.cid) } : { type: "ghl_tags", id: tagId }) });
      if (!r || !r.retry) await drop(v);
      continue;
    }
    let ct = null;
    if (named) { try { ct = (await getContact(env, v.cid))?.contact || null; } catch (e) { if (ghlGone(e)) { await drop(v); continue; } named = false; } }
    if (ct && (reviewTags(ct).includes(REVIEW_TAG) || reviewTags(ct).includes(REVIEW_LEFT) || !reviewCanReach(ct))) { await drop(v); continue; }
    // marked as told before it's said, so it's never said twice; not saved, not said: the next hour tries again
    const took = await update(env, "team_settings", rlRow(v.cid), { value: { ...v, told: new Date().toISOString() }, updated_at: new Date().toISOString() }).catch(() => null);
    if (Array.isArray(took) && took.length) tell.push({ ...v, name: ct && rfName(ct) !== "them" ? rfName(ct) : "" });
  }
  return tell;
}
// After the note: done with them, or (it couldn't reach the owner) kept for the next one, with nothing more tried
async function rlTold(env, people, ok) {
  for (const { name, ...v } of people) if (ok) await rlDrop(env, v); else await update(env, "team_settings", rlRow(v.cid), { value: { ...v, over: v.over || new Date().toISOString() }, updated_at: new Date().toISOString() }).catch(() => {});
}
// The thank-you with the review link (or, with the GoHighLevel review workflow, the review tag). Once per person.
// v495 (SHOULD 117) A review link that couldn't be made just now because the contact (or Command's database) couldn't be read
// used to be tried hourly until the question was 14 days old, then dropped with nobody told. Now it goes the way of a refused
// tag: wait_first is when its 2 days began, wait_try the last try, wait_why what GoHighLevel said, and tag_over that it's over.
function rfWait(s, cid, error, said) {
  const me = s.people[cid] || {}, at = new Date().toISOString();
  s.people[cid] = { ...me, wait_first: me.wait_first || at, wait_try: at, wait_why: rvKeep(me.wait_why, said) };
  return { error, wait: true };
}
async function rfLink(env, { cid, cfg, inst, settings, answered, text, msgId, s, again = false, greet = null }) {
  const instead = !answered && !!(s.people[cid] || {}).instead; // v492 (SHOULD 114) in place of a question that was never sent
  let links;
  try { links = await rfLinkCards(env, cid); } catch (e) { return rfWait(s, cid, String(e.message || e), "db"); }
  // v490 a card whose save landed without answering: the owner hasn't seen it yet
  const lost = async () => {
    const r = await reviewLost(env, { type: "ghl_followup", id: await reviewCardId("review_link", cid), settings });
    if (r && !r.error) s.people[cid] = { ...(s.people[cid] || {}), linked: s.people[cid]?.linked || new Date().toISOString(), how: "card", ...(msgId ? { msg: msgId } : {}) };
    return r && r.error ? { ...r, ...rfWait(s, cid, r.error, "db") } : r;
  };
  if (links.length) { const r = await lost(); if (r) return r; }
  if (msgId && links.some((a) => a.params && a.params.message_id === msgId)) return { duplicate: true };
  if (links.length) { s.people[cid] = { ...(s.people[cid] || {}), linked: s.people[cid]?.linked || new Date().toISOString() }; return { skipped: "already sent the review link" }; }
  if ((s.people[cid] || {}).tag_over) return { error: "the review request couldn't be made for 2 days", later: true }; // v489 stopped: the owner is being told
  if (cfg.review_flow !== "command" && cfg.reviews !== "auto") {
    const r = await reviewTagAsk(env, { cid, settings, msgId, retry: true, again, why: (nm) => instead ? rfInsteadWhy(nm) : answered ? nm + " answered how did we go" + (text ? ": \"" + String(text).slice(0, 200) + "\"." : ".") : nm + " didn't answer how did we go in " + RF_WAIT_DAYS + " days." });
    if (r.error) return { ...r, ...rfWait(s, cid, r.error, r.said || (r.why === "db" ? "db" : "")) };
    s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: r.queued ? "tag_card" : "skipped", ...(msgId ? { msg: msgId } : {}) };
    return r;
  }
  if (cfg.review_flow !== "command") {
    const me = s.people[cid] || {}, over = (how, skipped) => { s.people[cid] = { ...me, linked: new Date().toISOString(), how, ...(msgId ? { msg: msgId } : {}) }; return { skipped }; };
    // v487 (SHOULD 110) an earlier try wasn't confirmed: it may have been taken, so look before putting it on again
    if (me.tag_try) {
      let ct = null, said = "";
      try { ct = (await getContact(env, cid))?.contact || null; } catch (e) { if (ghlGone(e)) return over("gone", "that contact isn't in GoHighLevel any more"); said = rvWhy(e); }
      if (!ct) { s.people[cid] = { ...me, tag_why: rvKeep(me.tag_why, said), tag_first: me.tag_first || me.tag_try, tag_try: new Date().toISOString() }; return { error: "couldn't read the contact", later: true }; }
      if (reviewTags(ct).includes(REVIEW_TAG) || reviewTags(ct).includes(REVIEW_LEFT)) return over("tag", "already asked for a review");
      if (instead && !reviewCanReach(ct)) return over("unreachable", "can't be contacted");
    }
    try { await addTags(env, cid, [REVIEW_TAG]); } catch (e) {
      console.error("review tag:", String((e && e.message) || e).slice(0, 150));
      if (ghlGone(e)) return over("gone", "that contact isn't in GoHighLevel any more");
      const at = new Date().toISOString();
      s.people[cid] = { ...me, tag_first: me.tag_first || me.tag_try || at, tag_try: at, tag_why: rvKeep(me.tag_why, rvWhy(e)) }; // v489 tag_first: when the 2 days began
      return { error: "GoHighLevel didn't take the " + REVIEW_TAG + " tag", later: true };
    }
    await audit(env, { actor: "Command", action: "review_asked", target_type: "contact", target_id: cid, summary: "Tagged " + REVIEW_TAG + " " + (instead ? "in place of how-did-we-go (switched off)" : "after how-did-we-go") + (instead ? "" : answered ? " (they answered)" : " (no answer in " + RF_WAIT_DAYS + " days)") + ", so the GHL review workflow sends the ask" }).catch(() => {});
    s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "tag", ...(msgId ? { msg: msgId } : {}) };
    return { tagged: REVIEW_TAG };
  }
  if (!cfg.review_link) return { skipped: "no review link set" };
  let ct = null;
  try { ct = (await getContact(env, cid))?.contact || null; } catch (e) {
    if (!ghlGone(e)) return rfWait(s, cid, "couldn't read the contact", rvWhy(e));
    s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "gone" };
    return { skipped: "that contact isn't in GoHighLevel any more" };
  }
  if (!ct) return rfWait(s, cid, "couldn't read the contact", "");
  if (instead && (reviewTags(ct).includes(REVIEW_TAG) || reviewTags(ct).includes(REVIEW_LEFT))) return { skipped: "already asked for a review" };
  const channel = rfChannel(ct, cfg);
  if (!channel) { s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "unreachable" }; return { skipped: "can't be contacted" }; }
  const { owner, biz } = rfWho(inst);
  const first = greet === null ? rfFirst(ct) : greet, name = rfName(ct); // v496 greet: the name in the words the owner was shown
  const { subject, message } = rfLinkMessage({ channel, first, owner, biz, link: cfg.review_link, answered });
  const reason = ((instead ? rfInsteadWhy(name) : answered ? name + " answered how did we go" + (text ? ": \"" + String(text).slice(0, 200) + "\"" : ".") : name + " didn't answer how did we go in " + RF_WAIT_DAYS + " days.") + " Everyone gets the Google review link once, whatever they said." + (cfg.reviews === "auto" ? "" : "\n\nNothing is sent until you approve it.")).slice(0, 600);
  let made;
  try { made = await insertIgnore(env, "team_actions", [{ id: await reviewCardId("review_link", cid), department: "head_of_sales", type: "ghl_followup", title: ("Review link to " + name).slice(0, 200), reason, params: { kind: "review_link", answered: !!answered, contact_id: cid, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message, ...(msgId ? { message_id: msgId } : {}), ...(answered ? { inbound: String(text || "").slice(0, 1000) } : {}) }, status: "pending" }], "id"); }
  catch { return rfWait(s, cid, "could not save", "db"); } // it may have landed: the hourly run looks before it makes another
  const row = Array.isArray(made) && made[0];
  if (!row) return (await lost()) || { skipped: "already sent the review link" };
  s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "card", ...(msgId ? { msg: msgId } : {}) };
  if (cfg.reviews === "auto") { const r = await inboxAutoReview(env, row, settings); return instead && r.sent ? { ...r, words: { subject, message } } : r; } // v485 (SHOULD 108) held by a blip: the owner has the card, so it counts as made, like Approve first
  await inboxRemember(env, row, await askTy(env, row, { settings }).catch(() => null));
  return { queued: true };
}
// v492 (SHOULD 114) The owner approved a "how did we go, 1 to 5?" that was still waiting when only "Ask how it went first" was
// switched off. The question isn't sent (v488), and it used to be the customer's one ask, so they never got a review request at
// all. Now the plain request takes its place, by the owner's own setting: Approve first makes one card (the link message, or
// the review tag with GoHighLevel's workflow), Auto-send sends it. It is made through rfLink, so its id comes from the contact:
// one a person, ever, and never after they were tagged or left a review. This runs while the approval holds the question's own
// card, which then ends as "skipped" (never "done", so nobody counts as asked how it went). When it can't be made, or nobody
// can say whether it was, the question stays waiting with plain_tried on it, and from then on the question itself is only ever
// sent once it's certain no request was made (reviewInsteadMade). A tag GoHighLevel doesn't take is tried hourly for 2 days (v489).
// Null: nothing can take its place (no review link set, or review requests are off), so the card is held as before.
var RF_OFF = "Ask how it went first is switched off, so ";
const rfInsteadWhy = (nm) => "Ask how it went first is switched off, so this is the plain Google review request for " + (nm === "them" ? "this customer" : nm) + ", in place of the 1 to 5 question.";
const rfPlainReady = (cfg) => cfg.reviews !== "off" && (cfg.review_flow !== "command" || !!cfg.review_link); // can the plain request take its place?
// v496 (SHOULD 120) On Auto-send the plain request goes without a card of its own, so its words are shown on the question's card
// before the owner taps Approve (switchNotes in 031) and read back in Command chat, and the words that went are kept with the
// question in Past decisions and shown on Telegram after the tap. Both come from rfLinkMessage with the name on the question,
// so what is shown is what goes. Worked out from the card and the settings, with no look in GoHighLevel: a text and an email
// say the same, and an email's subject is shown when that's how it's expected to go. With GoHighLevel's review workflow the
// words are the workflow's own, so there's nothing to show and the card says that (rfWordsAre).
const rfGreet = (p) => typeof p.first === "string" ? p.first : ((String(p.message || "").match(/^Hi ([^,\n]{1,40}),/) || [])[1] || "").replace(/^there$/, "");
const rfWordsAre = (cfg) => cfg.reviews !== "auto" ? "" : cfg.review_flow === "command" ? "ours" : "ghl";
function rfInsteadWords(p, cfg, inst) {
  if (rfWordsAre(cfg) !== "ours" || !cfg.review_link) return null;
  const { owner, biz } = rfWho(inst), text = p.channel === "sms" && cfg.sms_live && cfg.sms !== "off";
  return rfLinkMessage({ channel: text ? "sms" : "email", first: rfGreet(p), owner, biz, link: cfg.review_link, answered: false });
}
async function reviewFirstInstead(env, p) {
  const cid = String((p && p.contact_id) || "");
  const hold = (why, tried) => { if (tried) p.plain_tried = new Date().toISOString(); return checkLater(RF_OFF + "nothing was sent. " + why + " Try approving again in a minute."); };
  if (!cid) return null;
  const inst = await instGet(env).catch(() => null);
  if (!inst || inst.unread) throw hold("Couldn't read your business profile just now.");
  if (!inst.custom) return null;
  const rd = await secGetStrict(env, "inbox"); // the owner's real settings: a failed read must never turn "Approve first" into anything else
  if (!rd.ok) throw checkLater("Couldn't check your settings just now, so nothing was sent. Try approving again in a minute.");
  const settings = { ...(await getSettings(env)), inbox: rd.value || {} }, cfg = inboxSettings(settings);
  if (!rfPlainReady(cfg)) return null;
  const s = await rfState(env).catch(() => null);
  if (!s) throw hold("Couldn't check their earlier requests just now.");
  const at = new Date().toISOString(), me = s.people[cid] || {};
  // tag_try: on Auto-send with GoHighLevel's workflow the contact is read before the tag goes on, as after an unconfirmed try
  s.people[cid] = { ...me, asked: me.asked || at, instead: at, ...(cfg.review_flow !== "command" && cfg.reviews === "auto" ? { tag_try: me.tag_try || at } : {}) };
  const r = await rfLink(env, { cid, cfg, inst, settings, answered: false, text: "", msgId: null, s, again: !!p.plain_tried, greet: cfg.reviews === "auto" ? rfGreet(p) : null }).catch((e) => ({ error: String((e && e.message) || e), wait: true }));
  if (r.wait || r.retry) throw hold("Couldn't make the Google review request just now.", true);
  const kept = await rfSave(env, s).then(() => true, () => false);
  if (r.later && !kept) throw hold("GoHighLevel didn't take the Google review request.", true); // the hourly run wouldn't know about it
  const q = RF_OFF + "that question wasn't sent. ";
  if (r.later) return { instead: q + "GoHighLevel didn't take the Google review request either: Command keeps trying for 2 days." };
  if (r.queued) return { instead: q + "A Google review request for them is in Approvals instead." };
  if (r.sent || r.tagged) return { instead: q + "Your Google review request went to them instead.", ...(r.words ? { words: r.words } : {}) };
  if (r.skipped) return { instead: q + (/already/.test(r.skipped) ? "They already have a review request or have left a review, so nothing else went." : "They can't be messaged any more, so nothing else went.") };
  return { instead: q + (r.told ? "GoHighLevel didn't take or confirm the Google review request either" : "The Google review request didn't go either") + ": look in Past decisions." };
}
// The question after a try like that, with the switch back on: sent only when no review request was made for them after all.
async function reviewInsteadMade(env, p) {
  const cid = String(p.contact_id || "");
  let cards, tag, ct;
  try {
    cards = await rfLinkCards(env, cid);
    tag = await select(env, "team_actions", "id=eq." + (await reviewTagId(cid)) + "&select=id&limit=1");
    ct = (await getContact(env, cid))?.contact;
  } catch (e) { if (!ghlGone(e)) ct = null; else return null; } // gone: the usual check says so
  if (!Array.isArray(cards) || !Array.isArray(tag) || !ct) throw checkLater("Couldn't check whether they already have a review request, so nothing was sent. Try approving again in a minute.");
  if (cards.length || tag.length || reviewTags(ct).includes(REVIEW_TAG)) return { instead: "They already have a Google review request, so this question wasn't sent. If it's still waiting, it's in Approvals." };
  return null;
}
// v487 (SHOULD 110) has their answer been dealt with? Yes when the link or tag is made or sent, when its send was tried and
// the owner was told (told), and when the hourly run will put the tag on (later).
// v490 (SHOULD 113) or, for a short answer, when it couldn't be made just now and the hourly run will make it (wait).
const rfMade = (r, short) => !r.error || !!r.told || !!r.later || (!!short && !!r.wait);
// v487 the same message again: the same id, or the same words when either id is the webhook's stand-in ("p-...", used when
// GoHighLevel's history couldn't be read; the sweep comes back later with the real one)
const rfSaid = async (text) => (await sha(String(text || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 1000))).slice(0, 16);
const rfSame = (was, msgId, said) => !!was && !!msgId && (was.msg === msgId || (!!was.said && was.said === said && (/^p-/.test(String(was.msg || "")) || /^p-/.test(String(msgId)))));
// A message from someone whose how-did-we-go question went: their answer. A short one gets the thank-you with the link
// (handled: no other reply is drafted); a longer one gets { append } for the inbox's usual reply draft.
async function reviewFirstReply(env, { contactId, text, msgId, settings }) {
  const cid = String(contactId || "");
  if (!cid) return null;
  // v490 (SHOULD 113) what can't be read or saved now: a short message is kept for the next sweep (hold: it may be their
  // answer, and a usual reply now plus the link later would be two messages for it); anything longer is answered as usual
  const short = rfShortAnswer(text), rfHold = (why) => ({ error: why, ...(short ? { hold: true } : {}) });
  const asks = await rfAskCards(env, cid).catch(() => null);
  if (!asks) { const i = short ? await instGet(env).catch(() => null) : null; return short && (!i || i.unread || i.custom) ? rfHold("couldn't read whether they were asked how it went") : null; }
  const T = Date.now(), at = (a) => Date.parse(a.decided_at || a.created_at || "") || 0;
  const ask = asks.filter((a) => a && a.params && a.params.ask_first && a.status === "done" && at(a) <= T && T - at(a) < RF_ANSWER_DAYS * 864e5).sort((a, b) => at(b) - at(a))[0];
  if (!ask) return null;
  const inst = await instGet(env).catch(() => null);
  if (!inst || inst.unread) return rfHold("couldn't read this business's profile");
  if (!inst.custom) return null;
  // the owner's real settings: a failed read must never turn "Auto-send" or their own link into the defaults
  const rd = await secGetStrict(env, "inbox");
  if (!rd.ok && short) return rfHold("couldn't read the review settings");
  if (rd.ok) settings = { ...settings, inbox: rd.value || {} };
  const cfg = inboxSettings(settings);
  if (cfg.reviews === "off") return null;
  const s = await rfState(env).catch(() => null);
  if (!s) return rfHold("couldn't read who was asked");
  let me = s.people[cid] || {};
  const said = await rfSaid(text);
  if (me.low && rfSame({ msg: me.low.msg, said: me.said }, msgId, said)) return { handled: true, skipped: "duplicate" };
  if (me.linked) return rfSame(me, msgId, said) ? { handled: true, skipped: "duplicate" } : null;
  if (me.low) return null; // v445 their next message after a low answer is answered as usual
  // v458 (R42) claim the answer before anything is drafted or sent: a second answer arriving at the same time is their
  // next message (answered as usual), and the same message twice is a duplicate
  const claim = rfClaimKey(cid, ask.id);
  let won;
  try { won = await insertIgnore(env, "team_settings", [{ key: claim, value: { cid, at: new Date().toISOString(), said, ...(msgId ? { msg: msgId } : {}) }, updated_at: new Date().toISOString() }], "key"); }
  catch (e) { return rfHold("couldn't claim their answer: " + String((e && e.message) || e).slice(0, 100)); }
  if (!Array.isArray(won) || !won.length) {
    let cv;
    try { cv = await rfClaimRead(env, claim); } catch { return short ? rfHold("couldn't read who has their answer") : null; }
    if (!rfSame(cv, msgId, said)) return null;
    // v490 the same answer, claimed by an earlier run that couldn't finish (nothing was recorded): finish it now. The inbox
    // handles one copy of a message at a time, and what that run did make is found again: the alert, the cards, the tag.
    if (!short || me.answered) return { handled: true, skipped: "duplicate" };
    if (cfg.review_flow !== "command" && !me.tag_try) me = { ...me, tag_try: cv.at || new Date().toISOString() };
  }
  s.people[cid] = { ...me, asked: me.asked || new Date(at(ask)).toISOString(), answered: new Date().toISOString(), said, ...(short && msgId ? { msg: msgId } : {}) }; // v490 msg: the same "5!" again after the hourly run's link isn't a new message
  let out;
  const low = rfLow(text);
  if (low) {
    // v445 (11b1) a low answer: the owner is told straight away with a make-it-right card; the link still goes once
    const m = await rfMakeRight(env, { cid, cfg, inst, settings, text, msgId, s, score: low.score, claim }).catch((e) => ({ error: String((e && e.message) || e).slice(0, 150) }));
    const r = await rfLink(env, { cid, cfg, inst, settings, answered: true, text, msgId, s });
    out = m.alerted || m.card || rfMade(r, short) ? { handled: true, low: m, link: r } : { error: r.error };
  } else if (short || cfg.review_flow !== "command") {
    const r = await rfLink(env, { cid, cfg, inst, settings, answered: true, text, msgId, s });
    if (r.duplicate) return { handled: true, skipped: "duplicate" };
    out = rfMade(r, short) ? { handled: short, link: r } : { error: r.error };
  } else out = { append: rfLinkLine(cfg.review_link), contact_id: cid };
  await rfSave(env, s).catch(() => {});
  return out;
}
// The inbox added the link to its reply draft (or handed the message to the owner: then the thank-you card goes beside it).
async function reviewFirstDrafted(env, { contactId, settings, text, msgId, handoff }) {
  const cid = String(contactId || "");
  const inst = await instGet(env).catch(() => null);
  const s = await rfState(env).catch(() => null);
  if (!inst || !s || (s.people[cid] || {}).linked) return null;
  const cfg = inboxSettings(settings);
  if (handoff) { const r = await rfLink(env, { cid, cfg, inst, settings, answered: true, text, msgId, s }); await rfSave(env, s).catch(() => {}); return r; }
  s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "reply" };
  await rfSave(env, s).catch(() => {});
  return { added: true };
}
// v489 (SHOULD 112) GoHighLevel's own review workflow on Auto-send: when GoHighLevel keeps refusing the review tag, the hourly
// run used to try until the question was 14 days old and then stop, with nobody told. Now it tries for 2 days (RL_HOURS, as
// reviewLater does); if the last try fails too, that person is over (tag_over: no more tries, ever) and the owner gets one
// plain note with a link to them. Said once: a row a person (rf_told:<contact>) is claimed first, so a review_first record
// that couldn't be saved, or was saved over by someone's answer, never says it twice or tags them after the owner was told.
// A note that couldn't reach the owner is tried again hourly, without touching the tag.
// v494 (SHOULD 116) one note a day with everyone in it, the jobs reviewLater gave up on too: see rvNoteText above.
const rfToldKey = (cid) => "rf_told:" + String(cid).slice(0, 80);
const rfTold = async (env, cid) => {
  const rows = await select(env, "team_settings", "key=eq." + encodeURIComponent(rfToldKey(cid)) + "&select=key&limit=1");
  if (!Array.isArray(rows)) throw new Error("couldn't read whether the owner was told");
  return rows.length > 0;
};
// v495 (SHOULD 117) and a review link that couldn't be made: the same 2 days, the same note.
const rfFirstTry = (me) => me.tag_first || me.wait_first || "";
const rfLastTry = (me) => [me.tag_try || "", me.wait_try || ""].sort()[1];
// Someone whose link couldn't be made, just before the owner is told: a card that was made after all (its save never
// answered) is shown to the owner instead. "" none was made; null: can't tell just now.
async function rfWaitCard(env, { cid, settings }) {
  try {
    const id = await reviewTagId(cid), links = await rfLinkCards(env, cid), tag = await select(env, "team_actions", "id=eq." + id + "&select=id&limit=1");
    if (!Array.isArray(tag)) return null;
    if (!links.length && !tag.length) return "";
    const r = await reviewLost(env, { settings, ...(links.length ? { type: "ghl_followup", id: await reviewCardId("review_link", cid) } : { type: "ghl_tags", id }) });
    return r && r.retry ? null : links.length ? "card" : "tag_card";
  } catch { return null; }
}
async function rfTagTell(env, { cids, names = {}, s, settings, day }) {
  const end = (cid, how) => { s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how }; };
  const unclaim = (cid) => remove(env, "team_settings", "key=eq." + encodeURIComponent(rfToldKey(cid))).catch((e) => console.error("review note not cleared:", String((e && e.message) || e).slice(0, 150)));
  const late = await rlOver(env, { settings, day }).catch((e) => { console.error("review notes not read:", String((e && e.message) || e).slice(0, 150)); return []; });
  const tell = [];
  let named = true;
  for (const cid of cids) {
    if (late.length + tell.length >= RV_NOTE_MAX) break; // still over: in the next day's note
    const me = s.people[cid] || {}, link = !me.tag_first && !me.tag_try; // a tag that was tried may have been taken
    if (link) { const c = await rfWaitCard(env, { cid, settings }); if (c === null) continue; if (c) { end(cid, c); continue; } }
    let ct = null;
    if (named) { try { ct = (await getContact(env, cid))?.contact || null; } catch (e) { if (ghlGone(e)) { end(cid, "gone"); continue; } named = false; } }
    if (ct && (reviewTags(ct).includes(REVIEW_TAG) || reviewTags(ct).includes(REVIEW_LEFT))) { end(cid, "tag"); continue; } // it was taken after all
    if (ct && !reviewCanReach(ct)) { end(cid, "unreachable"); continue; }
    // v495 readable again before the owner was told: one more go at the link instead of the note
    if (link && ct && !me.wait_back) { const { tag_over, ...rest } = me; s.people[cid] = { ...rest, wait_back: new Date().toISOString() }; continue; }
    let won = null;
    try { won = await insertIgnore(env, "team_settings", [{ key: rfToldKey(cid), value: { cid, at: new Date().toISOString() }, updated_at: new Date().toISOString() }], "key"); } catch { await unclaim(cid); continue; }
    if (!Array.isArray(won) || !won.length) { end(cid, "told"); continue; }
    tell.push({ cid, name: ct && rfName(ct) !== "them" ? rfName(ct) : names[cid] || "", said: (link ? me.wait_why : me.tag_why || me.wait_why) || "", instead: !!me.instead, link });
  }
  if (!tell.length && !late.length) return 0;
  const ok = await rvNoteSend(env, { day, late, tags: tell, settings });
  await rlTold(env, late, ok);
  for (const { cid } of tell) if (ok) end(cid, "told"); else await unclaim(cid);
  return ok ? tell.length + late.length : 0;
}
// Hourly: the link for anyone who didn't answer in 2 days (or whose answer didn't get it), 9am to 6pm on the client's clock.
async function reviewFirstTick(env, { force = false } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!force) { const now = await localNow(env); if (now.hour < 9 || now.hour >= 18) return { skipped: "outside working hours" }; }
  // v490 the owner's real settings or nothing, as in reviewLaterTick
  const rd = await secGetStrict(env, "inbox");
  if (!rd.ok) throw new Error("the review settings couldn't be read");
  const settings = { ...(await getSettings(env)), inbox: rd.value || {} };
  const cfg = inboxSettings(settings);
  if (cfg.reviews === "off") return { skipped: "review requests are off" };
  const T = Date.now();
  const asks = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.review&status=eq.done&decided_at=gte." + encodeURIComponent(new Date(T - RF_ANSWER_DAYS * 864e5).toISOString()) + "&select=id,params,created_at,decided_at&order=decided_at.desc&limit=300");
  if (!Array.isArray(asks)) throw new Error("review cards couldn't be read");
  const mine = asks.filter((a) => a && a.params && a.params.ask_first && a.params.contact_id);
  const s = await rfState(env), of = (a) => s.people[String(a.params.contact_id)] || {};
  // v489 a refused tag is followed to its end also when the question itself is over 14 days old by then
  const known = new Set(mine.map((a) => String(a.params.contact_id)));
  for (const [cid, p] of Object.entries(s.people)) if (p && rfFirstTry(p) && !p.linked && !known.has(cid)) mine.push({ id: null, params: { contact_id: cid }, decided_at: p.asked || rfFirstTry(p) });
  const day = await rvNoteDay(env), names = {}; // v494 has today's note gone, and whose 2 days are over?
  for (const a of mine) if (a.params.contact_name && a.params.contact_name !== "them") names[String(a.params.contact_id)] = String(a.params.contact_name);
  if (!mine.length) { const n = day.open ? await rfTagTell(env, { cids: [], s, settings, day }) : 0; return { ok: true, due: 0, linked: 0, ...(n ? { told: n } : {}) }; }
  // v489 alerts and notes still owed first, then those not tried yet, then the ones tried longest ago, so a few refused tags never hold up the rest
  const rank = (a) => (of(a).linked ? "2" : of(a).tag_over || (of(a).low && !of(a).low.alerted) ? "0" : "1" + rfLastTry(of(a)));
  mine.sort((a, b) => { const x = rank(a), y = rank(b); return x < y ? -1 : x > y ? 1 : 0; });
  const out = { ok: true, due: 0, linked: 0 }, over = [];
  for (const a of mine) {
    const cid = String(a.params.contact_id), me = s.people[cid] || {}, full = out.due >= RF_MAX_RUN;
    if (full && !(rfFirstTry(me) && !me.linked && (me.tag_over || day.ends(rfFirstTry(me))))) continue; // v494 past the hour's tries: only who's in today's note
    // v445 (11b1) a low answer whose alert couldn't reach the owner is tried again (for 2 days)
    if (!full && a.id && me.low && !me.low.alerted && T - (Date.parse(me.low.at || "") || 0) < 2 * 864e5) { const m = await rfMakeRight(env, { cid, cfg, inst, settings, text: me.low.text, msgId: null, s, score: me.low.score, claim: rfClaimKey(cid, a.id) }).catch(() => null); if (m && m.alerted) out.alerted = (out.alerted || 0) + 1; }
    if (me.linked) continue;
    // v489 (SHOULD 112) refused for 2 days: one last try, then the owner is told. v494 that's at 5pm there, tried hourly until then
    const tf = Date.parse(rfFirstTry(me)) || 0, late = day.ends(rfFirstTry(me)) && !!tf;
    if (me.tag_over || (!!tf && T - tf >= RL_HOURS * 36e5)) {
      const told = await rfTold(env, cid).catch(() => null);
      if (told === null) continue; // can't tell whether it was said: the next hour looks again
      if (told || T - tf > RF_ANSWER_DAYS * 864e5) { s.people[cid] = { ...me, linked: new Date().toISOString(), how: told ? "told" : "stopped" }; continue; }
      if (me.tag_over) { if (day.open) over.push(cid); continue; }
      if (full) { if (T - (Date.parse(rfLastTry(me)) || 0) < 864e5) { s.people[cid] = { ...me, tag_over: new Date().toISOString() }; over.push(cid); } continue; } // tried earlier today
    }
    const sent = Date.parse(a.decided_at || a.created_at || "") || 0;
    const ans = Date.parse(me.answered || "") || 0;
    if (!(me.instead || (ans ? T - ans > 36e5 : T - sent >= RF_WAIT_DAYS * 864e5))) continue; // v492 instead: they were never asked, so there's no answer to wait for
    out.due++;
    const r = await rfLink(env, { cid, cfg, inst, settings, answered: !!ans, text: "", msgId: null, s }).catch((e) => ({ error: String(e && e.message || e) }));
    if (r && (r.queued || r.sent || r.tagged)) out.linked++;
    else if (late && r && (r.later || r.wait) && !(s.people[cid] || {}).linked) { s.people[cid] = { ...(s.people[cid] || {}), tag_over: new Date().toISOString() }; over.push(cid); }
  }
  if (day.open) { const n = await rfTagTell(env, { cids: over, names, s, settings, day }); if (n) out.told = n; }
  await rfSave(env, s);
  return out;
}
// v446 (PREMIUM 11b2) "Fixed it" for the value report (Value, the report on the 1st and its email).
// low: how many people answered "how did we go?" low that month (1 to 3, or unhappy words; from the review_first
// record; null when it can't be read). sent: how many make-it-right messages after a low score the owner approved
// (so sent) that month, each person once; waiting or turned-down cards don't count. Client Commands, every plan.
// Reads only: sends nothing, asks no AI. Throws when the make-it-right cards can't be read (the report then waits).
async function makeRightMonth(env, { from, to } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const back = new Date(Math.max(0, f - 60 * 864e5)).toISOString();
  const cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.make_it_right&created_at=gte." + encodeURIComponent(back) + "&select=id,status,params,created_at,decided_at&order=created_at.desc&limit=1000");
  if (!Array.isArray(cards)) throw new Error("make-it-right cards couldn't be read");
  const sent = new Set();
  for (const a of cards) {
    if (!a || !a.params || a.params.kind !== "make_it_right" || a.params.source !== "review_first") continue;
    if (a.status !== "done" && a.status !== "sent") continue;
    const t = Date.parse(a.decided_at || a.created_at || "") || 0;
    if (t >= f && t < e) sent.add(String(a.params.contact_id || a.id));
  }
  let low = null;
  const s = await rfState(env).catch(() => null);
  if (s) low = Object.values(s.people).filter((p) => { const t = Date.parse((p && p.low && p.low.at) || "") || 0; return t >= f && t < e; }).length;
  return { sent: sent.size, low };
}
function makeRightLine(d) {
  if (!d || !(d.sent > 0 || d.low > 0)) return "";
  const m = d.sent + " make-it-right message" + (d.sent === 1 ? "" : "s") + " sent";
  if (d.low == null) return m + " after a low score";
  return d.low + " low score" + (d.low === 1 ? "" : "s") + ", " + m;
}
