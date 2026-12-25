// v420 (PREMIUM 3c2a) Messages that could have been money join the weekly "could have been money" list. Built on the
// v419 message labels: a message conversation the inbox answered (SMS, Instagram or Facebook DM, email, website chat)
// counts when its reply card's label says "could have been money" (they asked about a service or a price), the same
// person hasn't sent a message labelled as a booking since, and GoHighLevel shows no appointment for them made or
// starting after they wrote. One line per person (their newest such message), and nobody already on the week's calls.
// - GET /phone/money returns them as `messages` (with messages_total and messages_open) beside the calls; the Monday
//   Telegram lists them under the calls. Each shows who, the channel, the service they asked about, when, and where it
//   stands: your reply still waiting for your OK, a follow-up waiting for your OK, followed up, or none yet.
// - On the Monday run, a money message whose reply went out at least 20 hours ago, with no follow-up yet, gets ONE
//   follow-up drafted, as a normal approval card (ghl_followup, source money_list), at most 6 a week: only when they
//   haven't written since, GoHighLevel shows they haven't booked, they haven't asked not to be contacted, follow-ups
//   aren't turned off in Settings, and on SMS or email (Instagram and Facebook only take replies within 24 hours of
//   their last message). It is never sent by itself (not even with follow-ups on automatic), never by autopilot and
//   never in an Approve all: the owner approves each one on its own. It counts as the first of the usual follow-ups.
// - Reading the list drafts nothing and sends nothing. If the reply cards can't be read, the calls still show and the
//   Monday run waits an hour rather than send a list without the messages.
// - v421 (PREMIUM 3c2b1) Today and Overview show them on the money card under the calls (src/038-app-assets.mjs, v417
//   block): channel, service, where each stands, and a waiting follow-up's words (subject too) with Approve/Not now.
var MM_MAX = 20, MM_DRAFTS = 6, MM_AFTER_H = 20;
var MM_CH_WORD = { sms: "SMS", ig: "Instagram", fb: "Facebook", chat: "Website chat", email: "Email" };
var MM_STATE_WORDS = { reply_waiting: "your reply is waiting for your OK", reply_declined: "you chose not to reply", waiting: "follow-up waiting for your OK", followed: "followed up", declined: "you chose not to follow up", none: "no follow-up yet" };
var MM_OPEN = new Set(["reply_waiting", "waiting", "none"]);
function mmIsMessage(a) { const id = String((a && a.params && a.params.message_id) || ""); return !!a && a.type === "ghl_reply" && !/^call:/.test(id); }
function mmMoney(a) { const l = a && a.params && a.params.label; return !!(l && typeof l === "object" && l.money === true); }
function mmBookedLabel(a) { const l = a && a.params && a.params.label; return !!(l && typeof l === "object" && l.type === "new_booking"); }
// Has GoHighLevel got an appointment for this person (not cancelled) made or starting after they wrote? true, false,
// or null when it can't be read (then nothing is drafted for them). Cached in this copy for 15 minutes.
async function mmBooked(env, contactId, sinceIso) {
  const k = String(contactId) + "|" + String(sinceIso).slice(0, 13), C = (globalThis.__sfMmBooked = globalThis.__sfMmBooked || new Map()), hit = C.get(k);
  if (hit && Date.now() - hit.t < 9e5) return hit.v;
  let v = null;
  try {
    const ap = await req(env, "GET", "/contacts/" + encodeURIComponent(contactId) + "/appointments", null, "2021-04-15");
    if (ap && typeof ap === "object") {
      const since = Date.parse(sinceIso) || 0;
      v = (ap.events || ap.appointments || []).some((x) => x && !/cancel|invalid|no.?show/i.test(String(x.appointmentStatus || x.status || "")) && ((Date.parse(x.dateAdded || x.createdAt || 0) || 0) >= since - 36e5 || (Date.parse(x.startTime || 0) || 0) >= since));
    }
  } catch { v = null; }
  if (v !== null) { C.set(k, { t: Date.now(), v }); if (C.size > 500) C.delete(C.keys().next().value); }
  return v;
}
function mmState(reply, fups) {
  const st = String((reply && reply.status) || "");
  if (st === "pending") return { state: "reply_waiting" };
  if (st !== "done" && st !== "sent") return { state: "reply_declined" };
  const mine = fups.filter((f) => (Date.parse(f.created_at || 0) || 0) >= (Date.parse(reply.created_at || 0) || 0));
  const w = mine.find((f) => f.status === "pending");
  if (w) return { state: "waiting", card: w };
  const d = mine.find((f) => f.status === "done" || f.status === "sent");
  if (d) return { state: "followed", card: d };
  const r = mine.find((f) => ["rejected", "skipped", "expired", "cancelled"].includes(String(f.status || "")));
  if (r) return { state: "declined", card: r };
  return { state: "none" };
}
// The week's money messages. exclude: contact ids already on the calls list. make: draft follow-ups (the Monday run).
// Throws when the reply cards or follow-ups can't be read.
async function moneyMessages(env, { days = 7, exclude = [], make = false } = {}) {
  days = Math.min(31, Math.max(1, Math.round(Number(days) || 7)));
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const cards = await select(env, "team_actions", "type=eq.ghl_reply&created_at=gte." + encodeURIComponent(since) + "&select=id,status,params,created_at&order=created_at.desc&limit=400");
  if (!Array.isArray(cards)) throw new Error("reply cards couldn't be read");
  const t = (a) => Date.parse(a.created_at || 0) || 0;
  const msgs = cards.filter(mmIsMessage).sort((a, b) => t(b) - t(a));
  const skip = new Set(exclude.filter(Boolean).map(String)), seen = new Set(), picked = [];
  for (const a of msgs) {
    const cid = String((a.params && a.params.contact_id) || "");
    if (!cid || seen.has(cid) || skip.has(cid) || !mmMoney(a)) continue;
    seen.add(cid);
    if (msgs.some((x) => x !== a && String((x.params && x.params.contact_id) || "") === cid && t(x) > t(a) && mmBookedLabel(x))) continue; // they've written since that they booked
    picked.push(a);
  }
  if (!picked.length) return { total: 0, open: 0, messages: [] };
  const fsince = new Date(Math.min(...picked.map(t)) - 6e4).toISOString();
  const fups = await select(env, "team_actions", "type=eq.ghl_followup&created_at=gte." + encodeURIComponent(fsince) + "&select=id,status,params,created_at&order=created_at.desc&limit=400");
  if (!Array.isArray(fups)) throw new Error("follow-up cards couldn't be read");
  const booked = await Promise.all(picked.slice(0, MM_MAX).map((a) => mmBooked(env, a.params.contact_id, a.created_at)));
  const list = picked.slice(0, MM_MAX).map((a, i) => ({ a, booked: booked[i] })).filter((x) => x.booked !== true);
  const settings = make ? await getSettings(env).catch(() => null) : null;
  const cfg = settings && typeof inboxSettings === "function" ? inboxSettings(settings) : null;
  let drafted = 0;
  const out = [];
  for (const { a, booked: bk } of list) {
    const p = a.params || {}, l = p.label || {}, cid = String(p.contact_id);
    let st = mmState(a, fups.filter((f) => f.params && String(f.params.contact_id || "") === cid));
    if (make && st.state === "none" && bk === false && drafted < MM_DRAFTS && cfg && cfg.followup !== "off") {
      const made = await mmDraft(env, a, settings).catch(() => null);
      if (made && made.row) { drafted++; st = { state: "waiting", card: made.row }; }
    }
    const c = st.card;
    out.push({ id: a.id, kind: "message", at: a.created_at, who: String(p.contact_name || "Someone"), contact_id: cid, channel: String(p.channel || ""), channel_word: MM_CH_WORD[p.channel] || "Message", service: String(l.service || ""), type: String(l.type || ""), word: String(l.word || ""), mood: String(l.mood || ""), state: st.state, state_words: MM_STATE_WORDS[st.state], ...(c ? { text_back: { id: c.id, status: c.status, message: String((c.params && c.params.message) || ""), subject: String((c.params && c.params.subject) || "") } } : {}) });
  }
  // v493 (SHOULD 115) the follow-up is approved from this list too, so it says when follow-ups are switched off
  const wait = out.filter((m) => m.state === "waiting" && m.text_back);
  const noted = wait.length ? await switchNotes(env, wait.map((m) => ({ type: "ghl_followup", params: (fups.find((f) => f.id === m.text_back.id) || { params: { kind: "followup" } }).params }))) : [];
  noted.forEach((a, i) => { if (a.switched_off) wait[i].text_back.switched_off = a.switched_off; });
  return { total: list.length + Math.max(0, picked.length - MM_MAX), open: out.filter((m) => MM_OPEN.has(m.state)).length, messages: out, drafted };
}
// One follow-up card for a money message. Never sent here.
async function mmDraft(env, a, settings) {
  const p = a.params || {}, channel = String(p.channel || "");
  if (!["sms", "email"].includes(channel) || !INBOX_CHANNELS[channel]) return { skipped: "channel" };
  if (Date.now() - (Date.parse(a.created_at || 0) || 0) < MM_AFTER_H * 36e5) return { skipped: "too soon" };
  const dupe = await select(env, "team_actions", "type=eq.ghl_followup&params->>reply_id=eq." + encodeURIComponent(a.id) + "&select=id&limit=1");
  if (!Array.isArray(dupe) || dupe.length) return { skipped: "duplicate" };
  const contact = (await getContact(env, p.contact_id))?.contact;
  if (!contact) return { skipped: "no contact" };
  const tags = (Array.isArray(contact.tags) ? contact.tags : []).map((x) => String(x).toLowerCase());
  if (contact.dnd === true || tags.some((x) => /needs-ty|no-followup|do-not-contact|hold/.test(x) || (typeof PHONE_FU_STOP !== "undefined" && PHONE_FU_STOP.includes(x)))) return { skipped: "asked not to be contacted" };
  const msgs = (await inboxHistory(env, p.contact_id)).messages;
  const lastAny = msgs[msgs.length - 1];
  if (lastAny && lastAny.direction === "inbound" && (Date.parse(lastAny.dateAdded || 0) || 0) > (Date.parse(a.created_at || 0) || 0) + 6e4) return { skipped: "they wrote since" };
  const ci = (await instGet(env).catch(() => null)) || {};
  const biz = String(ci.business_name || "us");
  const service = String((p.label && p.label.service) || "").slice(0, 60);
  const history = msgs.slice(-12).map((m) => ({ role: m.direction === "inbound" ? "user" : "assistant", content: inboxTxt(m.body, 800) })).filter((m) => m.content);
  if (!history.length || history[0].role !== "user") history.unshift({ role: "user", content: String(p.inbound || "(They asked about " + (service || "what you offer") + ")").slice(0, 1000) });
  history.push({ role: "user", content: "(No reply from them since your last message.)" });
  const direction = "Write one follow-up to someone who asked about " + (service || "what the business offers") + " and hasn't booked. Gentle, human, zero pressure. Pick up exactly where the conversation left off and use only facts you have. Give them one small, easy reason to reply or the easy next step to book." + (channel === "email" ? ' This is an EMAIL: start with "Hi ' + (contact.firstName || "there") + '," and put a subject line first on its own line starting "Subject: ".' : "");
  const draft = await inboxWrite(env, channel, contact, history, direction);
  if (!draft || draft.handoff || !String(draft.reply || "").trim()) return { skipped: "no draft" };
  let subject = "", message = String(draft.reply);
  if (channel === "email") { const m = message.match(/^\s*Subject:\s*(.+)\n+/i); subject = m ? m[1].trim().slice(0, 120) : ("Following up from " + biz).slice(0, 120); message = m ? message.slice(m[0].length) : message; }
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(" ") || String(p.contact_name || "them");
  const when = (() => { try { return new Date(a.created_at).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: ci.timezone || "Australia/Brisbane" }); } catch { return ""; } })();
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Follow up " + name + (service ? " about " + service : "") + " (" + (MM_CH_WORD[channel] || channel) + ")").slice(0, 200), reason: ("They asked about " + (service || "what you offer") + " on " + (MM_CH_WORD[channel] || channel) + (when ? " on " + when : "") + " and haven't booked. " + (p.inbound ? 'They wrote: "' + String(p.inbound).slice(0, 220) + '"' : "")).slice(0, 500) + "\n\nNothing is sent until you approve it.", params: { kind: "followup", source: "money_list", step: 1, reply_id: a.id, service, contact_id: p.contact_id, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message }, status: "pending" }]);
  if (!row) return { error: "could not save" };
  await inboxRemember(env, row, await askTy(env, row, { settings }).catch(() => null));
  return { row };
}
function moneyMessagesText(mm, tz) {
  if (!mm || !(mm.total > 0)) return "";
  const lines = mm.messages.slice(0, 10).map((m) => "\u2022 <b>" + esc(m.who) + "</b> \xB7 " + esc(m.channel_word) + (m.service ? " \xB7 " + esc(m.service) : "") + " \xB7 " + esc(cmDay(m.at, tz)) + "\n   " + esc(m.state_words));
  const more = mm.total > lines.length ? "\n\u2026and " + (mm.total - lines.length) + " more." : "";
  return "\u{1F4AC} <b>Messages that could have been money this week: " + mm.total + "</b>\nThese people messaged about something you sell and haven't booked.\n\n" + lines.join("\n") + more;
}
// v422 (PREMIUM 3c2b2) The month's messages that could have been money, for the value report (Value, the report on the
// 1st and its email), beside the month's money calls. Same rules as the weekly list: a reply card labelled money made
// in the month, one per person (their newest), not if they wrote since that they booked, not if GoHighLevel shows a
// new appointment for them (the newest MM_MONTH_CHECK people are checked), and nobody already counted on the month's
// money calls. followed_up counts the ones whose follow-up went (a follow-up turned down doesn't count); it is null
// when the follow-up cards couldn't be read, so the report never says "0 followed up" by mistake. Same people as the
// money card (Growth). Reads only: drafts nothing, sends nothing, asks no AI. Throws when the reply cards can't be read.
var MM_MONTH_CHECK = 30;
async function moneyMessagesMonth(env, { from, to, exclude = [] } = {}) {
  if (typeof planHas === "function" && !(await planHas(env, "phone").catch(() => false))) return null;
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const cards = await select(env, "team_actions", "type=eq.ghl_reply&created_at=gte." + encodeURIComponent(new Date(f).toISOString()) + "&select=id,status,params,created_at&order=created_at.desc&limit=3000");
  if (!Array.isArray(cards)) throw new Error("reply cards couldn't be read");
  const t = (a) => Date.parse(a.created_at || 0) || 0;
  const msgs = cards.filter(mmIsMessage).sort((a, b) => t(b) - t(a));
  const skip = new Set(exclude.filter(Boolean).map(String)), seen = new Set(), picked = [];
  for (const a of msgs) {
    if (t(a) >= e) continue;
    const cid = String((a.params && a.params.contact_id) || "");
    if (!cid || seen.has(cid) || skip.has(cid) || !mmMoney(a)) continue;
    seen.add(cid);
    if (msgs.some((x) => x !== a && String((x.params && x.params.contact_id) || "") === cid && t(x) > t(a) && mmBookedLabel(x))) continue; // they've written since that they booked
    picked.push(a);
  }
  if (!picked.length) return { count: 0, followed_up: 0 };
  const check = typeof enabled === "function" && enabled(env) ? picked.slice(0, MM_MONTH_CHECK) : [];
  const booked = await Promise.all(check.map((a) => mmBooked(env, a.params.contact_id, a.created_at)));
  const list = picked.filter((a, i) => !(i < check.length && booked[i] === true));
  if (!list.length) return { count: 0, followed_up: 0 };
  const fsince = new Date(Math.min(...list.map(t)) - 6e4).toISOString();
  const fups = await select(env, "team_actions", "type=eq.ghl_followup&created_at=gte." + encodeURIComponent(fsince) + "&select=id,status,params,created_at&order=created_at.desc&limit=3000").catch(() => null);
  if (!Array.isArray(fups)) return { count: list.length, followed_up: null };
  const followed = list.filter((a) => { const cid = String(a.params.contact_id); return mmState(a, fups.filter((x) => x.params && String(x.params.contact_id || "") === cid)).state === "followed"; }).length;
  return { count: list.length, followed_up: followed };
}
function moneyMessagesLine(mm) {
  if (!mm || !(mm.count > 0)) return "";
  return mm.count + " message" + (mm.count === 1 ? "" : "s") + " could have been money (asked about something you sell, not booked)" + (mm.followed_up == null ? "" : ", " + mm.followed_up + " followed up");
}
