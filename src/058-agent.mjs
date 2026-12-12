// v162 Command works more like Claude: it can plan, work in the background, schedule its own follow-ups, research
// several questions at once, keep reusable playbooks, and publish a private report page. These tools are owner-only
// (Ty, or a client's owner); staff never see them. Scheduled and background work runs on the hourly run, and the
// result goes to Telegram.
var AG_SCHED = "cmd_schedules";
var AG_BOOKS = "cmd_playbooks";
var AG_REPORTS = "cmd_reports";
var AG_REPEAT = ["none", "hourly", "daily", "weekdays", "weekly"];
var AG_SEED_BOOKS = [
  { name: "Salon prospect audit", when: "Checking a salon or barber before reaching out.", steps: "1. Find the business on Google (name, suburb, phone, reviews, how busy it looks).\n2. Read their website: is there a Book button above the fold, does it work on a phone, when was it last updated (footer year, old template text), page speed.\n3. Check where they rank for '<service> <suburb>'.\n4. Look for missed-enquiry signs: no online booking, phone only, slow replies in reviews, Instagram DMs as the only way in.\n5. Write 3 pain points in plain words with the evidence for each, and one opening line that names the strongest one. No prices.\n6. Say what you couldn't check." },
  { name: "GHL fix-it", when: "A client says something in their GoHighLevel isn't working.", steps: "1. Restate the problem in one line.\n2. Check the sub-account: phone numbers, workflows published, calendars with free slots, failed messages in the last 48 hours, enquiries waiting.\n3. Find the most likely cause, with the evidence.\n4. Give the fix as numbered clicks in GHL, and say whether it's safe for the client to do or needs Ty.\n5. Draft a short, friendly reply to the client for Ty to approve." },
  { name: "Client onboarding", when: "A new client has paid and needs setting up.", steps: "1. Confirm business name, owner, website, booking link, brand colour and two sentences on what they do.\n2. Make their Command copy and connect it.\n3. Walk the Get set up steps: brand, Telegram, GoHighLevel, website, team.\n4. Ideal clients and How you write.\n5. Test SMS round trip.\n6. Book the day 7 check-in and send the client guide." }
];
function agToolDefs(place = "Brisbane") {
  return [
    fn("work_in_background", "Hand a long job (deep research, a big audit, a list of many businesses) to the background. It starts within the hour and the finished result goes to Ty on Telegram. Use when a job would take more than a few minutes, or Ty says 'do it in the background'.", { goal: { type: "string", description: "The full job, written so it can be done with no other context." } }, ["goal"]),
    fn("schedule_task", "Schedule a job for later, once or repeating, e.g. 'every weekday at 8am check for new enquiries'. Runs on the hourly run (" + place + " time) and reports to Telegram.", { task: { type: "string", description: "The job, written so it can be done with no other context." }, first_run: { type: "string", description: place + " local date and hour, e.g. 2026-12-09T08:00" }, repeat: { type: "string", enum: AG_REPEAT } }, ["task", "first_run"]),
    fn("list_scheduled_tasks", "List scheduled and background jobs with their next run and last result."),
    fn("cancel_scheduled_task", "Cancel a scheduled or background job by id.", { id: { type: "string" } }, ["id"]),
    fn("research_in_parallel", "Research up to 5 separate questions at the same time on the web, each by its own researcher, and get a sourced answer for each. Faster than one by one.", { questions: { type: "array", items: { type: "string" }, maxItems: 5 } }, ["questions"]),
    fn("list_playbooks", "List saved playbooks (step-by-step ways of doing a recurring job)."),
    fn("use_playbook", "Read a playbook's steps before doing that kind of job, and follow them.", { name: { type: "string" } }, ["name"]),
    fn("save_playbook", "Save or update a playbook when Ty explains how he wants a recurring job done.", { name: { type: "string" }, when: { type: "string" }, steps: { type: "string" } }, ["name", "steps"]),
    ...macToolDefs(),
    fn("cancel_draft_upgrades", "Cancel the queued upgrades of template drafts that haven't been built yet. They go back to being built only when the business opens its Growth Pack."),
    fn("upgrade_draft_demos", "Upgrade every unsent template draft in Website demos to a Studio build (hand-made, own photos), built by Claude in its hourly runs. Each link goes to Telegram. Set send_cold_when_built only if Ty has said to send them out: then each business with an email gets a cold intro from the outreach address as soon as its page is built.", { send_cold_when_built: { type: "boolean" } }),
    fn("build_studio_website", "Build a hand-made concept homepage for a business (Studio build: top-model design, critic-checked, real facts only, with the AI receptionist), like the Playball demo. Takes about 5 minutes, so it runs in the background and the link goes to Telegram.", { website: { type: "string" }, name: { type: "string" }, industry_and_area: { type: "string" }, direction: { type: "string" } }),
    fn("publish_report", "Publish a finished report as a private web page with its own link (only people with the link can open it). Use for long research, audits and plans Ty will keep or share.", { title: { type: "string" }, markdown: { type: "string" } }, ["title", "markdown"])
  ];
}
var AG_NAMES = new Set(["cancel_draft_upgrades", "upgrade_draft_demos", "build_studio_website", "use_my_mac", "mac_status", "stop_my_mac", "work_in_background", "schedule_task", "list_scheduled_tasks", "cancel_scheduled_task", "research_in_parallel", "list_playbooks", "use_playbook", "save_playbook", "publish_report"]);
// Brisbane has no daylight saving, so local = UTC+10 always. v263 a client copy schedules in the client's own time
// zone (daylight saving included): tz is passed only when it isn't Brisbane, so Studio's own Command is unchanged.
function agBris(tz) { return !tz || tz === "Australia/Brisbane"; }
// A local wall-clock time (date YYYY-MM-DD, hour, minute) in a time zone, as ms since 1970.
function agZoneAt(tz, date, hh, mm) {
  const g = Date.parse(date + "T" + String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0") + ":00Z");
  if (!Number.isFinite(g)) return null;
  let t = g - zoneNow(tz, new Date(g)).offset_min * 6e4;
  t = g - zoneNow(tz, new Date(t)).offset_min * 6e4; // the day daylight saving changes
  return t;
}
function agParseLocal(s, tz) {
  const m = String(s || "").trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2})(?::(\d{2}))?)?/);
  if (!m) return null;
  if (!agBris(tz)) { const h = Number(m[2] || 8), mi = Number(m[3] || 0); return h <= 23 && mi <= 59 ? agZoneAt(tz, m[1], h, mi) : null; }
  const t = Date.parse(m[1] + "T" + String(m[2] || "8").padStart(2, "0") + ":" + (m[3] || "00") + ":00+10:00");
  return Number.isFinite(t) ? t : null;
}
function agNext(at, repeat, tz) {
  const h = 36e5, d = 24 * h;
  if (repeat === "hourly") return at + h;
  if (!agBris(tz) && ["daily", "weekly", "weekdays"].includes(repeat)) {
    // Same wall-clock time on the next local day, so 8am stays 8am when daylight saving starts or ends.
    const z = zoneNow(tz, new Date(at)), mi = new Date(at + z.offset_min * 6e4).getUTCMinutes();
    let date = zoneAddDays(z.date, repeat === "weekly" ? 7 : 1);
    if (repeat === "weekdays") while ([0, 6].includes(new Date(Date.parse(date + "T00:00:00Z")).getUTCDay())) date = zoneAddDays(date, 1);
    return agZoneAt(tz, date, z.hour, mi);
  }
  if (repeat === "daily") return at + d;
  if (repeat === "weekly") return at + 7 * d;
  if (repeat === "weekdays") { let n = at + d; while ([0, 6].includes(new Date(n + 10 * h).getUTCDay())) n += d; return n; }
  return null;
}
function agLocal(t, tz) {
  if (!agBris(tz)) { const z = zoneNow(tz, new Date(t)); return z.date + " " + new Date(t + z.offset_min * 6e4).toISOString().slice(11, 16); }
  return new Date(t + 10 * 36e5).toISOString().slice(0, 16).replace("T", " ");
}
async function agList(env) { const v = await secGet(env, AG_SCHED).catch(() => null); return Array.isArray(v) ? v : []; }
async function agSaveList(env, l) { await secPut(env, AG_SCHED, l.slice(-60)); }
async function agBooks(env) { const v = await secGet(env, AG_BOOKS).catch(() => null); return Array.isArray(v) && v.length ? v : AG_SEED_BOOKS; }
async function agFindBook(env, name) {
  const q = String(name || "").toLowerCase().trim();
  const all = await agBooks(env);
  return all.find((b) => b.name.toLowerCase() === q) || all.find((b) => b.name.toLowerCase().includes(q) || q.includes(b.name.toLowerCase()));
}
function agToken() { const a = new Uint8Array(18); crypto.getRandomValues(a); return [...a].map((x) => x.toString(36).padStart(2, "0")).join("").slice(0, 24); }
// One web researcher: a short Claude call with web search and fetch, answering one question with sources.
async function agResearchOne(env, q) {
  const tz = await localTz(env).catch(() => "Australia/Brisbane");
  const body = {
    model: env.TEAM_MODEL || "claude-sonnet-5-5", max_tokens: 1500,
    system: "You are a careful researcher. Answer the one question using the web. Lead with the answer, keep it under 200 words, give real figures where they exist, say what you couldn't confirm, and end with 'Sources:' and the URLs you actually used. Today is " + (agBris(tz) ? brisbaneNow().date : zoneNow(tz).date) + " (" + tzPlace(tz) + ").",
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4, user_location: await cmdSearchLoc(env).catch(() => ({ type: "approximate", country: "AU", city: "Brisbane", timezone: "Australia/Brisbane" })) }],
    messages: [{ role: "user", content: String(q).slice(0, 1500) }]
  };
  const msgs = [...body.messages];
  for (let i = 0; i < 4; i++) {
    const d = await callClaude(env, { ...body, messages: msgs });
    if (d.stop_reason === "pause_turn") { msgs.push({ role: "assistant", content: d.content }); continue; }
    return (d.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim() || "No answer found.";
  }
  return "Ran out of time on this one.";
}
async function agentTool(env, name, a = {}, opts = {}) {
  if (name === "upgrade_draft_demos") return sbUpgradeDrafts(env, { send: !!a.send_cold_when_built });
  if (name === "cancel_draft_upgrades") return sbCancelUpgrades(env);
  if (name === "build_studio_website") {
    if (!a.website && !a.name) return { ok: false, error: "Give a website or a business name." };
    if (!opts.scheduled) return agentTool(env, "work_in_background", { goal: "Use build_studio_website with " + JSON.stringify({ website: a.website || "", name: a.name || "", industry_and_area: a.industry_and_area || "", direction: a.direction || "" }) + ", then report the link." });
    const s = await sbStart(env, { website: a.website, name: a.name, industry: a.industry_and_area, area: a.industry_and_area, direction: a.direction });
    return sbBuild(env, s.slug);
  }
  if (MAC_NAMES.has(name)) return macTool(env, name, a);
  if (name === "work_in_background" || name === "schedule_task") {
    const task = String(a.goal || a.task || "").trim().slice(0, 4000);
    if (!task) return { ok: false, error: "Say what the job is." };
    const bg = name === "work_in_background";
    const tz = await localTz(env).catch(() => "Australia/Brisbane");
    const at = bg ? Date.now() : agParseLocal(a.first_run, tz);
    if (!at) return { ok: false, error: "first_run must look like 2026-12-09T08:00 (" + tzPlace(tz) + " time)." };
    const repeat = bg ? "none" : AG_REPEAT.includes(a.repeat) ? a.repeat : "none";
    const l = await agList(env);
    if (l.filter((x) => x.on).length >= 25) return { ok: false, error: "There are already 25 jobs scheduled. Cancel one first." };
    const it = { id: agToken().slice(0, 8), task, repeat, next_at: Math.max(at, Date.now() - 6e4), on: true, background: bg, created_at: new Date().toISOString(), runs: 0 };
    l.push(it); await agSaveList(env, l);
    await audit(env, { actor: "Studio AI Command", action: bg ? "background_job" : "schedule_task", target_type: "schedule", target_id: it.id, summary: task.slice(0, 200) }).catch(() => {});
    return { ok: true, id: it.id, starts: bg ? "within the hour" : agLocal(it.next_at, tz) + " " + tzPlace(tz), repeat, note: "The result goes to Telegram." };
  }
  if (name === "list_scheduled_tasks") {
    const l = await agList(env);
    const tz = await localTz(env).catch(() => "Australia/Brisbane");
    return { ok: true, jobs: l.filter((x) => x.on || x.last_at).slice(-20).map((x) => ({ id: x.id, task: x.task.slice(0, 200), on: x.on, repeat: x.repeat, next: x.on ? agLocal(x.next_at, tz) + " " + tzPlace(tz) : null, last_run: x.last_at || null, last_result: (x.last_result || "").slice(0, 300) })) };
  }
  if (name === "cancel_scheduled_task") {
    const l = await agList(env); const it = l.find((x) => x.id === String(a.id || ""));
    if (!it) return { ok: false, error: "No job with that id." };
    it.on = false; await agSaveList(env, l);
    return { ok: true, cancelled: it.id };
  }
  if (name === "research_in_parallel") {
    const qs = (Array.isArray(a.questions) ? a.questions : []).map((q) => String(q || "").trim()).filter(Boolean).slice(0, 5);
    if (!qs.length) return { ok: false, error: "Give at least one question." };
    const answers = await Promise.all(qs.map((q) => agResearchOne(env, q).catch((e) => "Failed: " + String(e.message || e).slice(0, 150))));
    return { ok: true, results: qs.map((q, i) => ({ question: q, answer: answers[i].slice(0, 3000) })) };
  }
  if (name === "list_playbooks") return { ok: true, playbooks: (await agBooks(env)).map((b) => ({ name: b.name, when: b.when || "" })) };
  if (name === "use_playbook") {
    const b = await agFindBook(env, a.name);
    return b ? { ok: true, ...b } : { ok: false, error: "No playbook by that name.", have: (await agBooks(env)).map((x) => x.name) };
  }
  if (name === "save_playbook") {
    const nm = String(a.name || "").trim().slice(0, 80), steps = String(a.steps || "").trim().slice(0, 6000);
    if (!nm || !steps) return { ok: false, error: "A playbook needs a name and steps." };
    const all = (await agBooks(env)).filter((b) => b.name.toLowerCase() !== nm.toLowerCase());
    all.push({ name: nm, when: String(a.when || "").slice(0, 300), steps, saved_at: new Date().toISOString() });
    await secPut(env, AG_BOOKS, all.slice(-40));
    return { ok: true, saved: nm };
  }
  if (name === "publish_report") {
    const title = String(a.title || "Report").slice(0, 140), md = String(a.markdown || "").slice(0, 2e5);
    if (!md.trim()) return { ok: false, error: "The report is empty." };
    const tok = agToken();
    const l = ((await secGet(env, AG_REPORTS).catch(() => null)) || []).slice(-99);
    l.push({ tok, title, md, at: new Date().toISOString() });
    await secPut(env, AG_REPORTS, l);
    const base = String(env.PUBLIC_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
    return { ok: true, url: base + "/r/" + tok, note: "Private: only people with this link can open it." };
  }
  return { ok: false, error: "Unknown tool." };
}
// Tiny, safe markdown to HTML for the report page (headings, lists, bold, links, tables, paragraphs).
function agMd(md) {
  const inl = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>');
  const out = []; let list = null, table = null;
  const flush = () => { if (list) { out.push("<" + list.t + ">" + list.items.map((x) => "<li>" + inl(x) + "</li>").join("") + "</" + list.t + ">"); list = null; } if (table) { out.push("<table>" + table.map((r, i) => "<tr>" + r.map((c) => (i ? "<td>" : "<th>") + inl(c) + (i ? "</td>" : "</th>")).join("") + "</tr>").join("") + "</table>"); table = null; } };
  for (const raw of String(md).split("\n")) {
    const line = raw.trimEnd();
    let m;
    if (/^\|.*\|$/.test(line.trim())) { if (/^\|[\s:|-]+\|$/.test(line.trim())) continue; if (list) flush(); (table = table || []).push(line.trim().slice(1, -1).split("|").map((c) => c.trim())); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) { flush(); out.push("<h" + (m[1].length + 1) + ">" + inl(m[2]) + "</h" + (m[1].length + 1) + ">"); continue; }
    if ((m = line.match(/^\s*[-*]\s+(.*)/)) || (m = line.match(/^\s*\d+[.)]\s+(.*)/))) { const t = /^\s*\d/.test(line) ? "ol" : "ul"; if (table) flush(); if (list && list.t !== t) flush(); (list = list || { t, items: [] }).items.push(m[1]); continue; }
    flush();
    if (line.trim()) out.push("<p>" + inl(line) + "</p>");
  }
  flush();
  return out.join("\n");
}
async function agReportPage(env, url) {
  const tok = url.pathname.slice(3).replace(/[^a-z0-9]/gi, "");
  const l = (await secGet(env, AG_REPORTS).catch(() => null)) || [];
  const r = tok.length >= 16 && l.find((x) => x.tok === tok);
  const head = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:" };
  if (!r) return new Response("<!doctype html><meta charset=utf-8><title>Not found</title><p style='font:16px system-ui;padding:40px'>This report isn't available.", { status: 404, headers: head });
  // v263 a client's report page carries the client's own product name and local time (Studio's own is unchanged)
  const ri = typeof instGet === "function" ? await instGet(env).catch(() => null) : null;
  const rtz = await localTz(env).catch(() => "Australia/Brisbane");
  const rby = ri && ri.custom ? ri.product_name : "Studio AI Command";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(r.title)}</title><style>
:root{--bg:#fbfaf7;--fg:#1d1d1b;--mut:#6b6a66;--line:#e6e3dc;--acc:#2f5d50}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--fg:#ecebe6;--mut:#a3a19a;--line:#2c2b28;--acc:#8fc1b1}}
body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:40px 16px 80px}h1{font-size:30px;line-height:1.2;margin:0 0 6px}h2{margin-top:36px;font-size:22px}h3,h4{margin-top:24px}
.meta{color:var(--mut);font-size:14px;border-bottom:1px solid var(--line);padding-bottom:18px;margin-bottom:12px}a{color:var(--acc)}
table{border-collapse:collapse;width:100%;font-size:15px;display:block;overflow-x:auto}th,td{border-bottom:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}th{color:var(--mut);font-weight:600}
</style></head><body><main><h1>${esc(r.title)}</h1><div class="meta">Prepared by ${esc(rby)} · ${esc(agLocal(Date.parse(r.at), rtz) + (agBris(rtz) ? "" : " " + tzPlace(rtz) + " time"))}</div>${agMd(String(r.md).replace(/^\s*#{1,2}\s+([^\n]*)\n/, (all, h) => (h.trim().toLowerCase().startsWith(r.title.trim().toLowerCase().slice(0, 30)) ? "" : all)))}</main></body></html>`;
  return new Response(html, { headers: head });
}
function agMsg(it, reply) { return (it.background ? "🧠 <b>Background job done</b>" : "⏰ <b>Scheduled: </b>" + esc(it.task.slice(0, 80))) + "\n\n" + esc(String(reply || "").slice(0, 3400)); }
// Hourly: run due scheduled and background jobs (up to 3 per run), and send each result to Telegram.
async function agTick(env) {
  if (!env.ANTHROPIC_API_KEY) return CRON_NOT_DUE;
  const l = await agList(env);
  // Results finished during quiet hours (or while Telegram was down) go out on the next run.
  let resent = 0;
  for (const it of l.filter((x) => x.unsent)) { const sent = await notify(env, agMsg(it, it.last_result)).catch(() => null); if (!sent?.sent) break; delete it.unsent; resent++; }
  if (resent) await agSaveList(env, l);
  const due = l.filter((x) => x.on && x.next_at <= Date.now() + 5 * 6e4).sort((a, b) => a.next_at - b.next_at).slice(0, 2);
  if (!due.length) return resent ? { resent } : CRON_NOT_DUE;
  const snap = await commandSnapshot(env).catch(() => ({}));
  const tz = await localTz(env).catch(() => "Australia/Brisbane");
  const ownerFirst = await instOwnerFirst(env);
  let ran = 0;
  for (const it of due) {
    // Mark it first, so a crash mid-job can't make it run twice in a row.
    const nx = agNext(it.next_at, it.repeat, tz);
    let n2 = nx; while (n2 && n2 <= Date.now()) n2 = agNext(n2, it.repeat, tz);
    it.on = !!n2; it.next_at = n2 || it.next_at; it.last_at = new Date().toISOString(); it.runs = (it.runs || 0) + 1;
    await agSaveList(env, l);
    let reply;
    try {
      const out = await commandChat(env, { message: "[" + (it.background ? "Background job" : "Scheduled job") + " " + it.id + ". " + ownerFirst + " isn't watching: don't ask questions, take the most sensible reading, do the work fully and report the result. Never send anything to a client or spend money; put those in Approvals instead.]\n\n" + it.task, snapshot: snap, allTools: COMMAND_TOOLS, runAny: (n, a) => commandTool(env, n, a), learn: false, agent: true, scheduled: true });
      reply = out.reply;
    } catch (e) { reply = "This job failed: " + String(e.message || e).slice(0, 200); }
    it.last_result = String(reply || "").slice(0, 1500);
    await agSaveList(env, l);
    const sent = await notify(env, agMsg(it, reply)).catch(() => null);
    if (!sent?.sent) { it.unsent = true; await agSaveList(env, l); }
    ran++;
  }
  return { ran };
}
// Self-check: a fast second read of a reply that states numbers or facts from tools, against what the tools returned.
async function agSelfCheck(env, reply, evidence) {
  if (!reply || reply.length < 120 || !/\d/.test(reply) || !evidence.length) return null;
  const d = await callClaude(env, {
    model: WSD_FAST(env), max_tokens: 500,
    system: "You check an assistant's reply against the raw tool results it was based on. List only claims in the reply that the results contradict or don't support (wrong numbers, names, dates, counts, or things said as done that weren't). If everything is supported, answer exactly OK. Otherwise start your answer with ISSUES: and list them.",
    messages: [{ role: "user", content: "TOOL RESULTS:\n" + evidence.join("\n---\n").slice(0, 24e3) + "\n\nREPLY:\n" + reply.slice(0, 8e3) }]
  }).catch(() => null);
  const t = (d?.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
  if (!/^ISSUES:/i.test(t)) return null;
  return t.replace(/^ISSUES:\s*/i, "").slice(0, 1500);
}
// Files Ty attaches in chat: images and PDFs go to Claude as they are, text files are read in.
function agFileBlocks(files) {
  const out = []; let total = 0;
  for (const f of (Array.isArray(files) ? files : []).slice(0, 5)) {
    const type = String(f?.type || "").toLowerCase(), name = String(f?.name || "file").slice(0, 120), data = String(f?.data || "");
    if (!data) continue;
    total += data.length; if (total > 14e6) break;
    if (/^image\/(png|jpe?g|gif|webp)$/.test(type)) out.push({ type: "image", source: { type: "base64", media_type: type.replace("jpg", "jpeg"), data } });
    else if (type === "application/pdf") out.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data }, title: name });
    else {
      let text = ""; try { text = new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))); } catch { continue; }
      out.push({ type: "text", text: "Attached file " + name + ":\n" + text.slice(0, 2e5) });
    }
  }
  return out;
}
