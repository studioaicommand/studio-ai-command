// v156 Free trial for a client's own Command. Studio starts it from the console (Clients › Client Commands): a set number
// of days, the offer they move onto (e.g. Founding: $2,900 setup then $997/month for 12 months) and the payment link.
// The client's owner sees a quiet banner with the days left and a "Keep Command" button. Reminders go to the owner
// 7 days and 2 days before the end, and to Ty at the same points so he can call. When it ends without converting,
// only the background AI work pauses: website chat, inbox and phone keep answering their customers, and nothing is
// deleted. Ty can extend, end or mark it paid at any time. Every change is logged in their security log.
var TRIAL_DEFAULT_OFFER = { label: "Founding Command", setup_aud: 2900, monthly_aud: 997, months: 12 };
function trialClean(t) {
  if (!t || typeof t !== "object" || !t.start || !t.end) return { status: "none" };
  const end = Date.parse(t.end), now = Date.now();
  let status = t.status || "active";
  if (status === "active" && end <= now) status = "ended";
  const left = Math.max(0, Math.ceil((end - now) / 864e5));
  const o = t.offer && typeof t.offer === "object" ? t.offer : TRIAL_DEFAULT_OFFER;
  return { status, start: t.start, end: t.end, days: +t.days || null, days_left: status === "active" ? left : 0, convert_url: t.convert_url || null, offer: { label: String(o.label || TRIAL_DEFAULT_OFFER.label).slice(0, 60), setup_aud: Number(o.setup_aud) || 0, monthly_aud: Number(o.monthly_aud) || 0, months: Number(o.months) || 0 }, converted_at: t.converted_at || null, reminded: t.reminded || {} };
}
async function trialGet(env) { return trialClean(await secGet(env, "trial").catch(() => null)); }
function trialUrlOk(u) {
  if (!u) return true;
  try { const x = new URL(String(u)); return x.protocol === "https:"; } catch { return false; }
}
function trialOfferText(o) {
  if (!o) return "";
  const parts = [];
  if (o.setup_aud) parts.push("$" + Number(o.setup_aud).toLocaleString("en-AU") + " setup");
  if (o.monthly_aud) parts.push("$" + Number(o.monthly_aud).toLocaleString("en-AU") + " a month" + (o.months ? " for " + o.months + " months" : ""));
  return (o.label ? o.label + ": " : "") + parts.join(", then ");
}
// The client copy's side. Called by Studio over the sealed fleet link (never by the client's own staff).
async function trialFleet(env, b) {
  const i = await instGet(env).catch(() => ({}));
  if (!i.custom) return { ok: false, error: "Only a client's own Command can have a trial." };
  const raw = (await secGet(env, "trial").catch(() => null)) || {};
  const cur = trialClean(raw), now = new Date();
  const action = String(b.action || "start");
  if (action === "start") {
    const days = Math.round(Number(b.days) || 30);
    if (!(days >= 1 && days <= 120)) return { ok: false, error: "A trial is 1 to 120 days." };
    if (!trialUrlOk(b.convert_url)) return { ok: false, error: "The payment link must start with https://" };
    const o = b.offer && typeof b.offer === "object" ? b.offer : TRIAL_DEFAULT_OFFER;
    const offer = { label: String(o.label || TRIAL_DEFAULT_OFFER.label).slice(0, 60), setup_aud: Math.max(0, Number(o.setup_aud) || 0), monthly_aud: Math.max(0, Number(o.monthly_aud) || 0), months: Math.max(0, Math.round(Number(o.months) || 0)) };
    const start = b.start && Date.parse(b.start) ? new Date(Date.parse(b.start)) : now;
    const t = { status: "active", start: start.toISOString(), end: new Date(start.getTime() + days * 864e5).toISOString(), days, offer, convert_url: b.convert_url || null, reminded: {}, at: now.toISOString() };
    await secPut(env, "trial", t);
    await secLog(env, { actor: "Studio Flow", action: "trial_started", summary: `Free trial started: ${days} days, ends ${t.end.slice(0, 10)}. Then ${trialOfferText(offer)}` });
    await secTg(env, "🎁 <b>Your " + memEsc(i.product_name || "Command") + " free trial has started</b>\n" + days + " days, until " + new Date(t.end).toLocaleDateString("en-AU", { day: "numeric", month: "long", timeZone: "Australia/Brisbane" }) + ". Everything is switched on. Your AI team asks before it sends anything.").catch(() => {});
    return { ok: true, trial: trialClean(t) };
  }
  if (cur.status === "none") return { ok: false, error: "There's no trial on this Command." };
  if (action === "extend") {
    const add = Math.round(Number(b.days) || 0);
    if (!(add >= 1 && add <= 90)) return { ok: false, error: "Extend by 1 to 90 days." };
    const base = Math.max(Date.parse(raw.end), now.getTime());
    const t = { ...raw, status: "active", end: new Date(base + add * 864e5).toISOString(), reminded: {} };
    await secPut(env, "trial", t);
    await secLog(env, { actor: "Studio Flow", action: "trial_extended", summary: `Free trial extended by ${add} days, now ends ${t.end.slice(0, 10)}` });
    await secTg(env, "🎁 <b>Your free trial has been extended</b>\nIt now runs until " + new Date(t.end).toLocaleDateString("en-AU", { day: "numeric", month: "long", timeZone: "Australia/Brisbane" }) + ".").catch(() => {});
    return { ok: true, trial: trialClean(t) };
  }
  if (action === "convert") {
    const t = { ...raw, status: "converted", converted_at: now.toISOString() };
    await secPut(env, "trial", t);
    await secLog(env, { actor: "Studio Flow", action: "trial_converted", summary: `Trial finished: now on ${trialOfferText(cur.offer) || "a paid plan"}` });
    await secTg(env, "🎉 <b>Welcome aboard</b>\nYour Command is now on your paid plan. Nothing changes: your AI team keeps working exactly as it has been.").catch(() => {});
    return { ok: true, trial: trialClean(t) };
  }
  if (action === "end") {
    const t = { ...raw, status: "ended", end: now.toISOString() };
    await secPut(env, "trial", t);
    await secLog(env, { actor: "Studio Flow", action: "trial_ended", summary: "Free trial ended by Studio Flow. Background AI work paused; chat, inbox and phone keep running; nothing deleted." });
    return { ok: true, trial: trialClean(t) };
  }
  if (action === "link") {
    if (!trialUrlOk(b.convert_url)) return { ok: false, error: "The payment link must start with https://" };
    await secPut(env, "trial", { ...raw, convert_url: b.convert_url || null });
    return { ok: true, trial: trialClean({ ...raw, convert_url: b.convert_url || null }) };
  }
  return { ok: false, error: "Unknown trial action." };
}
// True while a trial has run out without being converted: background AI work pauses (customer-facing work doesn't).
async function trialPaused(env) {
  const t = await trialGet(env).catch(() => ({ status: "none" }));
  return t.status === "ended";
}
// Hourly on a client copy: reminders to the owner at 7 and 2 days left, and once when it ends.
async function trialTick(env) {
  const i = await instGet(env).catch(() => ({}));
  if (!i.custom) return CRON_NOT_DUE;
  const raw = await secGet(env, "trial").catch(() => null);
  const t = trialClean(raw);
  if (t.status !== "active" && t.status !== "ended") return CRON_NOT_DUE;
  const rem = { ...(raw.reminded || {}) };
  const keep = t.convert_url ? "\nKeep it going: " + t.convert_url : "\nReply here or call Studio Flow to keep it going.";
  const what = trialOfferText(t.offer);
  let sent = false;
  if (t.status === "active" && t.days_left <= 7 && t.days_left > 2 && !rem.d7) {
    rem.d7 = new Date().toISOString(); sent = true;
    await secTg(env, "⏳ <b>" + t.days_left + " days left in your free trial</b>\nYour AI team keeps working until " + new Date(t.end).toLocaleDateString("en-AU", { day: "numeric", month: "long", timeZone: "Australia/Brisbane" }) + "." + (what ? "\nAfter that: " + memEsc(what) + "." : "") + keep).catch(() => {});
  } else if (t.status === "active" && t.days_left <= 2 && !rem.d2) {
    rem.d2 = new Date().toISOString(); rem.d7 = rem.d7 || rem.d2; sent = true;
    await secTg(env, "⏳ <b>Your free trial ends in " + t.days_left + " day" + (t.days_left === 1 ? "" : "s") + "</b>\nIf you'd like to keep your AI team working, now's the time." + keep).catch(() => {});
  } else if (t.status === "ended" && !rem.end) {
    rem.end = new Date().toISOString(); rem.d7 = rem.d7 || rem.end; rem.d2 = rem.d2 || rem.end; sent = true;
    await secTg(env, "🌙 <b>Your free trial has finished</b>\nYour website chat, inbox and phone keep answering customers, and nothing has been deleted. The AI team's background work is paused until you keep Command going." + keep).catch(() => {});
    await secLog(env, { actor: "Command", action: "trial_finished", summary: "Free trial finished. Background AI work paused until it's converted or extended." }).catch(() => {});
  }
  if (sent) await secPut(env, "trial", { ...raw, reminded: rem });
  return sent ? { reminded: true } : CRON_NOT_DUE;
}
// Studio's console: a heads-up for Ty at 7 days, 2 days and the end of each client's trial (once each).
async function fleetTrialWatch(env, items, statuses) {
  const seen = (await secGet(env, "fleet_trial_alerts").catch(() => null)) || {};
  let changed = false;
  for (let k = 0; k < items.length; k++) {
    const it = items[k], tr = statuses[k] && statuses[k].trial;
    if (!tr || (tr.status !== "active" && tr.status !== "ended")) continue;
    const mark = tr.status === "ended" ? "end" : tr.days_left <= 2 ? "d2" : tr.days_left <= 7 ? "d7" : null;
    if (!mark) continue;
    const key = it.id + ":" + tr.end + ":" + mark;
    if (seen[key]) continue;
    seen[key] = new Date().toISOString(); changed = true;
    const name = String(it.business || "").replace(/[<>&]/g, "");
    await notify(env, (mark === "end" ? "🌙 <b>" + name + "'s free trial has finished</b>\nTheir background AI work is paused (chat, inbox and phone keep running). Call them, then mark it paid, extend it or leave it in Clients › Client Commands." : "⏳ <b>" + name + " has " + tr.days_left + " day" + (tr.days_left === 1 ? "" : "s") + " left in their free trial</b>\nA good time to call and talk about keeping it going. Offer: " + trialOfferText(tr.offer).replace(/[<>&]/g, "") + ".")).catch(() => {});
  }
  if (changed) {
    const keys = Object.keys(seen).sort((a, b) => String(seen[b]).localeCompare(String(seen[a]))).slice(0, 300);
    await secPut(env, "fleet_trial_alerts", Object.fromEntries(keys.map((x) => [x, seen[x]])));
  }
}
// The client's own app: the owner sees their trial (staff never see plan or price details).
async function trialRoute(p, m, body, env) {
  if (p !== "/trial") return null;
  if (m !== "GET") return json({ ok: false, error: "Not found." }, 404);
  const i = await instGet(env).catch(() => ({}));
  if (!i.custom) return json({ ok: true, trial: { status: "none" } });
  const t = await trialGet(env);
  return json({ ok: true, trial: { status: t.status, end: t.end || null, days_left: t.days_left || 0, convert_url: t.convert_url, offer: t.offer || null, offer_text: t.offer ? trialOfferText(t.offer) : "" } });
}

// v156 The owner can download everything their Command holds, any time (Settings › Security › Download my data).
// Customer records, conversations, approvals, reports, memory and the audit trail, as one JSON file. Keys and logins
// are never included: sealed values show as [sealed] and the sign-in, security and vault settings are left out.
var EXPORT_TABLES = ["leads", "conversations", "messages", "client_conversations", "agent_leads", "agent_messages", "agent_prospects", "agent_clients", "agent_demos", "agent_events", "lead_intelligence", "team_threads", "team_messages", "team_actions", "team_reports", "team_memory", "team_usage", "team_audit", "studio_command_records", "team_settings"];
var EXPORT_SKIP_SETTINGS = /^(members|security|security_state|vault|fleet|support|sec_|seal|api_errors|cron_health)/;
function exportScrub(v, depth = 0) {
  if (depth > 12) return null;
  if (typeof v === "string") return /^sealed:v\d:/.test(v) ? "[sealed]" : v;
  if (Array.isArray(v)) return v.map((x) => exportScrub(x, depth + 1));
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = /token|secret|password|api_key|private_key|passkey|cred/i.test(k) ? "[hidden]" : exportScrub(x, depth + 1); return o; }
  return v;
}
async function exportAll(env, { perTable = 20000 } = {}) {
  const out = { exported_at: new Date().toISOString(), version: APP.v, business: ((await instGet(env).catch(() => ({}))) || {}).business_name || null, tables: {}, counts: {}, notes: [] };
  for (const t of EXPORT_TABLES) {
    const rows = [];
    try {
      for (let off = 0; off < perTable; off += 1000) {
        const page = await select(env, t, "select=*&order=created_at.asc&limit=1000&offset=" + off).catch(async () => off === 0 ? await select(env, t, "select=*&limit=1000") : []);
        rows.push(...page);
        if (page.length < 1000) break;
      }
    } catch (e) { out.notes.push(t + ": " + String(e.message || e).slice(0, 120)); continue; }
    const clean = t === "team_settings" ? rows.filter((r) => !EXPORT_SKIP_SETTINGS.test(String(r.key || ""))) : rows;
    out.tables[t] = exportScrub(clean);
    out.counts[t] = clean.length;
    if (rows.length >= perTable) out.notes.push(t + ": first " + perTable + " rows only. Ask Studio Flow for a full database copy.");
  }
  return out;
}
async function exportRoute(p, m, body, env, request) {
  if (p !== "/export" || m !== "GET") return null;
  const data = await exportAll(env);
  const who = decodeURIComponent((request.headers.get("x-sf-member") || "").split("|")[2] || "") || "Owner";
  await secLog(env, { actor: who, action: "data_exported", summary: "Downloaded a full copy of the Command's data (" + Object.values(data.counts).reduce((a, b) => a + b, 0) + " records). Keys and logins not included." }).catch(() => {});
  const name = String(data.business || "command").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "command";
  return new Response(JSON.stringify(data, null, 1), { headers: { "content-type": "application/json", "cache-control": "no-store", "content-disposition": 'attachment; filename="' + name + "-data-" + data.exported_at.slice(0, 10) + '.json"' } });
}
