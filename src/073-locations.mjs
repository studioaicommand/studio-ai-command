// v240 (backlog 42) All locations: one owner, several businesses or sites, each with its own Command (its own data,
// numbers and inbox, kept apart). On any one of them (the "home" Command) the owner connects the others with their
// connect codes, and Value › All locations (Money until v409) rolls them up: value and return this month, bookings, hours saved,
// approvals waiting, health and channel ticks per site, totals, a ranking, and plain "needs attention" notes.
// It reads only each site's status (the same yes/no and totals Studio's console sees): never customers or messages.
// Client copies only (Studio's own Command uses Clients › Client Commands for this).
async function locList(env) { const x = await secGet(env, "locations").catch(() => null); return Array.isArray(x?.items) ? x.items : []; }
// v246 (SHOULD 47) Location codes: a read-only key per site, so the owner never holds Studio's admin key (FLEET_TOKEN).
// The key is HMAC-SHA256(FLEET_TOKEN, "sf-location-read-v1") in hex: nothing new to store, it can't be turned back into
// the FLEET_TOKEN, and the site's fleet link accepts it for GET /api/v1/fleet/status only (every other fleet action: 404).
// The owner copies "This location's code" (SFL1...) from each site's Value › All locations card; the kit prints it too.
var LOC_KEY_LABEL = "sf-location-read-v1";
async function locKeyFor(env) {
  if (!env.FLEET_TOKEN) return null;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(env.FLEET_TOKEN)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(LOC_KEY_LABEL)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function locCodeOf(host, key, business) {
  const raw = JSON.stringify({ h: host, k: key, b: String(business || "").slice(0, 80) });
  return "SFL1." + btoa(String.fromCharCode(...new TextEncoder().encode(raw))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function locDecode(code) {
  const c = String(code || "").trim();
  if (/^SFC1\./.test(c)) throw new Error("That's Studio Flow's private connect code, not a location code. Open the other location's Command › Value › All locations and copy \"This location's code\" (it starts SFL1).");
  let o;
  try { o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(c.replace(/^SFL1\./, "").replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)))); } catch { throw new Error("That location code isn't right. Copy it again from the other location's All locations card."); }
  const host = String(o.h || "").replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(host) || !/^[a-f0-9]{64}$/.test(o.k || "")) throw new Error("That location code isn't right.");
  return { host, token: o.k, business: String(o.b || "").slice(0, 80) };
}
function locRow(it, st, self = false) {
  const ok = !!(st && st.ok), v = (ok && st.value) || {}, h = (ok && st.health) || {}, ch = (ok && st.setup && st.setup.channels) || null;
  const stale = ok && h.last_run_at && Date.now() - Date.parse(h.last_run_at) > 3 * 36e5;
  const cmp = (ok && st.compare && typeof st.compare === "object" && st.compare) || {};
  return {
    id: it.id, self, business: (ok && st.business) || it.business || "This business", host: it.host || null, online: ok,
    month: v.month || null, value: Math.round(+v.total || 0), roi: v.roi || null, bookings: +v.bookings || 0, hours: +v.hours || 0, after_hours: +v.after_hours || 0,
    last_month: v.last_month ? { label: v.last_month.label, value: Math.round(+v.last_month.total || 0) } : null,
    approvals_waiting: ok ? +st.approvals_waiting || 0 : null, channels: ch,
    healthy: ok && !(h.failing || []).length && !stale && !h.ai_stopped, ai_stopped: !!h.ai_stopped, failing: (h.failing || []).length, stale: !!stale,
    // v395 (SHOULD 70b1) the like-for-like numbers (totals only) and the size the portfolio owner entered
    industry: (ok && typeof st.industry === "string" && st.industry.slice(0, 60)) || null, ai_cost: ok && Number.isFinite(+st.ai_spend_month_aud) ? Math.round(+st.ai_spend_month_aud * 100) / 100 : null,
    reply_minutes: locNum(cmp.reply_minutes), missed_calls: locNum(cmp.missed_calls), rating: locNum(cmp.rating), reviews: locNum(cmp.reviews), size: locSizeOf(it.size)
  };
}
function locNotes(rows) {
  const notes = [], live = rows.filter((r) => r.online);
  for (const r of rows) if (!r.online) notes.push(r.business + "'s Command isn't answering. Studio has been told.");
  for (const r of live) if (r.ai_stopped) notes.push(r.business + " has used this month's AI allowance, so AI replies are paused there until the 1st.");
  for (const r of live) if (r.failing || r.stale) notes.push(r.business + " has a background job that isn't running properly. Studio is fixing it.");
  const appr = live.filter((r) => r.approvals_waiting >= 5).sort((a, b) => b.approvals_waiting - a.approvals_waiting)[0];
  if (appr) notes.push(appr.business + " has " + appr.approvals_waiting + " replies and tasks waiting for approval. Customers there are waiting.");
  const names = { inbox: "instant replies", email: "email", instagram: "Instagram/Facebook messages", phone: "the phone receptionist" };
  for (const r of live) { const miss = r.channels ? Object.keys(names).filter((k) => r.channels[k] === false) : []; if (miss.length && miss.length < 4) { const w = miss.map((k) => names[k]); notes.push(r.business + " isn't connected to " + (w.length > 1 ? w.slice(0, -1).join(", ") + " and " + w.at(-1) : w[0]) + " yet, so enquiries there can slip."); } }
  if (live.length >= 2) {
    const avg = live.reduce((a, r) => a + r.value, 0) / live.length, low = live.slice().sort((a, b) => a.value - b.value)[0];
    if (avg > 300 && low.value < avg * 0.5) notes.push(low.business + " is well behind the others this month ($" + low.value.toLocaleString("en-AU") + " against an average of $" + Math.round(avg).toLocaleString("en-AU") + "). Worth a look at what's different there.");
  }
  return notes.slice(0, 8);
}
// v395 (SHOULD 70b1) Like-for-like comparison on a portfolio Command. Each business's status carries, as totals only, its
// typical first reply (the last enquiry scan, if it ran in the last 35 days), its unanswered calls in the last 30 days
// (counted on every plan from v395; null until one has been seen) and the Google rating and review count its review desk
// last read (fleetCompare). The portfolio owner enters each business's size: staff, or monthly revenue (POST
// /portfolio/size). Within each industry the businesses are ranked by value per staff member (or per $1,000 of revenue,
// whichever most of them have), so a big site doesn't come first just for being big; one with no size isn't ranked.
function locNum(v) { return v == null || v === "" || !Number.isFinite(+v) ? null : +v; }
function locSizeOf(z) {
  if (!z || typeof z !== "object") return null;
  const staff = Number.isInteger(+z.staff) && +z.staff > 0 ? +z.staff : null, revenue = Number.isFinite(+z.revenue) && +z.revenue > 0 ? Math.round(+z.revenue) : null;
  return staff || revenue ? { staff, revenue } : null;
}
async function fleetCompare(env) {
  const inst = await instGet(env).catch(() => ({}));
  if (!inst || !inst.custom) return null;
  const [ls, mc, rd] = await Promise.all(["leak_scan_last", "missed_calls_log", "review_desk"].map((k) => secGet(env, k).catch(() => null)));
  const now = Date.now(), lsAt = Date.parse(ls && ls.at), m = ls && ls.metrics;
  const reply_minutes = m && m.median_reply_minutes != null && Number.isFinite(+m.median_reply_minutes) && now - lsAt <= 35 * 864e5 && lsAt <= now + 6e4 ? Math.max(0, Math.round(+m.median_reply_minutes)) : null;
  let missed_calls = null, missed_since = null;
  if (mc && mc.calls && typeof mc.calls === "object") {
    const cut = now - 30 * 864e5;
    missed_calls = Object.values(mc.calls).filter((at) => { const t = Date.parse(at); return t >= cut && t <= now + 6e4; }).length;
    const s = Date.parse(mc.since); missed_since = isNaN(s) ? null : new Date(Math.max(s, cut)).toISOString();
  }
  const rating = rd && rd.rating != null && +rd.rating > 0 && +rd.rating <= 5 ? Math.round(+rd.rating * 10) / 10 : null;
  const reviews = rd && rd.count != null && Number.isInteger(+rd.count) && +rd.count >= 0 ? +rd.count : null;
  const week = await fleetWeek(env, now).catch(() => ({ bookings: null, ai_cost: null, days: 7 }));
  return { reply_minutes, missed_calls, missed_since, rating, reviews, week };
}
// v397 (SHOULD 70c1) the business's last 7 days, as totals only: bookings Command made (in chat, approvals or by the
// Phone AI, the same ones the value ledger counts) and what its AI cost. A part that can't be read is null, never 0.
async function fleetWeek(env, now = Date.now()) {
  const cut = encodeURIComponent(new Date(now - 7 * 864e5).toISOString());
  const [acts, calls, use] = await Promise.all([
    select(env, "team_actions", "status=eq.done&type=eq.ghl_appointment_book&decided_at=gte." + cut + "&select=id&limit=5000").catch(() => null),
    select(env, "studio_command_records", "source=eq.call&external_key=like.voiceai*&occurred_at=gte." + cut + "&select=metadata&limit=5000").catch(() => null),
    select(env, "team_usage", "created_at=gte." + cut + "&select=cost_aud&limit=20000").catch(() => null)
  ]);
  const bookings = Array.isArray(acts) && Array.isArray(calls) ? acts.length + calls.filter((c) => c && c.metadata && c.metadata.booked).length : null;
  const ai_cost = Array.isArray(use) ? Math.round(use.reduce((a, r) => a + (+r.cost_aud || 0), 0) * 100) / 100 : null;
  return { bookings, ai_cost, days: 7 };
}
function locIndustryKey(s) { return String(s || "").trim().toLowerCase().replace(/[_\s-]+/g, " ").slice(0, 60); }
function locIndustryLabel(s) { const t = String(s || "").trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ").slice(0, 60); return t ? t[0].toUpperCase() + t.slice(1) : "Other"; }
function locCompare(rows) {
  const groups = new Map();
  for (const r of rows) { const k = locIndustryKey(r.industry) || "~other"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
  const out = [], notes = [];
  for (const [k, rs] of groups) {
    const live = rs.filter((r) => r.online);
    const nStaff = live.filter((r) => r.size && r.size.staff).length, nRev = live.filter((r) => r.size && r.size.revenue).length;
    const basis = !nStaff && !nRev ? null : nStaff >= nRev ? "staff" : "revenue";
    const div = (r) => basis === "staff" ? (r.size && r.size.staff) || 0 : ((r.size && r.size.revenue) || 0) / 1000;
    const ranked = [], unranked = [];
    for (const r of rs) {
      if (!r.online) { unranked.push({ id: r.id, business: r.business, reason: "Its Command isn't answering, so it can't be compared right now." }); continue; }
      const d = basis ? div(r) : 0;
      if (!(d > 0)) { unranked.push({ id: r.id, business: r.business, reason: basis === "revenue" ? "Enter its monthly revenue to compare it." : "Enter its number of staff to compare it." }); continue; }
      ranked.push({ id: r.id, business: r.business, size: r.size, value: r.value, reply_minutes: r.reply_minutes, rating: r.rating, reviews: r.reviews,
        per: { value: Math.round(r.value / d), bookings: r1(r.bookings / d), missed_calls: r.missed_calls == null ? null : r1(r.missed_calls / d), ai_cost: r.ai_cost == null ? null : r2(r.ai_cost / d) } });
    }
    ranked.sort((a, b) => b.per.value - a.per.value || b.per.bookings - a.per.bookings || String(a.business).localeCompare(String(b.business)));
    ranked.forEach((x, i) => { x.rank = i + 1; });
    const label = k === "~other" ? "Other" : locIndustryLabel(rs[0].industry);
    out.push({ industry: label, basis, per_label: basis === "revenue" ? "per $1,000 of revenue" : "per staff member", rows: ranked, unranked });
    const need = unranked.filter((u) => !/answering/.test(u.reason)).map((u) => u.business);
    const list = (a) => a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a.at(-1) : a[0];
    if (need.length) notes.push((need.length > 3 ? need.slice(0, 3).join(", ") + " and " + (need.length - 3) + " more" : list(need)) + (need.length === 1 ? " isn't" : " aren't") + " in the " + label + " comparison yet. Enter " + (basis === "revenue" ? "monthly revenue" : "the number of staff") + " to compare fairly.");
  }
  out.sort((a, b) => (a.industry === "Other") - (b.industry === "Other") || a.industry.localeCompare(b.industry));
  return { groups: out, notes: notes.slice(0, 6) };
}
async function locSize(env, body) {
  body = body && typeof body === "object" ? body : {};
  const items = await locList(env), it = items.find((x) => x.id === String(body.id || ""));
  if (!it) return { ok: false, status: 404, error: "That business isn't connected." };
  if (!("staff" in body) && !("revenue" in body)) return { ok: false, error: "Enter the number of staff or the monthly revenue." };
  const num = (v, max, int) => v == null || v === "" ? null : (typeof v === "number" || (typeof v === "string" && /^\s*\d+(\.\d+)?\s*$/.test(v))) && +v > 0 && +v <= max && (!int || Number.isInteger(+v)) ? +v : NaN;
  const was = locSizeOf(it.size) || {};
  const staff = "staff" in body ? num(body.staff, 10000, true) : was.staff || null;
  const revenue = "revenue" in body ? num(body.revenue, 1e9, false) : was.revenue || null;
  if (Number.isNaN(staff)) return { ok: false, error: "Staff is a whole number from 1 to 10,000 (leave it empty to clear it)." };
  if (Number.isNaN(revenue)) return { ok: false, error: "Monthly revenue is a dollar amount above 0 (leave it empty to clear it)." };
  const size = locSizeOf({ staff, revenue });
  const next = items.map((x) => { if (x.id !== it.id) return x; const y = { ...x }; if (size) y.size = size; else delete y.size; return y; });
  if (!(await clPut(env, { items: next }, "locations"))) return { ok: false, status: 503, error: "Couldn't save that just now. Try again." };
  await audit(env, { actor: "owner", action: "location_size", target_type: "location", target_id: it.host, summary: "Portfolio: size for " + it.business + (size ? (size.staff ? " · " + size.staff + " staff" : "") + (size.revenue ? " · $" + size.revenue.toLocaleString("en-AU") + " a month" : "") : " cleared") }).catch(() => {});
  return { ok: true, id: it.id, size };
}
// v397 (SHOULD 70c1) Early warnings on a portfolio Command. Once a week the portfolio's hourly run keeps one snapshot of
// each connected business (its last 7 days of bookings and AI cost, its typical first reply and its Google rating, all
// from the business's own status, totals only). A business is slipping when one number got worse two weeks in a row
// (three snapshots about a week apart): bookings down each week, the first reply slower each week (by 10% and 2 minutes
// at least), the rating down each week (0.1 at least) or AI cost up each week (by 10% and A$1 at least). Each slip is
// one issue: it shows in GET /portfolio while it lasts and the portfolio owner's Telegram hears it once. The issue is
// saved as being told before the message goes, so a database blip can't send it twice; quiet hours hold it until the
// morning. When the number stops slipping the issue closes, and a later slip is a new issue.
var PFO_WEEK_MS = 6.5 * 864e5, PFO_KEEP = 6;
var PFO_METRICS = {
  bookings: { label: "Bookings", worse: (a, b) => b < a, unit: (v) => v + " a week", say: "bookings fell" },
  reply_minutes: { label: "First reply", worse: (a, b) => b > a && b - a >= 2 && b >= a * 1.1, unit: (v) => v + " min", say: "first reply got slower" },
  rating: { label: "Google rating", worse: (a, b) => Math.round((a - b) * 10) >= 1, unit: (v) => v + " stars", say: "Google rating dropped" },
  ai_cost: { label: "AI cost", worse: (a, b) => b > a && b - a >= 1 && b >= a * 1.1, unit: (v) => "A$" + (+v).toFixed(2) + " a week", say: "AI cost went up" }
};
function pfoEsc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function pfoSnap(st, now) {
  if (!st || !st.ok) return { at: new Date(now).toISOString(), online: false };
  const c = (st.compare && typeof st.compare === "object" && st.compare) || {}, w = (c.week && typeof c.week === "object" && c.week) || {};
  return { at: new Date(now).toISOString(), online: true, bookings: locNum(w.bookings), ai_cost: locNum(w.ai_cost), reply_minutes: locNum(c.reply_minutes), rating: locNum(c.rating) };
}
// the slips in one business's snapshots (newest last): only three online snapshots about a week apart count
function pfoSlips(hist) {
  const h = (hist || []).slice(-3);
  if (h.length < 3 || h.some((x) => !x || !x.online)) return null;
  for (let i = 1; i < 3; i++) { const gap = Date.parse(h[i].at) - Date.parse(h[i - 1].at); if (!(gap >= PFO_WEEK_MS - 36e5 && gap <= 10 * 864e5)) return null; }
  const out = {};
  for (const [k, d] of Object.entries(PFO_METRICS)) {
    const v = h.map((x) => x[k]);
    out[k] = v.every((x) => x != null) ? (d.worse(v[0], v[1]) && d.worse(v[1], v[2]) ? v : false) : null;
  }
  return out;
}
function pfoText(business, k, v) {
  const d = PFO_METRICS[k];
  return business + "'s " + d.say + " two weeks running (" + d.unit(v[0]) + ", then " + d.unit(v[1]) + ", then " + d.unit(v[2]) + ").";
}
async function pfoWarnTick(env, now = Date.now()) {
  const idle = typeof CRON_NOT_DUE !== "undefined" ? CRON_NOT_DUE : null;
  const inst = await instGet(env).catch(() => ({}));
  if (!inst || !inst.custom || !(typeof planPortfolio === "function" && await planPortfolio(env).catch(() => false))) return idle;
  const rd = await secGetStrict(env, "portfolio_weeks").catch(() => ({ ok: false }));
  if (!rd.ok) throw new Error("couldn't read the portfolio's weekly numbers, so nothing was checked or sent");
  const st = rd.value && typeof rd.value === "object" ? rd.value : {};
  let hist = st.hist && typeof st.hist === "object" ? { ...st.hist } : {}, issues = st.issues && typeof st.issues === "object" ? { ...st.issues } : {};
  const items = await locList(env), ids = new Set(items.map((x) => x.id));
  let at = st.at || null, took = false;
  if (!at || now - Date.parse(at) >= PFO_WEEK_MS) {
    const live = await Promise.all(items.map((it) => fleetCall(env, it, "status", { timeout: 15e3 }).catch(() => null)));
    items.forEach((it, i) => {
      const snap = pfoSnap(live[i], now), name = (live[i] && live[i].ok && live[i].business) || it.business || "A business";
      hist[it.id] = [...(Array.isArray(hist[it.id]) ? hist[it.id] : []), { ...snap, business: String(name).slice(0, 80) }].slice(-PFO_KEEP);
      const sl = pfoSlips(hist[it.id]);
      if (!sl) return; // not enough weeks yet, or not answering: what's known is kept as it is
      for (const k of Object.keys(PFO_METRICS)) {
        const key = it.id + ":" + k;
        if (sl[k]) issues[key] = { ...(issues[key] || { since: snap.at, told: false }), id: it.id, business: String(name).slice(0, 80), metric: k, label: PFO_METRICS[k].label, values: sl[k], text: pfoText(String(name).slice(0, 80), k, sl[k]) };
        else if (sl[k] === false) delete issues[key];
      }
    });
    at = new Date(now).toISOString(); took = true;
  }
  for (const k of Object.keys(hist)) if (!ids.has(k)) delete hist[k];
  for (const [k, v] of Object.entries(issues)) if (!v || !ids.has(v.id)) delete issues[k];
  const fresh = Object.entries(issues).filter(([, v]) => !v.told && !v.telling);
  if (!took && !fresh.length) return { ok: true, checked: false };
  // saved before anything is sent: the new issues are marked as being told, so a blip after the send can't repeat it
  for (const [k] of fresh) issues[k] = { ...issues[k], telling: new Date(now).toISOString() };
  if (!(await clPut(env, { at, hist, issues }, "portfolio_weeks"))) throw new Error("couldn't save the portfolio's weekly numbers, so no warning was sent");
  if (!fresh.length) return { ok: true, checked: took, warnings: Object.keys(issues).length };
  const lines = fresh.map(([, v]) => v.text);
  const msg = (lines.length === 1 ? "📉 <b>Early warning: " + pfoEsc(fresh[0][1].business) + "</b>\n" + pfoEsc(lines[0]) : "📉 <b>Early warnings</b>\n" + lines.map((l) => "• " + pfoEsc(l)).join("\n")) + "\n\nOpen the portfolio to see how it compares with the others.";
  const r = await notify(env, msg).catch((e) => ({ sent: false, reason: String(e && e.message || e) }));
  for (const [k] of fresh) { const { telling, ...rest } = issues[k]; issues[k] = r && r.sent ? { ...rest, told: true, told_at: new Date(now).toISOString() } : rest; }
  // if this save fails the issues stay marked as being told: never sent twice (they still show on the portfolio)
  await clPut(env, { at, hist, issues }, "portfolio_weeks").catch(() => false);
  return { ok: true, checked: took, warnings: Object.keys(issues).length, told: Boolean(r && r.sent), held: r && r.sent ? undefined : String((r && r.reason) || "").slice(0, 80) };
}
async function pfoWarnings(env, items) {
  const rd = await secGetStrict(env, "portfolio_weeks").catch(() => ({ ok: false }));
  if (!rd.ok) return { warnings: [], warnings_unread: true };
  const ids = new Set((items || []).map((x) => x.id)), iss = (rd.value && rd.value.issues) || {};
  const warnings = Object.values(iss).filter((v) => v && ids.has(v.id) && PFO_METRICS[v.metric]).map((v) => ({ id: v.id, business: v.business, metric: v.metric, label: v.label, text: v.text, values: v.values, since: v.since }))
    .sort((a, b) => String(b.since).localeCompare(String(a.since)) || String(a.business).localeCompare(String(b.business)));
  return { warnings, warnings_week: (rd.value && rd.value.at) || null };
}
// v393 (SHOULD 70a) { self: false }: a portfolio Command has no business of its own, so its own row is left out
async function locOverview(env, opts = {}) {
  const items = await locList(env), withSelf = opts.self !== false;
  const self = withSelf ? await fleetInfo(env).catch(() => null) : null;
  const i = await instGet(env).catch(() => ({}));
  const live = await Promise.all(items.map((it) => fleetCall(env, it, "status", { timeout: 15e3 }).catch(() => null)));
  const rows = [...(withSelf ? [locRow({ id: "self", business: i.business_name }, self && { ...self, business: i.business_name }, true)] : []), ...items.map((it, k) => locRow(it, live[k]))];
  const sum = (k) => rows.reduce((a, r) => a + (+r[k] || 0), 0);
  const ranked = rows.slice().sort((a, b) => b.value - a.value);
  return { ok: true, rows: ranked, totals: { value: sum("value"), bookings: sum("bookings"), hours: Math.round(sum("hours") * 10) / 10, after_hours: sum("after_hours"), approvals_waiting: sum("approvals_waiting"), sites: rows.length, online: rows.filter((r) => r.online).length }, notes: locNotes(rows), month: (rows.find((r) => r.month) || {}).month || null };
}
async function locRoute(p, m, body, env, url) {
  if (!/^\/locations(\/|$)/.test(p)) return null;
  if (!(await instGet(env).catch(() => ({}))).custom) return { ok: false, error: "On Studio's own Command, use Clients › Client Commands." };
  if (p === "/locations" && m === "GET") {
    const items = await locList(env);
    if (!items.length) return { ok: true, rows: [], totals: null, notes: [], empty: true };
    return locOverview(env);
  }
  if (p === "/locations/code" && m === "GET") {
    const key = await locKeyFor(env);
    if (!key || !url) return { ok: false, error: "This Command isn't linked to Studio Flow yet, so it has no location code. Ask Studio Flow." };
    const i = await instGet(env).catch(() => ({}));
    return { ok: true, code: locCodeOf(url.origin, key, i.business_name), business: i.business_name || null };
  }
  if (p === "/locations/add" && m === "POST") {
    let c; try { c = locDecode(body.code); } catch (e) { return { ok: false, error: e.message }; }
    const items = await locList(env);
    if (url && c.host === url.origin) return { ok: false, error: "That's this Command. Paste the code for one of your other locations." };
    if (items.some((x) => x.host === c.host)) return { ok: false, error: "That location is already connected." };
    if (items.length >= 30) return { ok: false, error: "That's the most locations one Command can show (30)." };
    const item = { id: crypto.randomUUID().slice(0, 8), host: c.host, business: c.business, token: await seal(env, c.token), added: new Date().toISOString() };
    const test = await fleetCall(env, item, "status", { timeout: 15e3 }).catch((e) => ({ ok: false, error: e.message }));
    if (!test.ok) return { ok: false, error: "Couldn't reach that location's Command: " + String(test.error || "no answer").slice(0, 120) };
    item.business = test.business || c.business;
    await secPut(env, "locations", { items: [...items, item] });
    await audit(env, { actor: "owner", action: "location_added", target_type: "location", target_id: item.host, summary: "All locations: connected " + item.business }).catch(() => {});
    return { ok: true, business: item.business };
  }
  if (p === "/locations/remove" && m === "POST") {
    const items = await locList(env), it = items.find((x) => x.id === String(body.id || ""));
    if (!it) return { ok: false, error: "That location isn't connected." };
    await secPut(env, "locations", { items: items.filter((x) => x.id !== it.id) });
    await audit(env, { actor: "owner", action: "location_removed", target_type: "location", target_id: it.host, summary: "All locations: disconnected " + it.business }).catch(() => {});
    return { ok: true };
  }
  return { ok: false, error: "Not found." };
}
// v400 (SHOULD 70d1) Monthly portfolio report, server side. On the 1st from 8am (the portfolio's own time zone; a run
// missed then is made up to the 7th) a portfolio Command's hourly run writes last month's report: every business's
// numbers from its own status (value, return, bookings, hours saved, first reply, missed calls, Google rating), its
// trend (against the month before, when that report was kept, and its bookings week by week) and the early warnings,
// totals only, never customers or messages. While a business isn't answering the report waits, up to a day, then
// says plainly that its numbers aren't in. The report is saved once in Reports and ONE approval card emails it to the
// report's recipients (set by the owner; the owner's alert email if none are set): nothing is sent until the owner
// approves it, and only to people on that list. The report and the card have ids fixed by the month, and each
// recipient is claimed before their email goes, so a database blip or a second approval never sends twice.
var PFR_KEY = "portfolio_report", PFR_MAX_TO = 10;
// v402 (SHOULD 70e1) the portfolio's monthly report and its email card are the portfolio owner's alone (each business's
// value is money): a manager, staff member or support person never sees, approves, skips or clears them
// v506 (R48) its card is one of the owner's money cards now (ownerOnlyCard, 031); the monthly Value report is the owner's too, like Value
function pfrReportOwnerOnly(r) { return !!r && typeof r === "object" && (r.department === FINANCE_HEAD || ["portfolio_report", "value_report"].includes(String(r.subkind || ""))); } // v507 (R48b) and the Head of Finance's own
var PFR_EMAIL = /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[a-z]{2,}$/i;
function pfrMonthLabel(key) { const [y, m] = String(key).split("-").map(Number); return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" }); }
function pfrPrevMonth(key) { const [y, m] = String(key).split("-").map(Number); return m === 1 ? (y - 1) + "-12" : y + "-" + String(m - 1).padStart(2, "0"); }
async function pfrId(env, what) {
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("sf-portfolio-report|" + what + "|" + String(env.FLEET_TOKEN || env.PUBLIC_ORIGIN || ""))))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(13, 16) + "-a" + h.slice(17, 20) + "-" + h.slice(20, 32);
}
function pfrRecipients(v) {
  const list = (Array.isArray(v) ? v : String(v == null ? "" : v).split(/[\s,;]+/)).map((x) => String(x || "").trim().toLowerCase()).filter(Boolean);
  const bad = list.filter((x) => !PFR_EMAIL.test(x));
  return { list: [...new Set(list.filter((x) => PFR_EMAIL.test(x)))], bad };
}
async function pfrRead(env) {
  const rd = await secGetStrict(env, PFR_KEY).catch(() => ({ ok: false }));
  if (!rd.ok) return null;
  const v = rd.value && typeof rd.value === "object" ? rd.value : {};
  return { recipients: Array.isArray(v.recipients) ? v.recipients.filter((x) => PFR_EMAIL.test(String(x))) : [], months: v.months && typeof v.months === "object" ? v.months : {} };
}
function pfrMoney(x) { return "$" + Math.round(+x || 0).toLocaleString("en-AU"); }
function pfrBusinessLine(r) {
  if (!r.online) return r.business + ": its Command didn't answer when this report was made, so its numbers aren't in.";
  const bits = ["worth about " + pfrMoney(r.value) + (r.trend ? " (" + r.trend + ")" : "")];
  if (r.roi) bits.push(r.roi + "x return");
  bits.push(r.bookings + " booking" + (r.bookings === 1 ? "" : "s"), r.hours + " hours of staff time saved");
  if (r.reply_minutes != null) bits.push("first reply in about " + r.reply_minutes + " min");
  if (r.missed_calls != null) bits.push(r.missed_calls + " unanswered call" + (r.missed_calls === 1 ? "" : "s") + " in the last 30 days");
  if (r.rating != null) bits.push("Google rating " + r.rating + (r.reviews != null ? " (" + r.reviews + " reviews)" : ""));
  if (r.weeks && r.weeks.length >= 2) bits.push("bookings week by week: " + r.weeks.join(", "));
  return r.business + ": " + bits.join(" · ") + ".";
}
async function pfrBuild(env, key, items, live, rec, tz) {
  const label = pfrMonthLabel(key), prevKey = pfrPrevMonth(key), prev = (rec.months[prevKey] && Array.isArray(rec.months[prevKey].rows)) ? rec.months[prevKey].rows : [];
  const wk = await secGetStrict(env, "portfolio_weeks").catch(() => ({ ok: false }));
  const hist = (wk.ok && wk.value && wk.value.hist) || {};
  const rows = items.map((it, i) => {
    const st = live[i], ok = !!(st && st.ok), v = (ok && st.value) || {}, lm = v.last_month || {}, c = (ok && st.compare && typeof st.compare === "object" && st.compare) || {};
    const business = String((ok && st.business) || it.business || "A business").slice(0, 80);
    if (!ok) return { id: it.id, business, online: false };
    const value = Math.round(+lm.total || 0), was = prev.find((p) => p && p.id === it.id && p.online !== false);
    let trend = null;
    if (was && Number.isFinite(+was.value)) { const a = +was.value, pl = pfrMonthLabel(prevKey).split(" ")[0]; trend = a > 0 ? (value === a ? "the same as " + pl : (value > a ? "up " : "down ") + Math.round(Math.abs(value - a) / a * 100) + "% on " + pl) : value > 0 ? "up from $0 in " + pl : null; }
    const weeks = (Array.isArray(hist[it.id]) ? hist[it.id] : []).filter((h) => h && h.online && h.bookings != null && zoneNow(tz, new Date(Date.parse(h.at))).date.slice(0, 7) === key).map((h) => +h.bookings);
    return { id: it.id, business, online: true, value, roi: lm.roi || null, bookings: +lm.bookings || 0, hours: Math.round((+lm.hours || 0) * 10) / 10, trend, weeks,
      reply_minutes: locNum(c.reply_minutes), missed_calls: locNum(c.missed_calls), rating: locNum(c.rating), reviews: locNum(c.reviews) };
  });
  const on = rows.filter((r) => r.online);
  const sum = (k) => on.reduce((a, r) => a + (+r[k] || 0), 0);
  const warns = (await pfoWarnings(env, items).catch(() => ({ warnings: [], warnings_unread: true })));
  const inst = await instGet(env).catch(() => ({}));
  const name = String(inst.business_name || "Your portfolio").slice(0, 80);
  const head = name + ": portfolio report for " + label;
  const summary = items.length + " business" + (items.length === 1 ? "" : "es") + (on.length < items.length ? " (" + (items.length - on.length) + " not answering)" : "") + " · worth about " + pfrMoney(sum("value")) + " together · " + sum("bookings") + " bookings · " + Math.round(sum("hours") * 10) / 10 + " hours of staff time saved.";
  const ranked = rows.slice().sort((a, b) => (b.online - a.online) || (b.value || 0) - (a.value || 0) || a.business.localeCompare(b.business));
  const wl = warns.warnings_unread ? ["The early warnings couldn't be read when this report was made."] : warns.warnings.length ? warns.warnings.map((w) => w.text) : ["No business is slipping."];
  const foot = "These are estimates from what each business's Command actually did. Totals only: no customer names or messages.";
  const text = [head, "", summary, "", ...ranked.map(pfrBusinessLine), "", "Early warnings", ...wl.map((l) => "- " + l), "", foot].join("\n");
  const md = ["**" + head + "**", "", summary, "", ...ranked.map((r) => "- " + pfrBusinessLine(r)), "", "**Early warnings**", ...wl.map((l) => "- " + l), "", foot].join("\n");
  return { label, name, text, md, rows: rows.map((r) => ({ id: r.id, business: r.business, online: r.online, value: r.online ? r.value : null, bookings: r.online ? r.bookings : null })) };
}
async function pfrMonthly(env, now = Date.now()) {
  const idle = typeof CRON_NOT_DUE !== "undefined" ? CRON_NOT_DUE : null;
  const inst = await instGet(env).catch(() => ({}));
  if (!inst || !inst.custom || !(typeof planPortfolio === "function" && await planPortfolio(env).catch(() => false))) return idle;
  const ln = await localNow(env, new Date(now)), tz = ln.tz || CLIENT_TZ_DEFAULT, day = +ln.date.slice(8, 10);
  if (day > 7 || (day === 1 && ln.hour < 8)) return idle;
  const key = pfrPrevMonth(ln.date.slice(0, 7));
  const rec = await pfrRead(env);
  if (!rec) throw new Error("couldn't read whether this month's portfolio report was made, so none was made");
  const m0 = rec.months[key];
  if (m0 && (m0.action_id || m0.done)) return idle;
  const items = await locList(env);
  if (!items.length) { if (!(await clPut(env, { ...rec, months: { ...rec.months, [key]: { done: true, empty: true, at: new Date(now).toISOString() } } }, PFR_KEY))) throw new Error("couldn't save the portfolio report's month"); return { ok: true, empty: true }; }
  const live = await Promise.all(items.map((it) => fleetCall(env, it, "status", { timeout: 15e3 }).catch(() => null)));
  const off = items.filter((it, i) => !(live[i] && live[i].ok)).map((it) => it.business || "A business");
  const dueAt = zoneDayStart(tz, ln.date.slice(0, 8) + "01") + 8 * 36e5;
  if (off.length && now < dueAt + 24 * 36e5) return { ok: true, waiting: off.slice(0, 5) };
  const R = await pfrBuild(env, key, items, live, rec, tz);
  const reportId = await pfrId(env, "report|" + key), actionId = await pfrId(env, "card|" + key);
  const rep = await insertIgnore(env, "team_reports", [{ id: reportId, department: "chief_of_staff", kind: "shift", subkind: "portfolio_report", title: ("Portfolio report · " + R.label).slice(0, 200), body: R.md }], "id");
  if (Array.isArray(rep) && rep.length && typeof archiveExistingRows === "function") await archiveExistingRows(env, "team_reports", rep).catch(() => {});
  const to = rec.recipients.length ? rec.recipients.slice(0, PFR_MAX_TO) : alertEmailTo(env) ? [alertEmailTo(env).toLowerCase()] : [];
  const mail = !!(env.GHL_TOKEN && env.GHL_LOCATION_ID);
  let card = null, told = false;
  if (to.length && mail) {
    const subject = (R.name + ": portfolio report for " + R.label).slice(0, 150);
    const params = { month: key, label: R.label, report_id: reportId, recipients: to, subject, body: R.text.split("\n").slice(2).join("\n") };
    const made = await insertIgnore(env, "team_actions", [{ id: actionId, department: "chief_of_staff", type: "portfolio_report", title: ("Email the " + R.label + " portfolio report to " + (to.length === 1 ? to[0] : to.length + " people")).slice(0, 200), reason: ("To: " + to.join(", ") + ". Every business's numbers for " + R.label + ", the trend and the early warnings (totals only). Nothing is sent until you approve.").slice(0, 500), params, status: "pending" }], "id");
    card = actionId;
    if (Array.isArray(made) && made.length) { await askTy(env, made[0]).catch(() => null); told = true; }
  } else {
    const why = !to.length ? "Add who gets it in the portfolio to email it." : "This Command has no email connected yet, so it can't be emailed from here. Ask Studio Flow to connect it.";
    const r = await notify(env, "📊 <b>Your " + pfoEsc(R.label) + " portfolio report is ready</b>\nIt's in Reports. " + pfoEsc(why)).catch(() => null);
    told = !!(r && r.sent);
  }
  const mark = { report_id: reportId, action_id: card, done: true, at: new Date(now).toISOString(), rows: R.rows, recipients: card ? to : [] };
  const months = { ...rec.months, [key]: mark };
  for (const k of Object.keys(months).sort().slice(0, -13)) delete months[k];
  if (!(await clPut(env, { ...rec, months }, PFR_KEY))) throw new Error("couldn't save that the " + R.label + " portfolio report was made (the report and card are kept; nothing is made twice)");
  return { ok: true, month: key, report_id: reportId, card: !!card, told };
}
// the approved card: the report goes by email to each person on the report's list, once each
async function pfrSend(env, p) {
  p = p && typeof p === "object" ? p : {};
  const rec = await pfrRead(env);
  if (!rec) { const e = new Error("Couldn't read who gets the portfolio report just now, so nothing was sent. Approve it again in a minute."); e.retryable = true; throw e; }
  // only people on the report's list as it is now (the owner's alert email when the list is empty): anyone else on the
  // card, or someone taken off the list since, is left out and named in the result
  const fb = alertEmailTo(env);
  const allowed = new Set((rec.recipients.length ? rec.recipients : fb ? [fb] : []).map((x) => String(x).toLowerCase()));
  const asked = pfrRecipients(p.recipients).list, to = asked.filter((x) => allowed.has(x)), left_out = asked.filter((x) => !allowed.has(x));
  if (!to.length) throw new Error("Not sent: " + (asked.length ? asked.join(", ") + (asked.length === 1 ? " isn't" : " aren't") + " on the portfolio report's list." : "there's no one on this card to send it to."));
  if (!String(p.body || "").trim()) throw new Error("This report is empty, so nothing was sent.");
  if (!(env.GHL_TOKEN && env.GHL_LOCATION_ID)) throw new Error("This Command has no email connected, so the report couldn't be sent. It's still in Reports.");
  const sent = [], already = [], failed = [];
  for (const email of to.slice(0, PFR_MAX_TO)) {
    const ck = "portfolio_report_sent:" + String(p.month || "") + ":" + email;
    let claimed;
    try { claimed = await insertIgnore(env, "team_settings", [{ key: ck, value: { at: new Date().toISOString() } }], "key"); } catch { failed.push(email); continue; }
    if (!Array.isArray(claimed) || !claimed.length) { already.push(email); continue; }
    try {
      const id = await upsertContact(env, { email, firstName: "", tags: ["portfolio-report"], source: "Command portfolio report" });
      if (!id) throw new Error("no contact");
      await sendEmail(env, id, String(p.subject || "Portfolio report").slice(0, 150), brandedEmail({ body: String(p.body).slice(0, 12000), kind: "message", closing: "" }));
      sent.push(email);
    } catch (e) {
      failed.push(email);
      await remove(env, "team_settings", "key=eq." + encodeURIComponent(ck)).catch(() => {});
    }
  }
  // someone couldn't be reached: the card waits again and approving it again sends only to them (the others are claimed)
  if (failed.length) { const e = new Error((sent.length || already.length ? "Sent to " + [...sent, ...already].join(", ") + ", but " : "") + "the report couldn't be emailed to " + failed.join(", ") + " just now. Approve it again in a minute to send it to " + (failed.length === 1 ? "them" : "those") + " only."); e.retryable = true; throw e; }
  return { ok: true, sent, already_sent: already, failed, left_out };
}
// GET /portfolio/report: who gets the report and the months made; POST /portfolio/report/recipients: the owner's list
async function pfrRoute(p, m, body, env) {
  if (p === "/portfolio/report" && m === "GET") {
    const rec = await pfrRead(env);
    if (!rec) return { ok: false, status: 503, error: "Couldn't read the portfolio report just now. Try again in a minute." };
    const months = Object.entries(rec.months).filter(([, v]) => v && !v.empty).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12).map(([k, v]) => ({ month: k, label: pfrMonthLabel(k), report_id: v.report_id || null, action_id: v.action_id || null, at: v.at || null, recipients: Array.isArray(v.recipients) ? v.recipients : [] }));
    // v401 (SHOULD 70d2) where each month's email card stands, so the portfolio home can say it (and approve a waiting
    // one there, since a portfolio Command has no Approvals screen); a card that can't be read is said so, never guessed
    const ids = months.map((x) => x.action_id).filter((x) => /^[0-9a-f-]{36}$/.test(String(x)));
    let cards_unread = false, rows = [];
    if (ids.length) { try { rows = await select(env, "team_actions", "id=in.(" + ids.join(",") + ")&select=id,status,result"); if (!Array.isArray(rows)) throw new Error("bad read"); } catch { cards_unread = true; rows = []; } }
    const ST = { pending: "waiting", running: "sending", done: "emailed", failed: "failed", rejected: "skipped" };
    for (const x of months) {
      if (!x.action_id) { x.status = "not_emailed"; continue; }
      const c = rows.find((r) => r && r.id === x.action_id), res = (c && c.result && typeof c.result === "object") ? c.result : {};
      x.status = c ? (ST[c.status] || null) : null;
      x.note = c ? String(c.status === "pending" ? res.held || "" : c.status === "failed" ? res.error || "" : "").slice(0, 300) || null : null;
      if (c && c.status === "done") { x.sent = Array.isArray(res.sent) ? res.sent.length + (Array.isArray(res.already_sent) ? res.already_sent.length : 0) : x.recipients.length; }
    }
    return { ok: true, recipients: rec.recipients, fallback: rec.recipients.length ? null : alertEmailTo(env), months, ...(cards_unread ? { cards_unread: true } : {}) };
  }
  if (p === "/portfolio/report/recipients" && m === "POST") {
    body = body && typeof body === "object" ? body : {};
    const { list, bad } = pfrRecipients(body.emails);
    if (bad.length) return { ok: false, error: "That isn't an email address: " + bad.slice(0, 3).join(", ") + "." };
    if (list.length > PFR_MAX_TO) return { ok: false, error: "The report can go to " + PFR_MAX_TO + " people at most." };
    const rec = await pfrRead(env);
    if (!rec) return { ok: false, status: 503, error: "Couldn't read the report's list just now, so nothing was changed. Try again in a minute." };
    if (!(await clPut(env, { ...rec, recipients: list }, PFR_KEY))) return { ok: false, status: 503, error: "Couldn't save that just now. Try again." };
    await audit(env, { actor: "owner", action: "portfolio_report_recipients", target_type: "settings", target_id: PFR_KEY, summary: "Portfolio report goes to " + (list.length ? list.length + " " + (list.length === 1 ? "person" : "people") : "the owner only") }).catch(() => {});
    return { ok: true, recipients: list };
  }
  return null;
}
