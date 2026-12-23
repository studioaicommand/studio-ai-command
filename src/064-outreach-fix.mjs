// v178 Outreach that actually goes out.
// 1. Phones are cleaned before GHL sees them (and a phone it can't read never blocks the email).
// 2. A one-off repair: tidy every stored email, then retry the enrolments that failed only because of a bad
//    email or phone (they go through the normal checks and daily limits, so nothing skips the safety rules).
// 3. (v452, SHOULD 94) Up to 2 short follow-ups for every cold email (sent by Command or by the campaign workflow)
//    when the business hasn't replied. See sbFollowTick.
// 4. A weekly scoreboard for the Outreach screen: what went out, replies, bookings, and who to ring now.
function outPhoneTidy(s) {
  const m = String(s || "").match(/\+?\d[\d\s().-]{6,}\d/);
  if (!m) return "";
  const raw = m[0].trim(), digits = raw.replace(/\D/g, "");
  if (digits.length < 8 || /^0+$/.test(digits) || /^\+?0{4,}/.test(raw.replace(/[\s().-]/g, ""))) return "";
  if (raw.startsWith("+")) return "+" + digits;
  if (/^0[2-478]\d{8}$/.test(digits)) return "+61" + digits.slice(1);
  return digits;
}
var OUT_FIXABLE = /422|email must be an email|phone|calling code|no working mail server|isn't published|Invalid email/i;
async function outRepair(env, { max = 15 } = {}) {
  const k = "out_repair_v178";
  const st = (await secGet(env, k).catch(() => null)) || {};
  if (st.finished) return CRON_NOT_DUE;
  const res = { emails_fixed: st.emails_fixed || 0, retried: st.retried || [], skipped: st.skipped || 0 };
  if (!st.emails_done) {
    const P = await select(env, "agent_prospects", "email=not.is.null&select=id,email&limit=5000").catch(() => []);
    for (const p of P || []) {
      const e = emailTidy(p.email);
      if (e && e !== p.email && EMAIL_OK.test(e)) { await update(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id), { email: e }).catch(() => {}); res.emails_fixed++; }
    }
    st.emails_done = true;
  }
  const fails = await select(env, "team_actions", "type=eq.campaign_enrol&status=eq.failed&select=id,title,reason,params,result,created_at&order=created_at.desc&limit=300").catch(() => []);
  const seen = new Set();
  let n = 0, left = 0;
  for (const f of fails || []) {
    const pa = f.params || {};
    if (pa.retried_v178 || !pa.prospect_id || seen.has(pa.prospect_id)) continue;
    seen.add(pa.prospect_id);
    const err = String((f.result && (f.result.error || f.result.held)) || "");
    if (!OUT_FIXABLE.test(err)) continue;
    if (n >= max) { left++; continue; }
    const mark = () => update(env, "team_actions", "id=eq." + encodeURIComponent(f.id), { params: { ...pa, retried_v178: true } }).catch(() => {});
    const email = emailTidy(pa.email);
    const [pr] = await select(env, "agent_prospects", "id=eq." + encodeURIComponent(pa.prospect_id) + "&select=status&limit=1").catch(() => []);
    const done = await select(env, "team_actions", "type=eq.campaign_enrol&status=in.(done,pending)&params->>prospect_id=eq." + encodeURIComponent(pa.prospect_id) + "&select=id&limit=1").catch(() => []);
    if (!EMAIL_OK.test(email) || !pr || !["queued", "needs_research", "to_send", "nurture"].includes(pr.status) || (done && done.length)) { await mark(); res.skipped++; continue; }
    const params = { ...pa, email, phone: outPhoneTidy(pa.phone) || void 0, retry_of: f.id };
    delete params.retried_v178;
    const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "campaign_enrol", title: String(f.title || "Campaign: " + (pa.business_name || "")).slice(0, 200), reason: "Retried after Command fixed the email address (it had a stray character).", params, status: "pending" }]).catch(() => []);
    await mark();
    if (!row) continue;
    await update(env, "agent_prospects", "id=eq." + encodeURIComponent(pa.prospect_id), { status: "queued", email }).catch(() => {});
    await route(env, row).catch(() => {});
    res.retried.push(pa.business_name || email);
    n++;
  }
  const finished = left === 0;
  await secPut(env, k, { ...st, ...res, retried: res.retried.slice(-80), finished, at: new Date().toISOString() });
  if (finished && res.retried.length && telegramReady(env, await getSettings(env).catch(() => ({})))) {
    await notify(env, "\u{1F527} <b>Outreach fixed</b>\n\n" + res.emails_fixed + " email addresses had a stray character, which made the safety checks refuse them. They're cleaned, and " + res.retried.length + " businesses went back into the send queue (normal checks and daily limits still apply):\n" + esc2(res.retried.slice(0, 30).join(", "))).catch(() => {});
  }
  return { ...res, retried: res.retried.length, left };
}
// v452 (SHOULD 94) Up to 2 short follow-ups for every cold email, whichever way it went out: a cold email Command sent
// itself (ghl_email, source studio_cold) or one the GoHighLevel campaign workflow sent after an enrolment
// (campaign_enrol). Follow-up 1 from day 3, follow-up 2 from day 8 (and at least 4 days after the first one); a step
// that's more than a week late is skipped rather than sent weeks after the first email. Stops for good on a reply
// (a person writing back, checked in GoHighLevel too), an opt-out (suppression tag, Email DND, do_not_contact), a
// booked call, won or lost. Follow-ups the workflow already sent itself count, so nobody gets more than 3 emails in all.
// Only while the daily cold emails are switched on, 8am to 6pm Brisbane, at most 20 a day, one email a day per
// business, never during the bounce brake. A send that fails is kept as failed and tried again next hour (3 tries
// for each step, then it stops and says why). Studio's own Command only.
var OUT_FUP_CAP = 20;
var OUT_FUP_STOP_TAGS = ["hold-do-not-send", "outreach-replied", "outreach-booked", "outreach-opted-out"];
function outFupWords(n, { first = "", name = "", link = "" } = {}) {
  const hi = first ? "Hi " + first + "," : "Hi there,";
  const biz = name || "your business";
  if (n === 2) return hi + "\n\nLast note from me. If you'd ever like a free homepage concept for " + biz + ", or a quick look at how people find you online, just reply and I'll put it together.\n\nAll the best,\nTy\nStudio Flow & Systems";
  return hi + "\n\nJust checking my email about " + biz + " reached you, in case it got buried." + (link ? " Here's the link again:\n\n" + link + "\n\nHappy to walk you through it on a quick 10-minute call." : " If more enquiries from Google, Maps and AI search would help, I'm happy to show you what I'd change on a quick 10-minute call.") + "\n\nIf the timing isn't right, just let me know and I won't follow up.\n\nTy\nStudio Flow & Systems";
}
// what GoHighLevel shows for this contact since the first email: a real reply, and how many emails went out.
// null when it couldn't be read, so nothing is sent on a guess.
async function outFupConv(env, contactId, sinceMs) {
  const conv = await req(env, "GET", "/conversations/search?" + q({ locationId: env.GHL_LOCATION_ID, contactId, limit: 3 }), void 0, "2021-04-15").catch(() => null);
  if (!conv || typeof conv !== "object") return null;
  let real = false, outbound = 0;
  for (const c of conv.conversations || []) {
    if (!c || !c.id) continue;
    const m = await getMessages(env, c.id, 40).catch(() => null);
    if (!m || typeof m !== "object") return null;
    const list = (m.messages && m.messages.messages) || m.messages || [];
    for (const x of Array.isArray(list) ? list : []) {
      if (!x || typeof x !== "object") continue;
      if (isRealReplyMsg(x)) real = true;
      const at = Date.parse(x.dateAdded || x.createdAt || "") || 0;
      if (x.direction === "outbound" && /EMAIL/i.test(replyMsgType(x) || "") && (!at || at >= sinceMs - 36e5)) outbound++;
    }
  }
  return { real, outbound };
}
async function sbFollowTick(env, { max = 5, checks = 15 } = {}) {
  const h = brisbaneNow().hour;
  if (h < 8 || h >= 18) return 0;
  if (typeof apIsClient === "function" && (await apIsClient(env).catch(() => true))) return 0;
  const daily = await secGet(env, "outreach_daily").catch(() => null);
  if (!daily || daily.on !== true) return 0; // the cold emails are paused, so are their follow-ups
  if (await bounceBrake(env).catch(() => "brake check failed")) return 0;
  const day = brisbaneNow().date, ck = "out_fup_sent";
  const cnt = (await secGet(env, ck).catch(() => null)) || {};
  let sentToday = cnt.day === day ? +cnt.n || 0 : 0;
  if (sentToday >= OUT_FUP_CAP) return 0;
  const since = new Date(Date.now() - 18 * 864e5).toISOString();
  const [mails, enrols] = await Promise.all([
    select(env, "team_actions", "type=eq.ghl_email&created_at=gte." + encodeURIComponent(since) + "&select=id,status,params,result,created_at&order=created_at.asc&limit=2000").catch(() => null),
    select(env, "team_actions", "type=eq.campaign_enrol&status=eq.done&created_at=gte." + encodeURIComponent(since) + "&select=id,params,result,created_at,decided_at&order=created_at.asc&limit=2000").catch(() => null)
  ]);
  if (!Array.isArray(mails) || !Array.isArray(enrols)) return 0;
  const fups = {};
  for (const r of mails) { const p = r.params || {}; if (p.source === "studio_fup" && p.follow_up_of) (fups[p.follow_up_of] || (fups[p.follow_up_of] = [])).push(r); }
  const firsts = [];
  for (const r of mails) { const p = r.params || {}; if (r.status === "done" && p.source === "studio_cold" && p.contact_id) firsts.push({ row: r, at: Date.parse((r.result && r.result.sent_at) || r.created_at || 0) || 0, contact_id: p.contact_id, from: SB_FROM, link: (String(p.body || "").match(/https?:\/\/[^\s)]+/) || [""])[0], name: String(p.subject || "").replace(/^.*?(for|,)\s+/i, "").trim() }); }
  let s2 = null;
  for (const r of enrols) {
    const p = r.params || {}, res = r.result || {};
    if (!res.contact_id || (Array.isArray(res.follow_ups) && res.follow_ups.length)) continue; // the workflow sends its own personalised follow-ups
    let from = SB_FROM;
    if (res.stream === 2) { if (!s2) s2 = s2Cfg(await getSettings(env).catch(() => ({}))); if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s2.sender || ""))) from = "Ty Brazel <" + s2.sender + ">"; }
    firsts.push({ row: r, at: Date.parse(r.decided_at || r.created_at || 0) || 0, contact_id: res.contact_id, from, link: "", name: String(p.business_name || "").trim(), enrol: true });
  }
  let n = 0, looked = 0;
  for (const f of firsts.sort((a, b) => a.at - b.at)) {
    if (n >= max || looked >= checks || sentToday >= OUT_FUP_CAP) break;
    const p = f.row.params || {};
    if (p.fup_stop || !f.at) continue;
    const mine = fups[f.row.id] || [];
    if (mine.some((x) => x.status === "pending" || (x.status === "running" && Date.now() - (Date.parse(x.created_at || 0) || 0) < 36e5))) continue; // one is on its way already
    const done = mine.filter((x) => x.status === "done");
    const lastAt = Math.max(0, ...done.map((x) => Date.parse((x.result && x.result.sent_at) || x.created_at || 0) || 0));
    const age = (Date.now() - f.at) / 864e5;
    const stop = (why) => update(env, "team_actions", "id=eq." + encodeURIComponent(f.row.id), { params: { ...p, fup_stop: why, fup_stop_at: new Date().toISOString() } }).catch(() => {});
    let step = done.length + 1;
    if (step > 2) { await stop("two follow-ups sent"); continue; }
    const due = (k) => k === 1 ? age >= 3 : age >= 8 && (!lastAt || Date.now() - lastAt >= 4 * 864e5);
    if (!due(step)) continue;
    looked++;
    let pr = null;
    if (p.prospect_id) {
      const rows = await select(env, "agent_prospects", "id=eq." + encodeURIComponent(p.prospect_id) + "&select=id,business_name,status,call_status,decision_maker&limit=1").catch(() => null);
      if (!Array.isArray(rows)) continue;
      pr = rows[0] || null;
      if (pr && (["replied", "won", "lost", "do_not_contact"].includes(pr.status) || ["booked", "not_interested"].includes(pr.call_status))) { await stop("prospect is " + (pr.call_status === "booked" || pr.call_status === "not_interested" ? pr.call_status : pr.status)); continue; }
    }
    const ct = await getContact(env, f.contact_id).catch(() => null);
    if (!ct || typeof ct !== "object") continue; // GoHighLevel didn't answer: look again next hour
    const c = ct.contact || ct;
    const tags = (c.tags || []).map((t) => String(t).toLowerCase());
    if (OUT_FUP_STOP_TAGS.some((t) => tags.includes(t)) || c.dnd || (c.dndSettings && c.dndSettings.Email && c.dndSettings.Email.status === "active")) { await stop("opted out or suppressed in GoHighLevel"); continue; }
    const cv = await outFupConv(env, f.contact_id, f.at).catch(() => null);
    if (!cv) continue;
    if (cv.real) { await stop("they wrote back"); continue; }
    step = Math.max(step, cv.outbound); // follow-ups the workflow (or anyone) already sent count
    if (step > 2) { await stop("already had two follow-ups"); continue; }
    if (step > done.length + 1 && !due(step)) continue;
    if (age > (step === 1 ? 10 : 16)) { await stop("too late for follow-up " + step); continue; }
    if (mine.filter((x) => x.status === "failed" && (x.params || {}).fup_n === step).length >= 3) { await stop("follow-up " + step + " failed 3 times"); continue; }
    if (await prospectMailHold(env, { contactId: f.contact_id, prospectId: p.prospect_id, email: p.email })) continue; // one email a day
    const name = (pr && pr.business_name) || f.name || "your business";
    const first = dmFirst(pr && pr.decision_maker) || (String(p.body || "").match(/^Hi ([A-Za-z'-]+),/) || [])[1] || dmFirst(p.first_name) || "";
    const body = outFupWords(step, { first, name, link: step === 1 ? f.link : "" });
    const subject = "Re: " + String(p.subject || ("A note for " + name)).replace(/^(re:\s*)+/i, "");
    const params = { contact_id: f.contact_id, subject, body, source: "studio_fup", auto: true, prospect_id: p.prospect_id || null, email: p.email || null, follow_up_of: f.row.id, fup_n: step, route: f.enrol ? "campaign" : "cold" };
    const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_email", title: ("Follow-up " + step + ": " + name).slice(0, 200), reason: step === 1 ? "Follow-up 1, " + Math.floor(age) + " days after the cold email, because they haven't replied." : "Follow-up 2 (the last one), because they haven't replied.", params, status: "running" }]).catch(() => []);
    if (!row || !row.id) continue;
    try {
      await sendEmailFrom(env, f.contact_id, subject, brandedEmail({ body, origin: env.STUDIO_PUBLIC_ORIGIN, cold: true }), f.from);
    } catch (e) {
      await update(env, "team_actions", "id=eq." + encodeURIComponent(row.id), { status: "failed", decided_at: new Date().toISOString(), result: { error: String((e && e.message) || e).slice(0, 300), retry: "tried again next hour" } }).catch(() => {});
      continue;
    }
    sentToday++;
    await secPut(env, ck, { day, n: sentToday }).catch(() => {});
    await prospectMailSent(env, { contactId: f.contact_id, prospectId: p.prospect_id, email: p.email }).catch(() => {});
    await update(env, "team_actions", "id=eq." + encodeURIComponent(row.id), { status: "done", decided_at: new Date().toISOString(), result: { sent_at: new Date().toISOString(), auto: true, from: f.from } }).catch(() => {});
    if (typeof audit === "function") await audit(env, { actor: "Studio AI Command", action: "outreach_follow_up", target_type: "prospect", target_id: p.prospect_id || "", summary: "Follow-up " + step + " to " + (p.email || name) }).catch(() => {});
    n++;
  }
  return n;
}
// v455 (SHOULD 97) The 3-week result line for the lean restart: from the restart day (cfg.restart, a Brisbane date,
// 5 Jan 2027 to start with) to 21 days after it, how many cold emails went out (Command's own and campaign enrolments)
// and follow-ups, how many businesses replied, how many calls were booked, what the outreach AI cost (the meter's
// lead finding, research, reports, concepts and email writing rows; nothing for the website receptionist, chat or
// client work) and the cost per booked call. Nothing from before the restart day counts.
var OUT_COST_STAGES = ["lead_finding", "leak_report", "outreach_writing", "template_demo", "demo_research", "studio_research", "studio_build", "studio_photos", "after_hours"];
async function outRestartLine(env, cfg) {
  cfg = cfg || await outCfg(env).catch(() => ({}));
  const date = /^20\d\d-[01]\d-[0-3]\d$/.test(String(cfg.restart || "")) ? cfg.restart : "2027-01-05";
  const since = Date.parse(date + "T00:00:00+10:00"), until = since + 21 * 864e5, now = Date.now();
  const s = new Date(since).toISOString(), inWin = (t) => { const x = Date.parse(t || ""); return x >= since && x < until; };
  const out = { date, started: now >= since, done: now >= until, day: now < since ? 0 : Math.min(21, Math.floor((now - since) / 864e5) + 1), days: 21, emails: 0, follow_ups: 0, replies: 0, booked: 0, ai_cost_aud: 0, cost_per_booked: null };
  if (now < since) return out;
  const q = encodeURIComponent(s);
  const [enr, mails, rep, book, use] = await Promise.all([
    select(env, "team_actions", "type=eq.campaign_enrol&decided_at=gte." + q + "&select=status,decided_at&limit=3000").catch(() => []),
    select(env, "team_actions", "type=eq.ghl_email&status=eq.done&created_at=gte." + q + "&select=params,created_at&limit=3000").catch(() => []),
    select(env, "agent_prospects", "status=in.(replied,won)&updated_at=gte." + q + "&select=id,updated_at&limit=3000").catch(() => []),
    select(env, "agent_prospects", "call_status=eq.booked&last_call_at=gte." + q + "&select=id,last_call_at&limit=3000").catch(() => []),
    select(env, "team_usage", "created_at=gte." + q + "&select=source,department,cost_aud,created_at&limit=20000").catch(() => [])
  ]);
  const src = (m) => (m.params && m.params.source) || "";
  out.emails = (enr || []).filter((a) => ["done", "approved", "executed"].includes(a.status) && inWin(a.decided_at)).length + (mails || []).filter((m) => src(m) === "studio_cold" && inWin(m.created_at)).length;
  out.follow_ups = (mails || []).filter((m) => src(m) === "studio_fup" && inWin(m.created_at)).length;
  out.replies = (rep || []).filter((p) => inWin(p.updated_at)).length;
  out.booked = (book || []).filter((p) => inWin(p.last_call_at)).length;
  const cost = (use || []).filter((u) => inWin(u.created_at)).filter((u) => { const m = String(u.source || "").match(/^meter:(.+)$/); return m ? OUT_COST_STAGES.includes(m[1]) : u.department === "head_of_sales"; }).reduce((t, u) => t + (+u.cost_aud || 0), 0);
  out.ai_cost_aud = Math.round(cost * 100) / 100;
  out.cost_per_booked = out.booked ? Math.round(cost / out.booked * 100) / 100 : null;
  return out;
}
async function outScoreboard(env) {
  const ws = new Date(Date.now() - 7 * 864e5).toISOString();
  const [enr, mails, P, snap] = await Promise.all([
    select(env, "team_actions", "type=eq.campaign_enrol&created_at=gte." + encodeURIComponent(ws) + "&select=status,decided_at&limit=1000").catch(() => []),
    select(env, "team_actions", "type=eq.ghl_email&status=eq.done&created_at=gte." + encodeURIComponent(ws) + "&select=params&limit=1000").catch(() => []),
    select(env, "agent_prospects", "or=(updated_at.gte." + encodeURIComponent(ws) + ",last_call_at.gte." + encodeURIComponent(ws) + ")&select=business_name,phone,decision_maker,status,call_status,last_call_at,updated_at&limit=3000").catch(() => []),
    outreachSnapshot(env).catch(() => null)
  ]);
  const src = (m) => (m.params && m.params.source) || "";
  const cold = (enr || []).filter((a) => a.status === "done").length + (mails || []).filter((m) => src(m) === "studio_cold").length;
  const concept = (mails || []).filter((m) => src(m) === "studio_followup").length;
  const fups = (mails || []).filter((m) => src(m) === "studio_fup").length;
  const replies = (P || []).filter((p) => p.status === "replied" && p.updated_at >= ws);
  const booked = (P || []).filter((p) => p.call_status === "booked" && (p.last_call_at || "") >= ws).length;
  const rep = await secGet(env, "out_repair_v178").catch(() => null);
  // v221 which offer gets more replies (last 30 days of emailed prospects, by the pitch their email used)
  const since30 = new Date(Date.now() - 30 * 864e5).toISOString();
  const PP = await select(env, "agent_prospects", "enrolled_at=gte." + encodeURIComponent(since30) + "&select=status,pitch:leak_report->>pitch,style:leak_report->>style&limit=3000").catch(() => []);
  const pitches = {}, styles = {};
  for (const x of PP || []) { const k = x.pitch || "growth_pack"; const o = pitches[k] || (pitches[k] = { emailed: 0, replied: 0 }); o.emailed++; if (x.status === "replied") o.replied++; const sk = x.style || "standard"; const so = styles[sk] || (styles[sk] = { emailed: 0, replied: 0 }); so.emailed++; if (x.status === "replied") so.replied++; }
  const pts = await outCallPoints(env, [...replies.slice(0, 6).map((p) => p.business_name), ...((snap && snap.top_calls) || []).slice(0, 10).map((c) => c.name)]).catch(() => ({}));
  return {
    ok: true,
    week: { emailed: cold, concept_ready: concept, follow_ups: fups, replies: replies.length, booked, target_booked: 20 },
    replies: replies.slice(0, 6).map((p) => ({ name: p.business_name, phone: p.phone || null, who: p.decision_maker || null, points: (pts[p.business_name] || {}).points || [], gate: (pts[p.business_name] || {}).gate || [], links: (pts[p.business_name] || {}).links || {} })),
    calls: ((snap && snap.top_calls) || []).slice(0, 10).map((c) => ({ ...c, who: c.who || (pts[c.name] || {}).who || null, points: (pts[c.name] || {}).points || [], gate: (pts[c.name] || {}).gate || [], links: (pts[c.name] || {}).links || {} })),
    pitches: Object.entries(pitches).map(([k, v]) => ({ pitch: k, label: (typeof OUT_PITCHES !== "undefined" && OUT_PITCHES[k]) || k, ...v, reply_rate: v.emailed ? Math.round(v.replied / v.emailed * 1000) / 10 : 0 })),
    styles: Object.entries(styles).map(([k, v]) => ({ style: k, label: (typeof OUT_STYLES !== "undefined" && OUT_STYLES[k]) || k, ...v, reply_rate: v.emailed ? Math.round(v.replied / v.emailed * 1000) / 10 : 0 })),
    restart: await outRestartLine(env).catch(() => null),
    repair: rep ? { emails_fixed: rep.emails_fixed || 0, retried: (rep.retried || []).length, finished: !!rep.finished } : null
  };
}
async function outFixRoute(p, m, body, env) {
  if (p === "/outreach-scoreboard" && m === "GET") return json(await outScoreboard(env));
  if (p === "/outreach-repair" && m === "POST") return json(await outRepair(env, { max: 25 }));
  return null;
}
async function outFixTick(env) {
  const lim = await outLimits179(env).catch(() => null);
  await outPitch221(env).catch(() => null);
  let rr = await outRecheckReplies(env).catch(() => null);
  // v285 once more with the wider auto-reply check (bulk "we have received a number of enquiries" notices)
  if (rr === CRON_NOT_DUE) rr = await outRecheckReplies(env, { key: "reply_recheck_v285" }).catch(() => null);
  // v391 (SHOULD 83) once more, strictly: a business marked replied with nothing from a person in GoHighLevel (only an
  // email open, a link click, activity or automatic replies) goes back to sent
  if (rr === CRON_NOT_DUE) rr = await outRecheckReplies(env, { key: "reply_recheck_v391", strict: true }).catch(() => null);
  const a = await outRepair(env).catch((e) => ({ error: String(e.message).slice(0, 120) }));
  const b = await sbFollowTick(env).catch(() => 0);
  if (a === CRON_NOT_DUE && !b && lim === CRON_NOT_DUE && rr === CRON_NOT_DUE) return CRON_NOT_DUE;
  return { limits: lim, replies_rechecked: rr, repair: a === CRON_NOT_DUE ? "done earlier" : a, follow_ups: b };
}
// v179 Past "replies" are re-checked once: if everything a business sent back was automatic (out of office, a bounce,
// "we got your message", a holiday closure), they go back to "sent", lose the replied tag and land on the call list.
async function outRecheckReplies(env, { max = 20, key = "reply_recheck_v179", strict = false } = {}) {
  const k = key;
  const st = (await secGet(env, k).catch(() => null)) || {};
  if (st.finished) return CRON_NOT_DUE;
  const doneIds = new Set(st.ids || []);
  const P = await select(env, "agent_prospects", "status=eq.replied&ghl_contact_id=not.is.null&select=id,business_name,ghl_contact_id" + (strict ? ",call_status,call_outcome,dm:leak_report->dm" : "") + "&limit=1000").catch(() => null);
  if (strict && !Array.isArray(P)) return { error: "couldn't read prospects" };
  const todo = (P || []).filter((p) => !doneIds.has(p.id));
  const reverted = st.reverted || [];
  let n = 0, unsure = 0;
  for (const p of todo) {
    if (n >= max) break;
    n++;
    if (strict) {
      // the owner's own word stays: a call where they were interested or booked, or a DM marked as replied
      if (["interested", "booked", "connected", "awaiting_decision_maker"].includes(p.call_status) || ["interested", "booked", "awaiting_decision_maker"].includes(p.call_outcome) || (((p.dm || (p.leak_report && p.leak_report.dm)) || {}).status === "replied")) { doneIds.add(p.id); continue; }
      const real = await contactHasRealReply(env, p.ghl_contact_id).catch(() => null);
      if (real === null) { unsure++; continue; } // GoHighLevel didn't answer: look again next hour, never revert on a guess
      doneIds.add(p.id);
      if (real) continue;
      await update(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id), { status: "sent" }).catch(() => {});
      await removeTags(env, p.ghl_contact_id, ["outreach-replied"]).catch(() => {});
      await addNote(env, p.ghl_contact_id, "Command: nobody at this business has actually written back (only an email open, a link click or an automatic reply), so it isn't counted as a reply. Back on the call list.").catch(() => {});
      reverted.push(p.business_name);
      continue;
    }
    doneIds.add(p.id);
    const conv = await req(env, "GET", "/conversations/search?" + q({ locationId: env.GHL_LOCATION_ID, contactId: p.ghl_contact_id, limit: 3 })).catch(() => null);
    const texts = [];
    for (const c of (conv && conv.conversations) || []) {
      const m = await getMessages(env, c.id, 20).catch(() => null);
      for (const x of (m && (m.messages && m.messages.messages || m.messages)) || []) if (x && x.direction === "inbound") texts.push({ body: String(x.body || (x.meta && x.meta.email && x.meta.email.subject) || ""), subject: String((x.meta && x.meta.email && x.meta.email.subject) || x.subject || "") });
    }
    if (!texts.length || !texts.every((t) => isAutoReply(t.body, t.subject))) continue;
    await update(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id), { status: "sent" }).catch(() => {});
    await removeTags(env, p.ghl_contact_id, ["outreach-replied"]).catch(() => {});
    await addNote(env, p.ghl_contact_id, "Command: every message back from this business was automatic (out of office, a bounce, a 'we got your message' or a holiday closure), so it isn't counted as a reply. Back on the call list.").catch(() => {});
    reverted.push(p.business_name);
  }
  const finished = todo.length <= n && !unsure;
  await secPut(env, k, { ids: [...doneIds].slice(-2000), reverted: reverted.slice(-200), finished, at: new Date().toISOString() });
  if (finished && reverted.length && telegramReady(env, await getSettings(env).catch(() => ({})))) {
    await notify(env, strict ? "\u{1F916} <b>Reply count corrected</b>\n\n" + reverted.length + " businesses were marked as replied, but nobody there actually wrote back (only an email open, a link click or an automatic reply). They're back on your call list:\n" + esc2(reverted.slice(0, 40).join(", ")) : "\u{1F916} <b>Automatic replies cleaned up</b>\n\n" + reverted.length + " businesses were marked as replied, but everything they sent back was automatic (out of office, bounce, holiday closure). They're back on your call list:\n" + esc2(reverted.slice(0, 40).join(", "))).catch(() => {});
  }
  return { checked: n, reverted: reverted.length, finished, ...(unsure ? { not_checked_yet: unsure } : {}) };
}
// v179 Ty asked for 40 cold emails a day (his maximum): set once, in the cloud.
async function outLimits179(env) {
  const k = "out_limits_v179";
  if (await secGet(env, k).catch(() => null)) return CRON_NOT_DUE;
  const [od] = await select(env, "team_settings", "key=eq.outreach_daily&select=value&limit=1").catch(() => []);
  await saveSetting(env, "outreach_daily", { ...OUT_DEFAULT, ...((od && od.value) || {}), on: true, target: 40 });
  const [cp] = await select(env, "team_settings", "key=eq.campaign&select=value&limit=1").catch(() => []);
  if (cp && cp.value && typeof cp.value === "object") await saveSetting(env, "campaign", { ...cp.value, per_domain_cap: 40 });
  await secPut(env, k, { at: new Date().toISOString(), target: 40 });
  return { target: 40 };
}

// v207 Talking points for each call on "Ring these now": who to ask for, why they're worth it, what we found,
// whether they've looked at anything, and a simple ask. Built from what Command already knows (no AI cost).
async function outCallPoints(env, names) {
  const want = [...new Set((names || []).filter(Boolean))].slice(0, 12);
  if (!want.length) return {};
  const inList = "(" + want.map((n) => '"' + String(n).replace(/["\\]/g, "") + '"').join(",") + ")";
  const [P, D] = await Promise.all([
    select(env, "agent_prospects", "business_name=in." + encodeURIComponent(inList) + "&select=business_name,decision_maker,google_rating,google_reviews,leak,leak_report,status,location,vertical,email,demo_token,report_token&limit=50").catch(() => []),
    select(env, "agent_demos", "business_name=in." + encodeURIComponent(inList) + "&select=business_name,token,views,chats,last_view_at&order=created_at.desc&limit=50").catch(() => [])
  ]);
  const out = {};
  for (const p of P || []) {
    if (out[p.business_name]) continue;
    const lr = p.leak_report || {};
    const pts = [];
    const first = String(p.decision_maker || "").trim().split(/\s+/)[0];
    pts.push(first ? "Ask for " + String(p.decision_maker).trim() + "." : "Ask who looks after bookings or the website.");
    if (p.google_rating && p.google_reviews) pts.push("Open warm: " + p.google_rating + " stars from " + Number(p.google_reviews).toLocaleString("en-AU") + " Google reviews, so they're clearly good at what they do.");
    const ah = (Array.isArray(lr.checks) ? lr.checks : []).find((x) => x && x.key === "after_hours_call");
    const gap = ah && ah.finding ? ah.finding : (Array.isArray(lr.top) && lr.top[0] && lr.top[0].finding) || p.leak || "";
    if (gap && !/^no clea/i.test(gap)) pts.push("The gap: " + String(gap).replace(/\s+/g, " ").slice(0, 220) + (/[.!?]$/.test(gap) ? "" : "."));
    const d = (D || []).find((x) => x.business_name === p.business_name);
    // v285 someone who wrote back is never told "haven't replied yet": Ty opens with their reply
    if (p.status === "replied") pts.push("They wrote back to your " + (lr.dm && lr.dm.status === "replied" ? "message" : "email") + ". Open with: \"Thanks for getting back to me. I wanted to follow up properly by phone.\"");
    else if (d && d.views > 0) pts.push("They've opened what we sent " + d.views + (d.views === 1 ? " time" : " times") + ". Mention it lightly: \"I saw you had a look at the page I put together.\"");
    else if (p.status === "sent" || p.email) pts.push("They've had an email from you but haven't replied yet. \"I sent you a short note last week, just following up in person.\"");
    // v228 the ask matches the offer they were emailed
    const lost = lr.pitch === "revenue_recovery";
    pts.push(lost ? "The ask: \"Would a free 30-minute lost revenue check be useful? I'll show you where enquiries are slipping and what they're worth.\"" : "The ask: \"Would a 15-minute call this week be useful? I'll walk you through what I found and how we'd fix it.\"");
    // v210 links to everything they were sent, so Ty can open it while he talks
    const o = String(env.PUBLIC_ORIGIN || "https://studioflowandsystems.app").replace(/\/+$/, "");
    const links = {};
    if (d && /^[a-f0-9]{40}$/.test(d.token || "")) {
      links.pack = o + "/demo/" + d.token + "/pack";
      const pb = await secGet(env, "packbuild:" + d.token).catch(() => null);
      links.site = pb && pb.slug && pb.status === "done" ? o + "/demo/" + pb.slug : o + "/demo/" + d.token + "/site";
    }
    if (p.report_token) links.report = o + "/leak-report/" + p.report_token;
    out[p.business_name] = { points: pts.slice(0, 5), links, who: p.decision_maker || null, gate: outGateScript(p, gap, lost) };
  }
  return out;
}

// v319 A decision maker saved as a role ("the owner or manager", "the owner (registered to ...)", "Practice Manager")
// has no first name. Before this, every greeting took the first word, so emails said "Hi the," and call scripts said
// "Is the around for two minutes?". dmFirst gives a real first name or "" (callers then use their name-less wording).
var DM_NOT_NAME = /^(the|a|an|our|their|owner|owners|manager|managers|practice|office|clinic|salon|shop|business|director|directors|principal|reception|receptionist|admin|administrator|team|staff|unknown|na|n\/a|none|not|no|nobody|head|general|senior|lead|founder|cofounder|co-founder|partner|partners|someone|whoever|contact|enquiries|info|sales|bookings|ceo|gm|md|coo|cfo|hr|tbc|tbd)$/i;
var DM_TITLE = /^(dr|mr|mrs|ms|miss|mx|prof|professor|sir|dame)\.?$/i;
function dmFirst(dm) {
  const words = String(dm || "").replace(/\([^)]*\)?/g, " ").split(/[\s,;:/&|]+/).filter(Boolean);
  let i = 0;
  while (i < words.length - 1 && DM_TITLE.test(words[i])) i++;
  const w = String(words[i] || "").replace(/^[^\p{L}]+|[^\p{L}'\-]+$/gu, "");
  if (w.length < 2 || DM_NOT_NAME.test(w) || DM_TITLE.test(w) || !/^[\p{L}][\p{L}'\-]*$/u.test(w)) return "";
  return (w[0].toUpperCase() + w.slice(1)).slice(0, 40);
}
// v228 Ty (10 Dec): most calls reach a receptionist, not the owner. A short, honest script for that: ask for help, not
// for the owner; turn every brush-off into a next step (best time, best email, their name).
function outGateScript(p, gap, lost) {
  const first = dmFirst(p.decision_maker), owner = first;
  const who = owner ? first : "the owner";
  const g = [];
  g.push("Open: \"Hi, it's Ty from Studio Flow. Maybe you can help me. Who looks after new enquiries and bookings there?\"" + (owner ? " If it's " + first + ": \"Is " + first + " around for two minutes?\"" : ""));
  g.push("Why you're calling, in one line: \"I put together a short " + (lost ? "report on where enquiries might be slipping through" : "report on how people find and book " + (p.business_name || "you")) + ", and I wanted to make sure it got to the right person.\"");
  g.push("If " + who + " is busy: \"No worries at all. When's usually a good time to catch " + (owner ? "them" : "the owner") + "? And who am I speaking with?\" Write down their name and the time.");
  g.push("If they say \"just email it\": \"Happy to. What's the best email, and whose attention should I put it to?\"");
  if (gap) g.push("If they ask what it's about: \"Mostly the enquiries that come in when you're flat out. " + (/after|voicemail|6:|evening|night/i.test(gap) ? "We rang after hours as a test and it went to voicemail, which is really common." : "A few quick wins I spotted.") + "\"");
  g.push("Next call, use their name: \"Hi [name], it's Ty again, you said " + (owner ? first : "the owner") + " is usually free around now.\"");
  return g;
}
// v210 Ty's call sheet on Telegram every weekday at 10am Sydney time, just before his 10:30 calling hour: up to 10
// businesses, warmest first, each with who to ask for, the number, what to say and links to what they were sent.
async function callSheetText(env) {
  const sb = await outScoreboard(env);
  const rows = [...(sb.replies || []).map((r) => ({ ...r, replied: true })), ...(sb.calls || [])].filter((r) => r.phone).slice(0, 10);
  if (!rows.length) return null;
  const e = (x) => String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const L = ["\u{1F4DE} <b>Today's calls</b> (" + rows.length + "). Warmest first. Log each one in Command › Outreach › Calls.", ""];
  rows.forEach((r, i) => {
    const pts = r.points || [], k = r.links || {};
    const say = pts.find((x) => /^The gap:/.test(x)) || pts.find((x) => /^Open warm:/.test(x)) || "";
    const looked = pts.find((x) => /opened what we sent/.test(x));
    L.push("<b>" + (i + 1) + ". " + e(r.name) + "</b>" + (r.replied ? " \u{1F525} replied" : "") + "\n" + e(r.phone) + (r.who ? " · ask for " + e(r.who) : ""));
    if (say) L.push("Say: " + e(say.replace(/^(The gap|Open warm): /, "")));
    if (looked) L.push("They've opened what we sent. Mention it lightly.");
    if (!r.replied) L.push("If the receptionist answers: \"Maybe you can help me. Who looks after new enquiries and bookings?\" If busy, get the best time and their name.");
    const ln = [k.site ? '<a href="' + e(k.site) + '">their concept</a>' : "", k.pack ? '<a href="' + e(k.pack) + '">their pack</a>' : "", k.report ? '<a href="' + e(k.report) + '">their report</a>' : ""].filter(Boolean);
    if (ln.length) L.push("Open: " + ln.join(" · "));
    L.push("");
  });
  L.push("The ask: \"Would a 15-minute call this week be useful? I'll walk you through what I found.\"");
  return L.join("\n");
}
async function callSheetTick(env) {
  const i = await instGet(env).catch(() => ({}));
  if (i.custom) return CRON_NOT_DUE;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", weekday: "short", hour: "numeric", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  if (["Sat", "Sun"].includes(parts.weekday) || Number(parts.hour) !== 10) return CRON_NOT_DUE;
  const day = parts.year + "-" + parts.month + "-" + parts.day;
  const st = (await secGet(env, "call_sheet").catch(() => null)) || {};
  if (st.day === day) return CRON_NOT_DUE;
  const settings = await getSettings(env).catch(() => ({}));
  if (!telegramReady(env, settings)) return CRON_NOT_DUE;
  const text = await callSheetText(env);
  await secPut(env, "call_sheet", { day, sent: !!text, at: new Date().toISOString() });
  if (!text) return { sent: false };
  await notify(env, text);
  return { sent: true };
}

// v221 Ty (10 Dec): outreach also sells the "money already in your business" offer (lost leads, past customers),
// never as AI software. Once only: if the emails were on the default Growth Pack, switch to alternating both offers.
async function outPitch221(env) {
  const k = "out_pitch_v221";
  if ((await instGet(env).catch(() => ({}))).custom) return CRON_NOT_DUE; // Studio's own outreach only
  if (await secGet(env, k).catch(() => null)) return CRON_NOT_DUE;
  const [od] = await select(env, "team_settings", "key=eq.outreach_daily&select=value&limit=1").catch(() => []);
  const cur = (od && od.value) || {};
  const from = cur.pitch || "growth_pack";
  if (from === "growth_pack") await saveSetting(env, "outreach_daily", { ...OUT_DEFAULT, ...cur, pitch: "mix" });
  await secPut(env, k, { at: new Date().toISOString(), from, to: from === "growth_pack" ? "mix" : from });
  if (from === "growth_pack" && telegramReady(env, await getSettings(env).catch(() => ({})))) await notify(env, "\u{1F4B0} <b>New outreach offer is on</b>\nCold emails now alternate between the Growth Pack and the new \"money already in your business\" offer: lost leads, missed calls and past customers brought back, with no mention of AI. Outreach › This week shows which one gets more replies. Change it any time in Outreach › What the cold emails sell.").catch(() => {});
  return { pitch: from === "growth_pack" ? "mix" : from };
}
