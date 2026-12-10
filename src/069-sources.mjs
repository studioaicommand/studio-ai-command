// v220 Where clients come from, and a pipeline for each offer (SHOULD 10 and 11).
// Reads the business's own GoHighLevel pipelines (read only): every opportunity in the chosen window is put under
// the channel it came from (Google Ads by gclid or utm, Meta ads by fbclid or utm, other utm sources, then GoHighLevel's
// own source: website chat, forms, phone, Google Business Profile, referrals, Instagram and Facebook messages).
// For each channel: new leads, won, won value and conversion. If the owner adds what they spend a month on a channel,
// it shows cost per lead and cost per won client (enrolment). For each pipeline (one per offer): leads in each stage,
// open value, won and lost. Cached for 30 minutes so GoHighLevel isn't asked on every page view.
var SRC_CACHE_MS = 30 * 6e4;
function srcChannel(o, c) {
  const a = (c && (c.attributionSource || (Array.isArray(c.attributions) && c.attributions[0]))) || (Array.isArray(o.attributions) && o.attributions[0]) || {};
  const utm = String(a.utmSource || a.utm_source || "").toLowerCase(), med = String(a.utmMedium || a.medium || "").toLowerCase();
  const raw = String(o.source || (c && c.source) || a.sessionSource || "").toLowerCase();
  if (a.gclid || a.gbraid || a.wbraid || (/google/.test(utm) && /cpc|ppc|paid|ads/.test(med))) return "Google Ads";
  if (a.fbclid || /facebook|instagram|meta|^fb$|^ig$/.test(utm)) return "Meta ads (Facebook, Instagram)";
  if (utm) return utm.replace(/(^|[\s_-])\w/g, (m) => m.toUpperCase()).replace(/[_-]/g, " ").slice(0, 40);
  if (/chat widget|website chat|live chat|webchat|receptionist/.test(raw)) return "Website chat";
  if (/google business|gmb|gbp|google my business/.test(raw)) return "Google Business Profile";
  if (/referr/.test(raw)) return "Referrals";
  if (/call|phone|voice/.test(raw)) return "Phone calls";
  if (/instagram|\big\b/.test(raw)) return "Instagram messages";
  if (/facebook|messenger|\bfb\b/.test(raw)) return "Facebook messages";
  if (/form|survey|funnel|website|landing/.test(raw)) return "Website forms";
  if (/organic|google/.test(raw)) return "Google search";
  return raw ? raw.replace(/(^|\s)\w/g, (m) => m.toUpperCase()).slice(0, 40) : "Not recorded";
}
async function srcReport(env, { days = 30, force = false } = {}) {
  if (!enabled(env)) return { ok: false, error: "Connect GoHighLevel first (Settings › Get set up)." };
  days = [30, 90, 365].includes(+days) ? +days : 30;
  const key = "sources_cache";
  const cache = await secGet(env, key).catch(() => null);
  const spend = (await secGet(env, "ad_spend").catch(() => null)) || {};
  if (!force && cache && cache.days === days && Date.now() - Date.parse(cache.at) < SRC_CACHE_MS) return { ...cache.report, spend, cached: true };
  const since = Date.now() - days * 864e5;
  const pl = await listPipelines(env);
  const pipelines = [], chan = {};
  const contactCache = {};
  let fetched = 0;
  for (const p of (pl.pipelines || []).slice(0, 10)) {
    const r = await searchOpportunities(env, { pipeline_id: p.id, limit: 100 }).catch(() => null);
    const ops = ((r && r.opportunities) || []).filter((o) => Date.parse(o.createdAt || o.dateAdded || 0) >= since || Date.parse(o.lastStatusChangeAt || 0) >= since);
    const stages = (p.stages || []).map((s) => ({ id: s.id, name: s.name, n: 0, value: 0 }));
    const out = { id: p.id, name: p.name, leads: 0, open: 0, open_value: 0, won: 0, won_value: 0, lost: 0, stages };
    for (const o of ops) {
      const v = Number(o.monetaryValue) || 0, st = String(o.status || "open").toLowerCase();
      const isNew = Date.parse(o.createdAt || o.dateAdded || 0) >= since;
      if (isNew) out.leads++;
      if (st === "won") { out.won++; out.won_value += v; } else if (st === "lost" || st === "abandoned") out.lost++;
      else { out.open++; out.open_value += v; const sg = stages.find((s) => s.id === o.pipelineStageId); if (sg) { sg.n++; sg.value += v; } }
      let c = o.contact || null;
      if (!o.source && o.contactId && !contactCache[o.contactId] && fetched < 40) { fetched++; contactCache[o.contactId] = await getContact(env, o.contactId).then((x) => x.contact || x).catch(() => ({})); }
      if (contactCache[o.contactId]) c = { ...(c || {}), ...contactCache[o.contactId] };
      const ch = srcChannel(o, c);
      const k = chan[ch] || (chan[ch] = { channel: ch, leads: 0, won: 0, won_value: 0 });
      if (isNew) k.leads++;
      if (st === "won") { k.won++; k.won_value += v; }
    }
    pipelines.push(out);
  }
  const channels = Object.values(chan).sort((a, b) => b.won - a.won || b.leads - a.leads).map((x) => ({ ...x, conversion: x.leads ? Math.round(x.won / x.leads * 100) : null }));
  const report = { ok: true, days, at: new Date().toISOString(), pipelines, channels, totals: { leads: channels.reduce((s, x) => s + x.leads, 0), won: channels.reduce((s, x) => s + x.won, 0), won_value: channels.reduce((s, x) => s + x.won_value, 0) } };
  await secPut(env, key, { days, at: report.at, report }).catch(() => {});
  return { ...report, spend };
}
function srcWithSpend(r) {
  const months = (r.days || 30) / 30;
  return { ...r, channels: (r.channels || []).map((c) => { const m = Number((r.spend || {})[c.channel]) || 0; const sp = m * months; return { ...c, spend: m ? Math.round(sp) : null, cost_per_lead: m && c.leads ? Math.round(sp / c.leads) : null, cost_per_won: m && c.won ? Math.round(sp / c.won) : null }; }) };
}
async function srcRoute(p, m, body, env) {
  if (p === "/sources" && m === "GET") { try { return json(srcWithSpend(await srcReport(env, { days: body.days, force: body.force === "1" }))); } catch (e) { return json({ ok: false, error: "Couldn't read your GoHighLevel pipelines: " + String(e.message).slice(0, 160) }, 502); } }
  if (p === "/sources/spend" && m === "POST") {
    const ch = String(body.channel || "").slice(0, 60), v = Number(body.monthly_aud);
    if (!ch || !(v >= 0 && v <= 1e6)) return json({ ok: false, error: "Enter what you spend a month on that channel, in dollars (0 to clear)." }, 400);
    const s = (await secGet(env, "ad_spend").catch(() => null)) || {};
    if (v) s[ch] = Math.round(v * 100) / 100; else delete s[ch];
    await secPut(env, "ad_spend", s);
    return json({ ok: true, spend: s });
  }
  return null;
}
