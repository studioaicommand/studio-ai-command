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
// - Still once per person: never a second question (the earlier review cards and the contact's review tags are
//   checked first; if they can't be read nothing is sent), never a second link (remembered, and the cards are checked).
// - Nobody who asked not to be contacted, or can't be reached; then it falls back to the old way.
// 11b will add the owner alert and the make-it-right draft for a low score.
var RF_KEY = "review_first";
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
  for (const [k, v] of Object.entries(s.people)) if (!v || (Date.parse(v.asked || v.linked || "") || 0) < cut) delete s.people[k];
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
async function reviewFirstAsk(env, contactId, settings) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  const cfg = inboxSettings(settings);
  if (!rfOn(cfg) || cfg.reviews === "off") return null;
  if (cfg.review_flow === "command" && !cfg.review_link) return null;
  const cid = String(contactId || "");
  if (!cid) return null;
  let prior;
  try { prior = await rfAskCards(env, cid); } catch { return { error: "couldn't check for an earlier review request, so none was sent (never ask twice)" }; }
  if (prior.length) return { skipped: "already asked for a review" };
  let ct = null;
  try { ct = (await getContact(env, cid))?.contact || null; } catch { ct = null; }
  if (!ct) return null;
  const tags = (ct.tags || []).map((x) => String(x).toLowerCase());
  if (tags.includes(REVIEW_TAG) || tags.includes(REVIEW_LEFT)) return { skipped: "already asked for a review" };
  const channel = rfChannel(ct, cfg);
  if (!channel) return null;
  const { owner, biz } = rfWho(inst);
  const first = rfFirst(ct), name = rfName(ct);
  const { subject, message } = rfAskMessage({ channel, first, owner, biz });
  const reason = ("Job or visit marked done in GoHighLevel. Ask how it went first is on, so this asks " + (first || "them") + " for a score from 1 to 5. The Google review " + (cfg.review_flow === "command" ? "link" : "request") + " follows once in the reply to their answer, or after " + RF_WAIT_DAYS + " days if they don't answer." + (cfg.reviews === "auto" ? "" : "\n\nNothing is sent until you approve it.")).slice(0, 600);
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Ask " + name + " how it went (1 to 5)").slice(0, 200), reason, params: { kind: "review", ask_first: true, flow: cfg.review_flow, contact_id: cid, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message }, status: "pending" }]).catch(() => []);
  if (!row) return { error: "could not save" };
  const s = await rfState(env).catch(() => null);
  if (s) { s.people[cid] = { asked: new Date().toISOString(), card: row.id }; await rfSave(env, s).catch(() => {}); }
  if (cfg.reviews === "auto") { await update(env, "team_actions", "id=eq." + row.id, { auto: true }).catch(() => {}); await approveAction(env, row.id); return { sent: true, review: true, ask_first: true }; }
  await inboxRemember(env, row, await askTy(env, row, { settings }).catch(() => null));
  return { queued: true, review: true, ask_first: true };
}
// The thank-you with the review link (or, with the GoHighLevel review workflow, the review tag). Once per person.
async function rfLink(env, { cid, cfg, inst, settings, answered, text, msgId, s }) {
  let links;
  try { links = await rfLinkCards(env, cid); } catch (e) { return { error: String(e.message || e) }; }
  if (msgId && links.some((a) => a.params && a.params.message_id === msgId)) return { duplicate: true };
  if (links.length) { s.people[cid] = { ...(s.people[cid] || {}), linked: s.people[cid]?.linked || new Date().toISOString() }; return { skipped: "already sent the review link" }; }
  if (cfg.review_flow !== "command") {
    await addTags(env, cid, [REVIEW_TAG]);
    await audit(env, { actor: "Command", action: "review_asked", target_type: "contact", target_id: cid, summary: "Tagged " + REVIEW_TAG + " after how-did-we-go" + (answered ? " (they answered)" : " (no answer in " + RF_WAIT_DAYS + " days)") + ", so the GHL review workflow sends the ask" }).catch(() => {});
    s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "tag", ...(msgId ? { msg: msgId } : {}) };
    return { tagged: REVIEW_TAG };
  }
  if (!cfg.review_link) return { skipped: "no review link set" };
  let ct = null;
  try { ct = (await getContact(env, cid))?.contact || null; } catch { return { error: "couldn't read the contact" }; }
  const channel = rfChannel(ct, cfg);
  if (!channel) { s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "unreachable" }; return { skipped: "can't be contacted" }; }
  const { owner, biz } = rfWho(inst);
  const first = rfFirst(ct), name = rfName(ct);
  const { subject, message } = rfLinkMessage({ channel, first, owner, biz, link: cfg.review_link, answered });
  const reason = ((answered ? name + " answered how did we go" + (text ? ": \"" + String(text).slice(0, 200) + "\"" : ".") : name + " didn't answer how did we go in " + RF_WAIT_DAYS + " days.") + " Everyone gets the Google review link once, whatever they said." + (cfg.reviews === "auto" ? "" : "\n\nNothing is sent until you approve it.")).slice(0, 600);
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Review link to " + name).slice(0, 200), reason, params: { kind: "review_link", answered: !!answered, contact_id: cid, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message, ...(msgId ? { message_id: msgId } : {}), ...(answered ? { inbound: String(text || "").slice(0, 1000) } : {}) }, status: "pending" }]).catch(() => []);
  if (!row) return { error: "could not save" };
  s.people[cid] = { ...(s.people[cid] || {}), linked: new Date().toISOString(), how: "card", ...(msgId ? { msg: msgId } : {}) };
  if (cfg.reviews === "auto") { await update(env, "team_actions", "id=eq." + row.id, { auto: true }).catch(() => {}); try { await approveAction(env, row.id); } catch (e) { return { error: String(e.message || e).slice(0, 160) }; } return { sent: true }; }
  await inboxRemember(env, row, await askTy(env, row, { settings }).catch(() => null));
  return { queued: true };
}
// A message from someone whose how-did-we-go question went: their answer. A short one gets the thank-you with the link
// (handled: no other reply is drafted); a longer one gets { append } for the inbox's usual reply draft.
async function reviewFirstReply(env, { contactId, text, msgId, settings }) {
  const cid = String(contactId || "");
  if (!cid) return null;
  const asks = await rfAskCards(env, cid).catch(() => null);
  if (!asks) return null;
  const T = Date.now(), at = (a) => Date.parse(a.decided_at || a.created_at || "") || 0;
  const ask = asks.filter((a) => a && a.params && a.params.ask_first && a.status === "done" && at(a) <= T && T - at(a) < RF_ANSWER_DAYS * 864e5).sort((a, b) => at(b) - at(a))[0];
  if (!ask) return null;
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  const cfg = inboxSettings(settings);
  if (cfg.reviews === "off") return null;
  const s = await rfState(env).catch(() => null);
  if (!s) return { error: "couldn't read who was asked" };
  const me = s.people[cid] || {};
  if (me.linked) return msgId && me.msg === msgId ? { handled: true, skipped: "duplicate" } : null;
  s.people[cid] = { ...me, asked: me.asked || new Date(at(ask)).toISOString(), answered: new Date().toISOString() };
  const short = rfShortAnswer(text);
  let out;
  if (short || cfg.review_flow !== "command") {
    const r = await rfLink(env, { cid, cfg, inst, settings, answered: true, text, msgId, s });
    if (r.duplicate) return { handled: true, skipped: "duplicate" };
    out = r.error ? { error: r.error } : { handled: short, link: r };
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
// Hourly: the link for anyone who didn't answer in 2 days (or whose answer didn't get it), 9am to 6pm on the client's clock.
async function reviewFirstTick(env, { force = false } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  const settings = await getSettings(env).catch(() => ({}));
  const cfg = inboxSettings(settings);
  if (cfg.reviews === "off") return { skipped: "review requests are off" };
  if (!force) { const now = await localNow(env); if (now.hour < 9 || now.hour >= 18) return { skipped: "outside working hours" }; }
  const T = Date.now();
  const asks = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.review&status=eq.done&decided_at=gte." + encodeURIComponent(new Date(T - RF_ANSWER_DAYS * 864e5).toISOString()) + "&select=id,params,created_at,decided_at&order=decided_at.desc&limit=300");
  if (!Array.isArray(asks)) throw new Error("review cards couldn't be read");
  const mine = asks.filter((a) => a && a.params && a.params.ask_first && a.params.contact_id);
  if (!mine.length) return { ok: true, due: 0, linked: 0 };
  const s = await rfState(env);
  const out = { ok: true, due: 0, linked: 0 };
  for (const a of mine) {
    if (out.due >= RF_MAX_RUN) break;
    const cid = String(a.params.contact_id), me = s.people[cid] || {};
    if (me.linked) continue;
    const sent = Date.parse(a.decided_at || a.created_at || "") || 0;
    const ans = Date.parse(me.answered || "") || 0;
    if (!(ans ? T - ans > 36e5 : T - sent >= RF_WAIT_DAYS * 864e5)) continue;
    out.due++;
    const r = await rfLink(env, { cid, cfg, inst, settings, answered: !!ans, text: "", msgId: null, s }).catch((e) => ({ error: String(e && e.message || e) }));
    if (r && (r.queued || r.sent || r.tagged)) out.linked++;
  }
  await rfSave(env, s);
  return out;
}
