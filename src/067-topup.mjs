// v198 "You've reached your AI limit, buy more". A client whose monthly AI allowance (US$100 base) runs out can buy
// an extra pack (US$50 of AI each by default) through Studio's Stripe Payment Link. Studio checks the payment with
// Stripe itself (never trusts the redirect), then tells the client's Command to add the allowance; the client's AI
// starts again straight away. Each Stripe checkout is credited once. Studio also re-checks recent payments hourly, so
// a payment is never lost if the redirect didn't happen.
//
// STUDIO side: secret "topup_cfg" { url (the Stripe Payment Link), link_id (plink_...), usd_per_pack }, credited
// sessions in "topup_credited". CLIENT side: "topup_cfg" { url, usd_per_pack, ref } pushed by Studio, and
// "ai_topups" { month, usd, sessions[] }.
var TOPUP_DEFAULT_USD = 50;
function topupMonth() { return aiMonth(); }
// v388 (red team R40) each credited Stripe checkout is its own row (team_settings key ai_topup:<session>, value
// { month, usd, session, at }), saved with an insert that does nothing when the row is already there, and the month's
// extra AI is the sum of those rows. Two packs paid at the same moment used to read the one "ai_topups" record, each add
// its own pack and write the whole record back, so one pack was lost while both answers said it was added. The old
// record is still read (and its sessions still count once) for packs credited before this version.
var TOPUP_ROW = "ai_topup:";
async function topupRows(env) {
  const rows = await select(env, "team_settings", "select=key,value&key=like." + encodeURIComponent(TOPUP_ROW) + "*&limit=2000");
  return (rows || []).filter((r) => r && String(r.key || "").startsWith(TOPUP_ROW) && r.value && typeof r.value === "object");
}
async function topupThisMonth(env) {
  const m = topupMonth();
  const [t, rows] = await Promise.all([secGet(env, "ai_topups").catch(() => null), topupRows(env)]);
  const old = (t && t.month === m) ? t : null;
  const oldSessions = new Set((t && t.sessions) || []);
  let usd = old ? +old.usd || 0 : 0;
  for (const r of rows) { const v = r.value; if (v.month === m && !oldSessions.has(v.session)) usd += +v.usd || 0; }
  return usd;
}
// Client: credit a pack (called by Studio over the fleet link). Idempotent per Stripe session, and safe when several
// packs (or the same pack twice) arrive at once.
async function topupCredit(env, { usd, session }) {
  usd = Math.round(+usd || 0);
  if (!(usd > 0 && usd <= 2000) || !/^cs_[A-Za-z0-9_]{8,120}$/.test(String(session || ""))) return { ok: false, error: "Bad top-up." };
  const t = (await secGet(env, "ai_topups").catch(() => null)) || {};
  const m = topupMonth();
  if ((t.sessions || []).includes(session)) return { ok: true, already: true, usd: await topupThisMonth(env).catch(() => 0) };
  let saved;
  try { saved = await insertIgnore(env, "team_settings", [{ key: TOPUP_ROW + session, value: { month: m, usd, session, at: new Date().toISOString() } }], "key"); }
  catch (e) { return { ok: false, error: "Couldn't save the extra AI just now: " + String(e.message || e).slice(0, 80) }; }
  if (!Array.isArray(saved) || !saved.length) return { ok: true, already: true, usd: await topupThisMonth(env).catch(() => 0) };
  globalThis.__sfHardStop = null;
  // the saved limit is worked out again until it counts every pack saved so far, so a check that read the packs
  // before another pack landed can't be the last word on this month's limit
  let st = null;
  for (let i = 0; i < 3; i++) {
    st = await fairUseCheck(env).catch(() => null);
    const total = await topupThisMonth(env).catch(() => null);
    if (!st || total == null || (+st.topup_usd || 0) >= total) break;
  }
  const total = await topupThisMonth(env).catch(() => usd);
  await notify(env, "✅ <b>Extra AI added</b>\nUS$" + usd + " of AI was added for " + m + ". Your AI team is working again.", { urgent: true }).catch(() => {});
  return { ok: true, usd: total, hard: !!(st && st.hard) };
}
async function topupClientRoute(p, m, body, env) {
  if (p !== "/ai-allowance") return null;
  const i = typeof instGet === "function" ? await instGet(env).catch(() => null) : null;
  if (!i || !i.custom) return json({ ok: false, error: "Only a client's Command has an AI allowance." }, 404);
  const fu = (await select(env, "team_settings", "key=eq.fair_use_status&select=value&limit=1").catch(() => []))?.[0]?.value || {};
  const cfg = (await secGet(env, "topup_cfg").catch(() => null)) || {};
  const topup = await topupThisMonth(env);
  const buy = /^https:\/\/buy\.stripe\.com\/\S+$/.test(String(cfg.url || "")) && cfg.ref ? cfg.url + (cfg.url.includes("?") ? "&" : "?") + "client_reference_id=" + encodeURIComponent(cfg.ref) : null;
  return json({ ok: true, month: topupMonth(), spend_aud: fu.month === topupMonth() ? fu.spend_aud || 0 : 0, limit_aud: fu.hard_aud || null, limit_usd: fu.hard_usd || null, stopped: !!(fu.hard && fu.month === topupMonth()), topup_usd: topup, pack_usd: +cfg.usd_per_pack || TOPUP_DEFAULT_USD, buy_url: buy });
}
var TOPUP_DONE = "topup_done:";
async function topupDoneIds(env) {
  const done = (await secGet(env, "topup_credited").catch(() => null)) || { ids: [] };
  const rows = await select(env, "team_settings", "select=key&key=like." + encodeURIComponent(TOPUP_DONE) + "*&limit=2000").catch(() => []);
  return new Set([...(done.ids || []), ...(rows || []).map((r) => String((r && r.key) || "")).filter((k) => k.startsWith(TOPUP_DONE)).map((k) => k.slice(TOPUP_DONE.length))]);
}
// Studio: verify one Stripe checkout session and credit the client it belongs to.
async function topupVerify(env, sessionId) {
  if (!/^cs_(live|test)_[A-Za-z0-9]{8,120}$/.test(String(sessionId || ""))) return { ok: false, error: "That isn't a Stripe checkout." };
  if (!env.STRIPE_SECRET_KEY) return { ok: false, error: "Stripe isn't connected in Studio's Command." };
  const cfg = (await secGet(env, "topup_cfg").catch(() => null)) || {};
  const done = (await secGet(env, "topup_credited").catch(() => null)) || { ids: [] };
  if ((done.ids || []).includes(sessionId)) return { ok: true, already: true, ref: (done.refs || {})[sessionId] || null };
  const mine = await secGet(env, TOPUP_DONE + sessionId).catch(() => null);
  if (mine) return { ok: true, already: true, ref: mine.ref || null };
  const s = await req2(env, "GET", "/checkout/sessions/" + encodeURIComponent(sessionId));
  if (!s || s.payment_status !== "paid") return { ok: false, error: "Stripe says that payment isn't complete yet." };
  // v212 only a payment through Studio's own extra-AI link counts, and it must be in Australian dollars for the full price
  if (!cfg.link_id || s.payment_link !== cfg.link_id) return { ok: false, error: "That payment wasn't for extra AI." };
  if (String(s.currency || "").toLowerCase() !== "aud" || !(Number(s.amount_total) > 0)) return { ok: false, error: "That payment wasn't for extra AI." };
  const ref = String(s.client_reference_id || "");
  const item = (await fleetList(env)).find((x) => x.id === ref);
  if (!item) { await notify(env, "⚠️ <b>Extra AI was paid but I couldn't tell which client</b>\nStripe checkout " + sessionId + ". Find it in Stripe and add it on their card.", { urgent: true }).catch(() => {}); return { ok: false, error: "We couldn't match that payment to a Command. Studio Flow has been told and will add it." }; }
  let qty = 1, liOk = false; try { const li = await req2(env, "GET", "/checkout/sessions/" + encodeURIComponent(sessionId) + "/line_items"); const l0 = li && li.data && li.data[0]; qty = Math.max(1, Math.min(20, +((l0 && l0.quantity) || 1))); const unit = l0 && l0.price && Number(l0.price.unit_amount); liOk = !!(l0 && unit > 0 && Number(s.amount_total) >= unit * qty && (!cfg.unit_cents || unit >= cfg.unit_cents)); if (l0 && unit > 0 && !cfg.unit_cents) { cfg.unit_cents = unit; await secPut(env, "topup_cfg", cfg).catch(() => {}); } } catch (e) { liOk = false; }
  if (!liOk) { await notify(env, "⚠️ <b>A payment for extra AI didn't add up</b>\nStripe checkout " + sessionId + ": the amount paid doesn't match the pack price, so I didn't add any AI. Check it in Stripe.", { urgent: true }).catch(() => {}); return { ok: false, error: "That payment didn't match the extra AI price. Studio Flow has been told." }; }
  const usd = (+cfg.usd_per_pack || TOPUP_DEFAULT_USD) * qty;
  const r = await fleetCall(env, item, "topup", { method: "POST", body: JSON.stringify({ usd, session: sessionId }) }).catch((e) => ({ ok: false, error: String(e.message).slice(0, 120) }));
  if (!r.ok) { await notify(env, "⚠️ <b>" + String(item.business || "").replace(/[<>&]/g, "") + " paid for extra AI but I couldn't add it</b>\n" + String(r.error || "").replace(/[<>&]/g, "").slice(0, 160) + "\nI'll try again next hour.", { urgent: true }).catch(() => {}); return { ok: false, error: "Paid. Adding it to your Command shortly." }; }
  // v388 (R40) Studio marks each credited checkout in its own row, so two credited at once both stay marked
  await secPut(env, TOPUP_DONE + sessionId, { ref, usd, at: new Date().toISOString() });
  if (r.already) return { ok: true, already: true, item, usd, ref };
  await notify(env, "\u{1F4B3} <b>" + String(item.business || "").replace(/[<>&]/g, "") + " bought extra AI</b>\nUS$" + usd + " of AI added for this month.", { urgent: false }).catch(() => {});
  return { ok: true, item, usd };
}
// Studio public: Stripe sends the buyer here after paying ({CHECKOUT_SESSION_ID} in the Payment Link's redirect).
async function topupPublic(request, env, url) {
  const sid = url.searchParams.get("session_id") || "";
  const out = await topupVerify(env, sid).catch((e) => ({ ok: false, error: String(e.message).slice(0, 160) }));
  let host = out.item ? out.item.host : "";
  if (!host && out.ref) host = ((await fleetList(env)).find((x) => x.id === out.ref) || {}).host || "";
  if (host) return Response.redirect(host.replace(/\/+$/, "") + "/command-next?topup=" + (out.ok ? "ok" : "pending"), 302);
  const msg = out.ok ? "Thanks! Your extra AI has been added." : String(out.error || "Something went wrong.");
  return new Response("<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>Extra AI</title><body style='font-family:system-ui;padding:40px;max-width:520px;margin:auto'><h2>" + msg.replace(/[<>&]/g, "") + "</h2><p>You can close this page.</p>", { status: out.ok ? 200 : 202, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
// Studio hourly: credit any paid top-up the redirect missed (last 3 days), and keep every client's buy link current.
async function topupTick(env) {
  const cfg = (await secGet(env, "topup_cfg").catch(() => null)) || {};
  if (!cfg.url || !env.STRIPE_SECRET_KEY) return CRON_NOT_DUE;
  const out = { credited: 0, pushed: 0 };
  if (cfg.link_id) {
    const since = Math.floor(Date.now() / 1e3) - 3 * 86400;
    const list = await req2(env, "GET", "/checkout/sessions?limit=50&payment_link=" + encodeURIComponent(cfg.link_id) + "&created[gte]=" + since).catch(() => null);
    const done = await topupDoneIds(env);
    for (const s of (list && list.data) || []) if (s.payment_status === "paid" && !done.has(s.id)) { const r = await topupVerify(env, s.id).catch(() => null); if (r && r.ok && !r.already) out.credited++; }
  }
  const day = new Date().toISOString().slice(0, 10);
  if (cfg.pushed_day !== day) {
    for (const it of await fleetList(env)) { const r = await fleetCall(env, it, "topup-config", { method: "POST", body: JSON.stringify({ url: cfg.url, usd_per_pack: +cfg.usd_per_pack || TOPUP_DEFAULT_USD, ref: it.id }) }).catch(() => null); if (r && r.ok) out.pushed++; }
    await secPut(env, "topup_cfg", { ...cfg, pushed_day: day });
  }
  return out.credited || out.pushed ? out : CRON_NOT_DUE;
}
// Studio owner: set the Payment Link (and pack size), and push it to every client straight away.
async function topupStudioRoute(p, m, body, env) {
  if (p !== "/topup-config") return null;
  const i = typeof instGet === "function" ? await instGet(env).catch(() => null) : null;
  if (i && i.custom) return null;
  const cfg = (await secGet(env, "topup_cfg").catch(() => null)) || {};
  if (m === "GET") return json({ ok: true, url: cfg.url || "", link_id: cfg.link_id || "", usd_per_pack: +cfg.usd_per_pack || TOPUP_DEFAULT_USD, stripe: !!env.STRIPE_SECRET_KEY, redirect_url: (env.PUBLIC_ORIGIN || "https://studioflowandsystems.app") + "/api/v1/topup/done?session_id={CHECKOUT_SESSION_ID}" });
  if (m === "POST") {
    const url = String(body.url || "").trim();
    if (url && !/^https:\/\/buy\.stripe\.com\/\S+$/.test(url)) return json({ ok: false, error: "Paste the Stripe Payment Link (it starts https://buy.stripe.com/)." }, 400);
    const link_id = /^plink_[A-Za-z0-9]+$/.test(String(body.link_id || "")) ? String(body.link_id) : cfg.link_id || "";
    const usd = Math.max(5, Math.min(1000, Math.round(+body.usd_per_pack || cfg.usd_per_pack || TOPUP_DEFAULT_USD)));
    if (url && !link_id) return json({ ok: false, error: "Add the Payment Link ID (plink_...) too, so only payments through this link add AI." }, 400);
    const next = { url, link_id, usd_per_pack: usd, pushed_day: null, unit_cents: link_id === cfg.link_id ? cfg.unit_cents || null : null };
    await secPut(env, "topup_cfg", next);
    let pushed = 0;
    for (const it of await fleetList(env)) { const r = await fleetCall(env, it, "topup-config", { method: "POST", body: JSON.stringify({ url, usd_per_pack: usd, ref: it.id }) }).catch(() => null); if (r && r.ok) pushed++; }
    return json({ ok: true, ...next, pushed });
  }
  return null;
}
