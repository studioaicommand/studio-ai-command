// v176 Autopilot levels. Each kind of message (a type plus where it came from, e.g. "Follow-up: review request")
// earns trust: once Ty has approved 10 in a row without changing a word, new ones of that kind send on their own
// about 2 hours after they're drafted, unless he taps Reject. One edit or rejection puts that kind back to asking.
// Never automatic: first contact with someone new, invoices and money, cancelling or moving bookings, deleting,
// rules, Mac jobs. Plus a daily decision list: non-urgent approvals are gathered into one Telegram message three
// times a day (around 8am, 12pm and 4pm) instead of one ping each, with a one-tap "Approve all".
var AP_KEY = "autopilot";
var AP_TYPES = new Set(["ghl_email", "ghl_sms", "ghl_reply", "ghl_followup", "support_reply"]);
var AP_COLD = /cold|finder|nosite|outreach|growth_pack|enrol|prospect/i;
var AP_DEFAULT = { on: true, streak_to_auto: 10, delay_min: 120, batch: true, kinds: {}, list_hours: [8, 12, 16] };
// v182 client copies: autopilot and the batched decision list are OFF unless the client switches them on themselves
// (client_opt_in). Nothing reaches a client's customers without approval by default.
async function apIsClient(env) { if (env.FLEET_TOKEN && !instStudioMain(env)) return true; const i = typeof instGet === "function" ? await instGet(env).catch(() => null) : null; return !!(i && i.custom); }
async function apCfg(env) {
  const v = (await secGet(env, AP_KEY).catch(() => null)) || {};
  const client = await apIsClient(env);
  const c = { ...AP_DEFAULT, ...v, kinds: { ...(v.kinds || {}) }, client };
  if (client) { c.on = v.client_opt_in === true && v.on !== false; c.batch = v.client_batch_opt_in === true && v.batch !== false; }
  return c;
}
// v253 Studio: Brisbane. A client's copy: the time zone in its profile (Australia/Sydney when none is set).
async function apTz(env, c) {
  if (!(c && c.client)) return "Australia/Brisbane";
  const i = typeof instGet === "function" ? await instGet(env).catch(() => null) : null;
  return i && tzValid(i.timezone) ? i.timezone : CLIENT_TZ_DEFAULT;
}
async function apSave(env, c) { await secPut(env, AP_KEY, c); }
// v213 on a client's copy, a reply to one of their customers is never held for a decision list and never goes out
// in an "Approve all": each one is read and approved on its own.
var AP_CUSTOMER = new Set(["ghl_reply", "ghl_email", "ghl_sms", "ghl_followup", "support_reply", "winback_campaign", "ghl_change"]); // v270 GoHighLevel changes are read and approved one at a time too
function apCustomerMsg(a) { return !!(a && (AP_CUSTOMER.has(a.type) || (a.type === "ghl_tags" && a.params && a.params.kind === "review_tag"))); } // v476 the review request tag messages the customer
// v289 (red team R5) on a client's copy "Approve all" is an allow-list: only cards that stay inside the business
// (a note, a task, tags, an owner to-do) go through in one tap. Everything else (bookings cancelled, moved or made,
// contacts deleted, emails to strangers, campaign enrolments, invoices, rules, any type added later) is read and
// approved one at a time.
var AP_BULK_OK = new Set(["ghl_note", "ghl_task", "ghl_tags", "owner_task"]);
// v321 (red team R29) never approved in a one-tap Approve all, on any copy: switching an outreach stream, changing a daily cap,
// and a Claude link suggestion (claude_decide), whose approval decides another card
var AP_NEVER_BULK = new Set(["outreach_stream", "daily_cap", "claude_decide", "portfolio_report"]); // v400 the portfolio report goes outside the business: read and approved on its own
// v385 (SHOULD 79) nor any card the Claude link made (a draft, a call log, a "Run again"): each is read and approved on its
// own, on every copy, so nothing Claude asked for ever goes through in the same tap as the owner's own cards
function apNeverBulk(a) { return !!a && (AP_NEVER_BULK.has(a.type) || (a.params && typeof a.params === "object" && (a.params.source === "claude_link" || a.params.kind === "review_rescue" || a.params.kind === "make_it_right" || a.params.kind === "review_tag" || a.params.hold === "unhappy" || a.params.source === "money_list" || a.params.source === "rebook" || a.params.source === "spot_fill" || a.params.kind === "spot" || a.params.source === "due_visits" || a.params.source === "quote_followups" || a.params.source === "quote_reply" || a.params.source === "invoice_reminders"))); } // v411 (PREMIUM 1b) a make-it-right message after a bad review is read on its own
// v293 (red team R22) a tag card can take a customer's opt-out tags off or add a tag that starts a GoHighLevel
// workflow which messages them, so in one tap only a tag card that removes nothing and adds only stop-sending or
// status tags goes through (the same rule decide() uses for automatic). Every other tag card is read on its own.
var AP_BULK_TAGS = new Set(["hold-do-not-send", "outreach-opted-out", "outreach-replied", "outreach-booked"]);
function apTagsSafe(a) {
  const p = a && a.params && typeof a.params === "object" ? a.params : {};
  const rem = [].concat(p.remove == null ? [] : p.remove), add = [].concat(p.add == null ? [] : p.add);
  return !rem.length && add.every((t) => AP_BULK_TAGS.has(String(t).trim().toLowerCase()));
}
function apBulkOk(a) { return !!(a && AP_BULK_OK.has(a.type) && (a.type !== "ghl_tags" || apTagsSafe(a))); }
function apKind(a) { const p = a.params || {}; return a.type + ":" + String(p.source || p.kind || "general").slice(0, 40); }
function apEligible(a) { const p = a.params || {}; return AP_TYPES.has(a.type) && !AP_COLD.test(String(p.source || "")) && !(p.auto && p.source === "studio_cold") && p.kind !== "review_rescue" && p.kind !== "make_it_right" && p.hold !== "unhappy" && p.source !== "money_list" && p.source !== "rebook" && p.source !== "spot_fill" && p.kind !== "spot" && p.source !== "due_visits" && p.source !== "quote_followups" && p.source !== "quote_reply" && p.source !== "invoice_reminders"; } // v411 never on autopilot; v420 nor a follow-up from the money list
function apLabel(kind) { const [t, s] = kind.split(":"); const T = { ghl_email: "Email", ghl_sms: "SMS", ghl_reply: "Message reply", ghl_followup: "Follow-up", support_reply: "Support reply" }[t] || t; return T + (s && s !== "general" ? " (" + s.replace(/_/g, " ") + ")" : ""); }
// Called after Ty decides on an approval (not for ones Command sent by itself).
async function apRecord(env, action, outcome) {
  if (!apEligible(action)) return;
  const c = await apCfg(env); if (!c.on) return;
  const k = apKind(action), cur = c.kinds[k] || { streak: 0, level: "ask" };
  if (outcome === "approved") {
    cur.streak = (cur.streak || 0) + 1;
    if (cur.level !== "auto" && !cur.locked && cur.streak >= c.streak_to_auto) {
      cur.level = "auto"; cur.since = new Date().toISOString();
      await notify(env, "\u{1F916} <b>Autopilot: " + esc(apLabel(k)) + "</b>\nYou've approved " + cur.streak + " of these in a row without changing a word, so from now on they send on their own about " + Math.round(c.delay_min / 60) + " hours after they're drafted. You still get each one first and can tap ✖ Reject to stop it.\nSend /autopilot to see or change this.").catch(() => {});
    }
  } else {
    const was = cur.level;
    cur.streak = 0; cur.level = "ask";
    if (was === "auto") await notify(env, "\u{1F916} <b>Autopilot off: " + esc(apLabel(k)) + "</b>\nYou " + (outcome === "edited" ? "changed" : "turned down") + " one, so these go back to waiting for your OK until you've approved " + c.streak_to_auto + " in a row again.").catch(() => {});
  }
  cur.last = new Date().toISOString();
  c.kinds[k] = cur; await apSave(env, c);
}
// Called instead of the usual approval card. Returns true when it has dealt with the card itself.
async function apOnAsk(env, action, { urgent = false, settings = null } = {}) {
  const c = await apCfg(env);
  if (!c.on) return false;
  const k = apKind(action), lv = c.kinds[k];
  if (apEligible(action) && lv && lv.level === "auto") {
    const at = new Date(Date.now() + c.delay_min * 6e4).toISOString();
    await update(env, "team_actions", "id=eq." + encodeURIComponent(action.id), { result: { ...(action.result || {}), auto_at: at, autopilot: k } }).catch(() => {});
    const tl = new Date(at).toLocaleTimeString("en-AU", { timeZone: await apTz(env, c), hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s/g, "").toLowerCase();
    await askTy(env, { ...action, reason: "\u{1F916} Autopilot: sends by itself at about " + tl + " unless you tap ✖ Reject." + (action.reason ? "\n" + action.reason : "") }, { urgent: false, settings }).catch(() => {});
    return true;
  }
  if (c.client && apCustomerMsg(action)) return false; // v213 customers never wait for 8am, 12pm or 4pm
  if (c.batch && !urgent && action.type !== "owner_task") return true; // waits for the next decision list
  return false;
}
// Hourly: send autopilot items that are due, and post the decision list at its times.
async function apTick(env) {
  const c = await apCfg(env);
  const out = {};
  const due = await select(env, "team_actions", "status=eq.pending&result->>auto_at=lte." + encodeURIComponent(new Date().toISOString()) + "&select=id,type,title,params,result&limit=20").catch(() => []);
  let sent = 0;
  // v182 never send on autopilot overnight: due items wait until 7am
  // v253 on a client's copy "overnight" and the decision list's hours are in the client's own time zone
  const bn = c.client ? zoneNow(await apTz(env, c)) : brisbaneNow();
  const hr = bn.hour, quiet = hr < 7 || hr >= 21;
  for (const a of quiet ? [] : due || []) {
    if (!a.result || !a.result.auto_at || !apEligible(a)) continue;
    const lv = c.kinds[apKind(a)];
    if (!c.on || !lv || lv.level !== "auto") { await update(env, "team_actions", "id=eq." + encodeURIComponent(a.id), { result: { ...a.result, auto_at: null } }).catch(() => {}); continue; }
    try { await update(env, "team_actions", "id=eq." + encodeURIComponent(a.id), { auto: true }); await approveAction(env, a.id); sent++; } catch (e) { if (e && e.waiting && a.params?.source !== "demo_followup") await inboxAutoHeld(env, a, e); } // v481 (R46) GoHighLevel couldn't be asked: the owner is, once (demo follow-ups have their own timer)
  }
  if (sent) out.autopilot_sent = sent;
  const slot = bn.date + "@" + bn.hour;
  if (c.batch && (c.list_hours || []).includes(bn.hour) && c.last_list !== slot) {
    c.last_list = slot; await apSave(env, c);
    out.list = await apDecisionList(env).catch((e) => ({ error: String(e.message).slice(0, 120) }));
  }
  return Object.keys(out).length ? out : CRON_NOT_DUE;
}
async function apDecisionList(env) {
  const rows = await select(env, "team_actions", "status=eq.pending&type=neq.owner_task&select=id,type,title,params,result,created_at&order=created_at.asc&limit=40").catch(() => []);
  const ask = (rows || []).filter((a) => !(a.result && a.result.auto_at));
  const auto = (rows || []).filter((a) => a.result && a.result.auto_at);
  if (!ask.length && !auto.length) return { sent: false };
  const list = ask.slice(0, 10);
  // v317 (59a5) pausing or resuming an outreach stream is never in a one-tap Approve all, on any copy; v318 (59a6) nor a daily cap change
  // v321 (red team R29) nor a suggestion from the Claude link (claude_decide): approving one decides the card it points at, which
  // can be a cap change, a stream switch or a customer message, so each suggestion is read and approved on its own, on every copy
  await secPut(env, "ap_list", { ids: list.filter((a) => a.type !== "outreach_stream").filter((a) => a.type !== "daily_cap").filter((a) => !apNeverBulk(a)).map((a) => a.id), at: new Date().toISOString() });
  const lines = ["\u{1F4CB} <b>" + (ask.length ? ask.length + " thing" + (ask.length === 1 ? "" : "s") + " need" + (ask.length === 1 ? "s" : "") + " you" : "Nothing needs you") + "</b>"];
  list.forEach((a, i) => lines.push((i + 1) + ". " + esc(String(a.title).slice(0, 110))));
  if (ask.length > list.length) lines.push("…and " + (ask.length - list.length) + " more in Approvals.");
  if (auto.length) lines.push("\n\u{1F916} " + auto.length + " will send on autopilot today unless you stop them.");
  const buttons = list.map((a, i) => [{ text: "✅ " + (i + 1), callback_data: "ap:" + a.id }, { text: "✖ " + (i + 1), callback_data: "rj:" + a.id }]);
  const client = (await apCfg(env).catch(() => ({}))).client;
  const bulk = list.filter((a) => a.type !== "outreach_stream").filter((a) => a.type !== "daily_cap").filter((a) => !apNeverBulk(a)).filter((a) => !client || apBulkOk(a));
  // v447 (NICE 17) Studio approves customer messages in bulk, so its button says what it really holds back
  if (bulk.length > 1) buttons.push([{ text: "✅ Approve all " + bulk.length + (bulk.length < list.length ? (client ? " (not customer messages)" : " (the rest one at a time)") : ""), callback_data: "da:list" }]);
  if (client && bulk.length < list.length) lines.push("\nMessages to customers, bookings, deletions, tag changes that could start a message, and anything that contacts someone or came from Claude are approved one at a time.");
  else if (!client && bulk.length < list.length) lines.push("\nOutreach switches, daily cap changes and anything that came from Claude are approved one at a time.");
  await notify(env, lines.join("\n"), { buttons, urgent: true }).catch(() => {});
  return { sent: true, items: list.length };
}
// Telegram "Approve all" on a decision list.
async function apApproveList(env) {
  const l = (await secGet(env, "ap_list").catch(() => null)) || { ids: [] };
  let ok = 0, held = 0, unsure = 0, unsaved = false; // v482 (SHOULD 105) sends GoHighLevel didn't take or confirm
  const client = (await apCfg(env).catch(() => ({}))).client;
  let rows = [];
  if (client && (l.ids || []).length) {
    // v268 (red team R3) on a client copy, if we can't see every card's type, approve nothing: never a customer message in bulk
    try { rows = await select(env, "team_actions", "id=in.(" + l.ids.map((x) => encodeURIComponent(x)).join(",") + ")&select=id,type,params&limit=40"); } catch { rows = null; }
    if (!Array.isArray(rows) || l.ids.some((id) => !rows.some((r) => r.id === id))) return "⚠️ Nothing approved: I couldn't check which of these are messages to your customers. Approve them one at a time in Approvals, or try again in a minute.";
  }
  if (!client && (l.ids || []).length) {
    // v321 (red team R29) on Studio's own copy look again at each card's type and hold back the never-in-bulk ones, so a list
    // saved before this check (or edited) can't slip one through; the list itself was already filtered when it was posted
    try { rows = await select(env, "team_actions", "id=in.(" + l.ids.map((x) => encodeURIComponent(x)).join(",") + ")&select=id,type,params&limit=40"); } catch { rows = []; }
    if (!Array.isArray(rows)) rows = [];
  }
  const skip = new Set((rows || []).filter((a) => apNeverBulk(a) || (client && !apBulkOk(a))).map((a) => a.id));
  for (const id of l.ids || []) { if (skip.has(id)) { held++; continue; } try { await approveAction(env, id); ok++; } catch (e) { if (e && e.unsaved) { unsaved = true; break; } if (e && e.putBack) unsure++; else held++; } }
  await secPut(env, "ap_list", { ids: [], at: new Date().toISOString() }).catch(() => {}); // v484 what was approved stands; a card is only ever approved once
  return "✅ Approved " + ok + (held ? " (" + held + " already done or held back by the safety checks)" : "") + (unsure ? "\n⚠️ " + unsure + " GoHighLevel didn't take or confirm. Look in Conversations, then Approvals, Past decisions." : "") + (unsaved ? "\n⚠️ Command couldn't save the rest just now, so nothing was sent for them. They're still in Approvals: try again in a minute." : "");
}
function apSummaryText(c) {
  const ks = Object.entries(c.kinds).sort((a, b) => (b[1].streak || 0) - (a[1].streak || 0));
  return "\u{1F916} <b>Autopilot</b> (" + (c.on ? "on" : "off") + ")\nA kind of message sends on its own after " + c.streak_to_auto + " approvals in a row without changes.\n" + (ks.length ? ks.map(([k, v]) => (v.level === "auto" ? "✅ " : "⏳ ") + esc(apLabel(k)) + ": " + (v.level === "auto" ? "automatic" : (v.streak || 0) + " of " + c.streak_to_auto)).join("\n") : "Nothing tracked yet.") + "\n\nDecision list: " + (c.batch ? "on, at " + "around " + (c.list_hours || []).map((h) => (h % 12 || 12) + (h >= 12 ? "pm" : "am")).join(", ") : "off (one card per approval)") + ".\nTo stop all autopilot: /autopilot off";
}
async function apRoute(p, m, body, env) {
  if (p !== "/autopilot") return null;
  const c = await apCfg(env);
  if (m === "GET") return json({ ok: true, ...c, kinds: Object.entries(c.kinds).map(([k, v]) => ({ kind: k, label: apLabel(k), ...v })) });
  if (m === "POST") {
    if (body.on != null) { c.on = !!body.on; if (c.client) c.client_opt_in = !!body.on; }
    if (body.batch != null) { c.batch = !!body.batch; if (c.client) c.client_batch_opt_in = !!body.batch; }
    if (body.streak_to_auto != null) c.streak_to_auto = Math.max(3, Math.min(50, Math.round(+body.streak_to_auto || 10)));
    if (body.delay_min != null) c.delay_min = Math.max(15, Math.min(720, Math.round(+body.delay_min || 120)));
    if (body.kind && ["ask", "auto"].includes(body.level)) { const v = c.kinds[body.kind] || { streak: 0 }; v.level = body.level; v.locked = body.level === "ask" && !!body.lock; c.kinds[body.kind] = v; }
    await apSave(env, c);
    return json({ ok: true });
  }
  return null;
}
