// src/team/fleet.js (v44): Studio console. Every client copy, its health, version, AI spend and support access.
async function fleetInfo(env) {
  const month = aiMonthStart();
  const [usage, pending, last, M] = await Promise.all([
    select(env, "team_usage", `created_at=gte.${month.toISOString()}&select=cost_aud&limit=5000`).catch(() => []),
    select(env, "team_actions", "status=eq.pending&select=id&limit=500").catch(() => []),
    select(env, "studio_command_records", "select=occurred_at&order=occurred_at.desc&limit=1").catch(() => []),
    memLoad(env).catch(() => ({ users: [] }))
  ]);
  const fuCap = Number((await secGet(env, "fair_use").catch(() => null) || {}).monthly_aud) || null;
  const setup = await setupProgress(env).catch(() => null);
  const value = await valueSummary(env).catch(() => null);
  const inst229 = await instGet(env).catch(() => ({}));
  const trial = inst229.custom ? await trialGet(env).catch(() => null) : null;
  // v156 health for Studio's 24-hour fix promise: which hourly jobs keep failing, when the hourly run last ran, recent API errors.
  const ch = (await secGet(env, "cron_health").catch(() => null)) || {};
  const apiErr = (await secGet(env, "api_errors").catch(() => null)) || {};
  const day = Date.now() - 864e5;
  const health = { last_run_at: ch.at || null, failing: Object.entries(ch.streaks || {}).filter(([, n]) => n >= CRON_ALERT_STREAK).map(([k]) => k).slice(0, 10), failing_detail: Object.entries(ch.steps || {}).filter(([k, v]) => v && v.s === "fail" && (ch.streaks || {})[k] >= CRON_ALERT_STREAK).map(([k, v]) => k + ": " + String(v.err || "").slice(0, 140)).slice(0, 5), api_errors_24h: (apiErr.recent || []).filter((x) => Date.parse(x.at) > day).length, last_api_error: (apiErr.recent || [])[0] || null };
  // v195 the hard AI limit state, so Studio hears when a client is stopped
  const fus195 = (await select(env, "team_settings", "key=eq.fair_use_status&select=value&limit=1").catch(() => []))?.[0]?.value || {};
  health.ai_stopped = !!(fus195.hard && fus195.month === new Date().toISOString().slice(0, 7));
  // v199 the AI provider refused for credit or spend limit in the last 3 hours (Studio's Anthropic account: Ty must top it up)
  const abs199 = (await select(env, "team_settings", "key=eq.ai_budget_status&select=value&limit=1").catch(() => []))?.[0]?.value || {};
  health.ai_credit_out = !!(abs199.capped_at && Date.now() - Date.parse(abs199.capped_at) < 3 * 36e5);
  // v382 (SHOULD 76) the 5-minute voice call check: on whenever voice is (an OpenAI key), when it last ran, what failed
  const vc382 = await voiceCheckGet(env).catch(() => null);
  health.voice_on = !!env.OPENAI_API_KEY;
  health.voice_check_at = vc382 ? vc382.last_run : null;
  health.voice_check_failing = vc382 ? vc382.failing.filter((x) => /^Voice calls:/.test(x)).slice(0, 3) : [];
  // v389 (SHOULD 74) OpenAI refused this Command's voice for credit, and no call has started fine since
  health.voice_credit_out = health.voice_on ? !!(await oaiCreditGet(env).catch(() => ({}))).credit_out : false;
  // v374 (SHOULD 57a) the owner's waiting "Ask Studio Flow to switch this on" asks (fixed upgrade ids, no free text)
  const upgrade_asks = inst229.custom ? (await upgWaiting(env).catch(() => ({ asks: [] }))).asks : [];
  // v395 (SHOULD 70b1) the like-for-like numbers a portfolio compares (totals only; client copies)
  const compare = typeof fleetCompare === "function" ? await fleetCompare(env).catch(() => null) : null;
  return { ok: true, version: APP.v, setup, value, health, upgrade_asks, compare, owner_first: inst229.owner_first || String(inst229.owner_name || "").split(" ")[0] || null, industry: inst229.industry || null, trial: trial && trial.status !== "none" ? { status: trial.status, end: trial.end, days_left: trial.days_left, offer: trial.offer, convert_url: trial.convert_url, converted_at: trial.converted_at } : null, fair_use_aud: fuCap, ai_spend_month_aud: Math.round(usage.reduce((a, r) => a + (+r.cost_aud || 0), 0) * 100) / 100, approvals_waiting: pending.length, last_activity_at: last[0]?.occurred_at || null, people: M.users.filter((u) => !u.disabled && u.id !== SUPPORT_ID).length, passkeys: M.users.reduce((a, u) => a + (u.id === SUPPORT_ID ? 0 : (u.creds || []).length), 0) };
}
async function fleetFairUseWatch(env) {
  const seen = await secGet(env, "fleet_fair_use_alerts").catch(() => null) || {};
  // v195 checked every hour (was 6), so a dead client is noticed within about an hour
  if (seen.checked_at && Date.now() - Date.parse(seen.checked_at) < 50 * 6e4) return;
  seen.first_seen = seen.first_seen || {};
  const items = await fleetList(env), month = aiMonth(), sent = seen.month === month ? seen.sent || {} : {}, statuses = [];
  for (const it of items) {
    let st = await fleetCall(env, it, "status").catch(() => null);
    // v214 a client busy with its own hourly run can miss one 8-second check: try again before calling it down
    if (!st || !st.ok) { await new Promise((r) => setTimeout(r, 4e3)); st = await fleetCall(env, it, "status", { timeout: 2e4 }).catch(() => null); }
    statuses.push(st);
    // v156 24-hour fix promise: tell Ty when a client's hourly run keeps failing, stops running, or their Command can't be reached.
    const hk = "health:" + it.id, hday = new Date().toISOString().slice(0, 10), hs = seen.health || {}, nm = String(it.business || "").replace(/[<>&]/g, "");
    seen.miss = seen.miss || {};
    if (!st || !st.ok) seen.miss[it.id] = (seen.miss[it.id] || 0) + 1; else delete seen.miss[it.id];
    // v214 only alert after two hourly checks in a row have failed (a single blip isn't an outage)
    if ((!st || !st.ok) && seen.miss[it.id] >= 2) {
      if (hs[hk] !== "down:" + hday) { hs[hk] = "down:" + hday; await notify(env, "🔴 <b>" + nm + "'s Command isn't answering</b>\n" + String((st && st.error) || "No reply from " + it.host).replace(/[<>&]/g, "").slice(0, 160) + "\nCheck it in Cloudflare (24-hour fix promise).", { urgent: true, alert: true }).catch(() => {}); }
    } else if (st && st.ok) {
      const h = st.health || {};
      if (!seen.first_seen[it.id]) seen.first_seen[it.id] = new Date().toISOString();
      // v195 a client whose hourly run has NEVER run (3h after Studio first saw it) is flagged too
      const never = !h.last_run_at && Date.now() - Date.parse(seen.first_seen[it.id]) > 3 * 36e5;
      const stale = (h.last_run_at && Date.now() - Date.parse(h.last_run_at) > 3 * 36e5) || never, sig0 = (h.failing || []).join(",") + (stale ? "|stale" : "") + (h.ai_stopped ? "|ai_limit" : "") + (h.ai_credit_out ? "|ai_credit" : "");
      // v382 (SHOULD 76) voice is on but the client's 5-minute voice call check hasn't run in 30 minutes (trigger missing or
      // stopped) or its last run failed: Ty is told (once a day per problem); the client isn't, the hourly sweep still runs
      const vAge = h.voice_check_at ? Date.now() - Date.parse(h.voice_check_at) : Date.now() - Date.parse(seen.first_seen[it.id]);
      const vStale = h.voice_on === true && vAge > VOICE_CHECK_STALE_MIN * 6e4, vFail = h.voice_on === true && !vStale && Array.isArray(h.voice_check_failing) && h.voice_check_failing.length > 0;
      const vCredit = h.voice_credit_out === true; // v389 (SHOULD 74)
      const sig = sig0 + (vStale ? "|voice_check" : "") + (vFail ? "|voice_check_fail" : "") + (vCredit ? "|voice_credit" : "");
      if (sig && hs[hk] !== sig + ":" + hday) { hs[hk] = sig + ":" + hday; await notify(env, "🛠 <b>" + nm + " needs a fix</b>\n" + (stale && !h.last_run_at ? "Their hourly run has never run. Check the cron trigger on their worker in Cloudflare.\n" : "") + (h.ai_stopped ? "Their AI is paused: they reached the monthly AI limit (US$100). Raise their fair-use cap on their card if that's expected.\n" : "") + (h.ai_credit_out ? "Their AI has stopped: Anthropic refused their Command's key for credit or spend limit. Top up or raise the limit on the Anthropic account that key belongs to (console.anthropic.com › Billing, or Settings › Limits). It starts again within a minute, and their inbox drafts catch up.\n" : "") + (stale && h.last_run_at ? "Their hourly run hasn't run since " + new Date(h.last_run_at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" }) + ".\n" : "") + (h.failing_detail || h.failing || []).map((x) => "• " + String(x).replace(/[<>&]/g, "")).join("\n") + (vStale ? (sig0 ? "\n" : "") + "Their 5-minute voice call check " + (h.voice_check_at ? "hasn't run since " + new Date(h.voice_check_at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" }) : "has never run") + ", so a voice call left running can go on for up to an hour. Run Update all clients (it adds the trigger), or in Cloudflare › Workers › their worker › Settings › Triggers add a cron trigger at minutes " + TEAM_CRON.voice.split(" ")[0] + " of every hour." : "") + (vFail ? (sig0 ? "\n" : "") + "Their 5-minute voice call check is failing:\n" + h.voice_check_failing.map((x) => "• " + String(x).replace(/[<>&]/g, "").slice(0, 160)).join("\n") : "") + (vCredit ? (sig0 || vStale || vFail ? "\n" : "") + "Their voice is off: OpenAI refused their Command's key for credit (the balance is empty). Top up the OpenAI account that key belongs to (platform.openai.com › Billing); voice works again straight away. Their owner was told on Telegram and visitors are offered the chat." : "") + (sig0 ? "\nThey've been told you'll fix it within 24 hours. Ask for support access in Clients › Client Commands to look." : vCredit && !vStale && !vFail ? "\nAsk for support access in Clients › Client Commands to look." : "\nThey haven't been told. Ask for support access in Clients › Client Commands to look."), { urgent: true, alert: true }).catch(() => {}); }
      if (!sig && hs[hk]) delete hs[hk];
    }
    seen.health = hs;
    // v132 heads-up when a client's set-up has stalled for 2+ days (once a day per client)
    const su = st?.setup, day = new Date().toISOString().slice(0, 10);
    if (su && su.done < su.total && su.started_at && Date.now() - Date.parse(su.started_at) > 2 * 864e5 && (seen.setup || {})[it.id] !== day) {
      seen.setup = { ...(seen.setup || {}), [it.id]: day };
      await notify(env, "🧭 <b>" + String(it.business || "").replace(/[<>&]/g, "") + " is " + su.done + " of " + su.total + " set up</b>\nStuck on: " + String(su.next || "").replace(/[<>&]/g, "") + ". Worth a quick call. (Clients › Client Commands)").catch(() => {});
    }
    const cap = Number(st?.fair_use_aud) || 0, spend = Number(st?.ai_spend_month_aud) || 0;
    if (!cap) continue;
    const pct = Math.round(spend / cap * 100), level = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
    if (!level || (sent[it.id] || 0) >= level) continue;
    sent[it.id] = level;
    await notify(env, (level >= 100 ? "⏸ <b>" + String(it.business || "").replace(/[<>&]/g, "") + " hit their fair-use AI cap</b>\nTheir background AI work is paused until the 1st (chat, inbox and phone keep running)." : "📈 <b>" + String(it.business || "").replace(/[<>&]/g, "") + " is at " + pct + "% of their fair-use AI cap</b>") + "\nAI cost this month $" + spend.toFixed(2) + " of a $" + cap.toFixed(0) + " cap" + (it.plan_aud ? " · they pay $" + it.plan_aud + "/mo" : "") + ". Raise the cap or talk about the next plan up in Clients › Client Commands.").catch(() => {});
  }
  await secPut(env, "fleet_fair_use_alerts", { month, sent, setup: seen.setup || {}, health: seen.health || {}, first_seen: seen.first_seen || {}, miss: seen.miss || {}, checked_at: new Date().toISOString() });
  await fleetTrialWatch(env, items, statuses).catch(() => {});
  await fleetWinsWatch(env, items, statuses).catch(() => {});
  await fleetUpgradeWatch(env, items, statuses).catch(() => {});
}
// v229 Ty (10 Dec): after a client's great month, Studio gets a ready-to-send referral ask and a short case study draft.
// A great month: the value report says at least $1,500 of value and at least 3x what Command cost them. Once per client
// per month, from the 2nd (after the value report on the 1st). Nothing is sent: Ty sends or edits the drafts himself.
var WIN_MIN_AUD = 1500, WIN_MIN_ROI = 3;
function fleetWinDrafts(it, st) {
  const lm = (st && st.value && st.value.last_month) || {}, money = (x) => "$" + Math.round(+x || 0).toLocaleString("en-AU");
  const biz = String(it.business || "your business").replace(/[<>]/g, ""), first = String((st && st.owner_first) || "").replace(/[<>]/g, "");
  const facts = [lm.bookings ? lm.bookings + " booking" + (lm.bookings === 1 ? "" : "s") : "", lm.hours ? lm.hours + " hours of admin" : ""].filter(Boolean).join(" and ");
  const ask = (first ? "Hi " + first : "Hi") + ",\n\n" + lm.label + " was a big month: Command handled " + (facts || "a lot of the front desk") + " for " + biz + ", worth about " + money(lm.total) + (lm.roi ? ", roughly " + lm.roi + "x what it costs" : "") + ".\n\nIf you know another business owner who's flat out and missing enquiries, I'd really appreciate an intro. I'll look after them the same way.\n\nThanks,\nTy";
  const cs = biz + (st && st.industry ? " (" + String(st.industry).replace(/[<>]/g, "") + ")" : "") + ": in " + lm.label + ", Command " + (facts ? "handled " + facts + ", " : "") + "worth about " + money(lm.total) + (lm.roi ? ", about " + lm.roi + "x its monthly cost" : "") + ". Check the numbers in their Money screen and get their OK before publishing.";
  return { ask, cs };
}
async function fleetWinsWatch(env, items, statuses, now = new Date()) {
  const day = +new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", day: "numeric" }).format(now);
  if (day < 2) return;
  const seen = (await secGet(env, "fleet_wins").catch(() => null)) || {};
  let changed = false;
  for (let k = 0; k < items.length; k++) {
    const it = items[k], st = statuses[k], lm = st && st.ok && st.value && st.value.last_month;
    if (!lm || !lm.label || seen[it.id] === lm.label) continue;
    if (!(+lm.total >= WIN_MIN_AUD && (!(+lm.cost) || +lm.roi >= WIN_MIN_ROI))) continue;
    seen[it.id] = lm.label; changed = true;
    const d = fleetWinDrafts(it, st), nm = String(it.business || "").replace(/[<>&]/g, "");
    await insert(env, "team_reports", [{ department: "chief_of_staff", kind: "shift", subkind: "client_win", title: "Client win: " + nm + " · " + lm.label, body: "**Referral ask (send from your own email or text):**\n\n" + d.ask + "\n\n**Case study draft:**\n\n" + d.cs }]).catch(() => {});
    await notify(env, "🏆 <b>" + nm + " had a great " + lm.label + "</b>: about $" + Math.round(+lm.total).toLocaleString("en-AU") + " of value" + (lm.roi ? " (" + lm.roi + "x)" : "") + ".\nGood moment to ask for a referral. A ready-to-send message and a case study draft are in Reports (\u201CClient win\u201D).").catch(() => {});
  }
  if (changed) await secPut(env, "fleet_wins", seen);
}
async function fleetList(env) { const x = await secGet(env, "fleet").catch(() => null); return Array.isArray(x?.items) ? x.items : []; }
async function fleetCall(env, item, path, init = {}) {
  const token = await unseal(env, item.token);
  const { timeout, ...rest } = init;
  const r = await fetch(item.host + "/api/v1/fleet/" + path, { ...rest, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, signal: AbortSignal.timeout(timeout || 8e3) });
  const j = await r.json().catch(() => ({ ok: false, error: "No answer (HTTP " + r.status + ")" }));
  return { status: r.status, ...j };
}
function fleetDecode(code) {
  const c = String(code || "").trim().replace(/^SFC1\./, "");
  let o;
  try { o = JSON.parse(atob(c.replace(/-/g, "+").replace(/_/g, "/"))); } catch { throw new Error("That connect code isn't right. Copy it again from the client's setup file."); }
  const host = String(o.h || "").replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(host) || !/^[a-f0-9]{32,64}$/.test(o.t || "")) throw new Error("That connect code isn't right.");
  return { host, token: o.t, business: String(o.b || "").slice(0, 80) };
}
async function fleetRoute(p, m, body, env, url, seg) {
  const J = (o, s = 200) => json(o, s);
  if (p === "/fleet-info" && m === "GET") return J(await fleetInfo(env));
  if (p === "/fair-use-check" && m === "POST") return J({ ok: true, status: await fairUseCheck(env) });
  if (seg[0] !== "fleet") return null;
  if ((await instGet(env)).custom) return J({ ok: false, error: "Not found." }, 404);
  try {
    const items = await fleetList(env);
    if (p === "/fleet" && m === "GET") {
      const live = await Promise.all(items.map((it) => fleetCall(env, it, "status").catch((e) => ({ ok: false, error: String(e.message || e).slice(0, 120) }))));
      return J({ ok: true, my_version: APP.v, items: items.map((it, i) => ({ id: it.id, business: live[i].business || it.business, host: it.host, added: it.added, plan_aud: Number(it.plan_aud) > 0 ? Number(it.plan_aud) : null, tier: planNorm((live[i].ok && live[i].tier) || it.tier) || "core", addons: (live[i].ok && Array.isArray(live[i].addons) ? live[i].addons : it.addons) || [], portfolio: live[i].ok && typeof live[i].portfolio === "boolean" ? live[i].portfolio : !!it.portfolio, hosting_aud: FLEET_HOSTING_AUD, live: live[i].ok ? live[i] : null, error: live[i].ok ? null : live[i].error || "Not reachable", up_to_date: live[i].ok ? live[i].version === APP.v : null, billing: billingPublic(it.billing), upgrade_asks: live[i].ok ? upgCleanAsks(live[i].upgrade_asks) : [] })) });
    }
    if (p === "/fleet/add" && m === "POST") {
      const c = fleetDecode(body.code);
      if (items.some((x) => x.host === c.host)) return J({ ok: false, error: "That client is already connected." }, 400);
      if (c.host === url.origin) return J({ ok: false, error: "That's this Command." }, 400);
      const item = { id: crypto.randomUUID().slice(0, 8), host: c.host, business: c.business, token: await seal(env, c.token), added: new Date().toISOString() };
      const test = await fleetCall(env, item, "status").catch((e) => ({ ok: false, error: e.message }));
      if (!test.ok) return J({ ok: false, error: "Couldn't reach that client's Command: " + (test.error || "no answer") }, 400);
      item.business = test.business || c.business;
      await secPut(env, "fleet", { items: [...items, item] });
      await secLog(env, { actor: "Ty", action: "fleet_added", summary: `Connected ${item.business} (${item.host}) to the Studio console` });
      return J({ ok: true, business: item.business });
    }
    const it = items.find((x) => x.id === seg[1]);
    if (!it) return J({ ok: false, error: "Client not found." }, 404);
    if (seg[2] === "support" && m === "POST") {
      const r = await fleetCall(env, it, "support-request", { method: "POST", body: JSON.stringify({ by: "Studio Flow (Ty)", reason: String(body.reason || "").slice(0, 300) }) });
      await secLog(env, { actor: "Ty", action: "fleet_support_requested", summary: `Asked ${it.business} for 24-hour support access` });
      return J({ ok: r.ok !== false, state: r.status, until: r.until || null, error: r.error || null });
    }
    if (seg[2] === "open" && m === "POST") {
      const r = await fleetCall(env, it, "support-session");
      if (!r.ok) return J({ ok: false, error: r.error || "Support access isn't approved yet." }, 403);
      return J({ ok: true, url: r.url, until: r.until });
    }
    if (seg[2] === "fair-use" && m === "POST") {
      const r = await fleetCall(env, it, "fair-use", { method: "POST", body: JSON.stringify({ monthly_aud: Number(body.monthly_aud) }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) return J({ ok: false, error: r.error || "Couldn't reach their Command. Is it updated to v70?" }, 502);
      await secLog(env, { actor: "Ty", action: "fleet_fair_use_set", summary: `Set ${it.business}'s fair-use AI cap to $${Number(body.monthly_aud)}/month` });
      return J({ ok: true });
    }
    if (seg[2] === "plan" && m === "POST" && planNorm(body.tier)) {
      body.tier = planNorm(body.tier); // v267 core, growth, multi
      const addons = Array.isArray(body.addons) ? [...new Set(body.addons.map(String).filter((f) => PLAN_FEATURES[f] && PLAN_RANK[PLAN_FEATURES[f]] > PLAN_RANK[body.tier]))] : it.addons || [];
      // v393 (SHOULD 70a) portfolio mode: only with Multi-location; any other plan turns it off on their Command
      if (body.portfolio != null && typeof body.portfolio !== "boolean") return J({ ok: false, error: "Portfolio mode is yes or no." }, 400);
      if (body.portfolio === true && body.tier !== "multi") return J({ ok: false, error: "Portfolio mode is only for a Multi-location Command." }, 400);
      const sendP = body.tier === "multi" ? (body.portfolio != null ? { portfolio: body.portfolio } : {}) : { portfolio: false };
      const r = await fleetCall(env, it, "plan", { method: "POST", body: JSON.stringify({ tier: body.tier, addons, ...sendP }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) return J({ ok: false, error: r.error || "Couldn't reach their Command. Is it updated to v49?" }, 502);
      if (sendP.portfolio === true && r.portfolio !== true) return J({ ok: false, error: "Their Command saved the plan but doesn't know portfolio mode yet. Update it to v393 or later, then try again." }, 502);
      const portfolio = r.portfolio === true;
      await secPut(env, "fleet", { items: items.map((x) => x.id === it.id ? { ...x, tier: body.tier, addons, portfolio } : x) });
      await secLog(env, { actor: "Ty", action: "fleet_tier_set", summary: `Set ${it.business}'s plan to ${PLAN_LABEL[body.tier]}` + (portfolio ? " (portfolio)" : "") });
      return J({ ok: true, tier: body.tier, addons, portfolio });
    }
    if (seg[2] === "plan" && m === "POST") {
      const v = Number(body.plan_aud);
      if (!(v >= 0 && v <= 1e5)) return J({ ok: false, error: "Enter what they pay per month, in dollars." }, 400);
      await secPut(env, "fleet", { items: items.map((x) => x.id === it.id ? { ...x, plan_aud: Math.round(v * 100) / 100 } : x) });
      // v149 their Command shows its plan as the cost on their value ledger
      await fleetCall(env, it, "plan", { method: "POST", body: JSON.stringify({ plan_aud: Math.round(v * 100) / 100 }) }).catch(() => null);
      await secLog(env, { actor: "Ty", action: "fleet_plan_set", summary: `Set ${it.business}'s plan to $${v}/month` });
      return J({ ok: true });
    }
    // v209 monthly billing through a Stripe subscription Payment Link
    if (seg[2] === "billing" && m === "POST") {
      if (body.action === "stop") {
        await secPut(env, "fleet", { items: items.map((x) => x.id === it.id ? { ...x, billing: x.billing ? { ...x.billing, status: "stopped" } : null } : x) });
        await secLog(env, { actor: "Ty", action: "fleet_billing_stopped", summary: `Stopped watching ${it.business}'s monthly billing` });
        return J({ ok: true });
      }
      const r = await billingSetup(env, it, items, body);
      return J(r, r.ok ? 200 : 400);
    }
    if (seg[2] === "trial" && m === "POST") {
      const r = await fleetCall(env, it, "trial", { method: "POST", body: JSON.stringify(body || {}) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) return J({ ok: false, error: r.error || "Couldn't reach their Command. Update it to the newest version first." }, r.status === 404 ? 502 : 400);
      const act = String(body.action || "start");
      await secLog(env, { actor: "Ty", action: "fleet_trial_" + act, summary: `${act === "start" ? "Started a free trial for" : act === "extend" ? "Extended the free trial for" : act === "convert" ? "Marked as paid:" : act === "end" ? "Ended the free trial for" : "Updated the trial for"} ${it.business}` });
      return J({ ok: true, trial: r.trial || null });
    }
    if (seg[2] === "remove" && m === "POST") {
      await secPut(env, "fleet", { items: items.filter((x) => x.id !== it.id) });
      await secLog(env, { actor: "Ty", action: "fleet_removed", summary: `Disconnected ${it.business} from the Studio console` });
      return J({ ok: true });
    }
  } catch (e) {
    return J({ ok: false, error: String(e.message || e).slice(0, 200) }, 400);
  }
  return null;
}

