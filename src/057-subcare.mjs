// v160 Sub-account care (step 1: nightly health check, read only). Studio Flow looks after every client's GoHighLevel
// sub-account. Each night (and on demand) Command checks each one and reports problems in plain words before the client
// notices: enquiries left waiting, messages that failed to send, calendars with no free times, no phone number, the
// token no longer working. It only READS; it never changes, sends or deletes anything in a client's account.
// Each sub-account is added with its own GHL private integration token (sealed at rest, never shown again). Studio's own
// sub-account is always included, using Command's own GHL connection.
var SC_KEY = "subcare";
var SC_SCOPES = "locations.readonly, conversations.readonly, conversations/message.readonly, calendars.readonly, workflows.readonly, phonenumbers.read, forms.readonly";
async function scLoad(env) { const v = (await secGet(env, SC_KEY).catch(() => null)) || {}; return { accounts: Array.isArray(v.accounts) ? v.accounts : [], results: v.results || {}, last_notified: v.last_notified || {} }; }
async function scSave(env, s) { await secPut(env, SC_KEY, s); }
function scQ(o) { return new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== "")).toString(); }
async function scGet(token, path, version = "2021-07-28") {
  try {
    const r = await fetch("https://services.leadconnectorhq.com" + path, { headers: { Authorization: "Bearer " + token, Version: version, Accept: "application/json" }, signal: AbortSignal.timeout(15e3) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  } catch (e) { return { ok: false, status: 0, j: {}, err: String(e.message || e) }; }
}
function scAgo(ms) { const h = ms / 36e5; return h < 1 ? Math.max(1, Math.round(ms / 6e4)) + " minutes" : h < 48 ? Math.round(h) + " hours" : Math.round(h / 24) + " days"; }
// One sub-account. Returns { status: ok|warn|bad, issues:[{code, level, text, fix}], info:[...], checked:[...] }
async function scCheck(token, locationId, { now = Date.now() } = {}) {
  const issues = [], info = [], checked = [];
  const add = (code, level, text, fix) => issues.push({ code, level, text, fix });
  const noAccess = (what, r) => info.push("Can't read " + what + " (" + (r.status === 401 || r.status === 403 ? "token is missing that permission" : "GoHighLevel error " + (r.status || "timeout")) + ").");
  const loc = await scGet(token, "/locations/" + encodeURIComponent(locationId));
  if (loc.status === 401) { add("token", "bad", "GoHighLevel rejected the access token, so nothing in this account can be checked.", "Make a new private integration token in the sub-account (Settings › Private Integrations) and paste it into Sub-account care."); return { status: "bad", issues, info, checked: ["token"], name: null }; }
  const name = loc.j?.location?.name || null, tz = loc.j?.location?.timezone || "Australia/Brisbane";
  checked.push("account");
  // 1. Enquiries waiting for a reply, and 2. messages that failed to send
  const cs = await scGet(token, "/conversations/search?" + scQ({ locationId, limit: 40, sort: "desc", sortBy: "last_message_date" }), "2021-04-15");
  if (cs.ok) {
    checked.push("enquiries");
    const convs = Array.isArray(cs.j.conversations) ? cs.j.conversations : [];
    const waiting = convs.filter((c) => /inbound/i.test(String(c.lastMessageDirection || "")) && (+c.unreadCount || 0) > 0 && now - (+c.lastMessageDate || Date.parse(c.lastMessageDate) || now) > 2 * 36e5 && now - (+c.lastMessageDate || Date.parse(c.lastMessageDate) || now) < 7 * 864e5);
    if (waiting.length) {
      const oldest = Math.max(...waiting.map((c) => now - (+c.lastMessageDate || Date.parse(c.lastMessageDate))));
      add("waiting", waiting.length >= 3 || oldest > 24 * 36e5 ? "bad" : "warn", `${waiting.length} enquir${waiting.length === 1 ? "y has" : "ies have"} been waiting for a reply (the oldest for ${scAgo(oldest)}): ` + waiting.slice(0, 3).map((c) => c.fullName || c.contactName || "someone").join(", ") + (waiting.length > 3 ? " and others" : "") + ".", "Reply in Conversations, or check the AI front desk is switched on for those channels.");
    }
    const recent = convs.filter((c) => now - (+c.lastMessageDate || Date.parse(c.lastMessageDate) || 0) < 48 * 36e5).slice(0, 10);
    const failed = [];
    for (const c of recent) {
      const ms = await scGet(token, "/conversations/" + encodeURIComponent(c.id) + "/messages?" + scQ({ limit: 10 }), "2021-04-15");
      if (!ms.ok) continue;
      const list = ms.j?.messages?.messages || ms.j?.messages || [];
      for (const m of (Array.isArray(list) ? list : [])) if (/fail|undeliver|error/i.test(String(m.status || "")) && now - Date.parse(m.dateAdded || 0) < 48 * 36e5) failed.push({ who: c.fullName || c.contactName || "a contact", type: String(m.messageType || m.type || "message").replace(/^TYPE_/, "").toLowerCase(), why: String(m.error || m.meta?.error || m.status || "").slice(0, 80) });
    }
    if (recent.length) checked.push("failed messages");
    if (failed.length) add("failed", failed.length >= 3 ? "bad" : "warn", `${failed.length} message${failed.length === 1 ? "" : "s"} failed to send in the last 2 days (` + failed.slice(0, 3).map((f) => f.type + " to " + f.who + (f.why ? ": " + f.why : "")).join("; ") + ").", "Check the phone number or email sending settings, and whether those contacts opted out (DND).");
  } else noAccess("conversations", cs);
  // 3. Calendars with nowhere to book in the next 14 days
  const cal = await scGet(token, "/calendars/?" + scQ({ locationId }));
  if (cal.ok) {
    checked.push("calendars");
    const cals = (cal.j.calendars || []).filter((c) => c.isActive !== false).slice(0, 8);
    const empty = [];
    for (const c of cals) {
      const fs = await scGet(token, "/calendars/" + encodeURIComponent(c.id) + "/free-slots?" + scQ({ startDate: now, endDate: now + 14 * 864e5, timezone: tz }));
      if (!fs.ok) continue;
      const n = Object.entries(fs.j || {}).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && v && Array.isArray(v.slots)).reduce((a, [, v]) => a + v.slots.length, 0);
      if (n === 0) empty.push(c.name || "a calendar");
    }
    if (empty.length) add("calendar", "warn", `No free times to book in the next 2 weeks on: ${empty.slice(0, 4).join(", ")}.`, "Check the calendar's availability and that a team member is assigned to it.");
    if (!cals.length) info.push("No active calendars.");
  } else noAccess("calendars", cal);
  // 4. A phone number to call and text from
  const ph = await scGet(token, "/phone-system/numbers/location/" + encodeURIComponent(locationId));
  if (ph.ok) {
    checked.push("phone");
    const nums = ph.j.numbers || ph.j.phoneNumbers || (Array.isArray(ph.j) ? ph.j : []);
    if (!nums.length) add("phone", "warn", "There's no phone number on this account, so calls and texts can't go out.", "Add a number in Settings › Phone Numbers.");
  } else noAccess("phone numbers", ph);
  // 5. Automations
  const wf = await scGet(token, "/workflows/?" + scQ({ locationId }));
  if (wf.ok) {
    checked.push("workflows");
    const all = wf.j.workflows || [];
    const live = all.filter((w) => /publish/i.test(String(w.status || "")));
    info.push(live.length + " of " + all.length + " workflows published.");
    if (all.length && !live.length) add("workflows", "warn", "None of this account's automations are switched on (all are drafts).", "Publish the workflows that should be running.");
  } else noAccess("workflows", wf);
  const status = issues.some((i) => i.level === "bad") ? "bad" : issues.length ? "warn" : "ok";
  return { status, issues, info, checked, name };
}
async function scToken(env, a) { return a.id === "self" ? env.GHL_TOKEN : await unseal(env, a.token).catch(() => null); }
function scAccounts(env, s) {
  const self = env.GHL_TOKEN && env.GHL_LOCATION_ID ? [{ id: "self", name: "Studio Flow & Systems (this Command)", location_id: env.GHL_LOCATION_ID }] : [];
  return [...self, ...s.accounts];
}
async function scRunAll(env, { only = null, notifyChanges = true } = {}) {
  const s = await scLoad(env);
  const out = [];
  for (const a of scAccounts(env, s)) {
    if (only && a.id !== only) continue;
    const tok = await scToken(env, a);
    const r = tok ? await scCheck(tok, a.location_id) : { status: "bad", issues: [{ code: "token", level: "bad", text: "The saved token couldn't be read.", fix: "Paste the token again." }], info: [], checked: [] };
    s.results[a.id] = { ...r, at: new Date().toISOString() };
    out.push({ id: a.id, name: a.name, ...r });
  }
  // Tell Ty only about problems that are new since the last message (so it isn't the same alert every night).
  if (notifyChanges) {
    const fresh = [];
    for (const r of out) {
      const key = r.issues.map((i) => i.code).sort().join(",");
      if (key && s.last_notified[r.id] !== key) fresh.push(r);
      s.last_notified[r.id] = key;
    }
    if (fresh.length) await notify(env, "🩺 <b>Sub-account care</b>\n" + fresh.map((r) => (r.status === "bad" ? "🔴 " : "🟡 ") + "<b>" + String(r.name).replace(/[<>&]/g, "") + "</b>\n" + r.issues.map((i) => "• " + String(i.text).replace(/[<>&]/g, "")).join("\n")).join("\n\n") + "\n\nDetails and fixes are in Clients › Sub-account care.").catch(() => {});
  }
  await scSave(env, s);
  return out;
}
async function scTick(env) {
  const i = await instGet(env).catch(() => ({}));
  if (i.custom) return CRON_NOT_DUE;
  const t = brisbaneNow();
  if (t.hour !== 2) return CRON_NOT_DUE;
  const s = await scLoad(env);
  const today = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 10);
  if (s.last_run === today) return CRON_NOT_DUE;
  await secPut(env, SC_KEY, { ...s, last_run: today });
  const r = await scRunAll(env);
  return { checked: r.length, problems: r.filter((x) => x.status !== "ok").length };
}
async function scRoute(p, m, body, env) {
  const seg = p.split("/").filter(Boolean);
  if (seg[0] !== "subcare") return null;
  const s = await scLoad(env);
  if (p === "/subcare" && m === "GET") {
    return json({ ok: true, scopes: SC_SCOPES, accounts: scAccounts(env, s).map((a) => ({ id: a.id, name: a.name, location_id: a.location_id, added_at: a.added_at || null, result: s.results[a.id] || null })) });
  }
  if (p === "/subcare/accounts" && m === "POST") {
    const name = String(body.name || "").trim().slice(0, 80), loc = String(body.location_id || "").trim(), tok = String(body.token || "").trim();
    if (!name || !/^[A-Za-z0-9]{10,40}$/.test(loc)) return json({ ok: false, error: "Add the client's name and their sub-account (location) ID." }, 400);
    if (!/^pit-[0-9a-f-]{20,}$/i.test(tok)) return json({ ok: false, error: "Paste the sub-account's private integration token (it starts with pit-)." }, 400);
    const probe = await scGet(tok, "/locations/" + encodeURIComponent(loc));
    if (probe.status === 401 || probe.status === 403) return json({ ok: false, error: "GoHighLevel didn't accept that token for this sub-account. Check it was made inside that sub-account, with at least: " + SC_SCOPES + "." }, 400);
    const id = "sc" + crypto.randomUUID().slice(0, 8);
    s.accounts = s.accounts.filter((a) => a.location_id !== loc);
    s.accounts.push({ id, name, location_id: loc, token: await seal(env, tok), added_at: new Date().toISOString() });
    await scSave(env, s);
    await audit(env, { actor: "owner", action: "subcare_add", target_type: "subaccount", target_id: loc, summary: "Sub-account care: added " + name }).catch(() => {});
    const r = await scRunAll(env, { only: id, notifyChanges: false });
    return json({ ok: true, id, result: r[0] || null });
  }
  if (seg[1] === "accounts" && seg[2] && m === "DELETE") {
    s.accounts = s.accounts.filter((a) => a.id !== seg[2]); delete s.results[seg[2]]; delete s.last_notified[seg[2]];
    await scSave(env, s);
    return json({ ok: true });
  }
  if (p === "/subcare/run" && m === "POST") {
    const r = await scRunAll(env, { only: body.id || null, notifyChanges: false });
    return json({ ok: true, results: r.map((x) => ({ id: x.id, name: x.name, status: x.status, issues: x.issues.length })) });
  }
  return null;
}
