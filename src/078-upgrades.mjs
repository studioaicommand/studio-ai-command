// v374 (SHOULD 57a) Upgrades on a client's Command: what its plan can add, and the owner's "Ask Studio Flow to switch
// this on". Core sees the Growth plan plus each feature it hasn't got as a single add-on; Growth sees Multi-location
// plus what's left; Multi-location has everything and sees extra AI packs and website care. An ask is only a message:
// it is saved on the client's Command (owner only, checked save, one waiting ask per upgrade), travels in the fleet
// status Studio reads every hour, and Studio tells Ty once per ask on Telegram and lists it in Client Commands. Nothing
// switches on or is charged by itself: Studio sets the plan with the plan picker, and that clears the asks it answers.
var UPG_KEY = "upgrade_asks";
var UPG_WHY = {
  team_leader: "Every day a Team Leader checks your AI team's work and sorts out anything slipping.",
  phone: "An AI receptionist answers your phone, books people in and sends you a summary of each call.",
  missed_calls: "When a call is missed, the caller gets a text back, so they don't ring someone else.",
  winback: "Customers who haven't been back in a while get a personal note from you asking them back.",
  sources: "See which channels bring in your clients and which ones turn into paid work.",
  biz_updates: "Text Command a change (closed Monday, a new price) and every AI on your team hears it.",
  locations: "See all your locations side by side, ranked by the value and return each one brings."
};
var UPG_EXTRA = {
  ai_pack: { label: "Extra AI pack", why: "More AI for a busy month, on top of your monthly allowance." },
  website_care: { label: "Website care", why: "Studio Flow looks after your website for you: updates, speed and fixes.", price: "From A$149 a month" }
};
// v375 (SHOULD 57b) the prices Ty set on 16 Dec: each single add-on is A$197 a month, website care from A$149 a month.
// Plans and extra AI packs show no price here: Studio Flow talks those through with the owner.
var UPG_ADDON_PRICE = "A$197 a month";
// The label for an upgrade id, from this code only (Studio never shows a label a client's copy sent it).
function upgLabel(id) {
  id = String(id || "");
  if (id === "plan:growth") return "Growth plan";
  if (id === "plan:multi") return "Multi-location plan";
  if (id.startsWith("addon:") && PLAN_FEATURE_LABEL[id.slice(6)]) return PLAN_FEATURE_LABEL[id.slice(6)] + " (add-on)";
  if (id.startsWith("extra:") && UPG_EXTRA[id.slice(6)]) return UPG_EXTRA[id.slice(6)].label;
  return null;
}
function upgOffer(plan, addons) {
  const has = (f) => PLAN_RANK[plan] >= PLAN_RANK[PLAN_FEATURES[f]] || addons.includes(f);
  const feats = (tier) => Object.keys(PLAN_FEATURES).filter((f) => PLAN_FEATURES[f] === tier);
  const items = [];
  if (PLAN_RANK[plan] < PLAN_RANK.growth) items.push({ id: "plan:growth", kind: "plan", label: upgLabel("plan:growth"), why: "Everything your team needs to win and keep customers: " + feats("growth").map((f) => PLAN_FEATURE_LABEL[f]).join(", ") + ".", includes: feats("growth") });
  if (PLAN_RANK[plan] < PLAN_RANK.multi) items.push({ id: "plan:multi", kind: "plan", label: upgLabel("plan:multi"), why: "Everything in Growth, plus " + feats("multi").map((f) => PLAN_FEATURE_LABEL[f]).join(", ") + " for a business with more than one site.", includes: [...feats("growth"), ...feats("multi")] });
  for (const f of Object.keys(PLAN_FEATURES)) if (!has(f)) items.push({ id: "addon:" + f, kind: "addon", feature: f, label: upgLabel("addon:" + f), why: UPG_WHY[f] || "", part_of: PLAN_LABEL[PLAN_FEATURES[f]], price: UPG_ADDON_PRICE });
  const everything = Object.keys(PLAN_FEATURES).every(has);
  if (everything) for (const k of Object.keys(UPG_EXTRA)) items.push({ id: "extra:" + k, kind: "extra", label: UPG_EXTRA[k].label, why: UPG_EXTRA[k].why, price: UPG_EXTRA[k].price || null });
  return { everything, items };
}
function upgCleanAsks(list) {
  return (Array.isArray(list) ? list : []).filter((a) => a && upgLabel(a.item) && /^[a-f0-9-]{8,40}$/.test(String(a.id || "")) && !isNaN(Date.parse(a.at))).slice(-20).map((a) => ({ id: String(a.id), item: String(a.item), label: upgLabel(a.item), at: new Date(Date.parse(a.at)).toISOString() }));
}
async function upgAsks(env) {
  const r = await secGetStrict(env, UPG_KEY);
  return { ok: r.ok, asks: upgCleanAsks(r.value && r.value.asks) };
}
// The asks still waiting: an ask the plan now answers (Studio switched it on) is no longer waiting.
async function upgWaiting(env) {
  const [{ ok, asks }, { plan, addons }] = await Promise.all([upgAsks(env), planRec(env)]);
  const open = new Set(upgOffer(plan, addons).items.map((x) => x.id));
  return { ok, asks: asks.filter((a) => open.has(a.item)) };
}
// Called after Studio sets the plan: drop the asks it answered.
async function upgSettle(env) {
  const w = await upgWaiting(env).catch(() => null);
  if (!w || !w.ok) return;
  const r = await secGetStrict(env, UPG_KEY);
  if (r.ok && upgCleanAsks(r.value && r.value.asks).length !== w.asks.length) await clPut(env, { asks: w.asks }, UPG_KEY);
}
async function upgradesRoute(p, m, body, env, request) {
  const J = (o, s = 200) => json(o, s);
  if (!(await instGet(env).catch(() => ({}))).custom) return J({ ok: false, error: "Upgrades are for a client's Command. This one already has everything." }, 404);
  const mh = request && request.headers.get("x-sf-member") || "";
  if (mh && mh.split("|")[1] !== "owner") return J({ ok: false, error: "Only the owner can see and ask for upgrades." }, 403);
  const { plan, addons } = await planRec(env);
  const offer = upgOffer(plan, addons);
  if (p === "/upgrades" && m === "GET") {
    const w = await upgWaiting(env);
    const asked = new Map(w.asks.map((a) => [a.item, a.at]));
    // v376 (SHOULD 57c) the client's own numbers on the cards they bear on
    const nums = await upgNumbers(env, plan, addons).catch(() => ({}));
    const has = (f) => PLAN_RANK[plan] >= PLAN_RANK[PLAN_FEATURES[f]] || addons.includes(f);
    return J({ ok: true, plan, plan_label: PLAN_LABEL[plan], addons, everything: offer.everything, asks_readable: w.ok, items: offer.items.map((x) => ({ ...x, asked_at: asked.get(x.id) || null, numbers: upgNumbersFor(x, nums, has) })), note: "Nothing switches on or is charged by itself. Studio Flow sets it up with you." });
  }
  if (p === "/upgrades/ask" && m === "POST") {
    const id = String(body && body.id || "");
    const item = offer.items.find((x) => x.id === id);
    if (!item) return J({ ok: false, error: upgLabel(id) ? "Your Command already has that." : "Pick an upgrade from the list." }, 400);
    const w = await upgWaiting(env);
    if (!w.ok) return J({ ok: false, error: "Couldn't check your earlier asks just now (the database didn't answer). Nothing was sent. Try again in a minute." }, 503);
    const had = w.asks.find((a) => a.item === id);
    if (had) return J({ ok: true, already: true, asked_at: had.at, message: "Studio Flow already has your ask for " + item.label + "." });
    const ask = { id: crypto.randomUUID(), item: id, at: new Date().toISOString() };
    if (!(await clPut(env, { asks: [...w.asks, ask].slice(-20) }, UPG_KEY))) return J({ ok: false, error: "Couldn't save that just now (the database didn't answer). Nothing was sent. Try again in a minute." }, 503);
    await secLog(env, { actor: "Owner", action: "upgrade_asked", summary: "Asked Studio Flow to switch on " + item.label }).catch(() => {});
    return J({ ok: true, asked_at: ask.at, message: "Sent. Studio Flow will be in touch about " + item.label + ". Nothing switches on or is charged until you've agreed it with them." });
  }
  return null;
}
// Studio side, from the hourly client check: tell Ty once about each new ask. An ask whose message didn't go out
// (Telegram down, quiet hours) is tried again next hour.
async function fleetUpgradeWatch(env, items, statuses) {
  const seen = (await secGet(env, "fleet_upgrade_asks_seen").catch(() => null)) || {};
  const ids = { ...(seen.ids || {}) };
  let changed = false;
  for (let i = 0; i < items.length; i++) {
    const st = statuses[i], it = items[i];
    if (!st || !st.ok) continue;
    const nm = String(it.business || "").replace(/[<>&]/g, "").slice(0, 80);
    for (const a of upgCleanAsks(st.upgrade_asks).slice(-10)) {
      const k = it.id + ":" + a.id;
      if (ids[k]) continue;
      const r = await notify(env, "⬆️ <b>" + nm + " asked to switch on " + a.label + "</b>\nNothing changes until you set it: Clients › Client Commands › " + nm + " › Plan and add-ons.").catch(() => null);
      if (!r || !r.sent) continue;
      ids[k] = new Date().toISOString(); changed = true;
    }
  }
  const cut = Date.now() - 120 * 864e5;
  for (const [k, v] of Object.entries(ids)) if (Date.parse(v) < cut) { delete ids[k]; changed = true; }
  if (changed) await secPut(env, "fleet_upgrade_asks_seen", { ids });
}
// v376 (SHOULD 57c) the client's own numbers on its Upgrades cards, where Command has them:
// - Missed-call follow-up: each call to the business that nobody answered (a voicemail counts, an answered call
//   doesn't), as the inbox webhook or hourly sweep sees it on a client copy whose plan doesn't follow them up yet.
//   One record per call id, so the same call seen twice counts once; a failed read writes nothing, so a count is
//   never wiped. Shown as "Since <date>" until 30 days have been counted, then "Last 30 days".
// - Win back past customers: once a week the hourly run reads the client's own GoHighLevel calendars (the same
//   read win-back uses) and counts customers whose last visit was 3 to 12 months ago with nothing booked. A failed
//   read keeps the last count and waits 6 hours before trying again.
// Nothing is counted on Studio's own Command, or for a feature the client already has. Numbers only show above zero.
var UPG_MC_KEY = "upgrade_missed_calls";
var UPG_LAPSED_KEY = "upgrade_lapsed";
var UPG_MC_DAYS = 30;
var MISSED_LOG_KEY = "missed_calls_log";
// v395 (SHOULD 70b1) key: the same count kept under MISSED_LOG_KEY on every plan, for the portfolio comparison
async function upgNoteMissedCall(env, inbound, key = UPG_MC_KEY) {
  const id = String((inbound && inbound.id) || "");
  if (!id || id.length > 120) return false;
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom) return false;
  if (String(inbound.direction || "inbound").toLowerCase() !== "inbound") return false;
  const meta = inbound.meta || {}, call = meta.call || {};
  const vm = String(call.transcription || call.transcript || meta.transcription || "").trim() || (/voicemail/i.test(String(inbound.messageType || "")) ? String(inbound.body || "").trim() : "");
  const status = String(call.status || inbound.status || "").toLowerCase();
  if (/completed|answered/.test(status) && !vm) return false;
  const now = Date.now();
  let t = Date.parse(inbound.dateAdded || "");
  if (isNaN(t) || t > now) t = now;
  if (now - t > UPG_MC_DAYS * 864e5) return false;
  const r = await secGetStrict(env, key);
  if (!r.ok) return false;
  const v = r.value && typeof r.value === "object" ? r.value : {};
  const calls = v.calls && typeof v.calls === "object" ? { ...v.calls } : {};
  if (calls[id]) return false;
  calls[id] = new Date(t).toISOString();
  const cut = now - (UPG_MC_DAYS + 1) * 864e5;
  const kept = Object.entries(calls).filter(([, at]) => Date.parse(at) >= cut).sort((a, b) => Date.parse(a[1]) - Date.parse(b[1])).slice(-400);
  const s = Date.parse(v.since);
  return clPut(env, { since: new Date(isNaN(s) ? t : Math.min(s, t)).toISOString(), calls: Object.fromEntries(kept) }, key);
}
function upgDayStr(ms, tz) {
  try { return new Date(ms).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: tz || "Australia/Brisbane" }); } catch { return new Date(ms).toLocaleDateString("en-AU", { day: "numeric", month: "short" }); }
}
function upgMissedNumber(v, tz, now = Date.now()) {
  if (!v || !v.calls || typeof v.calls !== "object") return null;
  const since = Date.parse(v.since);
  if (isNaN(since)) return null;
  const cut = now - UPG_MC_DAYS * 864e5;
  const n = Object.values(v.calls).filter((at) => { const t = Date.parse(at); return t >= cut && t <= now + 6e4; }).length;
  if (!n) return null;
  const what = n === 1 ? "1 call to your business wasn't answered" : n + " calls to your business weren't answered";
  return { text: (since <= cut ? "Last 30 days: " : "Since " + upgDayStr(Math.max(since, cut), tz) + ": ") + what + ".", count: n };
}
function upgLapsedNumber(v, who) {
  const n = v && Number.isInteger(v.count) ? v.count : 0;
  if (!(n > 0) || isNaN(Date.parse(v.at))) return null;
  const many = String(who || "customers").trim() || "customers", one = many.replace(/s$/, "");
  return { text: "From your calendar: " + (n === 1 ? "1 past " + one + " hasn't" : n + " past " + many + " haven't") + " been back in 3 months or more and " + (n === 1 ? "has" : "have") + " nothing booked.", count: n, at: v.at };
}
// Which of the client's own numbers go on each card: an add-on its own, a plan every one it would switch on.
async function upgNumbers(env, plan, addons) {
  const has = (f) => PLAN_RANK[plan] >= PLAN_RANK[PLAN_FEATURES[f]] || addons.includes(f);
  const out = {};
  if (has("missed_calls") && has("winback")) return out;
  const [inst, tz, mc, lp] = await Promise.all([instGet(env).catch(() => ({})), localTz(env).catch(() => "Australia/Brisbane"), has("missed_calls") ? null : secGet(env, UPG_MC_KEY).catch(() => null), has("winback") ? null : secGet(env, UPG_LAPSED_KEY).catch(() => null)]);
  const tpl = (typeof INDUSTRY_TEMPLATES !== "undefined" && INDUSTRY_TEMPLATES[(inst || {}).template]) || {};
  const m = mc && upgMissedNumber(mc, tz);
  if (m) out.missed_calls = m;
  const l = lp && upgLapsedNumber(lp, tpl.customers);
  if (l) out.winback = l;
  return out;
}
function upgNumbersFor(x, nums, has) {
  if (x.kind === "addon") return nums[x.feature] ? [{ text: nums[x.feature].text }] : [];
  if (x.kind === "plan") return (x.includes || []).filter((f) => !has(f) && nums[f]).map((f) => ({ text: nums[f].text }));
  return [];
}
// The hourly run: the lapsed-customer count, once a week, on a client copy whose plan doesn't win them back yet.
async function upgLapsedTick(env) {
  const inst = await instGet(env).catch(() => null);
  if (!inst || !inst.custom || !enabled(env)) return CRON_NOT_DUE;
  if (await planHas(env, "winback")) return CRON_NOT_DUE;
  const r = await secGetStrict(env, UPG_LAPSED_KEY);
  if (!r.ok) return CRON_NOT_DUE;
  const v = r.value && typeof r.value === "object" ? r.value : {};
  const now = Date.now(), DAY = 864e5;
  if (Date.parse(v.at || 0) > now - 7 * DAY || Date.parse(v.tried || 0) > now - 6 * 36e5) return CRON_NOT_DUE;
  let by;
  try { by = await wbBookings(env, now - 365 * DAY, now + 90 * DAY); }
  catch (e) {
    console.error("Upgrade numbers: couldn't read the calendars:", String((e && e.message) || e).slice(0, 160));
    await clPut(env, { ...v, tried: new Date().toISOString() }, UPG_LAPSED_KEY).catch(() => false);
    return { ok: true, kept: "couldn't read the calendars just now; kept the last count" };
  }
  let count = 0;
  for (const list of Object.values(by)) {
    if (list.some((b) => b.st > now)) continue;
    const lastVisit = Math.max(...list.map((b) => b.st));
    if (now - lastVisit >= WB_DEFAULTS.days * DAY && now - lastVisit <= 365 * DAY) count++;
  }
  if (!(await clPut(env, { count, days: WB_DEFAULTS.days, at: new Date().toISOString() }, UPG_LAPSED_KEY))) return { ok: true, kept: "couldn't save the new count; kept the last one" };
  return { ok: true, lapsed: count };
}
