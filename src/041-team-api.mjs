// src/team/api.js
var { enc: enc3, now: now4, hoursAgo: hoursAgo3 } = db_exports;
var json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });
function teamAuthed(request, env) {
  const h = request.headers.get("Authorization") || "";
  if (!env.TEAM_API_KEY || !h.startsWith("Bearer ") || !safeEqual(h.slice(7), env.TEAM_API_KEY)) return false;
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return false;
  return true;
}
function cors2(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = (env.DASHBOARD_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin"
  };
}
// v249 (NICE 9): a request mistake or a missing setting answers with its own status (400, 404, 409, 502, 503)
// instead of a 500 "server error"; only real faults (500 and 5xx upstream) go into the console's error list.
function reqErr(message, status = 400) { const e = new Error(message); e.httpStatus = status; return e; }
async function teamApi(request, env, url, ctx) {
  const c = cors2(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: c });
  if (!teamAuthed(request, env)) return json({ ok: false, error: "Incorrect operator access key." }, 401, c);
  if (!env.ANTHROPIC_API_KEY && !/\/(departments|health|summary|actions|reports|memory|settings|mission|prospects|analyse|campaign|calls|costs|imports|hunt|snapshot|audit|system|scan|rescan|telegram|charter|records|jobs)/.test(url.pathname)) {
    return json({ ok: false, error: "The executive team needs ANTHROPIC_API_KEY in Cloudflare (Settings \u2192 Variables and Secrets)." }, 503, c);
  }
  let res = await route2(request, env, url, ctx).catch(async (e) => {
    const st = Number(e && e.httpStatus);
    if ((st >= 400 && st < 500) || st === 503) return json({ ok: false, error: e.message }, st);
    console.error("team api:", e.message);
    // v156 keep the last 20 server errors (path and message only, no data) so Studio's console can see them
    try { const prev = (await secGet(env, "api_errors").catch(() => null)) || {}; await secPut(env, "api_errors", { recent: [{ at: new Date().toISOString(), path: url.pathname.slice(0, 80), error: String(e && e.message || e).slice(0, 160) }, ...(prev.recent || [])].slice(0, 20) }); } catch {}
    return json({ ok: false, error: e.message }, st >= 500 && st < 600 ? st : 500);
  });
  // v246 a few routes (biz-updates v237, locations v240) answer with a plain object; Cloudflare refuses anything
  // that isn't a Response, so those screens failed live. Wrap any plain answer as JSON here, for every route.
  if (!(res instanceof Response)) res = json(res && typeof res === "object" ? res : { ok: false, error: "No answer." });
  for (const [k, v] of Object.entries(c)) res.headers.set(k, v);
  return res;
}
async function route2(request, env, url, ctx) {
  const p = url.pathname.replace(/^\/api\/v1\/team/, "").replace(/\/+$/, "") || "/";
  const m = request.method;
  const body = m === "POST" ? await request.json().catch(() => ({})) : {};
  const seg = p.split("/").filter(Boolean);
  // v402 (SHOULD 70e1), v506 (red team R48) a team member (not the owner) never sees or decides the owner's own cards: the
  // portfolio report, invoices and the reminders about overdue ones (ownerOnlyCard, 031)
  const mh402 = request.headers.get("x-sf-member") || "", member402 = !!mh402 && mh402.split("|")[1] !== "owner";
  if ((await instGet(env).catch(() => ({}))).custom) instSpecSwap();
  if (p === "/leak-scan" && m === "POST") return json(await leakInsideScan(env, { days: Math.max(7, Math.min(90, +body.days || 30)) }));
  if (p === "/monday-report" && m === "POST") return json(await mondayReport(env, { force: true }));
  if (p === "/ui-theme" && m === "GET") { const v = await secGet(env, "ui_theme").catch(() => null); return json({ ok: true, theme: v?.theme || "midnight" }); }
  if (p === "/ui-theme" && m === "POST") { const mh = request.headers.get("x-sf-member") || ""; if (mh && mh.split("|")[1] !== "owner") return json({ ok: false, error: "Only the owner can change the look." }, 403); const t = String(body.theme || ""); if (!["midnight", "graphite", "ivory", "aurora"].includes(t)) return json({ ok: false, error: "Unknown look." }, 400); await secPut(env, "ui_theme", { theme: t, at: new Date().toISOString() }); await audit(env, { actor: "Ty", action: "look_changed", target_type: "settings", target_id: "ui_theme", summary: "Command look: " + t }).catch(() => {}); return json({ ok: true, theme: t }); }
  if (seg[0] === "dm-queue") { const dr = await dmRoute(p, m, body, env); if (dr) return dr; }
  if (seg[0] === "outreach-chat") { const rr = await ocRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "nosite") { const rr = await noSiteRoute(p, m, m === "GET" ? Object.fromEntries(url.searchParams) : body, env); if (rr) return rr; }
  // v156 only reachable from Studio's sealed fleet link (the client copy forwards it with its own fleet key)
  if (p === "/fleet-trial" && m === "POST") { const fk = request.headers.get("X-SF-Fleet") || ""; if (!env.FLEET_TOKEN || !safeEqual(fk, String(env.FLEET_TOKEN))) return json({ ok: false, error: "Not found." }, 404); return json(await trialFleet(env, body)); }
  if (p === "/fleet-billing" && m === "POST") { const fk = request.headers.get("X-SF-Fleet") || ""; if (!env.FLEET_TOKEN || !safeEqual(fk, String(env.FLEET_TOKEN))) return json({ ok: false, error: "Not found." }, 404); return json(await billingFleet(env, body)); }
  // v267 plan features: a client's Command only answers for what its plan includes
  { const PLAN_ROUTE = { sources: "sources", "biz-updates": "biz_updates", locations: "locations", winback: "winback", phone: "phone" }; const pf = PLAN_ROUTE[seg[0]]; if (pf && !(await planHas(env, pf))) return json({ ok: false, error: planNeedMsg(pf), plan_needed: PLAN_FEATURES[pf] }, 403); }
  // v393 (SHOULD 70a) portfolio mode: a Command with no business of its own that oversees the businesses connected to
  // it (All locations). Its home is the portfolio; its own phone receptionist and inbox sweep are off.
  if (seg[0] === "portfolio" || seg[0] === "phone" || seg[0] === "inbox-sweep" || (p === "/locations" && m === "GET")) {
    const pfo = await planPortfolio(env);
    if (seg[0] === "locations") { if (pfo && (await locList(env)).length) return json(await locOverview(env, { self: false })); }
    else if (seg[0] === "portfolio") {
      if (!pfo) return json({ ok: false, error: "The portfolio view is for a portfolio Command. Ask Studio Flow to set this Command up as one." }, 403);
      // v395 (SHOULD 70b1) compare: like-for-like within each industry, by value per staff member (or per $1,000 revenue)
      if (p === "/portfolio" && m === "GET") { const items = await locList(env); if (!items.length) return json({ ok: true, portfolio: true, empty: true, rows: [], totals: null, notes: [], compare: { groups: [], notes: [] }, warnings: [] }); const ov = await locOverview(env, { self: false }); return json({ ...ov, portfolio: true, compare: locCompare(ov.rows), ...(await pfoWarnings(env, items)) }); }
      if (p === "/portfolio/size" && m === "POST") { const r = await locSize(env, body); const { status, ...rest } = r; return json(rest, r.ok ? 200 : status || 400); }
      // v400 (SHOULD 70d1) the monthly report: who gets it (the owner's list) and the months made
      if (seg[1] === "report") { const r = await pfrRoute(p, m, body, env); if (r) { const { status, ...rest } = r; return json(rest, r.ok ? 200 : status || 400); } }
      return json({ ok: false, error: "Not found." }, 404);
    }
    else if (pfo) return json({ ok: false, error: "This is a portfolio Command, so it has no phone or inbox of its own. Each business's own Command runs its phone and inbox.", portfolio: true }, 403);
  }
  // v374 (SHOULD 57a) what this client's plan can add, and the owner's ask to Studio Flow
  if (seg[0] === "upgrades") { const ru = await upgradesRoute(p, m, body, env, request); if (ru) return ru; }
  if (seg[0] === "sources") { const rs = await srcRoute(p, m, m === "GET" ? Object.fromEntries(url.searchParams) : body, env); if (rs) return rs; }
  if (seg[0] === "writing-voice") { const rr = await voiceRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "subcare") { const rr = await scRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "ai-allowance") { const ra = await topupClientRoute(p, m, body, env); if (ra) return ra; }
  if (seg[0] === "topup-config") { const rt = await topupStudioRoute(p, m, body, env); if (rt) return rt; }
  // v198 internal: only Studio's fleet link (forwarded with the copy's own FLEET_TOKEN) can add allowance or set the buy link
  if ((seg[0] === "fleet-topup" || seg[0] === "fleet-topup-config") && m === "POST") {
    const ft = request.headers.get("X-SF-Fleet") || "";
    if (!env.FLEET_TOKEN || !ft || ft !== String(env.FLEET_TOKEN)) return json({ ok: false, error: "Not found." }, 404);
    if (seg[0] === "fleet-topup") return json(await topupCredit(env, body));
    const url = String(body.url || "");
    if (url && !/^https:\/\/buy\.stripe\.com\/\S+$/.test(url)) return json({ ok: false, error: "Bad link." }, 400);
    await secPut(env, "topup_cfg", { url, usd_per_pack: Math.max(5, Math.min(1000, Math.round(+body.usd_per_pack || 50))), ref: String(body.ref || "").slice(0, 60), at: new Date().toISOString() });
    return json({ ok: true });
  }
  if (seg[0] === "client-offers") { const ro = await clientOffersRoute(p, m, body, env); if (ro) return ro; }
  if (seg[0] === "biz-updates") { const rb = await bizRoute(p, m, body, env); if (rb) return rb; }
  // v320 (59b1) cloud browser with a Live View link (Studio's own Command, owner only)
  if (seg[0] === "cloud-browser") { const rcb = await cbRoute(p, m, body, env); if (rcb instanceof Response) return rcb; }
  if (seg[0] === "claude-link") { const rc = await clRoute(p, m, body, env, url); if (rc) return rc; }
  if (seg[0] === "gmail-watch") { const rg = await gmRoute(p, m, env, url); if (rg) return rg; } // v294
  if (seg[0] === "locations") { const rl = await locRoute(p, m, body, env, url); if (rl) return rl; }
  if (seg[0] === "site-widget") { const rw = await selfWidgetRoute(p, m, body, env, request); if (rw) return rw; }
  if (seg[0] === "outreach-scoreboard" || seg[0] === "outreach-repair") { const rr = await outFixRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "autopilot") { const rr = await apRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "studio-builds") { const rr = await sbRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "afterhours") { const rr = await ahRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "finder") { const rr = await finderRoute(p, m, body, env, request); if (rr) return rr; }
  if (seg[0] === "trial") { const rr = await trialRoute(p, m, body, env); if (rr) return rr; }
  if (seg[0] === "trust") { const rr = await trustRoute(p, m, m === "GET" ? Object.fromEntries(url.searchParams) : body, env); if (rr) return rr; }
  if (seg[0] === "value") { const rr = await valueRoute(p, m, m === "GET" ? Object.fromEntries(url.searchParams) : body, env); if (rr) return rr; }
  if (seg[0] === "rankings") { const rr = await rankRoute(p, m, m === "GET" ? Object.fromEntries(url.searchParams) : body, env); if (rr) return rr; }
  if (p === "/audit/verify" && m === "GET") return json({ ok: true, ...(await auditVerify(env, url.searchParams.get("limit"))) });
  if (seg[0] === "website-demos") { const wr = await wsdRoute(p, m, body, env, url, seg); if (wr instanceof Response) return wr; } // v333 a stub (client copy) answers no Response
  if (seg[0] === "instance") { const ir = await instRoute(p, m, body, env, request); if (ir) return ir; }
  if (seg[0] === "setup-guide") { const sg = await setupGuideRoute(p, m, body, env, request, url); if (sg) return sg; }
  if (seg[0] === "costs" && seg[1] === "budget") { const br = await aiBudgetRoute(p, m, body, env); if (br) return br; }
  if (seg[0] === "performance") { const r50 = await v50Route(p, m, body, env); if (r50) return r50; }
  if (seg[0] === "performance") { const r49 = await v49Route(p, m, body, env); if (r49) return r49; }
  if (seg[0] === "browser") { const r55 = await v55Route(p, m, body, env); if (r55) return r55; }
  if (seg[0] === "arena") {
    if (m === "POST") return json(await arenaRun(env, { n: Math.max(2, Math.min(20, +(body && body.n) || 8)), force: true }));
    const st = (await secGet(env, "arena").catch(() => null)) || { runs: [] };
    return json({ ok: true, latest: st.runs[0] || null, history: st.runs.map((r) => ({ day: r.day, score: r.score, baseline: r.baseline, n: r.n, version: r.version })), golden: ARENA_GOLDEN.length });
  }
  if (seg[0] === "growth-pack" && m === "GET") return json(await packStatus(env));
  if (seg[0] === "outreach-plan" && m === "GET") return json(await outreachPlan(env));
  if (seg[0] === "growth-pack" && seg[1] === "run" && m === "POST") return json(await packReengage(env, { force: true }));
  if (seg[0] === "cron-health" && m === "GET") { const ch = (await secGet(env, "cron_health").catch(() => null)) || {}; return json({ ok: true, last_run: ch.at || null, took_seconds: ch.took_ms ? Math.round(ch.took_ms / 1000) : null, failing: Object.entries(ch.streaks || {}).map(([job, runs]) => ({ job, runs_in_a_row: runs, last_error: ch.steps?.[job]?.err || "" })), skipped: ch.skipped || [], steps: ch.steps || {}, history: (ch.history || []).slice(0, 24), ai_gateway: Boolean(aigTarget(env)), five_minute: await voiceCheckGet(env).catch(() => null) }); }
  if (seg[0] === "ui-usage") {
    const r = await select(env, "team_settings", "key=eq.ui_usage&select=value&limit=1").catch(() => []);
    const st = r?.[0]?.value || { since: new Date().toISOString(), views: {} };
    if (m === "POST") { const v = String((body || {}).view || "").replace(/[^a-z_]/g, "").slice(0, 30); if (v) { const x = st.views[v] || { n: 0 }; st.views[v] = { n: x.n + 1, last: new Date().toISOString() }; await saveSetting(env, "ui_usage", st).catch(() => {}); } return json({ ok: true }); }
    return json({ ok: true, since: st.since, views: Object.entries(st.views || {}).map(([view, x]) => ({ view, opens: x.n, last: x.last })).sort((a, b) => b.opens - a.opens) });
  }
  if (seg[0] === "ceo-home" && m === "GET") return json(await ceoHome(env, { member: member402 }));
  if (seg[0] === "owner-find" && m === "POST") return json(await ownerFind(env, { force: true, limit: Math.max(1, Math.min(40, Number((body || {}).limit) || 8)), ids: Array.isArray((body || {}).ids) ? body.ids.map(String).slice(0, 40) : null }));
  if (seg[0] === "leak-tidy" && m === "POST") return json(await leakTidy(env, { force: true, limit: Math.max(1, Math.min(60, Number((body || {}).limit) || 40)) }));
  if (seg[0] === "task-doer" && m === "POST") return json(await taskDoer(env, { force: true, limit: Math.max(1, Math.min(10, Number((body || {}).limit) || 4)) }));
  if (seg[0] === "release-announce" && m === "POST") return json(await releaseAnnounce(env, { force: true }));
  if (seg[0] === "lean") {
    if (m === "GET") { const b = await bgHeld(env); return json({ ok: true, ...b, rules: { haiku_for: "internal reports and reviews", skipped_while_lean: [...LEAN_SKIP_SHIFTS], fortnightly_while_lean: [...LEAN_FORTNIGHTLY] } }); }
    if (m === "POST") { const b = body || {}; const r = await select(env, "team_settings", "key=eq.ai_lean&select=value&limit=1").catch(() => []); const st = r?.[0]?.value || {}; if (["auto", "on", "off"].includes(b.mode)) st.mode = b.mode; if (b.bg_cap_usd != null) st.bg_cap_usd = Math.max(0, Math.min(200, Number(b.bg_cap_usd) || 0)); st.checked = null; await saveSetting(env, "ai_lean", st); return json({ ok: true, ...(await bgHeld(env)) }); }
  }
  if (seg[0] === "inbox-sweep") { if (m === "POST") return json(await inboxSweep(env, { force: true })); if (m === "GET") return json(await inboxHealth(env)); }
  if (seg[0] === "billing") { if (p === "/billing/check" && m === "POST") return json(await billingDesk(env, { force: true })); if (p === "/billing" && m === "GET") { const d = (await linkGet(env, "billing_desk").catch(() => null)) || {}; const all = Object.values(d.inv || {}); return json({ ok: true, open: all.filter((r) => !r.closed).map((r) => ({ name: r.name, amount: r.amount, invoice: r.number, reminders: (r.sent || []).length, call: !!r.call })), paid_recently: all.filter((r) => r.closed).map((r) => r.name).slice(0, 20) }); } }
  if (seg[0] === "ghl-care") { const rg = await gcRoute(p, m, body, env); if (rg) return rg; }
  // v266 win back past customers (client Commands): results, and a scan on demand
  if (seg[0] === "rebook" && p === "/rebook/scan" && m === "POST" && typeof rebookScan === "function") return json(await rebookScan(env, { force: true })); // v426 (PREMIUM 5a)
  if (seg[0] === "spot" && p === "/spot/scan" && m === "POST" && typeof spotScan === "function") return json(await spotScan(env, { force: true })); // v429 (PREMIUM 6b1) one approval card per picked person
  if (seg[0] === "due" && p === "/due/scan" && m === "POST" && typeof dueScan === "function") return json(await dueScan(env, { force: true })); // v432 (PREMIUM 7b1) the weekly nudge cards, now
  if (seg[0] === "photo" && typeof photoRoute === "function") { const rp = await photoRoute(p, m, env, request); if (rp) return rp; } // v443 (PREMIUM 10b) the photo on a reply card, for its small picture
  if (seg[0] === "contact-notes" && typeof custNotesRoute === "function") { const rn = await custNotesRoute(p, m, body, env, request); if (rn) return rn; } // v437 (PREMIUM 8b2) a customer's Command notes, shown and edited on their card
  if (seg[0] === "quotes" && p === "/quotes/scan" && m === "POST" && typeof quoteScan === "function") return json(await quoteScan(env, { force: true })); // v439 (PREMIUM 9a) the quote follow-up cards, now
  if (seg[0] === "quotes" && p === "/quotes/stages" && m === "GET" && typeof qfStages === "function") return json(await qfStages(env)); // v439 pipelines and stages for the Settings picker
  if (seg[0] === "quotes" && p === "/quotes" && m === "GET" && typeof qfList === "function") return json(await qfList(env)); // v439 quotes sitting quiet in the chosen stage (reads only)
  if (seg[0] === "invoice-reminders" && p === "/invoice-reminders/scan" && m === "POST" && typeof invoiceScan === "function") return json(await invoiceScan(env, { force: true })); // v466 (PREMIUM 12a) the invoice reminder cards, now
  if (seg[0] === "invoice-reminders" && p === "/invoice-reminders" && m === "GET" && typeof irList === "function") return json(await irList(env)); // v466 overdue invoices and the reminder each has reached (reads only)
  if (seg[0] === "due" && p === "/due" && m === "GET" && typeof dueList === "function") return json(await dueList(env)); // v431 (PREMIUM 7a) customers due for their next visit (reads only)
  if (seg[0] === "spot" && p === "/spot" && m === "GET" && typeof spotOpenings === "function") return json(await spotOpenings(env)); // v428 (PREMIUM 6a) freed spots and who to offer them to (reads only)
  if (seg[0] === "winback") { if (p === "/winback" && m === "GET") return json(await wbSummary(env)); if (p === "/winback/month" && m === "GET") return json(await winBackHome(env)); if (p === "/winback/scan" && m === "POST") return json(await wbScan(env, { force: true })); if (p === "/winback/settings" && m === "POST") { const r461 = await wbSettingsSave(env, body); return json(r461.out, r461.status); } return json({ error: "Not found" }, 404); }
  if (seg[0] === "reviews" && p === "/reviews/first" && m === "POST" && typeof reviewFirstTick === "function") return json(await reviewFirstTick(env, { force: true })); // v444 (PREMIUM 11a) the review links that are due, now
  if (seg[0] === "reviews") { const J95 = (o, st = 200) => json(o, st); if (p === "/reviews/check" && m === "POST") return J95(await reviewDesk(env, { force: true })); if (p === "/reviews" && m === "GET") { const d = (await linkGet(env, "review_desk").catch(() => null)) || {}; const as = Object.values(d.asked || {}); return J95({ ok: true, rating: d.rating || null, count: d.count || null, watching: !!env.GOOGLE_PLACES_KEY, asked: as.length, reviewed: as.filter((a) => a.reviewed).length, chased: as.filter((a) => a.chased).length, waiting: as.filter((a) => !a.reviewed).map((a) => a.name).slice(0, 30), replies: Object.entries(d.replies || {}).sort(([, a], [, b]) => String(b.made).localeCompare(String(a.made))).slice(0, 10).map(([k, x]) => ({ key: k, author: x.author, stars: x.stars, text: x.text, at: x.at, link: x.link || "", reply: x.reply })), rescues: typeof revRescueList === "function" ? await revRescueList(env, d).catch(() => []) : [] }); } }
  if (seg[0] === "mac-link") { const r54 = await v54Route(p, m, body, env); if (r54) return r54; }
  if (seg[0] === "voice-style" || seg[0] === "away") { const r52 = await v52Route(p, m, body, env); if (r52) return r52; }
  if (seg[0] === "goal" || seg[0] === "scout") { const r48 = await v48Route(p, m, body, env); if (r48) return r48; }
  if (seg[0] === "outreach") { const orr = await outreachRoute(p, m, body, env); if (orr) return orr; }
  if (seg[0] === "phone") { const pr = await phoneRoute(p, m, body, env, url); if (pr) return pr; }
  if (seg[0] === "fleet" || seg[0] === "fleet-info" || seg[0] === "fair-use-check") { const fr = await fleetRoute(p, m, body, env, url, seg); if (fr) return fr; }
  if(p==='/records'&&m==='GET')return json(await recordsSearch(env,Object.fromEntries(url.searchParams),{member:memAsker(request)}));
  if(p==='/records/transcripts'&&m==='POST')return json(await voiceRecords(env,body,memAsker(request)));
  if(p==='/records/backfill'&&m==='POST')return json(await archiveBackfill(env,body));
  if(p==='/records/import-telegram'&&m==='POST')return json(await importTelegramExport(env,body));
  if(seg[0]==='records'&&seg[1]&&m==='GET')return json(await recordRead(env,seg[1],{full:true},{member:memAsker(request)}));
  if(p==='/jobs'&&m==='GET')return json(await commandJobs(env,Object.fromEntries(url.searchParams),{member:memAsker(request)}));
  if (p === "/departments") return json({ ok: true, departments: publicDepartments() });
  if (p === "/health") return json(await health(env));
  if (p === "/summary") return json(await summary(env, { member: memAsker(request) }));


  if (p === "/offers" && m === "GET") {
    const state=await offersState(env);
    return json({ok:true,state:{catalog:state.catalog,public:offersPublicData(state),revision:state.revision},public_url:String(env.PUBLIC_ORIGIN||DEFAULT_ORIGIN).replace(/\/+$/,"")+"/offers"});
  }
  if (p === "/offers" && m === "POST") {
    try {return json(await offersSave(env,body.changes,body.revision));}catch(e){return json({ok:false,error:e.message},400);}
  }
  if (p === "/offers/preview" && m === "POST") {
    try {const state=await offersState(env);if(body.revision!==state.revision)throw new Error("The offers changed. Refresh before previewing.");const patch=offersChanges(body.changes);const catalog={...state.catalog,...patch,items:{...state.catalog.items}};for(const[id,item]of Object.entries(patch.items||{}))catalog.items[id]={...catalog.items[id],...item};return json({ok:true,html:offersPageHtml(offersPublicData({...state,catalog}),{preview:true})});}catch(e){return json({ok:false,error:e.message},400);}
  }

  if (p === "/workday" && m === "GET") return json(await workflowToday(env));
  if (seg[0] === "business" && seg[1] && seg.length === 2) {
    try { if(m === "GET") return json(await workflowRecord(env,seg[1])); if(m === "POST") return json(await workflowSave(env,seg[1],body)); }
    catch(e) { return json({ok:false,error:e.message},400); }
  }
  if(seg[0] === "business" && seg[1] && seg[2] === "tasks" && seg[3] && seg.length === 4 && m === "POST") {
    try {return json(await workflowFinish(env,seg[1],seg[3],body.cancel===true));}catch(e){return json({ok:false,error:e.message},400);}
  }

  if (p === "/chat" && m === "POST") { const by = memAsker(request); return json(await chat2(env, { ...body, learn: !by, member: by })); } // v507 (R48b) the head is told who is asking
  if (p === "/threads" && m === "GET") {
    const dept = url.searchParams.get("department");
    const q2 = [`order=updated_at.desc`, `limit=30`];
    if (dept) q2.push(`department=eq.${enc3(dept)}`);
    if (member402) { // v508 (R48c) a team member has the chats they asked something in, never the owner's or a colleague's
      const by = memAsker(request), rows = by.id ? await select(env, "team_messages", `role=eq.user&meta->>by=eq.${enc3(by.id)}&order=created_at.desc&select=thread_id,meta&limit=1000`) : [];
      const ids = [...new Set(rows.filter((x) => x.meta && x.meta.by === by.id).map((x) => x.thread_id))].slice(0, 100);
      if (!ids.length) return json({ ok: true, threads: [] });
      q2.push(`id=in.(${ids.join(",")})`);
      return json({ ok: true, threads: (await select(env, "team_threads", q2.join("&"))).filter((t) => t.department !== FINANCE_HEAD && ids.includes(t.id)) });
    }
    return json({ ok: true, threads: await select(env, "team_threads", q2.join("&")) });
  }
  if (seg[0] === "threads" && seg[1] && m === "GET") {
    const [thread] = await select(env, "team_threads", `id=eq.${enc3(seg[1])}&limit=1`);
    if (!thread || member402 && thread.department === FINANCE_HEAD) return json({ ok: false, error: "Not found" }, 404);
    // v508 (R48c) and in one of them, only their own questions and the answers to those (the owner may have asked more in it since)
    const by = memAsker(request), mine = by ? `&meta->>by=eq.${enc3(by.id || "-")}` : "";
    let messages = await select(env, "team_messages", `thread_id=eq.${enc3(seg[1])}${mine}&order=created_at.asc&limit=200`);
    if (by) messages = messages.filter((x) => by.id && x.meta && x.meta.by === by.id);
    if (by && !messages.length) return json({ ok: false, error: "Not found" }, 404);
    return json({ ok: true, thread, messages });
  }
  if (p === "/actions" && m === "GET") {
    const status = url.searchParams.get("status") || "pending";
    const q2 = status === "history" ? "status=in.(done,failed,rejected,running,skipped)&order=decided_at.desc&limit=50" : `status=eq.${enc3(status)}&order=created_at.asc&limit=100`;
    let rows402 = await select(env, "team_actions", q2);
    if (status === "history" && Array.isArray(rows402)) rows402 = rows402.map((a) => a.status === "running" ? endingLost(a) : a).filter(Boolean); // v483 (SHOULD 106) a card whose ending never saved is still shown
    if (status === "pending") rows402 = await switchNotes(env, rows402); // v493 (SHOULD 115) a waiting card says its feature is switched off
    return json({ ok: true, actions: member402 && Array.isArray(rows402) ? rows402.filter((a) => !ownerOnlyCard(a)) : rows402 });
  }
  if (member402 && seg[0] === "actions" && seg[1] && (seg[2] === "approve" || seg[2] === "reject" || seg[2] === "put-back") && m === "POST") {
    let c402;
    try { c402 = await select(env, "team_actions", "id=eq." + enc3(seg[1]) + "&select=id,type,department,title,params&limit=1"); if (!Array.isArray(c402)) throw new Error("bad read"); } catch { return json({ ok: false, error: "Couldn't check that card just now, so nothing was done. Try again in a minute." }, 503); }
    const no402 = c402.find(ownerOnlyCard);
    if (no402) return json({ ok: false, error: ownerOnlyNo(no402) }, 403);
  }
  if (p === "/actions/bulk-approve" && m === "POST") {
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, 25) : [];
    const rows = ids.length ? await select(env, "team_actions", `id=in.(${ids.map(enc3).join(",")})&status=eq.pending&select=id,type`) : [];
    const results = [];
    for (const r of rows) {
      if (r.type !== "campaign_enrol") {
        results.push({ id: r.id, ok: false, error: "Only campaign enrolments can be bulk-approved." });
        continue;
      }
      try {
        await approveAction(env, r.id);
        results.push({ id: r.id, ok: true });
      } catch (e) {
        results.push({ id: r.id, ok: false, error: e.message });
        if (e.unsaved) break; // v484 the database isn't taking anything: the rest stay waiting
      }
    }
    return json({ ok: true, approved: results.filter((x) => x.ok).length, results });
  }
  if (seg[0] === "actions" && seg[1] && seg[2] === "approve" && m === "POST") {
    try {
      const done = await approveAction(env, seg[1], body.params, body.again);
      return json({ ok: true, action: done, ...(done?.note ? { note: done.note } : {}), ...(done?.not_sent ? { not_sent: true } : {}) }); // v483 (SHOULD 106) it went, but the save didn't
    } catch (e) {
      return json({ ok: false, error: e.message, ...(e.putBack ? { put_back: e.putBack } : {}), ...(e.unsaved ? { again: e.unsaved } : {}) }, 400); // v484 (SHOULD 107) the yes couldn't be saved: the next tap sends "again" back
    }
  }
  // v482 (SHOULD 105) after a send GoHighLevel didn't take or confirm, the owner has looked and puts the card back to waiting
  if (seg[0] === "actions" && seg[1] && seg[2] === "put-back" && m === "POST") {
    try {
      return json({ ok: true, action: await putBackAction(env, seg[1]) });
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (seg[0] === "actions" && seg[1] && seg[2] === "reject" && m === "POST") {
    try {
      const action = await rejectAction(env, seg[1], body.note, body.again);
      const who192 = typeof instGet === "function" ? await instGet(env).catch(() => null) : null; const ownr192 = who192 && who192.custom ? (who192.owner_first || who192.owner_name || "The owner") : "Ty";
      if (body.note) await insert(env, "team_memory", [{ fact: `${ownr192} rejected "${action.title}" (${action.type}, from ${action.department}). Their reason: ${String(body.note).slice(0, 400)}`, category: "feedback", department: "owner" }]).catch(() => {
      });
      return json({ ok: true, action });
    } catch (e) {
      return json({ ok: false, error: e.message, ...(e.unsaved ? { again: e.unsaved } : {}) }, 400);
    }
  }
  if (p === "/reports" && m === "GET") {
    const by = memAsker(request), n508 = Math.min(+url.searchParams.get("limit") || 30, 100);
    const q2 = ["order=created_at.desc", `limit=${by ? 100 : n508}`, "select=id,department,kind,subkind,title,created_at" + (by ? ",thread_id,body" : "")];
    for (const k of ["department", "kind"]) if (url.searchParams.get(k)) q2.push(`${k}=eq.${enc3(url.searchParams.get(k))}`);
    const rep402 = await select(env, "team_reports", q2.join("&"));
    return json({ ok: true, reports: by ? (await memberReports(env, by, rep402)).slice(0, n508).map(({ thread_id, body, ...r }) => r) : rep402, place: tzPlace(await localTz(env).catch(() => "Australia/Brisbane")) });
  }
  if (seg[0] === "reports" && seg[1] && m === "GET") {
    const [r] = await select(env, "team_reports", `id=eq.${enc3(seg[1])}&limit=1`);
    if (r && member402 && !(await memberReports(env, memAsker(request), [r])).length) return json({ ok: false, error: "Not found" }, 404); // v402 (SHOULD 70e1), v508 (R48c)
    return r ? json({ ok: true, report: r }) : json({ ok: false, error: "Not found" }, 404);
  }
  if (p === "/memory" && m === "GET") { const mem506 = await select(env, "team_memory", "order=created_at.desc&limit=300"); return json({ ok: true, memory: member402 && Array.isArray(mem506) ? mem506.filter((x) => !ownerOnlyLine(x)) : mem506 }); } // v506 (R48)
  if (p === "/memory" && m === "POST") {
    if (!body.fact) return json({ ok: false, error: "fact required" }, 400);
    const [row] = await insert(env, "team_memory", [{ fact: String(body.fact).slice(0, 1e3), category: body.category || "other", department: "owner" }]);
    return json({ ok: true, memory: row });
  }
  if (seg[0] === "memory" && seg[1] && m === "DELETE") {
    await remove(env, "team_memory", "id=eq." + enc3(seg[1])); // v230: through the library (time limit, 429 retry)
    return json({ ok: true });
  }
  if (p === "/settings" && m === "GET") {
    // v276 a client's Command only lists the shifts made for client businesses, never Studio's own (prospect hunts, imports, industry research)
    const st276 = await getSettings(env); const ic276 = await instGet(env).catch(() => null);
    if (ic276?.custom) st276.shifts = st276.shifts.filter((s) => INST_SHIFTS_ON.includes(s.id));
    return json({ ok: true, settings: st276, autopilot_types: AUTOPILOT_TYPES, always_ask: ic276?.custom ? Object.fromEntries(Object.entries(ALWAYS_ASK).filter(([k]) => k !== "outreach_email" && k !== "campaign_enrol")) : ALWAYS_ASK /* v295 Studio's outreach rules never show on a client */, now: brisbaneNow(), place: tzPlace(await localTz(env).catch(() => "Australia/Brisbane")), inbox_key: await inboxKey(env) });
  }
  if (p === "/settings" && m === "POST") {
    const cur = await getSettings(env);
    await audit(env, { actor: "Ty", action: "settings", summary: "Changed: " + Object.keys(body).join(", "), details: body });
    if (body.autopilot && typeof body.autopilot === "object") {
      const next = { ...cur.autopilot };
      for (const [k, v] of Object.entries(body.autopilot)) if (AUTOPILOT_TYPES[k] && (v === "auto" || v === "ask")) next[k] = v;
      await saveSetting(env, "autopilot", next);
    }
    if (Array.isArray(body.shifts)) {
      const byId = Object.fromEntries(body.shifts.map((s) => [s.id, s]));
      const next = cur.shifts.map((s) => {
        const u = byId[s.id];
        if (!u) return { id: s.id, enabled: s.enabled, hour: s.hour, days: s.days, last_run: s.last_run || null };
        return {
          id: s.id,
          enabled: typeof u.enabled === "boolean" ? u.enabled : s.enabled,
          hour: Number.isInteger(u.hour) && u.hour >= 0 && u.hour <= 23 ? u.hour : s.hour,
          days: Array.isArray(u.days) && u.days.length && u.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) ? u.days : s.days,
          last_run: s.last_run || null
        };
      });
      await saveSetting(env, "shifts", next);
    }
    // v407 (SHOULD 86) the owner's switch for deals in their GoHighLevel pipeline (v390): only "on" changes, the
    // pipeline picked stays; managers and staff never reach here (owner-only settings, src/045-team-members.mjs)
    if (body.deals && typeof body.deals === "object" && typeof body.deals.on === "boolean") {
      const d407 = cur.deals && typeof cur.deals === "object" ? cur.deals : {};
      await saveSetting(env, "deals", { ...d407, on: body.deals.on, updated_at: new Date().toISOString() });
    }
    // v423 (PREMIUM 4a) the owner's urgent words (Settings › Brand & features › Urgent words): cleaned, at most 30
    if (body.urgent_words && typeof body.urgent_words === "object" && (Array.isArray(body.urgent_words.words) || typeof body.urgent_words.words === "string") && typeof urgentWordsClean === "function") {
      await saveSetting(env, "urgent_words", { words: urgentWordsClean(body.urgent_words.words), updated_at: new Date().toISOString() });
    }
    if (body.mission && Number(body.mission.target_monthly_aud) > 0) {
      const t = Math.round(Number(body.mission.target_monthly_aud));
      await saveSetting(env, "mission", { target_monthly_aud: t, label: "$" + (t >= 1e3 ? Math.round(t / 100) / 10 + "k" : t) + " a month" });
    }
    if (body.outreach && Array.isArray(body.outreach.on)) {
      const on = [...new Set(body.outreach.on.filter((v) => OUTREACH[v]))];
      if (!on.length) return json({ ok: false, error: "Keep at least one industry switched on." }, 400);
      const tg = {};
      for (const [v, n] of Object.entries(body.outreach.targets || {})) if (OUTREACH[v] && Number(n) >= 1 && Number(n) <= 500) tg[v] = Math.round(Number(n));
      await saveSetting(env, "outreach", { on, updated_at: new Date().toISOString() });
      if (Object.keys(tg).length) await saveSetting(env, "campaign", { ...cur.campaign || {}, targets: { ...(cur.campaign || {}).targets || {}, ...tg } });
    }
    if (body.campaign && typeof body.campaign === "object") {
      const c = { ...cur.campaign || {} };
      for (const k of ["name", "workflow_name", "entry_tag"]) if (typeof body.campaign[k] === "string" && body.campaign[k].trim()) c[k] = body.campaign[k].trim().slice(0, 120);
      if (["tag", "api"].includes(body.campaign.enrol_method)) c.enrol_method = body.campaign.enrol_method;
      if (typeof body.campaign.workflow_confirmed === "boolean") c.workflow_confirmed = body.campaign.workflow_confirmed;
      if (Number(body.campaign.daily_cap) >= 1 && Number(body.campaign.daily_cap) <= 200) c.daily_cap = Math.round(Number(body.campaign.daily_cap));
      await saveSetting(env, "campaign", c);
    }
    if (typeof body.charter === "string") {
      const c = body.charter.trim();
      if (c.length < 200) return json({ ok: false, error: "The charter looks too short; keep the key sections." }, 400);
      await saveSetting(env, "charter", c.slice(0, 2e4));
    }
    if (body.offer && typeof body.offer === "object") {
      // v274 Studio's own receptionist prices and payment links can't be set from a client's Command
      if ((await instGet(env).catch(() => null))?.custom) return json({ ok: false, error: "Not available on this Command." }, 403);
      const o = {};
      for (const k of ["payment_link", "payment_link_voice"]) {
        const link2 = body.offer[k];
        if (typeof link2 === "string") {
          if (link2 && !/^https:\/\/[^\s"<>]+$/.test(link2.trim())) return json({ ok: false, error: "The payment link must start with https://" }, 400);
          o[k] = link2.trim();
        }
      }
      for (const k of ["pilot_price", "monthly", "pilot_price_voice", "monthly_voice", "setup_voice", "pilot_days", "live_hours", "refund_days"]) if (Number.isFinite(+body.offer[k]) && +body.offer[k] >= 0 && body.offer[k] !== "" && body.offer[k] != null) o[k] = Math.round(+body.offer[k]);
      if (body.offer.chat_enabled != null) o.chat_enabled = !!body.offer.chat_enabled;
      // v129 saving the offer confirms the new price list (and any new Stripe links are for the new prices)
      const was = cur.offer || {}, migrated = !(+was.prices_v >= 2);
      await saveSetting(env, "offer", { ...(migrated ? { ...was, pilot_price_voice: 2197, monthly_voice: 697, setup_voice: 1500, chat_enabled: false, payment_link: "", payment_link_voice: "" } : was), ...o, prices_v: 2 });
      await audit(env, { actor: "Ty", action: "offer_updated", summary: `Offer updated: ${Object.keys(o).join(", ")}` }).catch(() => {
      });
    }
    if (body.inbox && typeof body.inbox === "object") {
      const ib = { ...inboxSettings(cur) };
      for (const k of INBOX_MODE_KEYS) if (["off", "approve", "auto"].includes(body.inbox[k])) ib[k] = body.inbox[k];
      if (typeof body.inbox.sms_live === "boolean") ib.sms_live = body.inbox.sms_live;
      if (["on", "off"].includes(body.inbox.review_first)) ib.review_first = body.inbox.review_first; // v444 (PREMIUM 11a) Ask how it went first on/off
      if (["on", "off"].includes(body.inbox.rebook)) ib.rebook = body.inbox.rebook; // v427 (PREMIUM 5b) Rebook missed appointments on/off
      for (const k of ["spots", "due"]) if (["on", "off"].includes(body.inbox[k])) ib[k] = body.inbox[k]; // v475 (SHOULD 101) Fill freed spots, Next-visit nudges on/off
      if (["on", "off"].includes(body.inbox.quotes)) ib.quotes = body.inbox.quotes; // v439 (PREMIUM 9a) Quote follow-ups on/off, plus the stage that means "quote sent"
      if (typeof body.inbox.quote_stage === "string") { const qs = typeof qfParseStage === "function" ? qfParseStage(body.inbox.quote_stage) : {}; if (body.inbox.quote_stage.trim() && !qs.stage_id) throw new Error("Pick the pipeline stage that means a quote was sent."); ib.quote_pipeline = qs.pipeline_id || ""; ib.quote_stage = qs.stage_id || ""; }
      if (["on", "off"].includes(body.inbox.invoices)) ib.invoices = body.inbox.invoices; // v466 (PREMIUM 12a) Invoice reminders on/off, and the days overdue to remind at
      if (body.inbox.invoice_days != null) { const dd = typeof irParseDays === "function" ? irParseDays(body.inbox.invoice_days) : null; if (!dd) throw new Error("Invoice reminder days should be up to 5 whole numbers from 1 to 60, like 1, 7, 14."); ib.invoice_days = dd; }
      if (ib.quotes === "on" && !ib.quote_stage) throw new Error("Pick the pipeline stage that means a quote was sent, then switch quote follow-ups on.");
      if (typeof body.inbox.review_link === "string") { const rl = body.inbox.review_link.trim(); if (rl && !/^https:\/\/\S{8,300}$/.test(rl)) throw new Error("The review link should start with https://"); ib.review_link = rl; }
      await saveSetting(env, "inbox", ib);
      await audit(env, { actor: "Ty", action: "inbox_updated", summary: "Message replies: " + Object.entries(ib).map(([k, v]) => k + " " + v).join(", ") }).catch(() => {});
    }
    if (body.command && typeof body.command.auto === "boolean") await saveSetting(env, "command", { ...cur.command || {}, auto: body.command.auto });
    if (body.pricing && typeof body.pricing === "object") {
      const next = { ...pricing(cur) };
      for (const k of PRICING_KEYS) {
        const v = Number(body.pricing[k]);
        if (Number.isFinite(v) && v >= 0 && v < 1e5) next[k] = v;
      }
      await saveSetting(env, "pricing", next);
    }
    if (body.site && typeof body.site === "object") {
      const next = { ...cur.site };
      for (const k of ["public_v2", "command_v2", "command_classic"]) if (typeof body.site[k] === "boolean") next[k] = body.site[k];
      await saveSetting(env, "site", next);
      clearSiteCache();
    }
    return json({ ok: true, settings: await getSettings(env) });
  }
  if (p === "/prospects" && m === "GET") {
    const status = url.searchParams.get("status");
    const q2 = ["order=score.desc.nullslast,created_at.desc", "limit=60"];
    if (status) q2.push(`status=eq.${enc3(status)}`);
    return json({ ok: true, prospects: await select(env, "agent_prospects", q2.join("&")) });
  }
  if (p === "/campaign" && m === "GET") {
    const settings = await getSettings(env);
    const [setup, stats] = await Promise.all([campaignSetup(env, settings, { fresh: url.searchParams.get("fresh") === "1" }).catch((e) => ({ ok: false, problems: [e.message] })), campaignStats(env, settings).catch((e) => ({ ok: false, error: e.message }))]);
    return json({ ok: true, setup, stats, config: campaignConfig(settings) });
  }
  if (p === "/hunt" && m === "GET") return json({ ok: true, hunts: ((await getSettings(env)).hunts || []).map(({ candidates, ...j }) => ({ ...j, candidates: (candidates || []).map((c) => ({ name: c.business_name, state: c.state })) })) });
  if (p === "/hunt/start" && m === "POST") {
    if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "ANTHROPIC_API_KEY is missing." }, 503);
    const job = await startHunt(env, { vertical: body.vertical, city: body.city, count: body.count, source: "prospect_hunt" });
    await audit(env, { actor: "Ty", action: "hunt_started", target_type: "hunt", target_id: job.id, summary: `${job.vertical} in ${job.city}: ${job.candidates.length} candidates` });
    return json({ ok: true, hunt: slim(job) });
  }
  if (p === "/prospects/add" && m === "POST") {
    if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "ANTHROPIC_API_KEY is missing." }, 503);
    if (!Array.isArray(body.businesses) || !body.businesses.length) return json({ ok: false, error: "Add at least one business with its website." }, 400);
    const job = await startHunt(env, { given: body.businesses, vertical: body.vertical, pitch: body.pitch, note: body.note, concept: body.concept === true, source: "manual_add" });
    await audit(env, { actor: "Ty", action: "prospects_added", target_type: "hunt", target_id: job.id, summary: `Added ${job.candidates.length}: ${job.candidates.map((c) => c.business_name).join(", ")}`.slice(0, 300) });
    return json({ ok: true, hunt: slim(job) });
  }
  if (p === "/hunt/step" && m === "POST") {
    try {
      return json({ ok: true, hunt: slim(await huntStep(env, String(body.id || ""))) });
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (p === "/telegram" && m === "GET") return json(await telegramStatus(env));
  if (p === "/telegram/setup" && m === "POST") {
    try {
      return json(await setupTelegram(env, url.origin));
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (p === "/telegram/test" && m === "POST") return json({ ok: true, ...await notify(env, await digest(env), { urgent: true }) });
  if (p === "/charter" && m === "GET") {
    const st = await getSettings(env);
    { const i130 = await instGet(env).catch(() => null); if (i130?.custom && charterOf(st) === DEFAULT_CHARTER) { await instBrief(env, i130).catch(() => ""); return json({ ok: true, charter: instSwapCharter(DEFAULT_CHARTER), is_default: true, command_auto: st.command?.auto !== false }); } }
    return json({ ok: true, charter: charterOf(st), is_default: charterOf(st) === DEFAULT_CHARTER, command_auto: st.command?.auto !== false });
  }
  if (p === "/rescan" && m === "GET") return json({ ok: true, ...await rescanStatus(env), renderer: rendererReady(env) });
  if (p === "/rescan" && m === "POST") {
    const job = await startRescan(env, { limit: body.limit });
    await audit(env, { actor: "Ty", action: "rescan_started", target_type: "hunt", target_id: job.id, summary: `Re-scanning ${job.candidates.length} prospects with the new scanner` });
    return json({ ok: true, hunt: slim(job) });
  }
  if (seg[0] === "book") return bookRoute(env, m, seg, body);
  if (seg[0] === "money") return moneyRoute(env, m, seg, body);
  if (seg[0] === "brain") return brainRoute(env, m, seg, body, member402);
  if (p === "/clients" && m === "GET") {
    try {
      return json(await listClients(env));
    } catch (e) {
      return json({ ok: false, clients: [], totals: null, note: "Run supabase/009_clients.sql to switch on Clients." });
    }
  }
  if (p === "/clients" && m === "POST") {
    try {
      const c = await createClient(env, { prospect_id: body.prospect_id, demo_token: body.demo_token, website: body.website, name: body.name, vertical: body.vertical, plan_monthly: body.plan_monthly, pilot_price: body.pilot_price, paid: !!body.paid });
      await audit(env, { actor: "Ty", action: "client_added", target_type: "client", target_id: c.id, summary: `${c.business_name} added as a client` }).catch(() => {
      });
      return json({ ok: true, client: c });
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (seg[0] === "clients" && seg[1] && !seg[2] && m === "GET") {
    try {
      return json(await clientDetail(env, seg[1]));
    } catch (e) {
      return json({ ok: false, error: e.message }, 404);
    }
  }
  if (seg[0] === "clients" && seg[1] && !seg[2] && m === "POST") {
    try {
      return json({ ok: true, client: await updateClient(env, seg[1], body) });
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (seg[0] === "clients" && seg[1] && seg[2] === "safety" && m === "POST") {
    try {
      return json(await runSafety(env, seg[1], { from: body.from, to: body.to }));
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (seg[0] === "clients" && seg[1] && seg[2] === "refresh" && m === "POST") {
    try {
      return json(await refreshKnowledge(env, seg[1]));
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (seg[0] === "clients" && seg[1] && seg[2] === "test-alert" && m === "POST") {
    try {
      return json(await testAlert(env, seg[1]));
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (p === "/demos" && m === "GET") {
    try {
      const rows = await listDemos(env, +url.searchParams.get("limit") || 50);
      return json({ ok: true, demos: rows.map((d) => ({ ...d, url: demoUrl(env, d.token) })) });
    } catch (e) {
      return json({ ok: false, demos: [], note: "Run supabase/007_demos.sql to switch on demos." });
    }
  }
  if (p === "/demos/build" && m === "POST") {
    try {
      if (body.prospect_id) {
        const [pr] = await select(env, "agent_prospects", `id=eq.${enc(body.prospect_id)}&select=id,business_name,website,vertical,phone&limit=1`);
        if (!pr) return json({ ok: false, error: "Prospect not found." }, 404);
        const d = await buildDemo(env, pr, { force: !!body.force });
        return json({ ok: true, url: d.url + "?preview=1", quality: d.quality, existing: !!d.existing });
      }
      if (body.website) {
        const d = await buildDemo(env, { website: body.website, business_name: body.name || body.website, vertical: body.vertical || "allied" }, { force: true });
        return json({ ok: true, url: d.url + "?preview=1", quality: d.quality });
      }
      return json({ ok: true, ...await continueDemos(env, Math.min(3, +body.limit || 2)) });
    } catch (e) {
      return json({ ok: false, error: String(e.message).slice(0, 300) }, 400);
    }
  }
  if (p === "/scan" && m === "POST") {
    try {
      const { rep, leak } = await scanClinic(env, { url: body.url, vertical: body.vertical || "allied" });
      return json({ ok: true, renderer: rendererReady(env), leak, contact: rep.home ? { emails: rep.home.emails, phones: rep.home.phones } : null });
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (p === "/audit" && m === "GET") {
    const rows = await listAudit(env, +url.searchParams.get("limit") || 60);
    return json({ ok: rows !== null, audit: member402 ? (rows || []).filter((r) => !ownerOnlyLine(r)) : rows || [], /* v506 (R48) */ note: rows === null ? "Run supabase/006_audit.sql to switch on the audit trail." : void 0 });
  }
  if (p === "/system-check" && m === "GET") return json(await systemCheck(env, Math.min(Math.max(+url.searchParams.get("days") || 7, 1), 60)));
  if (p === "/snapshot" && m === "GET") return json(await outreachSnapshot(env));
  if (seg[0] === "prospects" && seg[1] && seg[2] === "queue" && m === "POST") {
    try {
      return json(await queueProspect(env, seg[1]));
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (p === "/prospects/reconcile" && m === "POST") {
    const r = await reconcileProspects(env, { ghl: ghl_exports });
    await audit(env, { actor: "Ty", action: "tidy", summary: `Re-linked ${r.relinked.length}, back to call list ${r.reset_to_call.length}, skipped ${r.skipped_off_target.length}, holds queued ${r.holds_queued.length}`, details: r });
    return json(r);
  }
  if (p === "/costs" && m === "GET") return json(await costSummary(env, await getSettings(env), Math.min(Math.max(+url.searchParams.get("days") || 30, 1), 365)));
  if (p === "/imports" && m === "GET") return json(await manualImports(env, await getSettings(env), 40));
  if (p === "/replies/check" && m === "POST") return json({ ok: true, ...await checkReplies(env, runAgent, { force: true }) });

  if (p === "/demo-followups" && m === "GET") {
    const rows = await select(env,"team_actions","type=eq.ghl_email&params->>source=eq.demo_followup&order=created_at.desc&limit=100");
    return json({ok:true,paused:await demoFollowupsPaused(env),actions:rows});
  }
  if (p === "/demo-followups" && m === "POST") {
    if (typeof body.paused !== "boolean") return json({ok:false,error:"Choose pause or resume."},400);
    await saveSetting(env,"demo_followups",{paused:body.paused});
    return json({ok:true,paused:body.paused});
  }
  if (seg[0] === "demo-followups" && seg[1] && seg[2] === "cancel" && m === "POST") {
    const [a] = await select(env,"team_actions","id=eq."+enc(seg[1])+"&limit=1");
    if (a?.params?.source !== "demo_followup") return json({ok:false,error:"Follow-up not found."},404);
    return json({ok:true,action:await rejectAction(env,a.id,"Cancelled by Ty")});
  }

  if (p === "/calls" && m === "GET") return json(await callList(env, Math.min(+url.searchParams.get("limit") || 20, 40)));
  if (seg[0] === "prospects" && seg[1] && seg[2] === "demo-email" && seg.length === 3 && m === "POST") {
    try { return json(await callDemoEmailAction(env, seg[1], body)); } catch (e) { return json({ok: false, error: e.message}, 400); }
  }
  if (seg[0] === "prospects" && seg[1] && !seg[2] && m === "POST") {
    const patch = { updated_at: now4() };
    if (["to_send", "sent", "replied", "skipped", "won", "nurture", "needs_research", "queued", "do_not_contact"].includes(body.status)) patch.status = body.status;
    if (typeof body.call_email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.call_email.trim())) {
      const [cur0] = await select(env, "agent_prospects", `id=eq.${enc3(seg[1])}&select=decision_maker&limit=1`);
      patch.email = body.call_email.trim().toLowerCase();
      patch.email_source_url = "given on call";
      patch.consent_basis = `Given by ${cur0?.decision_maker || "the clinic"} on a call with Ty on ${(/* @__PURE__ */ new Date()).toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })}.`;
    }
    if (["awaiting_decision_maker", "connected", "interested", "booked", "voicemail", "no_answer", "not_interested", "wrong_number"].includes(body.call_status)) {
      patch.call_status = body.call_status==='awaiting_decision_maker'?'connected':body.call_status;
      patch.call_outcome=body.call_status;
      patch.last_call_at = now4();
      if (body.call_notes) patch.call_notes = String(body.call_notes).slice(0, 2e3);
      if (["interested","booked","awaiting_decision_maker"].includes(body.call_status)) patch.status = "replied";
      if (body.call_status === "not_interested" || body.call_status === "wrong_number") patch.status = "skipped";
    }
    const rows = await update(env, "agent_prospects", `id=eq.${enc3(seg[1])}`, patch);
    if (rows[0] && (["replied","won","skipped","do_not_contact","nurture"].includes(body.status) || ["booked","not_interested","wrong_number"].includes(body.call_status))) {
      await stopDemoFollowups(env,seg[1],"Stopped after Ty updated the clinic's outcome.");
    }
    // Saving a call or email never silently enrols a clinic in a cold-outreach campaign.
    if (rows[0]) await audit(env, { actor: "Ty", action: "prospect_status", target_type: "prospect", target_id: seg[1], summary: `${rows[0].business_name}: ${[patch.status, patch.call_outcome && "call " + patch.call_outcome].filter(Boolean).join(", ")}`, details:{note:patch.call_notes||"",call_outcome:patch.call_outcome||null} });
    // v117: nobody picked up → Command drafts one email about the call (published address only, Ty approves)
    if (rows[0] && ["no_answer", "voicemail"].includes(body.call_status)) { const job = noAnswerEmail(env, seg[1], body.call_status).catch((e) => console.error("no-answer email:", e.message)); if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job; }
    return json({ ok: rows.length > 0, prospect: rows[0] || null, ...(rows[0] && ["no_answer", "voicemail"].includes(body.call_status) ? { no_answer_email: "Command is checking their published email and drafting one for your OK on Telegram." } : {}) });
  }
  if (p === "/email-preview" && m === "POST") {
    if (typeof body.body !== "string" || !body.body.trim()) return json({ ok: false, error: "Nothing to preview." }, 400);
    return json({ ok: true, html: brandedEmail({ body: body.body.slice(0, 8e3), cold: !!body.cold, businessName: String(body.business_name || "").slice(0, 120), origin: new URL(request.url).origin }) });
  }
  if (p === "/analyse" && m === "POST") {
    try {
      return json({ ok: true, report: await analyseWebsite(body.url, { pages: Math.min(Math.max(Number(body.pages) || 1, 1), 7) }) });
    } catch (e) {
      return json({ ok: false, error: e.message }, 400);
    }
  }
  if (p === "/mission" && m === "GET") return json({ ok: true, mission: await computeMission(env, await getSettings(env)) });
  if (seg[0] === "shifts" && seg[1] && seg[2] === "run" && m === "POST") {
    const settings = await getSettings(env);
    const shift = settings.shifts.find((s) => s.id === seg[1]);
    if (!shift) return json({ ok: false, error: "Unknown shift" }, 404);
    if (member402 && shift.department === FINANCE_HEAD) return json({ ok: false, error: financeNo(await instOwnerFirst(env)) }, 403); // v507 (R48b)
    const report = await runShift(env, shift, settings, (await localNow(env)).slot);
    return json({ ok: true, report: member402 && report ? { id: report.id || report.report_id || null, title: report.title, failed: report.failed, skipped: report.skipped } : report }); // v507 a team member gets its name, not its words
  }
  // v508 (R48c) the briefing and the weekly reviews are written for the owner, so a team member can't read one, or run one to read
  if (member402 && m === "POST" && ["/run/briefing", "/run/report", "/run/ceo"].includes(p)) { const o = await instOwnerFirst(env); return json({ ok: false, error: `The morning briefing and weekly reviews are written for ${o}, so only ${o} can run them.` }, 403); }
  if (p === "/run/briefing" && m === "POST") {
    const { report, stopped } = await dailyBriefing(env);
    return json({ ok: true, report: { id: report.id, title: report.title }, ...stopped ? { stopped: true } : {} }); // v510 the screen says it stopped early, not "ready"
  }
  if (p === "/run/report" && m === "POST") {
    if (!HEADS.includes(body.department)) return json({ ok: false, error: "Unknown department" }, 400);
    const row = await weeklyReportFor(env, body.department);
    return json({ ok: true, report: { id: row.id, title: row.title } });
  }
  if (p === "/run/ceo" && m === "POST") {
    const row = await ceoReview(env);
    return json({ ok: true, report: { id: row.id, title: row.title } });
  }
  return json({ ok: false, error: "Not found" }, 404);
}
async function chat2(env, { department = "chief_of_staff", thread_id, message, maxSteps, job_id, learn = true, member = null }) {
  if (!DEPARTMENTS[department]) return { ok: false, error: "Unknown department" };
  if (member && department === FINANCE_HEAD) throw reqErr(financeNo(await instOwnerFirst(env)), 403); // v507 (R48b)
  message = String(message || "").trim().slice(0, 8e3);
  if (!message) return { ok: false, error: "Empty message" };
  let thread;
  if (thread_id) [thread] = await select(env, "team_threads", `id=eq.${enc3(thread_id)}&limit=1`);
  // v507 (R48b) a team member carries on only a chat that is all their own: the head reads the whole chat back, and the owner's has
  // the owner's answers in it. Anything else starts a new one.
  if (thread && member) {
    const asks = await select(env, "team_messages", `thread_id=eq.${thread.id}&role=eq.user&order=created_at.asc&limit=1000&select=meta`);
    if (thread.department === FINANCE_HEAD || !asks.length || asks.length >= 1e3 || asks.some((x) => !member.id || !x.meta || x.meta.by !== member.id)) thread = null;
  }
  if (!thread) {
    [thread] = await insert(env, "team_threads", [{ department, title: message.slice(0, 80) }]);
  }
  await insert(env, "team_messages", [{ thread_id: thread.id, role: "user", content: message, ...(member ? { meta: { by: member.id, name: member.name } } : {}) }]);
  const history = await select(env, "team_messages", `thread_id=eq.${thread.id}&order=created_at.desc&limit=30&select=role,content`);
  const messages = normalise(history.reverse());
  const prevA = history.slice().reverse().filter((h) => h.role === "assistant").pop();
  const learnP = !learn ? Promise.resolve(null) : learnFromTy(env, message, { source: "chat", dept: thread.department, asked: prevA && /\?\s*$/.test(String(prevA.content || "").trim()) ? "The " + (DEPARTMENTS[thread.department]?.name || "team") + " had just asked: " + String(prevA.content).slice(-300) : "" }).catch(() => null);
  const { reply: reply0, run, stopped } = await runAgent(env, thread.department, { messages, threadId: thread.id, maxSteps, member, source: job_id ? "command_job" : "chat", run:job_id?{actions:[],deliverables:[],consulted:[],tools_used:[],job_id}:null });
  const ln84 = learnNote(await learnP), reply = reply0 + (ln84 ? "\n\n" + ln84 : "");
  const meta2 = { actions: run.actions, deliverables: run.deliverables, consulted: [...new Set(run.consulted)] };
  await insert(env, "team_messages", [{ thread_id: thread.id, role: "assistant", content: reply, meta: member ? { ...meta2, by: member.id, name: member.name } : meta2 }]);
  await update(env, "team_threads", `id=eq.${thread.id}`, { updated_at: now4() });
  return { ok: true, thread_id: thread.id, department: thread.department, reply, stopped, ...meta2 };
}
function normalise(rows) {
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.role === r.role) last.content += `

${r.content}`;
    else out.push({ role: r.role, content: r.content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}
// v510 (SHOULD 140) the profile when this is a client's own Command (an empty one when it can't be read), nothing on Studio's
async function reportClient(env) {
  const ic = await instGet(env).catch(() => null);
  return ic ? (ic.custom ? ic : null) : cmdIsClient(env) ? { custom: true } : null;
}
async function dailyBriefing(env) {
  const briefClient185 = !!(await reportClient(env));
  // v510 the date is the Command's own: a button can be pressed at any hour, when it may still be yesterday, or already tomorrow, in Brisbane
  const date = (/* @__PURE__ */ new Date()).toLocaleDateString("en-AU", { timeZone: await localTz(env), weekday: "long", day: "numeric", month: "long" });
  const { reply, run, stopped } = await runAgent(env, "chief_of_staff", {
    source: "morning_briefing",
    messages: [{
      role: "user",
      content: `It's the morning of ${date}. Write today's MORNING BRIEFING for the owner, using the briefing format in your playbook.
${briefClient185 ? "Get what you need yourself first (appointments, the inbox and replies waiting for approval, new enquiries and leads, mission progress). Never mention outreach, prospect hunts, demos or cold calls: this is the owner's own business." : "Get what you need yourself first (outreach_snapshot, call_list or leads, mission progress, appointments)."} Consult another head only if
something in their area looks urgent. Queue any follow-up that clearly needs doing today as an approval action. Keep it short: the owner reads it on their phone.`
    }]
  });
  const [row] = await insert(env, "team_reports", [{ department: "chief_of_staff", kind: "briefing", title: `Morning briefing \u2014 ${date}`, body: reply }]);
  if (reply && !stopped) await voiceBriefing(env, reply).catch((e) => console.error("voice briefing:", e.message));
  return { report: row, run, stopped };
}
var weekEnding = async (env) => (/* @__PURE__ */ new Date()).toLocaleDateString("en-AU", { timeZone: await localTz(env), day: "numeric", month: "short", year: "numeric" });
async function weeklyReportFor(env, id) {
  const d = DEPARTMENTS[id], ic = await reportClient(env);
  const date = await weekEnding(env);
  const { reply, stopped } = await runAgent(env, id, { source: "weekly_reports", messages: [{ role: "user", content: `${ic ? instWeekly(id, ic) : d.weekly}
The week ending ${date}. Use your tools for the real numbers.` }], depth: 1 });
  const [row] = await insert(env, "team_reports", [{ department: id, kind: "weekly", title: `${d.name} \u2014 week ending ${date}`, body: reply }]);
  if(stopped)throw Error(String(stopped).replace(/^Claude API error: /, "")); // v510 the owner reads this on the screen
  return row;
}
async function ceoReview(env) {
  const date = await weekEnding(env);
  const { reply, stopped } = await runAgent(env, "chief_of_staff", {
    source: "weekly_reports",
    messages: [{ role: "user", content: `${DEPARTMENTS.chief_of_staff.weekly}
The department heads have just saved their weekly reports \u2014 read them with get_recent_reports (kind weekly, include_body true) rather than re-consulting everyone.` }]
  });
  const [row] = await insert(env, "team_reports", [{ department: "chief_of_staff", kind: "weekly", title: `Weekly CEO review \u2014 week ending ${date}`, body: reply }]);
  if(stopped)throw Error(String(stopped).replace(/^Claude API error: /, "")); // v510 the owner reads this on the screen
  return row;
}
async function weeklyReports(env) {
  const results = {};
  const queue = [...HEADS];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const id = queue.shift();
      try {
        await weeklyReportFor(env, id);
        results[id] = "ok";
      } catch (e) {
        results[id] = e.message;
        console.error(`weekly ${id}:`, e.message);
      }
    }
  }));
  try {
    await ceoReview(env); results.ceo_review="ok";
  } catch (e) {
    results.ceo_review=e.message; console.error("weekly CEO:", e.message);
  }
  return results;
}
async function runShiftLegacy(env, shift, settings, slot = brisbaneNow().slot) {
  try {
    return await runShiftInner(env, shift, settings, slot);
  } catch (e) {
    const date = (/* @__PURE__ */ new Date()).toLocaleDateString("en-AU", { timeZone: (await localNow(env)).tz, weekday: "short", day: "numeric", month: "short" });
    const [row] = await insert(env, "team_reports", [{ department: shift.department, kind: "shift", subkind: shift.id, title: `${shift.label} FAILED (${date})`, body: `**This shift stopped with an error.**

- Error: ${String(e.message || e).slice(0, 600)}
- When: ${(/* @__PURE__ */ new Date()).toISOString()}

Anything saved before the error is still in Prospects and Approvals. If it keeps happening, send this report to your developer.` }]).catch(() => []);
    console.error(`shift ${shift.id}:`, e.message);
    return row ? { id: row.id, title: row.title, failed: true } : { failed: true, error: e.message };
  }
}
async function runShiftInner(env, shift, settings, slot) {
  let report;
  // v329 (red team R31) Studio's prospect hunts and other Studio-only shifts never run on a client's Command
  if (typeof cmdClientHiddenShift === "function" && cmdClientHiddenShift(env, shift)) return { id: null, title: (shift.label || shift.id) + ": not part of this Command", skipped: true };
  if (shift.kind === "hunt") {
    await reconcileProspects(env, { ghl: ghl_exports }).catch(() => {
    });
    const job = await startHunt(env, { source: shift.id });
    let j = job;
    for (let i = 0; i < 2 && j.status === "running"; i++) j = await huntStep(env, job.id);
    report = j.report_id ? { id: j.report_id, title: "Clinic hunt finished" } : { id: null, title: `Clinic hunt running: ${j.done || 0} of ${j.candidates?.length || 0} clinics done`, hunt_id: job.id };
  } else if (shift.kind === "briefing") {
    const briefing=await dailyBriefing(env);report=briefing.report;if(briefing.stopped)return {id:report.id,title:report.title,failed:true,error:briefing.stopped};
  } else if (shift.kind === "weekly") {
    const results=await weeklyReports(env);const failed=Object.values(results).some(x=>x!=="ok");const [summary]=await insert(env,"team_reports",[{department:"chief_of_staff",kind:"shift",subkind:"weekly_reports",title:failed?"Weekly reports need review":"Weekly reports complete",body:JSON.stringify(results,null,2)}]);if(failed)return {id:summary.id,title:summary.title,failed:true,error:"One or more weekly reports stopped. Review the saved summary."};report=summary;
  } else {
    const d = DEPARTMENTS[shift.department];
    let extra = "";
    if (shift.id === "import_review") {
      const imp = await manualImports(env, settings, 15).catch((e) => ({ error: e.message }));
      if (!imp.error && !imp.waiting) {
        const date2 = (/* @__PURE__ */ new Date()).toLocaleDateString("en-AU", { timeZone: (await localNow(env)).tz, weekday: "short", day: "numeric", month: "short" });
        return { id: null, title: `${shift.label}: nothing waiting (${date2})`, skipped: true };
      }
      if (imp.pending) extra = `

Waiting now (from manual_imports): ${JSON.stringify(imp.pending)}`;
    }
    let sp = shift.prompt;
    const ic = await instGet(env).catch(() => null);
    // v373 (R31b) a client copy runs each shift with its own prompt (instShiftPrompt, 024-team-instance)
    if (ic && ic.custom) sp = instShiftPrompt(shift, ic);
    const { reply, stopped } = await runAgent(env, shift.department, { source: shift.id, messages: [{ role: "user", content: `[Scheduled shift: ${shift.label}] ${sp}${extra}` }] });
    const date = (/* @__PURE__ */ new Date()).toLocaleDateString("en-AU", { timeZone: (await localNow(env)).tz, weekday: "short", day: "numeric", month: "short" });
    [report] = await insert(env, "team_reports", [{ department: d.id, kind: "shift", subkind: shift.id, title: `${shift.label}${stopped ? " (stopped early)" : ""} \u2014 ${date}`, body: reply }]);
    if(stopped)return {id:report.id,title:report.title,failed:true,error:stopped};
  }
  try {
    const fresh = await getSettings(env);
    await saveSetting(env, "shifts", fresh.shifts.map((s) => ({ id: s.id, enabled: s.enabled, hour: s.hour, days: s.days, last_run: s.id === shift.id ? slot : s.last_run || null })));
  } catch (e) {
    console.error("shift last_run:", e.message);
  }
  return report ? { ...report } : null;
}

// ── v102 AI cost saver ──
function cacheMore(body) {
  // v477 cache_tail: false (wsdAsk's last, forced "now save it" call) is never sent to Anthropic: it only stops the mark on
  // the end of the conversation, because nothing reads that cache again (the tool call ends the ask for this business).
  let tail = true;
  if (body && Object.prototype.hasOwnProperty.call(body, "cache_tail")) { const { cache_tail, ...rest } = body; tail = cache_tail !== false; body = rest; }
  try {
    const count = (x) => (JSON.stringify(x || "").match(/"cache_control"/g) || []).length;
    let n = count(body.system) + count(body.tools) + count(body.messages);
    if (n >= 4) return body;
    let out = body;
    if (Array.isArray(body.system) && body.system.length > 1) {
      const last = body.system[body.system.length - 1];
      const len = body.system.reduce((a, b) => a + String(b?.text || "").length, 0);
      if (last && last.type === "text" && last.text && !last.cache_control && len > 4000) { out = { ...out, system: [...body.system.slice(0, -1), { ...last, cache_control: { type: "ephemeral" } }] }; n++; }
    }
    const msgs = out.messages;
    if (tail && n < 4 && Array.isArray(msgs) && msgs.length >= 3) {
      const i = msgs.length - 1, m = msgs[i];
      const parts = typeof m.content === "string" ? (m.content ? [{ type: "text", text: m.content }] : null) : Array.isArray(m.content) ? m.content.slice() : null;
      if (parts && parts.length) {
        const j = parts.length - 1, lp = parts[j];
        if (lp && !lp.cache_control && ["text", "tool_result", "image", "document"].includes(lp.type) && !(lp.type === "text" && !lp.text)) {
          parts[j] = { ...lp, cache_control: { type: "ephemeral" } };
          out = { ...out, messages: [...msgs.slice(0, i), { ...m, content: parts }] };
          n++;
        }
      }
    }
    // v398 a web search call with no cache mark at all (short instructions, one question: the website demo's reviews
    // search, lead finders, no-website finder) sent every search round's results at full price. With one cache mark
    // in the request, the searches inside that call reuse what came before at a tenth of the price. The mark goes on
    // the last tool (fixed, before the question), so the instructions, tools and question are sent exactly as before.
    if (n === 0 && Array.isArray(out.tools) && out.tools.length && out.tools.some((t) => t && /^web_(search|fetch)_/.test(String(t.type || "")))) {
      const k = out.tools.length - 1, t = out.tools[k];
      if (t && typeof t === "object" && !t.cache_control) out = { ...out, tools: [...out.tools.slice(0, k), { ...t, cache_control: { type: "ephemeral" } }] };
    }
    return out;
  } catch { return body; }
}
var LEAN_HAIKU_SOURCES = /^(market_research|marketing_review|finance_check|client_health|brand_radar|systems_review|ops_health|weekly_reports|content_plan|team_leader|coach)/;
var LEAN_SKIP_SHIFTS = new Set(["prospect_hunt_pm", "prospect_hunt_eve"]);
var LEAN_FORTNIGHTLY = new Set(["market_research", "brand_radar", "authority_content", "email_nurture"]);
var leanFast = (env) => env.LEAN_MODEL || "claude-haiku-5-5";
async function leanState(env, { refresh = false } = {}) {
  const r = await select(env, "team_settings", "key=eq.ai_lean&select=value&limit=1").catch(() => []);
  const st = r?.[0]?.value || {};
  const mode = ["on", "off"].includes(st.mode) ? st.mode : "auto";
  const today = brisbaneNow().date;
  if (mode === "auto" && (refresh || st.checked !== today)) {
    const inst = await instGet(env).catch(() => null);
    if (inst?.custom || inst?.modules?.outreach === false) { st.revenue_30d = null; st.auto_lean = false; st.note = "client copy"; }
    else if (!env.STRIPE_SECRET_KEY) { st.revenue_30d = null; st.auto_lean = false; st.note = "Stripe not connected"; }
    else {
      try { const rv = await revenueSummary(env, 30); st.revenue_30d = Number(rv?.current?.net) || 0; st.auto_lean = st.revenue_30d <= 0; st.note = ""; }
      catch (e) { st.auto_lean = false; st.note = "couldn't read Stripe: " + String(e.message).slice(0, 100); }
    }
    st.checked = today;
    await saveSetting(env, "ai_lean", st).catch(() => {});
  }
  const lean = mode === "on" ? true : mode === "off" ? false : !!st.auto_lean;
  const cap = Number(st.bg_cap_usd) > 0 ? Number(st.bg_cap_usd) : lean ? 3 : 12;
  return { mode, lean, revenue_30d: st.revenue_30d ?? null, note: st.note || "", bg_cap_usd: cap, checked: st.checked || null };
}
// v263 the background AI daily cap's day starts at midnight in the Command's own time zone (Brisbane on Studio's own)
async function aiSpendToday(env) {
  const b = await localNow(env).catch(() => ({ ...brisbaneNow(), tz: "Australia/Brisbane" }));
  const start = new Date(b.tz === "Australia/Brisbane" ? Date.parse(b.date + "T00:00:00+10:00") : zoneDayStart(b.tz, b.date)).toISOString();
  const rows = await select(env, "team_usage", "created_at=gte." + encodeURIComponent(start) + "&select=cost_usd,source&limit=5000").catch(() => []);
  return Math.round(rows.reduce((a, x) => a + (Number(x.cost_usd) || 0), 0) * 100) / 100;
}
async function bgHeld(env) {
  const ls = await leanState(env).catch(() => ({ lean: false, bg_cap_usd: 12 }));
  const spent = await aiSpendToday(env).catch(() => 0);
  return { held: spent >= ls.bg_cap_usd, spent, ...ls };
}
function leanShiftSkip(id, lean, dateStr) {
  if (!lean) return false;
  if (LEAN_SKIP_SHIFTS.has(id)) return true;
  if (LEAN_FORTNIGHTLY.has(id)) { const d = new Date(Date.parse(dateStr + "T00:00:00Z")); const wk = Math.floor((d.getTime() / 864e5 + 3) / 7); return wk % 2 === 1; }
  return false;
}

async function runDueShifts(env, when = /* @__PURE__ */ new Date()) {
  const settings = await getSettings(env);
  // v258 a client's shifts run at their hour in the client's own time zone (Studio's own stay on Brisbane)
  const t = await localNow(env, when);
  const ls102 = await leanState(env).catch(() => ({ lean: false }));
  const ic276r = await instGet(env).catch(() => null); // v276 Studio-only shifts never run on a client copy
  // v455 (SHOULD 97) with the outreach Autopilot off, the scheduled prospect hunts don't run either (Ty can still run one by hand)
  const outOff455 = !ic276r?.custom && settings.shifts.some((s) => s.kind === "hunt" && s.enabled) && !(await outCfg(env).catch(() => ({ on: false }))).on;
  const due = settings.shifts.filter((s) => !(outOff455 && s.kind === "hunt") && (!ic276r?.custom || INST_SHIFTS_ON.includes(s.id)) && s.enabled && s.hour === t.hour && s.days.includes(t.dow) && s.last_run !== t.slot && !leanShiftSkip(s.id, ls102.lean, t.date) && !(s.monthly && Number(String(t.date).slice(8, 10)) > 7));
  const results = {};
  for (const s of due) {
    try {
      await runShift(env, s, settings, t.slot);
      results[s.id] = "ok";
    } catch (e) {
      results[s.id] = e.message;
      console.error(`shift ${s.id}:`, e.message);
    }
  }
  return { slot: t.slot, ran: results };
}
async function summary(env, { member = null } = {}) {
  const [pending0, reports0, briefing, autoToday] = await Promise.all([
    select(env, "team_actions", "status=eq.pending&type=neq.owner_task&select=id,department,type,title,params,created_at&order=created_at.desc&limit=100"),
    select(env, "team_reports", "select=department,kind,subkind,title,created_at" + (member ? ",thread_id,body" : "") + "&order=created_at.desc&limit=100"),
    member ? [] : select(env, "team_reports", "kind=eq.briefing&order=created_at.desc&limit=1"), // v508 (R48c) the briefing is written for the owner
    select(env, "team_actions", `auto=is.true&created_at=gte.${enc3(hoursAgo3(24))}&select=id`).catch(() => [])
  ]);
  // v506 (R48) a team member's counts and last reports leave out the owner's money cards and reports
  const pending = member ? pending0.filter((a) => !ownerOnlyCard(a)) : pending0, reports = member ? await memberReports(env, member, reports0) : reports0;
  const departments = publicDepartments().map((d) => {
    const last = reports.find((r) => r.department === d.id);
    return { ...d, pending_approvals: pending.filter((a) => a.department === d.id).length, last_report: last ? { title: last.title, at: last.created_at } : null };
  });
  const b = briefing[0];
  return {
    ok: true,
    pending_approvals: pending.length,
    autopilot_24h: autoToday.length,
    latest_briefing: b ? { id: b.id, title: b.title, at: b.created_at, preview: b.body.slice(0, 600) } : null,
    ...member ? { briefing_for: await instOwnerFirst(env) } : {},
    // v266 the place whose clock the brief and shifts run on (the client's own; Brisbane on Studio's own)
    place: tzPlace(await localTz(env).catch(() => "Australia/Brisbane")),
    departments
  };
}
async function health(env) {
  const out = { ok: Boolean(env.ANTHROPIC_API_KEY), claude: Boolean(env.ANTHROPIC_API_KEY), stripe_write: env.STRIPE_CAN_WRITE === "true", ghl: enabled(env), stripe: enabled2(env), web_search: env.ENABLE_WEB_SEARCH === "true" };
  try {
    await select(env, "team_memory", "limit=1&select=id");
    out.supabase_team_tables = true;
  } catch (e) {
    out.supabase_team_tables = false;
    out.ok = false;
    out.error = "Team tables missing: run supabase/002_team.sql";
  }
  out.departments = DEPARTMENT_IDS.length;
  out.ai_gateway = Boolean(aigTarget(env)) && Date.now() >= (globalThis.__sfAigDown || 0);
  // v241 (NICE 1): GoHighLevel and its booking calendars checked live for this Command (its own location and
  // calendars), not fixed values. A check that can't finish reads as not working, never as fine.
  const [live, cals] = await Promise.all([sgLive(env, "ghl").catch(() => false), calendarsFor(env).catch(() => [])]);
  out.ghl_live = !!live;
  out.calendars = Array.isArray(cals) ? cals.length : 0;
  out.ghl_calendar = out.ghl_live && out.calendars > 0;
  // v389 (SHOULD 74) voice: on whenever there's an OpenAI key; off for credit when OpenAI last refused a call for it
  out.voice = { on: !!env.OPENAI_API_KEY, ...(env.OPENAI_API_KEY ? await oaiCreditGet(env).catch(() => ({ credit_out: false })) : { credit_out: false }) };
  return out;
}
var slim = ({ candidates, ...j }) => ({ ...j, candidates: (candidates || []).map((c) => ({ name: c.business_name, state: c.state })) });



// v474 (SHOULD 100) What Command's GoHighLevel key (a Private Integration token) must be allowed to do. This one list is
// the Get set up step, the live check and the setup kit's list (test/ghl-permissions-100-v474.mjs holds the kit to it, and
// fails when a client's Command calls something in GoHighLevel that no line here covers). Scope names are GoHighLevel's own.
// plan: "phone" = the phone receptionist (Growth or the add-on), "growth" = Growth and up; no plan = every plan needs it.
// The live check (sgPerms) proves what the key can view; what it can edit can't be tested without changing something.
var GHL_PERMS = [
  { id: "contacts", label: "Contacts", access: "view and edit", scopes: ["contacts.readonly", "contacts.write"], why: "who wrote in, notes, tags and tasks" },
  { id: "conversations", label: "Conversations", access: "view and edit", scopes: ["conversations.readonly", "conversations.write"], why: "seeing new messages, and clearing cold sales pitches if you switch that on" },
  { id: "messages", label: "Conversation messages", access: "view and edit", scopes: ["conversations/message.readonly", "conversations/message.write"], why: "reading a conversation and sending what you approve" },
  { id: "calendars", label: "Calendars", access: "view and edit", scopes: ["calendars.readonly", "calendars.write"], why: "free times and opening hours" },
  { id: "events", label: "Calendar events", access: "view and edit", scopes: ["calendars/events.readonly", "calendars/events.write"], why: "bookings, moves and cancellations" },
  { id: "opportunities", label: "Opportunities", access: "view and edit", scopes: ["opportunities.readonly", "opportunities.write"], why: "your pipeline and quotes" },
  { id: "fields", label: "Custom fields", access: "view", scopes: ["locations/customFields.readonly"], why: "the extra details you keep on a contact" },
  { id: "tags", label: "Tags", access: "view", scopes: ["locations/tags.readonly"], why: "using the tags you already have" },
  { id: "workflows", label: "Workflows", access: "view", scopes: ["workflows.readonly"], why: "adding people to an automation when you approve it" },
  { id: "products", label: "Products", access: "view and edit", scopes: ["products.readonly", "products.write"], why: "changing a product when you approve it" },
  { id: "prices", label: "Product prices", access: "view and edit", scopes: ["products/prices.readonly", "products/prices.write"], why: "changing a price when you approve it" },
  { id: "invoices", label: "Invoices", access: "view", scopes: ["invoices.readonly"], why: "invoice reminders", plan: "growth" },
  { id: "voice", label: "Voice AI dashboard", access: "view", scopes: ["voice-ai-dashboard.readonly"], why: "your phone receptionist's calls", plan: "phone" }
];
var ghlPermLine = (x) => x.label + " (" + x.access + "): " + x.why + (x.plan ? ", on Growth and up" : "") + ". " + x.scopes.join(", ");
// ── v132 Get set up: a client's own guided onboarding. Every step is checked live (not just ticked),
// keys are pasted in the app (checked first, stored sealed in their own copy, never shown again),
// and Studio's console sees their progress over the fleet link (never their keys or data). ──
var SG_STEPS = [
  { id: "brand", title: "Your brand", why: "Your name, logo and colours on every screen.", how: "Settings › Brand & features: upload your logo and pick your colours.", go: "brand" },
  { id: "brief", title: "What your business does", why: "Your AI team works from this: services, prices and who you help.", how: "Settings › Brand & features › What the business does. Two or three sentences is plenty.", go: "brand" },
  { id: "faceid", title: "Face ID sign-in", why: "Signing in with your face or fingerprint, no passwords.", how: "Settings › Security › Add Face ID on this device.", go: "security" },
  { id: "team", title: "Your team", why: "Invite the people who'll use it, each with their own sign-in.", how: "Settings › Security › Invite someone. Just you? Tap “It's just me”.", go: "security", manual: "It's just me" },
  { id: "telegram", logos: ["telegram"], title: "Telegram on your phone", why: "Your morning brief, alerts and one-tap approvals.", how: "Paste your Telegram bot token below, then tap the link it gives you.", key: "telegram" },
  { id: "ghl", logos: ["ghl"], title: "Your CRM (GoHighLevel)", why: "So your AI can answer enquiries, follow up and book.", how: "In GoHighLevel: Settings › Private Integrations › Create, tick every permission below (GoHighLevel's own name is at the end of each line), then copy the token. Your Location ID is in Settings › Business Profile.", list: GHL_PERMS.map(ghlPermLine), key: "ghl" },
  // v235 (SHOULD 36a) the inbox webhook, email and Instagram are checked live from GoHighLevel, not just ticked
  { id: "inbox", logos: ["ghl"], title: "Instant replies (GoHighLevel webhook)", why: "Every new text, DM or email reaches your AI team the moment it arrives. Without it, an hourly check still catches them, just later.", how: "In GoHighLevel: Automation › Workflows › Create workflow › Start from scratch. Trigger: Customer Replied. Action: Webhook, method POST, paste the address below. Save and Publish, then text your business number once. This shows Done when that first message arrives.", hook: true, open: "https://app.gohighlevel.com/" },
  // v513 (SHOULD 147) the workflows that hand GoHighLevel's unsubscribed, complained and bounced email events to the same
  // address. No tick: each one shows only once it has really arrived with a contact on it (stopEventsSeen in 044)
  { id: "stops", logos: ["ghl"], title: "Unsubscribes, spam reports and bounces", why: "When someone unsubscribes from your emails, marks one as spam or their address stops working, your AI team stops sending to them. GoHighLevel has to tell your Command about it.", how: "In GoHighLevel, make three small workflows, one for each:", list: [
    "Automation › Workflows › Create workflow › Start from scratch. Trigger: Email Events, with the Event filter set to Unsubscribed.",
    "Action: Webhook, method POST, paste the address below. Under Custom Data, add an item: key event, value email_unsubscribed.",
    "Save and switch it to Publish. A test runs on a draft too, but a real unsubscribe doesn't.",
    "Make a second one the same way: Event set to Complained (spam), value email_complained.",
    "And a third: Event set to Bounced, value email_bounced.",
    "Check them: add a made-up contact in Contacts, then in each workflow tap Test Workflow, pick that contact and run it. Never pick a real customer: Command marks whoever you pick as someone to stop sending to. Delete the made-up contact afterwards.",
    "This shows Done when all three have reached your Command."
  ], hook: true, open: "https://app.gohighlevel.com/" },
  { id: "email", title: "Your email inbox (Gmail or Outlook)", why: "So your AI team sees and drafts replies to your emails too, in the same inbox as your texts. It never sends without your OK.", how: "In GoHighLevel: Settings › My Profile › Email (2-way sync) › choose Gmail or Outlook › Connect, then accept the permissions. Your email stays in your own Google or Microsoft account. This shows Done by itself when the first email arrives, or tick it once it's linked.", manual: "It's linked", logos: ["gmail", "outlook"], open: "https://app.gohighlevel.com/" },
  { id: "instagram", title: "Instagram and Facebook messages", why: "So your AI team drafts replies to your DMs in the same inbox. It never sends without your OK.", how: "In GoHighLevel: Settings › Integrations › Facebook & Instagram › Connect, log in, then tick your Facebook page and Instagram account (Instagram must be a business account linked to that page). This shows Done by itself when the first DM arrives, or tick it once it's connected.", manual: "It's connected", logos: ["instagram", "facebook"], open: "https://app.gohighlevel.com/" },
  { id: "google", title: "Google Calendar and Google reviews", why: "Bookings land in your own calendar, and your AI team can ask happy customers for Google reviews.", how: "In GoHighLevel: Settings › My Profile › Calendar connections › Google (or Outlook) › Connect. Then Settings › Integrations › Google Business Profile › Connect, so reviews come in.", manual: "Both linked", logos: ["gcal", "gbp"], open: "https://app.gohighlevel.com/" },
  { id: "stripe", logos: ["stripe"], title: "Payments (Stripe)", why: "So it can see what's paid and chase what isn't. Read-only: it can never move money.", how: "In Stripe: Developers › API keys › Create restricted key, set everything to Read, then copy the key (it starts rk_).", key: "stripe" },
  // v236 (SHOULD 36b) the phone receptionist step is a guided list of the GoHighLevel Voice AI steps and shows Done
  // by itself once the receptionist's first real call has reached this Command (manual tick kept as a fallback)
  { id: "phone", logos: ["ghl"], title: "Phone receptionist and missed-call text-back", why: "Your AI receptionist answers calls, books people in and passes on messages; every missed call gets a text back for your OK.", how: "Today › Phone calls › Phone script builder writes your receptionist from your brief and offers. Then in GoHighLevel:", list: [
    "AI Agents › Voice AI › Create agent, named after your business.",
    "Paste the Agent prompt from the script builder into the instructions box, and the Welcome message (AI speaks first).",
    "Knowledge Base › Create › Rich text: paste the Knowledge base text, and the When-to-use text into the agent's knowledge box.",
    "Actions: Appointment Booking (your calendar), Call transfer to your business line, Update contact fields (first name, last name, email), spam detection on.",
    "Deploy: your phone number, answer calls directly, your working hours.",
    "Post-call workflow: Webhook, method POST, the address below, with custom data event = call.",
    "Publish, then ring your number once. This shows Done when that first call reaches your Command."
  ], hook: true, go: "calls", open: "https://app.gohighlevel.com/", manual: "It's working" },
  { id: "website", title: "Chat on your website", why: "Visitors get answers and book at any hour.", how: "Settings › Brand & features › Website receptionist: copy the one line of code into your website (or send it to your web person). It answers in your brand colour from your offers. Tick it once you've seen it live.", manual: "It's on my website" },
  { id: "goal", title: "Your first goal", why: "Your team plans every week around it.", how: "Today › Goals: set what you want each week (for example 20 new bookings).", go: "goals" },
  { id: "test", title: "Try it", why: "Send it a test enquiry and see how it answers.", how: "Talk to it like a customer would: “Hi, do you have anything Thursday?”", go: "studio", manual: "I've tried it" }
];
async function sgLive(env, kind) {
  try {
    // v188 check with the scopes the setup step asks for (contacts and conversations), not locations.readonly,
    // which correctly made tokens don't have
    if (kind === "ghl") {
      if (!env.GHL_TOKEN || !env.GHL_LOCATION_ID) return false;
      const H = { headers: { Authorization: "Bearer " + env.GHL_TOKEN, Version: "2021-07-28", Accept: "application/json" }, signal: AbortSignal.timeout(8e3) };
      const loc = encodeURIComponent(env.GHL_LOCATION_ID);
      const a = await fetch("https://services.leadconnectorhq.com/contacts/?locationId=" + loc + "&limit=1", H);
      if (!a.ok) return false;
      const b = await fetch("https://services.leadconnectorhq.com/conversations/search?locationId=" + loc + "&limit=1", { ...H, headers: { ...H.headers, Version: "2021-04-15" } });
      return b.ok;
    }
    if (kind === "stripe") { const k = env.STRIPE_READ_KEY; if (!k) return false; const r = await fetch("https://api.stripe.com/v1/balance", { headers: { Authorization: "Bearer " + k }, signal: AbortSignal.timeout(8e3) }); return r.ok; }
    if (kind === "perms") return await sgPerms(env);
    if (kind === "channels") return await sgChannels(env);
    if (kind === "calendar") return await sgCalendar(env);
    if (kind === "telegram") { if (!env.TELEGRAM_BOT_TOKEN) return false; const r = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/getMe", { signal: AbortSignal.timeout(8e3) }); return !!(await r.json().catch(() => ({}))).ok; }
  } catch {}
  return false;
}
// v474 (SHOULD 100) Which permissions this Command's GoHighLevel key is missing, found by reading one small thing of each
// kind (this Command's own location only; nothing is written and nothing read is kept). Returns the ids:
// { missing, unchecked }, or null when there's no key, or when GoHighLevel refuses the key altogether (that isn't a
// missing permission). Only a clear "not allowed" counts as missing; a timeout, an outage or nothing there to read
// (no calendar, conversation or product yet) is unchecked, never missing.
async function sgPerms(env) {
  if (!env.GHL_TOKEN || !env.GHL_LOCATION_ID) return null;
  const loc = encodeURIComponent(env.GHL_LOCATION_ID), now = Date.now();
  const look = async (path, version = "2021-07-28") => {
    try {
      const r = await fetch("https://services.leadconnectorhq.com" + path, { headers: { Authorization: "Bearer " + env.GHL_TOKEN, Version: version, Accept: "application/json" }, signal: AbortSignal.timeout(8e3) });
      const t = await r.text().catch(() => ""); let j = {}; try { j = JSON.parse(t) || {}; } catch {}
      // the Workflows API being off for the whole account isn't something a tick on the key can fix
      const no = !/WORKFLOW_API_NOT_ENABLED/i.test(t) && (r.status === 401 || (r.status === 403 && /scope|authori[sz]|permission/i.test(t)));
      return { state: r.ok ? "ok" : no ? "missing" : "unchecked", j };
    } catch { return { state: "unchecked", j: {} }; }
  };
  const idOf = (list) => { const x = Array.isArray(list) ? list.find((y) => y && (y.id || y._id)) : null; return x ? encodeURIComponent(String(x.id || x._id)) : ""; };
  const none = { state: "unchecked", j: {} };
  const [contacts, conversations, calendars, opportunities, fields, tags, workflows, products, invoices, voice] = await Promise.all([
    look("/contacts/?locationId=" + loc + "&limit=1"),
    look("/conversations/search?locationId=" + loc + "&limit=1", "2021-04-15"),
    look("/calendars/?locationId=" + loc),
    look("/opportunities/pipelines?locationId=" + loc),
    look("/locations/" + loc + "/customFields"),
    look("/locations/" + loc + "/tags"),
    look("/workflows/?locationId=" + loc),
    look("/products/?locationId=" + loc + "&limit=1"),
    look("/invoices/?altId=" + loc + "&altType=location&limit=1&offset=0"),
    look("/voice-ai/dashboard/call-logs?locationId=" + loc + "&pageSize=1", "2021-04-15")
  ]);
  const conv = idOf(conversations.j.conversations), cal = idOf(calendars.j.calendars), prod = idOf(products.j.products);
  const [messages, events, prices] = await Promise.all([
    conv ? look("/conversations/" + conv + "/messages?limit=1", "2021-04-15") : none,
    cal ? look("/calendars/events?locationId=" + loc + "&calendarId=" + cal + "&startTime=" + now + "&endTime=" + (now + 864e5)) : none,
    prod ? look("/products/" + prod + "/price?locationId=" + loc) : none
  ]);
  const got = { contacts, conversations, messages, calendars, events, opportunities, fields, tags, workflows, products, prices, invoices, voice };
  if (!Object.values(got).some((x) => x.state === "ok")) return null;
  const ids = (state) => GHL_PERMS.filter((x) => got[x.id].state === state).map((x) => x.id);
  return { missing: ids("missing"), unchecked: ids("unchecked") };
}
// The missing ones this client's plan really uses, by name. A plan that can't be read never adds one.
async function sgPermsMissing(env, perms) {
  const out = [];
  for (const x of GHL_PERMS) {
    if (!perms || !Array.isArray(perms.missing) || !perms.missing.includes(x.id)) continue;
    let on = !x.plan;
    try { if (x.plan === "growth") on = PLAN_RANK[(await planRec(env)).plan] >= PLAN_RANK.growth; else if (x.plan) on = await planHas(env, x.plan); } catch {}
    if (on) out.push(x.label);
  }
  return out;
}
// v242 (36c) The booking calendar, checked live in this Command's own GoHighLevel: how many active booking
// calendars it has and how many real bookings they hold from 30 days back to 30 days ahead (cancelled ones don't
// count). GoHighLevel's API can't say whether a Google/Outlook calendar is synced or Google reviews are linked, so
// that part of the step stays the owner's tick; this only shows the evidence beside it. Any error means "not seen".
async function sgCalendar(env) {
  if (!env.GHL_TOKEN || !env.GHL_LOCATION_ID) return null;
  const cals = (await calendarsFor(env).catch(() => [])) || [];
  if (!cals.length) return { calendars: 0, bookings: 0 };
  const now = Date.now(), from = now - 30 * 864e5, to = now + 30 * 864e5;
  let bookings = 0, read = false;
  for (const c of cals.slice(0, 5)) {
    try {
      const d = await listEvents(env, from, to, c.id);
      read = true;
      bookings += ((d && d.events) || []).filter((e) => e && !/cancel|invalid|noshow|no_show/i.test(String(e.appointmentStatus || e.status || ""))).length;
    } catch {}
  }
  return read ? { calendars: cals.length, bookings } : null;
}
// v235 Which channels have really reached this Command's GoHighLevel inbox: an inbound email, an Instagram or
// Facebook DM. Read only, this Command's own location only; any error just means "not seen yet".
var SG_CH = { email: /email/i, instagram: /instagram|facebook|TYPE_IG|TYPE_FB/i };
async function sgChannels(env) {
  const out = { email: null, instagram: null };
  if (!env.GHL_TOKEN || !env.GHL_LOCATION_ID) return out;
  const H = { headers: { Authorization: "Bearer " + env.GHL_TOKEN, Version: "2021-04-15", Accept: "application/json" } };
  const base = "https://services.leadconnectorhq.com/conversations/search?locationId=" + encodeURIComponent(env.GHL_LOCATION_ID) + "&sort=desc&sortBy=last_message_date";
  const get = async (qs) => { try { const r = await fetch(base + qs, { ...H, signal: AbortSignal.timeout(8e3) }); if (!r.ok) return []; const j = await r.json().catch(() => ({})); return Array.isArray(j.conversations) ? j.conversations : []; } catch { return []; } };
  const when = (c) => { const t = typeof c.lastMessageDate === "number" ? c.lastMessageDate : Date.parse(c.lastMessageDate || c.dateUpdated || "") || 0; return t ? new Date(t).toISOString() : null; };
  const hit = (list, kind) => list.find((c) => SG_CH[kind].test(String(c.lastMessageType || "") + " " + String(c.type || "")) && (kind !== "email" || String(c.lastMessageDirection || "inbound").toLowerCase() === "inbound"));
  const [em, ig, any] = await Promise.all([get("&limit=20&lastMessageType=TYPE_EMAIL"), get("&limit=20&lastMessageType=TYPE_INSTAGRAM"), get("&limit=100")]);
  for (const [kind, list] of [["email", em], ["instagram", ig]]) { const c = hit(list, kind) || hit(any, kind); if (c) out[kind] = when(c) || "seen"; }
  return out;
}
async function setupGuideState(env, { live = true, origin = null } = {}) {
  const st = await secGet(env, "setup_guide").catch(() => null) || {};
  const raw = await secGet(env, "instance").catch(() => null) || {};
  const kb = await secGet(env, "instance_kb").catch(() => null) || {};
  const settings = await getSettings(env).catch(() => ({}));
  const M = await memLoad(env).catch(() => ({ users: [], invites: [] }));
  const people = (M.users || []).filter((u) => !u.disabled && u.id !== SUPPORT_ID);
  let goal = false; try { goal = !!(await goalCfg(env)); } catch {}
  let livec = st.live || {};
  if (live && (!st.live_at || Date.now() - st.live_at > 10 * 6e4)) {
    const [ghl, stripe, telegram, channels, calendar, perms] = await Promise.all(["ghl", "stripe", "telegram", "channels", "calendar", "perms"].map((k) => sgLive(env, k)));
    livec = { ghl, perms: perms && typeof perms === "object" ? perms : null, stripe, telegram, channels: channels && typeof channels === "object" ? channels : {}, calendar: calendar && typeof calendar === "object" ? calendar : null };
    await secPut(env, "setup_guide", { ...st, live: livec, live_at: Date.now() }).catch(() => {});
  }
  const manual = st.done || {};
  const ch = livec.channels || {};
  const permsMissing = await sgPermsMissing(env, livec.perms);
  let hookLast = null; try { hookLast = (await inboxHealth(env)).webhook_last || null; } catch {}
  // v513 (SHOULD 147) when each stop-sending email event last reached this Command
  let stops = {}; try { stops = stopEventsSeen(await emailStatsGet(env)); } catch {}
  const stopsIn = STOP_EVENTS.filter(([k]) => stops[k]), stopsOut = STOP_EVENTS.filter(([k]) => !stops[k]);
  // v236 the phone receptionist's latest real call in this Command's own records (trial calls are never saved)
  let phoneLast = null; try { phoneLast = (await select(env, "studio_command_records", "source=eq.call&external_key=like.voiceai*&select=occurred_at&order=occurred_at.desc&limit=1"))?.[0]?.occurred_at || null; } catch {}
  const day = (iso) => { const t = Date.parse(iso || ""); return t ? new Date(t).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" }) : ""; };
  const detail = {
    inbox: hookLast ? "GoHighLevel last handed a message over on " + day(hookLast) + "." : null,
    stops: stopsIn.length ? "GoHighLevel has told your Command about " + stopsIn.map(([k, name]) => name + (day(stops[k]) ? " (latest " + day(stops[k]) + ")" : "")).join(", ") + "." + (stopsOut.length ? " Still to come: " + stopsOut.map(([, name]) => name).join(", ") + "." : "") : null,
    email: ch.email ? "Emails are reaching your inbox" + (day(ch.email) ? " (latest " + day(ch.email) + ")" : "") + "." : null,
    instagram: ch.instagram ? "DMs are reaching your inbox" + (day(ch.instagram) ? " (latest " + day(ch.instagram) + ")" : "") + "." : null,
    phone: phoneLast ? "Your AI receptionist's calls are reaching your Command" + (day(phoneLast) ? " (latest " + day(phoneLast) + ")" : "") + "." : null,
    google: livec.calendar && livec.calendar.calendars ? "Checked in GoHighLevel: " + livec.calendar.calendars + " booking calendar" + (livec.calendar.calendars === 1 ? "" : "s") + " with " + livec.calendar.bookings + " booking" + (livec.calendar.bookings === 1 ? "" : "s") + " from the last 30 days to the next 30. Google sync and reviews can't be checked from here, so tick this once both are linked." : null
  };
  const check = {
    brand: !!(raw.colours?.primary || raw.assets_v),
    brief: String(raw.brief || "").trim().length >= 40 || (Array.isArray(kb.services) && kb.services.length > 0),
    faceid: people.some((u) => u.role === "owner" && (u.creds || []).length),
    team: people.length > 1 || (M.invites || []).some((x) => !x.existing) || !!manual.team,
    telegram: !!livec.telegram && !!settings.telegram?.chat_id,
    ghl: !!livec.ghl, stripe: !!livec.stripe,
    phone: !!phoneLast || !!manual.phone, website: !!manual.website, goal, test: !!manual.test, email: !!ch.email || !!manual.email, google: !!manual.google,
    inbox: !!hookLast, stops: !stopsOut.length, instagram: !!ch.instagram || !!manual.instagram
  };
  let hook = null; if (origin) { try { hook = origin + "/api/v1/inbox/ghl/" + await inboxKey(env); } catch {} }
  // v271 (NICE 14) a step for a feature the client's plan doesn't include (the phone receptionist on Core) is shown
  // locked with the plan it needs, and doesn't count: a Core client can still finish Get set up. Unreadable plan: shown as normal.
  const SG_PLAN = { phone: "phone" }, lockedIds = new Set();
  for (const [id, f] of Object.entries(SG_PLAN)) { let on = true; try { on = await planHas(env, f); } catch {} if (!on) lockedIds.add(id); }
  const steps = SG_STEPS.map(({ hook: wantsHook, ...x }) => lockedIds.has(x.id) ? { id: x.id, title: x.title, why: x.why, logos: x.logos, done: false, locked: true, plan_needed: PLAN_FEATURES[SG_PLAN[x.id]], plan_label: PLAN_LABEL[PLAN_FEATURES[SG_PLAN[x.id]]], lock_text: planNeedMsg(SG_PLAN[x.id]) } : ({ ...x, done: !!check[x.id], checked: detail[x.id] && x.id !== "google" && check[x.id] ? "live" : manual[x.id] ? "ticked" : null, detail: detail[x.id] || null, ...(x.id === "ghl" && permsMissing.length ? { missing: permsMissing } : {}), ...(wantsHook && hook ? { hook } : {}), connected_by: x.key && st.keys_by?.[x.key] ? st.keys_by[x.key] : null }));
  const counted = steps.filter((x) => !x.locked), done = counted.filter((x) => x.done).length;
  return { ok: true, steps, done, total: counted.length, complete: done === counted.length, next: (counted.find((x) => !x.done) || {}).title || null, dismissed: !!st.dismissed, started_at: st.started_at || null, telegram_bot: settings.telegram?.bot || null, telegram_linked: !!settings.telegram?.chat_id };
}
async function setupGuideRoute(p, m, body, env, request, url) {
  const J = (o, s = 200) => json(o, s);
  const mh = request.headers.get("x-sf-member") || "", owner = !mh || mh.split("|")[1] === "owner";
  if (p === "/setup-guide" && m === "GET") { const st = await secGet(env, "setup_guide").catch(() => null) || {}; if (!st.started_at) await secPut(env, "setup_guide", { ...st, started_at: new Date().toISOString() }).catch(() => {}); return J(await setupGuideState(env, { live: url.searchParams.get("fresh") !== "0", origin: url.origin })); }
  if (!owner) return J({ ok: false, error: "Only the owner can change the set-up." }, 403);
  if (p === "/setup-guide/tick" && m === "POST") {
    const id = String(body.id || ""); if (!SG_STEPS.some((x) => x.id === id && x.manual)) return J({ ok: false, error: "That step is checked automatically." }, 400);
    const st = await secGet(env, "setup_guide").catch(() => null) || {};
    await secPut(env, "setup_guide", { ...st, done: { ...(st.done || {}), [id]: body.done !== false } });
    return J(await setupGuideState(env, { live: false, origin: url.origin }));
  }
  if (p === "/setup-guide/dismiss" && m === "POST") { const st = await secGet(env, "setup_guide").catch(() => null) || {}; await secPut(env, "setup_guide", { ...st, dismissed: body.dismissed !== false }); return J({ ok: true }); }
  if (p === "/setup-guide/key" && m === "POST") {
    const kind = String(body.kind || ""), tok = String(body.token || "").trim(), who = mh ? decodeURIComponent(mh.split("|")[2] || "") : "Owner";
    if (!["ghl", "stripe", "telegram"].includes(kind)) return J({ ok: false, error: "Unknown connection." }, 400);
    if (!tok || tok.length > 400 || /\s/.test(tok)) return J({ ok: false, error: "Paste the whole key, with no spaces." }, 400);
    const set = {};
    if (kind === "stripe") {
      if (/^sk_live_/.test(tok)) return J({ ok: false, error: "That's your secret key, which can move money. Make a restricted key with Read access instead (it starts rk_live_)." }, 400);
      if (!/^rk_(live|test)_/.test(tok)) return J({ ok: false, error: "That doesn't look like a Stripe restricted key (it starts rk_live_)." }, 400);
      if (!await sgLive({ STRIPE_READ_KEY: tok }, "stripe")) return J({ ok: false, error: "Stripe didn't accept that key. Check it has Read access to Balance, then paste it again." }, 400);
      set.STRIPE_READ_KEY = tok;
    }
    if (kind === "ghl") {
      const loc = String(body.location_id || "").trim();
      if (!/^[A-Za-z0-9]{10,40}$/.test(loc)) return J({ ok: false, error: "Add your Location ID too (Settings › Business Profile in GoHighLevel)." }, 400);
      if (!await sgLive({ GHL_TOKEN: tok, GHL_LOCATION_ID: loc }, "ghl")) {
        const names = ((await sgLive({ GHL_TOKEN: tok, GHL_LOCATION_ID: loc }, "perms")) || {}).missing || [];
        const need = GHL_PERMS.filter((x) => names.includes(x.id) && (x.id === "contacts" || x.id === "conversations")).map((x) => x.label);
        return J({ ok: false, error: need.length ? "GoHighLevel knows that token, but it isn't allowed to read " + need.join(" or ") + ". Edit it in Settings › Private Integrations, tick every permission in the list above, save, then paste it again." : "GoHighLevel didn't accept that token for that Location ID. Check the token's permissions (the list above) and the ID, then try again." }, 400);
      }
      set.GHL_TOKEN = tok; set.GHL_LOCATION_ID = loc;
    }
    if (kind === "telegram") {
      if (!/^\d{5,15}:[A-Za-z0-9_-]{30,50}$/.test(tok)) return J({ ok: false, error: "That doesn't look like a Telegram bot token (it looks like 123456789:ABC...). Get it from @BotFather." }, 400);
      if (!await sgLive({ TELEGRAM_BOT_TOKEN: tok }, "telegram")) return J({ ok: false, error: "Telegram didn't accept that token. Copy it again from @BotFather." }, 400);
      set.TELEGRAM_BOT_TOKEN = tok;
    }
    const cur = await secGet(env, "client_keys").catch(() => null) || {};
    for (const [k, v] of Object.entries(set)) cur[k] = await seal(env, v);
    await secPut(env, "client_keys", cur);
    globalThis.__SF_CLIENT_KEYS = null;
    const st = await secGet(env, "setup_guide").catch(() => null) || {};
    await secPut(env, "setup_guide", { ...st, live_at: 0, keys_by: { ...(st.keys_by || {}), [kind]: { by: who, at: new Date().toISOString(), ends: tok.slice(-4) } } });
    await secLog(env, { actor: who, action: "key_connected", summary: `${who} connected ${({ ghl: "GoHighLevel", stripe: "Stripe (read-only)", telegram: "Telegram" })[kind]} (key ending ${tok.slice(-4)})` }).catch(() => {});
    const out = { ok: true, connected: kind, ends: tok.slice(-4) };
    if (kind === "telegram") { try { out.telegram = await setupTelegram({ ...env, ...set }, url.origin); } catch (e) { out.telegram_error = String(e.message).slice(0, 160); } }
    return J(out);
  }
  return null;
}
// For the Studio console: progress only (no keys, no data).
async function setupProgress(env) {
  if (!(await instGet(env).catch(() => ({}))).custom) return null;
  const s = await setupGuideState(env, { live: false }).catch(() => null);
  // v239 (36d) yes/no per channel for Studio's console: never message content, names or counts
  const ch = s ? Object.fromEntries(["inbox", "email", "instagram", "phone"].map((k) => [k, !!(s.steps.find((x) => x.id === k) || {}).done])) : null;
  const miss = s ? (s.steps.find((x) => x.id === "ghl") || {}).missing : null; // v474 permission names only
  return s ? { ...(miss && miss.length ? { ghl_missing: miss } : {}), done: s.done, total: s.total, next: s.next, started_at: s.started_at, stuck: s.steps.filter((x) => !x.done && !x.locked).map((x) => x.id), channels: ch } : null;
}
// Daily: a gentle nudge to the client if set-up has stalled for 2 days, and a heads-up to Studio (via the console).
async function setupNudge(env) {
  if (!(await instGet(env).catch(() => ({}))).custom) return CRON_NOT_DUE;
  const st = await secGet(env, "setup_guide").catch(() => null) || {};
  if (!st.started_at || Date.now() - Date.parse(st.started_at) < 2 * 864e5) return CRON_NOT_DUE;
  if (st.nudged_at && Date.now() - Date.parse(st.nudged_at) < 2 * 864e5) return CRON_NOT_DUE;
  const s = await setupGuideState(env, { live: true });
  if (s.complete) return { complete: true };
  await secPut(env, "setup_guide", { ...(await secGet(env, "setup_guide").catch(() => null) || {}), nudged_at: new Date().toISOString() });
  await notify(env, `🧭 <b>You're ${s.done} of ${s.total} steps set up</b>\nNext: ${esc2(s.next)}. Open Command › Settings › Get set up, or reply here if you're stuck and we'll help.`).catch(() => {});
  return { nudged: true, done: s.done };
}
