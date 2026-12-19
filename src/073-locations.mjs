// v240 (backlog 42) All locations: one owner, several businesses or sites, each with its own Command (its own data,
// numbers and inbox, kept apart). On any one of them (the "home" Command) the owner connects the others with their
// connect codes, and Money › All locations rolls them up: value and return this month, bookings, hours saved,
// approvals waiting, health and channel ticks per site, totals, a ranking, and plain "needs attention" notes.
// It reads only each site's status (the same yes/no and totals Studio's console sees): never customers or messages.
// Client copies only (Studio's own Command uses Clients › Client Commands for this).
async function locList(env) { const x = await secGet(env, "locations").catch(() => null); return Array.isArray(x?.items) ? x.items : []; }
// v246 (SHOULD 47) Location codes: a read-only key per site, so the owner never holds Studio's admin key (FLEET_TOKEN).
// The key is HMAC-SHA256(FLEET_TOKEN, "sf-location-read-v1") in hex: nothing new to store, it can't be turned back into
// the FLEET_TOKEN, and the site's fleet link accepts it for GET /api/v1/fleet/status only (every other fleet action: 404).
// The owner copies "This location's code" (SFL1...) from each site's Money › All locations card; the kit prints it too.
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
  if (/^SFC1\./.test(c)) throw new Error("That's Studio Flow's private connect code, not a location code. Open the other location's Command › Money › All locations and copy \"This location's code\" (it starts SFL1).");
  let o;
  try { o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(c.replace(/^SFL1\./, "").replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)))); } catch { throw new Error("That location code isn't right. Copy it again from the other location's All locations card."); }
  const host = String(o.h || "").replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(host) || !/^[a-f0-9]{64}$/.test(o.k || "")) throw new Error("That location code isn't right.");
  return { host, token: o.k, business: String(o.b || "").slice(0, 80) };
}
function locRow(it, st, self = false) {
  const ok = !!(st && st.ok), v = (ok && st.value) || {}, h = (ok && st.health) || {}, ch = (ok && st.setup && st.setup.channels) || null;
  const stale = ok && h.last_run_at && Date.now() - Date.parse(h.last_run_at) > 3 * 36e5;
  return {
    id: it.id, self, business: (ok && st.business) || it.business || "This business", host: it.host || null, online: ok,
    month: v.month || null, value: Math.round(+v.total || 0), roi: v.roi || null, bookings: +v.bookings || 0, hours: +v.hours || 0, after_hours: +v.after_hours || 0,
    last_month: v.last_month ? { label: v.last_month.label, value: Math.round(+v.last_month.total || 0) } : null,
    approvals_waiting: ok ? +st.approvals_waiting || 0 : null, channels: ch,
    healthy: ok && !(h.failing || []).length && !stale && !h.ai_stopped, ai_stopped: !!h.ai_stopped, failing: (h.failing || []).length, stale: !!stale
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
