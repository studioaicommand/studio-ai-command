// v439 (PREMIUM 9a) Follow up quotes that went quiet. Client Commands on Growth and up (like the rebooking texts and
// next-visit nudges). In Settings › Message replies the owner switches "Quote follow-ups" on (off until they do) and
// picks the GoHighLevel pipeline stage that means "quote sent". Once a day from 9am on the client's own clock Command
// reads the open deals (GoHighLevel opportunities) in that stage. A deal with no update for 2, 5 or 10 days gets ONE
// approval card per step: a short check-in (under QF_WORDS words) in the owner's name, by text (or email when texts
// are off or there's no mobile), asked on the owner's Telegram. The message never names or changes a price: it only
// asks whether the quote came through, if they have questions, or if they'd like to go ahead.
// - Each deal is remembered with the time it went quiet, so a step is drafted once; if the deal is updated or moved,
//   it starts again from step 1. Several steps already reached (a deal quiet for 12 days when the switch goes on)
//   get only the latest, never three at once. Deals quiet for more than QF_MAX_DAYS days are left to the owner.
// - Never: a deal with a card still waiting, one the owner turned down a card for (until the deal is updated),
//   anyone who asked not to be contacted or can't be reached, anyone with a booking made since the quote went quiet
//   (or one coming up), or a deal that isn't open.
// - Never on autopilot, never in Approve all. On approval nothing is sent if the deal has moved stage, been updated,
//   won or lost, or they've booked since (or GoHighLevel can't be asked).
// - If the pipeline, the deals or the waiting cards can't be read, no cards are made and it tries again next hour.
// v440 (9b1) a reply alerts the owner and stops more check-ins (quoteReply below); v441 (9b2) counts "quotes won after follow-up" (quoteWonMonth below).
var QF_KEY = "quote_followups";
var QF_STEPS = [2, 5, 10];
var QF_WORDS = 50, QF_MAX_RUN = 10, QF_MAX_DAYS = 30, QF_CONTACT_READS = 40;
var QF_ID = /^[A-Za-z0-9_-]{2,64}$/;
var QF_STAGE_HINT = /quot|estimate|proposal|pricing sent|price sent|offer sent/i;
async function qfPlanOk(env) {
  if (typeof planRec !== "function") return true;
  const r = await planRec(env).catch(() => null);
  return !!r && PLAN_RANK[r.plan] >= PLAN_RANK.growth;
}
// "pipelineId:stageId" from the Settings picker, or {} when blank or not ids
function qfParseStage(v) {
  const [p, s] = String(v == null ? "" : v).trim().split(":");
  return QF_ID.test(p || "") && QF_ID.test(s || "") ? { pipeline_id: p, stage_id: s } : {};
}
// Every pipeline and its stages, for the Settings picker; `suggested` is the first stage named like "quote sent".
async function qfStages(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  let d;
  try { d = await listPipelines(env); } catch (err) { return { error: "couldn't read your GoHighLevel pipelines (" + String(err && err.message || err).slice(0, 120) + ")" }; }
  const pipelines = ((d && d.pipelines) || []).filter((p) => p && QF_ID.test(String(p.id || ""))).map((p) => ({ id: p.id, name: String(p.name || "Pipeline").slice(0, 80), stages: (typeof dealStages === "function" ? dealStages(p) : (p.stages || [])).filter((s) => s && QF_ID.test(String(s.id || ""))).map((s) => ({ id: s.id, name: String(s.name || "").slice(0, 80) })) })).filter((p) => p.stages.length);
  let suggested = "";
  for (const p of pipelines) { const s = p.stages.find((x) => QF_STAGE_HINT.test(x.name)); if (s) { suggested = p.id + ":" + s.id; break; } }
  const cfg = inboxSettings(await getSettings(env).catch(() => ({})));
  return { ok: true, pipelines, suggested, on: cfg.quotes === "on", chosen: cfg.quote_pipeline && cfg.quote_stage ? cfg.quote_pipeline + ":" + cfg.quote_stage : "" };
}
async function qfState(env) {
  const [row] = await select(env, "team_settings", `key=eq.${QF_KEY}&select=value&limit=1`);
  const s = (row && row.value) || {};
  s.opps = s.opps && typeof s.opps === "object" ? s.opps : {};
  return s;
}
async function qfSave(env, s) {
  const cut = Date.now() - 120 * 864e5;
  for (const [k, v] of Object.entries(s.opps)) if (!v || (Date.parse(v.at || v.since || 0) || 0) < cut) delete s.opps[k];
  await upsert(env, "team_settings", [{ key: QF_KEY, value: s, updated_at: new Date().toISOString() }], "key");
}
// When a deal went quiet: its last update or stage change, whichever is later (else when it was made).
function qfQuietSince(o) {
  const t = Math.max(Date.parse(o && o.updatedAt || 0) || 0, Date.parse(o && o.lastStageChangeAt || 0) || 0, Date.parse(o && o.lastStatusChangeAt || 0) || 0);
  return t || Date.parse(o && (o.createdAt || o.dateAdded) || 0) || 0;
}
// The step a deal quiet for `days` has reached: 1, 2 or 3 (0 = not yet)
const qfStepFor = (days) => QF_STEPS.reduce((n, d, i) => (days >= d ? i + 1 : n), 0);
const qfCount = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
// What the job is called in the message: the deal's own name, only when it reads like a job (no amounts, no
// numbers, not the person's own name, not too long), so the message never carries a price.
function qfJob(name, person) {
  const t = String(name || "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 40 || /[$€£\d%@]|https?:|www\./i.test(t)) return "";
  if (person && t.toLowerCase().includes(String(person).toLowerCase())) return "";
  if (/^(new )?(deal|opportunity|lead|quote|estimate|job|enquiry|inquiry)s?$/i.test(t)) return "";
  if (!/^[A-Za-z][A-Za-z &'\/,.-]*$/.test(t)) return "";
  return t.replace(/[.,]+$/, "").toLowerCase();
}
// The check-in for step 1, 2 or 3: under QF_WORDS words, in the owner's name, never a price.
function qfMessage({ step, first, owner, biz, job }) {
  const hi = "Hi " + (first || "there") + ",";
  const me = owner ? " it's " + owner + " from " + biz + "." : " it's " + biz + ".";
  const make = (withMe, withJob) => {
    const q = withJob && job ? "the quote for " + job : "the quote we sent you";
    const body = step >= 3 ? " One last check-in on " + q + ". No pressure at all, and if the timing isn't right that's fine. Just reply whenever you'd like to go ahead."
      : step === 2 ? " Just following up on " + q + ". Do you have any questions, or would you like to go ahead? Just reply and we'll get you booked in."
      : " Just checking " + q + " came through okay. Happy to answer any questions, just reply here.";
    return hi + (withMe ? me : "") + body;
  };
  for (const [a, b] of [[true, true], [true, false], [false, true], [false, false]]) { const m = make(a, b); if (qfCount(m) < QF_WORDS) return m; }
  return make(false, false).split(/\s+/).slice(0, QF_WORDS - 1).join(" ");
}
const qfLive = (x) => !!x && !/cancel|invalid|no.?show/i.test(String(x.appointmentStatus || x.status || ""));
// Has this person a booking made since `since`, starting after it, or still coming up? null when it can't be asked.
async function qfBooked(env, contactId, since) {
  const ap = await req(env, "GET", "/contacts/" + encodeURIComponent(contactId) + "/appointments", null, "2021-04-15");
  if (!ap || typeof ap !== "object" || !Array.isArray(ap.events || ap.appointments)) return null;
  return (ap.events || ap.appointments).some((x) => qfLive(x) && ((Date.parse(x.startTime || 0) || 0) > since || (Date.parse(x.dateAdded || x.createdAt || 0) || 0) >= since));
}
async function qfConfig(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return { skipped: "Studio's own Command" };
  if (!enabled(env)) return { skipped: "GHL not connected" };
  if (!(await qfPlanOk(env))) return { skipped: "Growth plan" };
  const settings = await getSettings(env).catch(() => ({}));
  const cfg = inboxSettings(settings);
  if (cfg.quotes !== "on") return { skipped: "switched off in Settings" };
  if (!cfg.quote_pipeline || !cfg.quote_stage) return { skipped: "no quote stage chosen in Settings" };
  return { inst, settings, cfg };
}
// The deals sitting quiet in the chosen stage (reads only). Throws nothing: { error } when GoHighLevel can't be read.
async function qfList(env) {
  const c = await qfConfig(env);
  if (!c.cfg) return c;
  const { cfg } = c;
  let pipes;
  try { pipes = await listPipelines(env); } catch (err) { return { error: "couldn't read your GoHighLevel pipelines (" + String(err && err.message || err).slice(0, 120) + ")" }; }
  const pipe = ((pipes && pipes.pipelines) || []).find((p) => p && p.id === cfg.quote_pipeline);
  const stage = pipe && (pipe.stages || []).find((s) => s && s.id === cfg.quote_stage);
  if (!stage) return { skipped: "the quote stage chosen in Settings isn't in GoHighLevel any more" };
  const T = Date.now(), DAY = 864e5, opps = [];
  for (let page = 1; page <= 5; page++) {
    let d;
    try { d = await req(env, "GET", "/opportunities/search?" + q({ location_id: env.GHL_LOCATION_ID, pipeline_id: pipe.id, pipeline_stage_id: stage.id, status: "open", limit: 100, page })); } catch (err) { return { error: "couldn't read the deals in " + String(stage.name || "your quote stage").slice(0, 60) + " (" + String(err && err.message || err).slice(0, 100) + ")" }; }
    if (!d || !Array.isArray(d.opportunities)) return { error: "couldn't read the deals in " + String(stage.name || "your quote stage").slice(0, 60) };
    opps.push(...d.opportunities);
    if (d.opportunities.length < 100) break;
  }
  const quiet = [];
  for (const o of opps) {
    if (!o || !QF_ID.test(String(o.id || "")) || (o.pipelineStageId && o.pipelineStageId !== stage.id) || (o.pipelineId && o.pipelineId !== pipe.id)) continue;
    if (o.status && String(o.status).toLowerCase() !== "open") continue;
    const cid = String(o.contactId || (o.contact && o.contact.id) || "");
    if (!QF_ID.test(cid)) continue;
    const since = qfQuietSince(o); if (!since) continue;
    const days = Math.floor((T - since) / DAY), step = qfStepFor(days);
    if (!step || days > QF_MAX_DAYS) continue;
    quiet.push({ opportunity_id: o.id, contact_id: cid, name: String(o.name || "").slice(0, 120), days, step, quiet_since: new Date(since).toISOString() });
  }
  quiet.sort((a, b) => b.days - a.days || a.opportunity_id.localeCompare(b.opportunity_id));
  return { ok: true, stage: String(stage.name || "").slice(0, 80), pipeline_id: pipe.id, stage_id: stage.id, quiet };
}
async function quoteScan(env, { force = false } = {}) {
  const c = await qfConfig(env);
  if (!c.cfg) return c;
  const { inst, settings, cfg } = c;
  const now = await localNow(env);
  let s;
  try { s = await qfState(env); } catch (err) { return { error: "couldn't read which quotes were followed up before (" + String(err && err.message || err).slice(0, 100) + "); tried again next hour" }; }
  const day = String(now.date || "").slice(0, 10);
  if (!force && (now.hour < 9 || s.last_scan_day === day)) return { skipped: "not time yet" };
  const L = await qfList(env).catch((err) => ({ error: String(err && err.message || err).slice(0, 140) }));
  if (L.error) return { error: L.error + "; no follow-ups made, tried again next hour" };
  if (!L.ok) return L;
  let cards;
  try { cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.quote&select=id,status,params&order=created_at.desc&limit=1000"); } catch { cards = null; }
  if (!Array.isArray(cards)) return { error: "couldn't check the quote follow-ups still waiting for you; no follow-ups made, tried again next hour" };
  // v440 (9b1) a quote they've answered gets no more check-ins (the reply is remembered, and a "mark it won" card counts too)
  let answered;
  try { answered = await select(env, "team_actions", "type=eq.ghl_opportunity_status&params->>source=eq.quote_reply&select=id,status,params&order=created_at.desc&limit=1000"); } catch { answered = null; }
  if (!Array.isArray(answered)) return { error: "couldn't check which quotes have been answered; no follow-ups made, tried again next hour" };
  const tz = now.tz || (await localTz(env));
  const smsOk = !!(cfg.sms_live && cfg.sms !== "off");
  const owner = String(inst.owner_first || String(inst.owner_name || "").split(" ")[0] || "").trim();
  const biz = String(inst.business_name || "us").trim();
  const out = { ok: true, quiet: L.quiet.length, queued: 0, skipped: {} };
  const skip = (why) => { out.skipped[why] = (out.skipped[why] || 0) + 1; };
  let reads = 0;
  for (const d of L.quiet) {
    if (out.queued >= QF_MAX_RUN) break;
    const mine = cards.filter((a) => a && a.params && String(a.params.opportunity_id || "") === d.opportunity_id);
    if (mine.some((a) => a.status === "pending")) { skip("a follow-up is still waiting"); continue; }
    const now_ = mine.filter((a) => a.params.quiet_since === d.quiet_since);
    if (now_.some((a) => a.status === "rejected")) { skip("you turned one down"); continue; }
    const mem = s.opps[d.opportunity_id];
    if ((mem && mem.replied_since === d.quiet_since) || answered.some((a) => a && a.params && String(a.params.opportunity_id || "") === d.opportunity_id && a.params.quiet_since === d.quiet_since)) { skip("they've replied"); continue; }
    const done = Math.max(0, ...now_.map((a) => +a.params.step || 0), mem && mem.since === d.quiet_since ? +mem.step || 0 : 0);
    if (d.step <= done) { skip("already followed up"); continue; }
    if (reads >= QF_CONTACT_READS) break;
    reads++;
    let ct = null; try { ct = (await getContact(env, d.contact_id))?.contact || null; } catch { ct = null; }
    if (!ct) { skip("couldn't read the contact"); continue; }
    if (ct.dnd) { skip("asked not to be contacted"); continue; }
    const channel = ct.phone && smsOk && wbCanContact(ct, "sms") ? "sms" : ct.email && wbCanContact(ct, "email") ? "email" : null;
    if (!channel) { skip("can't be contacted"); continue; }
    let booked; try { booked = await qfBooked(env, d.contact_id, Date.parse(d.quiet_since)); } catch { booked = null; }
    if (booked === null) { skip("couldn't check their bookings"); continue; }
    if (booked) { skip("has a booking"); continue; }
    const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ") || String(ct.contactName || ct.name || "A customer");
    const first = String(ct.firstName || name.split(" ")[0] || "").slice(0, 40);
    const job = qfJob(d.name, name) || qfJob(d.name, first);
    const message = qfMessage({ step: d.step, first, owner, biz, job });
    const subject = (d.step >= 3 ? "One last check-in on your quote" : "Your quote" + (job ? " for " + job : "")).slice(0, 120);
    const drafted = new Date().toISOString();
    const after = QF_STEPS[d.step - 1];
    const reason = (name + "'s quote" + (job ? " for " + job : "") + " has sat in \u201c" + L.stage + "\u201d for " + d.days + " day" + (d.days === 1 ? "" : "s") + " with no update (since " + rbWhen(d.quiet_since, tz, false) + "). This is check-in " + d.step + " of 3 (after " + QF_STEPS.join(", ").replace(/, (\d+)$/, " and $1") + " days quiet): " + (channel === "sms" ? "a text" : "an email") + " in your name that doesn't mention or change the price.\n\nNothing is sent until you approve it, and nothing goes if the quote moves on or they book first.").slice(0, 700);
    const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_followup", title: ("Quote follow-up: " + name + " (" + (job || "quote") + ", " + d.days + " days quiet)").slice(0, 200), reason, params: { kind: "quote", source: "quote_followups", opportunity_id: d.opportunity_id, pipeline_id: L.pipeline_id, stage_id: L.stage_id, step: d.step, after_days: after, quiet_since: d.quiet_since, drafted_at: drafted, contact_id: d.contact_id, contact_name: name, channel, send_type: INBOX_CHANNELS[channel].send, subject, message }, status: "pending" }]).catch(() => []);
    if (!row) continue;
    s.opps[d.opportunity_id] = { since: d.quiet_since, step: d.step, at: drafted };
    out.queued++;
    const sent = await askTy(env, row, { settings }).catch(() => null);
    if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
  }
  if (!force) s.last_scan_day = day;
  try { await qfSave(env, s); } catch (err) { return { ...out, error: "the follow-ups were made but couldn't be remembered (" + String(err && err.message || err).slice(0, 100) + ")" }; }
  return out;
}
// Approving a quote follow-up: only while the deal is still open, in the same stage and not updated since it went
// quiet, and they haven't booked since.
async function quoteStillWanted(env, p) {
  if (!p || p.kind !== "quote" || !p.contact_id) return;
  const sorry = "Couldn't check the quote in GoHighLevel just now, so nothing was sent. Try again in a minute.";
  if (!QF_ID.test(String(p.opportunity_id || ""))) throw new Error("There's no quote on this card, so nothing was sent.");
  let d;
  try { d = await req(env, "GET", "/opportunities/" + encodeURIComponent(p.opportunity_id)); } catch (err) { throw ghlGone(err) ? new Error("That quote isn't in GoHighLevel any more, so nothing was sent.") : checkLater(sorry); } // v481 (R46) the card stays waiting
  const o = d && (d.opportunity || d);
  if (!o || String(o.id || "") !== String(p.opportunity_id)) throw checkLater(sorry);
  if (o.status && String(o.status).toLowerCase() !== "open") throw new Error("That quote is marked " + String(o.status).toLowerCase().slice(0, 20) + " now, so nothing was sent.");
  if ((o.pipelineStageId && p.stage_id && o.pipelineStageId !== p.stage_id) || (o.pipelineId && p.pipeline_id && o.pipelineId !== p.pipeline_id)) throw new Error("That quote has moved to another stage, so nothing was sent.");
  const since = Date.parse(p.quiet_since || 0) || 0;
  if (qfQuietSince(o) > since + 6e4) throw new Error("That quote has been updated since, so nothing was sent.");
  let booked; try { booked = await qfBooked(env, p.contact_id, since); } catch { booked = null; }
  if (booked === null) throw checkLater("Couldn't check your calendar just now, so nothing was sent. Try again in a minute.");
  if (booked) throw new Error("They've booked since, so nothing was sent.");
  // v440 (9b1) not after they've answered: the owner replies to them instead
  let s;
  try { s = await qfState(env); } catch { throw checkLater(sorry); }
  const mem = s.opps[String(p.opportunity_id)];
  if (mem && mem.replied_since === p.quiet_since && (Date.parse(mem.replied_at || 0) || 0) >= (Date.parse(p.drafted_at || 0) || 0)) throw new Error("They've replied since, so nothing was sent. Their message is in your replies.");
}
// v440 (PREMIUM 9b1) Someone answers a quote follow-up that was sent. Any real reply (the inbox has already set aside
// automatic replies and opt-outs) stops further check-ins for that quote. A reply that says yes (and no "not" in it)
// alerts the owner straight away (any hour, like urgent words) with ONE approval card to mark the deal Won in
// GoHighLevel, a link to the contact in GoHighLevel and the next step (book the job in); nothing changes until they
// approve, and approving only marks it Won while the deal is still open. A reply that asks a question alerts them
// straight away too, once per quote. Either way the inbox goes on to draft its usual reply for the owner to approve.
// Only for a check-in sent in the last QF_REPLY_DAYS days, on a client Command on Growth and up; the same message
// arriving twice alerts once.
var QF_REPLY_DAYS = 21;
var QF_YES_RE = /\b(go ahead|go for it|let'?s do it|let'?s go|we'?ll take it|i'?ll take it|accept(ed)?|approved?|happy to proceed|proceed|book (it|us|me) in|lock (it|us|me) in|sounds good|all good|yes|yep|yeah|yup|sure|definitely|absolutely)\b/i;
var QF_NO_RE = /\b(no|nope|not|can'?t|cannot|won'?t|unable|don'?t|doesn'?t|isn'?t|wasn'?t|decline|declined|elsewhere|someone else|another (company|quote|business)|too (much|expensive|high|dear))\b/i;
var QF_ASK_RE = /\?|^\s*(how|what|when|where|why|who|which|can|could|do|does|did|is|are|will|would|should|any)\b/i;
function qfSaysYes(t) { t = String(t || "").trim(); return !!t && t.length <= 400 && QF_YES_RE.test(t) && !QF_NO_RE.test(t); }
function qfAsks(t) { t = String(t || "").trim(); return !!t && QF_ASK_RE.test(t); }
function qfGhlLink(env, contactId) {
  const loc = String(env.GHL_LOCATION_ID || "");
  return QF_ID.test(loc) && QF_ID.test(String(contactId || "")) ? "https://app.gohighlevel.com/v2/location/" + loc + "/contacts/detail/" + contactId : "";
}
async function quoteReply(env, { contactId, text, channel, msgId, settings }) {
  const cid = String(contactId || "");
  if (!QF_ID.test(cid) || !String(text || "").trim()) return null;
  const T = Date.now();
  const sentCards = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.quote&params->>contact_id=eq." + encodeURIComponent(cid) + "&status=eq.done&select=id,params,created_at,decided_at&limit=50").catch(() => null);
  if (!Array.isArray(sentCards) || !sentCards.length) return null;
  const at = (a) => Date.parse(a.decided_at || a.created_at || 0) || 0;
  const fu = sentCards.filter((a) => a && a.params && a.params.source === "quote_followups" && QF_ID.test(String(a.params.opportunity_id || "")) && T - at(a) < QF_REPLY_DAYS * 864e5 && at(a) <= T).sort((a, b) => at(b) - at(a))[0];
  if (!fu) return null;
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom || !(await qfPlanOk(env))) return null;
  const p = fu.params, oid = String(p.opportunity_id);
  let s;
  try { s = await qfState(env); } catch (err) { return { error: "couldn't read the quote follow-ups (" + String((err && err.message) || err).slice(0, 100) + ")" }; }
  const mem = s.opps[oid] && typeof s.opps[oid] === "object" ? s.opps[oid] : { since: p.quiet_since, step: +p.step || 1, at: p.drafted_at || new Date(at(fu)).toISOString() };
  const seen = Array.isArray(mem.reply_msgs) ? mem.reply_msgs : [];
  if (msgId && seen.includes(String(msgId))) return { handled: false, skipped: "already seen" };
  const now = new Date().toISOString();
  // any reply stops more check-ins for this quote (quoteScan and quoteStillWanted read replied_at)
  mem.replied_at = now; mem.replied_since = p.quiet_since;
  if (msgId) mem.reply_msgs = [...seen, String(msgId).slice(0, 120)].slice(-5);
  s.opps[oid] = mem;
  const yes = qfSaysYes(text), asks = !yes && qfAsks(text);
  let out = { handled: false, quote: "replied", opportunity_id: oid };
  // still an open deal? a deal already won or lost needs no alert
  let o = null;
  if (yes || asks) { try { const d = await req(env, "GET", "/opportunities/" + encodeURIComponent(oid)); o = d && (d.opportunity || d); if (o && String(o.id || "") !== oid) o = null; } catch { o = null; } }
  const closed = o && o.status && String(o.status).toLowerCase() !== "open";
  let ct = null; try { ct = (await getContact(env, cid))?.contact || null; } catch {}
  const name = (ct && ([ct.firstName, ct.lastName].filter(Boolean).join(" ") || ct.contactName)) || p.contact_name || "A customer";
  const job = qfJob(o && o.name || "", name);
  const what = job ? "the quote for " + job : "their quote";
  const link = qfGhlLink(env, cid);
  const said = (typeof leadDefang === "function" ? leadDefang(text) : String(text)).replace(/\s+/g, " ").trim().slice(0, 300);
  const ch = (typeof INBOX_CHANNELS === "object" && INBOX_CHANNELS[channel] && INBOX_CHANNELS[channel].label) || "a message";
  if (yes && !closed) {
    let mine;
    try { mine = await select(env, "team_actions", "type=eq.ghl_opportunity_status&params->>source=eq.quote_reply&params->>opportunity_id=eq." + encodeURIComponent(oid) + "&select=id,status,params&limit=20"); } catch { mine = null; }
    if (!Array.isArray(mine)) { await qfSave(env, s).catch(() => {}); return { error: "couldn't check for a quote card already waiting" }; }
    if (mine.some((a) => a.params && a.params.quiet_since === p.quiet_since)) out = { handled: true, quote: "yes", skipped: "already asked you about this quote", opportunity_id: oid };
    else {
      const reason = (name + " replied yes on " + ch + " to your check-in about " + what + ". They wrote: \"" + said + "\"\n\nNext step: approve to mark the deal Won in GoHighLevel, then book the job in with them. Command is also drafting your reply to them as usual, for you to approve." + (link ? "\n\nOpen them in GoHighLevel: " + link : "") + "\n\nNothing changes in GoHighLevel until you approve, and only while the deal is still open.").slice(0, 900);
      const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_opportunity_status", title: ("\u2705 " + name + " said yes to " + what + ": mark it won?").slice(0, 200), reason, params: { source: "quote_reply", kind: "quote_won", opportunity_id: oid, opportunity_name: String((o && o.name) || p.contact_name || "Quote").slice(0, 120), status: "won", contact_id: cid, contact_name: name, quiet_since: p.quiet_since, followup_id: fu.id, step: +p.step || 1, inbound: String(text).slice(0, 1000), ...(msgId ? { message_id: String(msgId).slice(0, 120) } : {}), ...(link ? { link } : {}) }, status: "pending" }]).catch(() => []);
      if (!row) { await qfSave(env, s).catch(() => {}); return { error: "couldn't save the quote card" }; }
      const sent = await askTy(env, row, { urgent: true, settings }).catch(() => null);
      if (typeof inboxRemember === "function") await inboxRemember(env, row, sent).catch(() => {});
      out = { handled: true, quote: "yes", card: row.id, alerted: !!(sent && sent.sent !== false), opportunity_id: oid };
    }
  } else if (asks && !closed && mem.asked_since !== p.quiet_since) {
    const msg = "\u{1F4AC} <b>" + esc(name) + " asked about " + esc(what) + "</b> (" + esc(ch) + ")\nThey wrote: \u201C" + esc(said) + "\u201D\n\nCommand is drafting your answer for you to approve as usual, and won't send them any more check-ins about this quote." + (link ? "\n\nOpen them in GoHighLevel: " + esc(link) : "");
    const r = await notify(env, msg, { urgent: true, alert: true, settings }).catch(() => null);
    if (r && r.sent) mem.asked_since = p.quiet_since;
    out = { handled: true, quote: "question", alerted: !!(r && r.sent), opportunity_id: oid };
  }
  try { await qfSave(env, s); } catch (err) { return { ...out, error: "couldn't remember the reply (" + String((err && err.message) || err).slice(0, 100) + ")" }; }
  return out;
}
// Approving "mark it won": only while the deal is still open (GoHighLevel can't be asked: nothing changes).
async function quoteWonOk(env, p) {
  if (!p || p.source !== "quote_reply") return;
  if (!QF_ID.test(String(p.opportunity_id || ""))) throw new Error("Couldn't find that deal, so nothing was changed.");
  let d;
  try { d = await req(env, "GET", "/opportunities/" + encodeURIComponent(p.opportunity_id)); } catch (err) { throw ghlGone(err) ? new Error("That deal isn't in GoHighLevel any more, so nothing was changed.") : checkLater("Couldn't check the deal in GoHighLevel just now, so nothing was changed. Try again in a minute."); }
  const o = d && (d.opportunity || d);
  if (!o || String(o.id || "") !== String(p.opportunity_id)) throw checkLater("Couldn't check the deal in GoHighLevel just now, so nothing was changed. Try again in a minute.");
  if (o.status && String(o.status).toLowerCase() !== "open") throw new Error("That deal is already marked " + String(o.status).toLowerCase().slice(0, 20) + ", so nothing was changed.");
}
// v441 (PREMIUM 9b2) "Quotes won after follow-up" for the value report (Value, the report on the 1st and its email).
// followed: how many quotes had a check-in go that month (an approved quote follow-up card, so sent; waiting or
// turned-down cards don't count; a quote with several check-ins counts once). won: how many quotes GoHighLevel shows
// as won that month, after a check-in went (check-ins from up to QF_WON_BACK days before the month count, so a quote
// followed up late last month and won this month is counted this month). Each deal is read once from GoHighLevel, the
// newest QF_WON_CHECK; won is null when GoHighLevel can't be asked, so the report never says "0 won" by mistake.
// Client Commands on Growth and up only. Reads only: changes nothing in GoHighLevel, sends nothing, asks no AI.
// Throws when the follow-up cards can't be read (the report then waits and tries again next hour).
var QF_WON_BACK = 60, QF_WON_CHECK = 40;
async function quoteWonMonth(env, { from, to } = {}) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return null;
  if (!(await qfPlanOk(env))) return null;
  const f = Date.parse(from) || 0, e = Date.parse(to) || Date.now();
  const back = new Date(Math.max(0, f - QF_WON_BACK * 864e5)).toISOString();
  const cards = await select(env, "team_actions", "type=eq.ghl_followup&params->>kind=eq.quote&created_at=gte." + encodeURIComponent(back) + "&select=id,status,params,created_at,decided_at&order=created_at.desc&limit=1000");
  if (!Array.isArray(cards)) throw new Error("quote follow-up cards couldn't be read");
  const at = (a) => Date.parse(a.decided_at || a.created_at || 0) || 0;
  const went = cards.filter((a) => a && a.params && a.params.kind === "quote" && a.params.source === "quote_followups" && (a.status === "done" || a.status === "sent") && QF_ID.test(String(a.params.opportunity_id || "")) && at(a) < e);
  const first = new Map(), newest = new Map(), followed = new Set();
  for (const a of went) {
    const oid = String(a.params.opportunity_id), t = at(a);
    if (!first.has(oid) || t < first.get(oid)) first.set(oid, t);
    if (!newest.has(oid) || t > newest.get(oid)) newest.set(oid, t);
    if (t >= f) followed.add(oid);
  }
  if (!first.size) return { followed: 0, won: 0 };
  if (typeof enabled === "function" && !enabled(env)) return { followed: followed.size, won: null };
  const check = [...first.keys()].sort((a, b) => newest.get(b) - newest.get(a)).slice(0, QF_WON_CHECK);
  const res = await Promise.all(check.map(async (oid) => {
    let d;
    try { d = await req(env, "GET", "/opportunities/" + encodeURIComponent(oid)); } catch { return null; }
    const o = d && (d.opportunity || d);
    if (!o || String(o.id || "") !== oid) return null;
    if (String(o.status || "").toLowerCase() !== "won") return false;
    const w = Date.parse(o.lastStatusChangeAt || o.updatedAt || 0) || 0;
    return !!w && w >= f && w < e && w >= first.get(oid) - 6e4;
  }));
  if (res.some((x) => x === null)) return { followed: followed.size, won: null };
  return { followed: followed.size, won: res.filter(Boolean).length };
}
function quoteWonLine(d) {
  if (!d || !(d.followed > 0 || d.won > 0)) return "";
  const q = (k) => k + " quote" + (k === 1 ? "" : "s");
  if (!(d.followed > 0)) return q(d.won) + " won after a follow-up";
  return q(d.followed) + " followed up" + (d.won == null ? "" : ", " + d.won + " won after a follow-up");
}
