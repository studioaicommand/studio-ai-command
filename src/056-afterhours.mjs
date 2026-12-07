// v159 After-hours check. Before Ty contacts a lead, Command has GoHighLevel ring the business once from the Studio
// Flow number around 6pm (Brisbane), and reads back what happened: answered, voicemail, rang out or busy.
// GoHighLevel does the calling: Command adds the tag below to the lead's contact, and a GHL workflow
// ("Voice AI Outbound Call" on that tag) rings them. The Voice AI agent says one honest line if a person answers
// and hangs up; nothing is recorded. Next run, Command reads the call from the contact's conversation (and any
// result tag the agent set), saves it on the lead as a confirmed finding, and the first message can say it plainly:
// "I rang at 6:10 on Tuesday as a test and it went to voicemail."
// Off until Ty switches it on (Settings, or "/afterhours" in the API) after the GHL workflow is set up.
var AH_TAG = "sf-afterhours-check";
var AH_RESULT_TAGS = { "ah-answered": "answered", "ah-voicemail": "voicemail", "ah-no-answer": "no_answer", "ah-busy": "busy" };
var AH_DEFAULT = { on: false, max: 12, days: [1, 2, 3, 4, 5], hour: 18, pending: {}, runs: [] };
function ahPhone(v) {
  let d = String(v || "").replace(/[^\d+]/g, "");
  if (!d) return null;
  if (d.startsWith("+")) return /^\+61[2-478]\d{8}$/.test(d) ? d : null;
  if (d.startsWith("61") && d.length === 11) d = "+" + d;
  else if (d.startsWith("0") && d.length === 10) d = "+61" + d.slice(1);
  else return null;
  return /^\+61[2-478]\d{8}$/.test(d) ? d : null;
}
async function ahCfg(env) { return { ...AH_DEFAULT, ...((await secGet(env, "afterhours").catch(() => null)) || {}) }; }
async function ahSave(env, c) { c.runs = (c.runs || []).slice(-30); await secPut(env, "afterhours", c); }
function ahWhen(iso) {
  const t = new Date(Date.parse(iso) + 10 * 36e5);
  const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][t.getUTCDay()];
  let h = t.getUTCHours(); const m = String(t.getUTCMinutes()).padStart(2, "0"); const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12;
  return { day, time: h + ":" + m + ap };
}
// Read what happened on the call: result tag from the Voice AI agent first, then the call in the conversation.
function ahOutcome(msgs, tags, since) {
  for (const t of tags || []) if (AH_RESULT_TAGS[String(t).toLowerCase()]) return { outcome: AH_RESULT_TAGS[String(t).toLowerCase()], at: null };
  const calls = (msgs || []).filter((m) => /CALL/i.test(String(m.messageType || m.type || "")) && Date.parse(m.dateAdded || 0) >= Date.parse(since) - 6e4);
  if (!calls.length) return null;
  const c = calls[calls.length - 1];
  const s = JSON.stringify([c.status, c.meta, c.callStatus, c.body]).toLowerCase();
  const dur = +(c.meta?.call?.duration ?? c.callDuration ?? c.duration ?? 0) || 0;
  const outcome = /voicemail|machine/.test(s) ? "voicemail" : /no.?answer|unanswered|not.?answered|missed/.test(s) ? "no_answer" : /busy/.test(s) ? "busy" : /fail|cancel/.test(s) ? "failed" : /complet|answered|connected/.test(s) && dur > 0 ? "answered" : /complet/.test(s) ? "no_answer" : "unknown";
  return { outcome, at: c.dateAdded || null, duration: dur };
}
var AH_WORDS = { voicemail: "it went to voicemail", no_answer: "it rang out with no answer and no voicemail", busy: "the line was busy", answered: "someone answered", failed: "the call didn't connect", unknown: "we couldn't tell what happened" };
// Evening run: tag today's new leads so GoHighLevel rings them.
async function ahStart(env, c) {
  const rows = await select(env, "agent_prospects", "status=eq.to_send&select=id,business_name,phone,ghl_contact_id,leak_report,created_at&order=created_at.desc&limit=200").catch(() => []);
  const since = Date.now() - 14 * 864e5;
  const pick = rows.filter((p) => ahPhone(p.phone) && Date.parse(p.created_at || 0) >= since && !(p.leak_report && p.leak_report.after_hours) && !c.pending[p.id]).slice(0, c.max);
  const now = new Date().toISOString(); let tagged = 0; const errs = [];
  for (const p of pick) {
    try {
      let id = p.ghl_contact_id;
      if (!id) {
        const d = await req(env, "POST", "/contacts/upsert", { locationId: env.GHL_LOCATION_ID, phone: ahPhone(p.phone), companyName: String(p.business_name || "").slice(0, 100) || void 0, firstName: String(p.business_name || "").slice(0, 60) || void 0, source: "Studio outreach (after-hours check)", tags: ["outreach-prospect"] });
        id = d?.contact?.id;
        if (id) await update(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id), { ghl_contact_id: id }).catch(() => {});
      }
      if (!id) throw new Error("no contact");
      await removeTags(env, id, [AH_TAG, ...Object.keys(AH_RESULT_TAGS)]).catch(() => {});
      await addTags(env, id, [AH_TAG]);
      c.pending[p.id] = { contact_id: id, at: now, name: p.business_name || "" };
      tagged++;
    } catch (e) { errs.push((p.business_name || p.id) + ": " + String(e.message || e).slice(0, 80)); }
  }
  c.runs.push({ at: now, kind: "start", tagged, errors: errs.length });
  await ahSave(env, c);
  return { tagged, errors: errs.slice(0, 5) };
}
// Read results for calls placed at least 15 minutes ago. Give up after a day (the workflow didn't ring them).
async function ahCollect(env, c, { force = false } = {}) {
  const out = { done: 0, waiting: 0, counts: {} };
  for (const [pid, it] of Object.entries(c.pending)) {
    const age = Date.now() - Date.parse(it.at);
    if (!force && age < 15 * 6e4) { out.waiting++; continue; }
    const [h, ct] = await Promise.all([inboxHistory(env, it.contact_id).catch(() => ({ messages: [] })), getContact(env, it.contact_id).catch(() => null)]);
    let r = ahOutcome(h.messages, ct?.contact?.tags, it.at);
    if (!r && age < 20 * 36e5) { out.waiting++; continue; }
    if (!r) r = { outcome: "not_called", at: null };
    const [p] = await select(env, "agent_prospects", "id=eq." + encodeURIComponent(pid) + "&select=id,leak_report&limit=1").catch(() => []);
    if (p) {
      const lr = p.leak_report && typeof p.leak_report === "object" ? p.leak_report : {};
      const rang = r.at || it.at, w = ahWhen(rang);
      const rec = { outcome: r.outcome, rang_at: rang, day: w.day, time: w.time, duration: r.duration || 0, checked_at: new Date().toISOString() };
      const checks = Array.isArray(lr.checks) ? lr.checks.filter((x) => x.key !== "after_hours_call") : [];
      if (["voicemail", "no_answer", "busy"].includes(r.outcome)) checks.push({ key: "after_hours_call", label: "After-hours test call", status: "leak", confidence: "confirmed", finding: `We rang at ${w.time} on ${w.day} as a test and ${AH_WORDS[r.outcome]}.`, evidence: "Studio Flow test call, " + w.day + " " + w.time, why: "Most evening callers are new customers, and many won't leave a message or ring back.", fix: "Every call answered, day and night, with bookings made on the spot.", angle: "Say plainly it was a test call (never pretend to be a customer). Lead with this, it's the strongest proof.", weight: 3 });
      await update(env, "agent_prospects", "id=eq." + encodeURIComponent(pid), { leak_report: { ...lr, after_hours: rec, checks }, updated_at: new Date().toISOString() }).catch(() => {});
    }
    await removeTags(env, it.contact_id, [AH_TAG]).catch(() => {});
    delete c.pending[pid];
    out.done++; out.counts[r.outcome] = (out.counts[r.outcome] || 0) + 1;
  }
  if (out.done) { c.runs.push({ at: new Date().toISOString(), kind: "collect", ...out }); await ahSave(env, c); }
  return out;
}
function ahSummary(counts) {
  const n = Object.values(counts).reduce((a, b) => a + b, 0);
  const missed = (counts.voicemail || 0) + (counts.no_answer || 0) + (counts.busy || 0);
  return `📞 <b>After-hours checks: ${n} rang</b>\n` + [counts.voicemail && `${counts.voicemail} went to voicemail`, counts.no_answer && `${counts.no_answer} rang out (no voicemail)`, counts.busy && `${counts.busy} busy`, counts.answered && `${counts.answered} answered`, counts.not_called && `${counts.not_called} weren't rung (check the GHL workflow)`].filter(Boolean).map((x) => "• " + x).join("\n") + (missed ? `\n${missed} now have a real reason to write. It's on their lead card and the first message will use it.` : "");
}
async function ahTick(env) {
  const i = await instGet(env).catch(() => ({}));
  if (i.custom) return CRON_NOT_DUE;
  if (!enabled(env)) return CRON_NOT_DUE;
  const c = await ahCfg(env);
  if (!c.on) return CRON_NOT_DUE;
  const t = brisbaneNow();
  const res = {};
  if (Object.keys(c.pending).length) {
    const r = await ahCollect(env, c);
    if (r.done) { res.collected = r.done; await notify(env, ahSummary(r.counts)).catch(() => {}); }
  }
  const today = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 10);
  if (c.days.includes(t.dow) && t.hour === c.hour && c.last_start !== today) {
    c.last_start = today;
    const r = await ahStart(env, c);
    res.tagged = r.tagged;
  }
  return Object.keys(res).length ? res : CRON_NOT_DUE;
}
async function ahRoute(p, m, body, env) {
  if (p !== "/afterhours" && p !== "/afterhours/run" && p !== "/afterhours/collect") return null;
  const c = await ahCfg(env);
  if (p === "/afterhours" && m === "GET") {
    const rows = await select(env, "agent_prospects", "select=id,business_name,phone,leak_report&order=updated_at.desc&limit=300").catch(() => []);
    const results = rows.filter((r) => r.leak_report && r.leak_report.after_hours).slice(0, 50).map((r) => ({ id: r.id, business_name: r.business_name, ...r.leak_report.after_hours }));
    return json({ ok: true, on: c.on, max: c.max, hour: c.hour, days: c.days, tag: AH_TAG, result_tags: Object.keys(AH_RESULT_TAGS), pending: Object.keys(c.pending).length, runs: c.runs.slice(-6), results });
  }
  if (p === "/afterhours" && m === "POST") {
    if (body.on != null) c.on = !!body.on;
    if (body.max != null) c.max = Math.max(1, Math.min(40, Math.round(+body.max || 12)));
    if (body.hour != null) c.hour = Math.max(8, Math.min(19, Math.round(+body.hour)));
    await ahSave(env, c);
    return json({ ok: true, on: c.on, max: c.max, hour: c.hour });
  }
  if (p === "/afterhours/run" && m === "POST") {
    if (!enabled(env)) return json({ ok: false, error: "GoHighLevel isn't connected." }, 400);
    const r = await ahStart(env, c);
    return json({ ok: true, ...r });
  }
  if (p === "/afterhours/collect" && m === "POST") {
    const r = await ahCollect(env, c, { force: !!body.force });
    if (r.done) await notify(env, ahSummary(r.counts)).catch(() => {});
    return json({ ok: true, ...r });
  }
  return null;
}
