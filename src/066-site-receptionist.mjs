// v190 A client's own website receptionist. Every client copy gets one receptionist record for ITSELF (it reuses the
// full widget: chat, leads, daily caps, voice), built from the client's profile: their brief and offers, the services
// and FAQs learned from their website, their booking link, and the orb tinted to their brand colour. It stays in step
// with the profile every time it's fetched, works even though "Sell AI receptionists" (a Studio product) is off, and
// a lead from it goes to the client's own inbox and Telegram.
var SELF_WIDGET_KEY = "site_widget";
async function selfWidgetEnsure(env, { origin = "" } = {}) {
  const i = typeof instGet === "function" ? await instGet(env).catch(() => null) : null;
  if (!i || !i.custom) return null;
  const raw = (await secGet(env, "instance").catch(() => null)) || {};
  const kb0 = (await secGet(env, "instance_kb").catch(() => null)) || {};
  const st = (await secGet(env, SELF_WIDGET_KEY).catch(() => null)) || {};
  const colour = [raw.colours && raw.colours.primary, raw.colours && raw.colours.accent].find((c) => /^#[0-9a-f]{6}$/i.test(c || "")) || null;
  const kb = { ...kb0, clinic_name: i.business_name, brand: { ...(kb0.brand || {}), ...(colour ? { colour } : {}) }, ...(/^https:\/\//.test(String(i.booking_link || "")) ? { booking: { ...(kb0.booking || {}), url: i.booking_link } } : {}) };
  const offers = ((await secGet(env, "client_offers").catch(() => null)) || {}).items || [];
  const extra = (String(raw.brief || "").slice(0, 3000) + (offers.length ? "\n\nOFFERS AND PRICES (from the owner; quote only these):\n" + offers.map((o) => "- " + [o.name, o.price, o.who, o.details, o.link].filter(Boolean).join(" · ")).join("\n") : "")).slice(0, 8000);
  const look = { ...(st.look || {}), ...(colour ? { accent: colour } : {}), logo: raw.logo || (st.look && st.look.logo) || "" };
  const patch = { business_name: i.business_name, website: i.website || null, kb, extra_facts: extra, alert_name: i.owner_name || i.owner_first || null, updated_at: new Date().toISOString(), look };
  let row = null;
  if (st.id) [row] = await select(env, "agent_clients", "id=eq." + encodeURIComponent(st.id) + "&limit=1").catch(() => []);
  if (!row) {
    const key = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
    [row] = await insert(env, "agent_clients", [{ ...patch, status: "live", mode: "self", widget_key: key, checklist: { safety_passed: true, self: true } }]).catch(() => []);
    if (!row) return null;
    await secPut(env, SELF_WIDGET_KEY, { id: row.id, key: row.widget_key, look }).catch(() => {});
  } else {
    await update(env, "agent_clients", "id=eq." + encodeURIComponent(row.id), patch).catch(() => {});
    row = { ...row, ...patch };
  }
  const base = origin || env.PUBLIC_ORIGIN || "";
  return { id: row.id, key: row.widget_key, colour: colour || "#2F6FEB", snippet: '<script src="' + base + "/w/" + row.widget_key + '.js" async></script>', preview: base + "/w/" + row.widget_key + "/test", installed: !!(row.checklist && row.checklist.installed) };
}
async function selfWidgetRoute(p, m, body, env, request) {
  if (p !== "/site-widget") return null;
  let origin = ""; try { origin = new URL(request.url).origin; } catch {}
  const w = await selfWidgetEnsure(env, { origin: env.PUBLIC_ORIGIN || origin });
  if (!w) return json({ ok: false, error: "Only a client's Command has its own website receptionist." }, 404);
  return json({ ok: true, ...w });
}

// v191 lets the outer health check read the app version (APP lives in this inner scope)
globalThis.__sfAppV = () => { try { return APP.v; } catch { return ""; } };
// v196 The client's own offers and prices. The owner keeps them in Settings › Brand & features › Offers; every answer
// (inbox, phone receptionist, website receptionist, AI team) uses them through the business brief.
// v431 (PREMIUM 7a) the usual gap the owner wrote ("6 weeks", "none"), or the suggested one when they left it blank
function dueGapSave(o) {
  if (typeof dueParseGap !== "function" || !o) return {};
  const raw = o.gap_weeks != null ? o.gap_weeks : o.gap;
  const g = dueParseGap(typeof raw === "string" ? raw.slice(0, 40) : raw);
  if (g !== null) return { gap_weeks: g };
  const sug = dueSuggestGap(String(o.name || "").slice(0, 120));
  return sug ? { gap_weeks: sug, gap_auto: true } : {};
}
async function clientOffersRoute(p, m, body, env) {
  if (p !== "/client-offers") return null;
  const i = typeof instGet === "function" ? await instGet(env).catch(() => null) : null;
  if (!i || !i.custom) return json({ ok: false, error: "Offers here are for a client's Command. Studio's offers live in Offers." }, 404);
  const cur = (await secGet(env, "client_offers").catch(() => null)) || { items: [] };
  // v431 (PREMIUM 7a) each offer shows its usual gap: the owner's own, the suggested one, or none
  if (m === "GET") return json({ ok: true, items: (cur.items || []).map((o) => { const g = typeof dueGapOf === "function" ? dueGapOf(o) : { weeks: null, from: null }; return { ...o, gap_weeks: g.weeks === null ? null : g.weeks, gap_from: g.from }; }), updated: cur.updated || null });
  if (m === "POST") {
    const t = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 60).map((o) => ({ name: t(o && o.name, 120), price: t(o && o.price, 80), who: t(o && o.who, 160), details: t(o && o.details, 600), link: /^https:\/\/\S+$/.test(t(o && o.link, 300)) ? t(o.link, 300) : "", ...dueGapSave(o) })).filter((o) => o.name);
    await secPut(env, "client_offers", { items, updated: new Date().toISOString() });
    if (typeof INST_BRIEF_CACHE !== "undefined") INST_BRIEF_CACHE = { at: 0, v: "" };
    globalThis.__sfBriefBust = Date.now();
    await selfWidgetEnsure(env).catch(() => null); // keep the website receptionist in step
    return json({ ok: true, items });
  }
  return null;
}
