// src/038a-studio-app-screens.mjs
// v361 (58b8b16) Studio Flow's own sales screens inside the Command app, moved out of 038-app-assets so a client's app
// code (/app/app.js) no longer carries them: the Website Demo Studio, the business workspace record, the call demo card
// (send their Growth Pack while you talk) and the Growth screen (Growth Packs, call list, follow-ups, clinic scan).
// Each value is app code exactly as it was, and 038 slots it back into APP.js in its old place, so Studio's own app is
// unchanged. A client's build leaves this module out (scripts/client-build.mjs), each value becomes "" there, and those
// screens were never shown on a client copy anyway (they aren't on the v278 screen allow-list).
// Must come before 038-app-assets in src/ORDER (038 reads these values when it builds APP.js).
var STUDIO_APP_DEMOS = `  // Website Demo Studio (v40): find businesses, build demos, adjust by chat, Web Design Director, costs.
  let WD_TAB = 'find', WD_OPEN = null, WD_FILTER = 'all';
  const wdMoney = (n) => n == null ? '–' : '$' + Number(n).toFixed(Number(n) < 10 ? 2 : 0);
  const wdWhen = (v) => v ? new Date(v).toLocaleString('en-AU', { timeZone: APP_TZ_V, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const WD_STATUS = [['new', 'New'], ['building', 'Building…'], ['built', 'Demo built'], ['ready', 'Approved'], ['called', 'Called'], ['booked', 'Call booked'], ['won', 'Won'], ['skipped', 'Not now']];
  const wdStatusLabel = (s) => (WD_STATUS.find((x) => x[0] === s) || [s, s])[1];
  function wdMetrics(c) {
    // v177 the old cost estimates are gone from here: exact costs per lead live on the Costs screen.
    const m = [['Leads found', c.leads], ['Demos built', c.demos], ['Calls booked', c.booked]];
    return '<div class="wd-metrics">' + m.map(([k, v]) => '<div class="wf-glass"><span class="mu sm">' + esc(k) + '</span><strong>' + esc(v) + '</strong></div>').join('') + '<a class="wf-glass" href="#/business" style="text-decoration:none"><span class="mu sm">Exact AI cost per lead</span><strong>Business \u203a Costs \u2192</strong></a></div>';
  }
  function wdLeadCard(l) {
    const tel = String(l.phone || '').replace(/[^+0-9]/g, '');
    const built = !!l.token;
    return '<article class="wd-lead" data-lead="' + esc(l.id) + '"><div class="wd-lead-main"><div class="wd-lead-top"><h4>' + esc(l.name) + '</h4><span class="chip wd-st-' + esc(l.status) + '">' + esc(wdStatusLabel(l.status)) + '</span></div>' +
      '<p class="mu sm">' + esc([l.industry, l.suburb || l.area, l.rating ? l.rating + '★' + (l.reviews ? ' (' + l.reviews + ')' : '') : ''].filter(Boolean).join(' · ')) + ' · <a href="' + esc(l.website) + '" target="_blank" rel="noopener">' + esc(String(l.website).replace(/^https?:[/][/](www[.])?/, '').slice(0, 40)) + '</a></p>' +
      '<div class="wd-need"><span>Upgrade need</span><i><b style="width:' + Math.max(4, +l.score || 0) + '%"></b></i><em>' + esc(l.score || 0) + '</em></div>' +
      (l.signals && l.signals.length ? '<div class="wd-sig">' + l.signals.slice(0, 6).map((s) => '<span>' + esc(s) + '</span>').join('') + '</div>' : '') +
      (l.why ? '<p class="sm wd-why">' + esc(l.why) + '</p>' : '') + (l.error ? '<p class="sm" style="color:#fda4af">Last build failed: ' + esc(l.error) + '</p>' : '') +
      '<input class="in wd-note" placeholder="Notes from the call…" value="' + esc(l.note || '') + '"></div>' +
      '<div class="wd-lead-side">' + (tel ? '<a class="btn pri wd-call" href="tel:' + esc(tel) + '">Call ' + esc(l.phone) + '</a>' : '<span class="mu sm">No phone found</span>') +
      (built ? '<button class="btn" data-wd-open="' + esc(l.token) + '">Open demo in Studio</button>' : '<button class="btn pri" data-wd-build="' + esc(l.id) + '"' + (l.status === 'building' ? ' disabled' : '') + '>Yes, build demo</button>') +
      '<select class="in wd-status">' + WD_STATUS.filter((s) => s[0] !== 'building').map(([k, v]) => '<option value="' + k + '"' + (k === l.status ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
      '<span class="mu sm">Found ' + esc(wdWhen(l.found)) + ' · ' + wdMoney(l.cost_aud) + (l.demo_cost_aud ? ' + demo ' + wdMoney(l.demo_cost_aud) : '') + '</span></div></article>';
  }
  function wdFindTab(d) {
    const counts = {}; d.leads.forEach((l) => { counts[l.status] = (counts[l.status] || 0) + 1; });
    const shown = d.leads.filter((l) => WD_FILTER === 'all' ? l.status !== 'skipped' : l.status === WD_FILTER);
    return '<section class="wf-glass"><div class="wf-section-head"><div><h3>Find businesses with tired websites</h3><p class="mu sm">The AI searches, checks each website (mobile, age, SEO, booking, speed) and gets the phone number. You pick who gets a demo.</p></div></div>' +
      '<div class="wd-form"><div><label class="lab">Industry</label><input class="in" id="wdInd" placeholder="e.g. physio, childcare, plumbers, cafes"></div><div><label class="lab">Area</label><input class="in" id="wdArea" placeholder="e.g. Sunshine Coast, North Brisbane"></div><div><label class="lab">How many</label><select class="in" id="wdN"><option>5</option><option selected>8</option><option>12</option></select></div><button class="btn pri" id="wdFind">Find businesses</button></div>' +
      '<details class="wd-more"><summary>Or build a demo straight from a website</summary><div class="wd-form"><div><label class="lab">Website</label><input class="in" id="wdSite" placeholder="business.com.au"></div><div><label class="lab">Business name (optional)</label><input class="in" id="wdName"></div><div><label class="lab">Direction for the Director (optional)</label><input class="in" id="wdDir" placeholder="e.g. make it feel premium and calm"></div><button class="btn pri" id="wdBuild">Build demo</button></div></details><p class="mu sm" id="wdMsg"></p></section>' +
      '<section class="wf-glass"><div class="wf-section-head"><div><h3>Your call list</h3><p class="mu sm">Check them, say yes to build, then call with the demo ready.</p></div></div><div class="wf-filters">' + [['all', 'All active']].concat(WD_STATUS).map(([k, v]) => '<button class="btn sm' + (WD_FILTER === k ? ' pri' : ' ghost') + '" data-wd-filter="' + k + '">' + esc(v) + (k !== 'all' && counts[k] ? ' ' + counts[k] : '') + '</button>').join('') + '</div>' +
      (shown.length ? shown.map(wdLeadCard).join('') : '<div class="empty">No businesses here yet. Search above.</div>') + '</section>';
  }
  function wdDemosTab(d) {
    const row = (x) => '<div class="wd-row"><button class="wd-del" type="button" title="Delete this demo" aria-label="Delete demo for ' + esc(x.name) + '" data-wd-del="' + esc(x.token) + '" data-name="' + esc(x.name) + '">\u2715</button><button class="wd-demo" data-wd-open="' + esc(x.token) + '"><span><b>' + esc(x.name) + '</b><small class="mu">' + esc([x.industry, x.style && 'style: ' + x.style].filter(Boolean).join(' · ')) + '</small></span><span class="chip wd-st-' + esc(x.status) + '">' + esc(x.status === 'approved' ? 'Approved' : 'Draft') + '</span><span class="mu sm">' + esc(x.views || 0) + ' views · ' + esc(x.chats || 0) + ' chats · ' + wdMoney(x.cost_aud) + '</span></button></div>';
    const hand = '<section class="wf-glass"><div class="wf-section-head"><div><span class="wf-eyebrow">STUDIO BUILDS</span><h3>Built like Claude builds</h3><p class="mu sm">Hand-made homepages, written line by line by the top model to the Playball standard, then checked by a critic: real facts only, their own photos and reviews, mobile first, with the real AI receptionist. Preview links don’t alert you.</p></div></div>' +
      (d.studio_budget ? '<p class="sm sb-bud"><b>Built on interest:</b> ' + (d.studio_budget.on_interest ? 'on. Their Growth Pack has a “Design my new homepage” button: when they press it (or reply), Claude builds their concept with their own photos and the “your concept is ready” email goes to them automatically. Nothing is built up front for cold leads.' : 'off (concepts are built up front, the old way).') + ' <span class="mu">$' + esc(Number(d.studio_budget.spent_this_month || 0).toFixed(2)) + ' of $' + esc(d.studio_budget.monthly_aud) + ' used this month.</span> <button class="btn sm ghost" id="sbBudget">Change</button></p>' : '') +
      '<div class="wd-form sb-form"><div><label class="lab">Website</label><input class="in" id="sbSite" placeholder="business.com.au (or leave blank and give a name)"></div><div><label class="lab">Business name</label><input class="in" id="sbName" placeholder="optional if there’s a website"></div><div><label class="lab">Industry and area</label><input class="in" id="sbArea" placeholder="e.g. hair salon, Parramatta"></div><div><label class="lab">Your direction (optional)</label><input class="in" id="sbDir" placeholder="e.g. warm, premium, lead with online booking"></div><button class="btn pri" id="sbGo">Build it</button></div><p class="mu sm" id="sbMsg">Takes about 6 minutes and roughly $2 to $3 with photos. Keep this tab open while it builds.</p>' +
      d.hand_built.map((h) => '<div class="wd-demo"><span><b>' + esc(h.name) + '</b><small class="mu">' + (h.studio ? 'Studio build' + (h.status === 'researched' || h.status === 'photos' ? ' · not finished' : '') + (h.real_photos != null ? ' · ' + esc(h.real_photos) + ' own photos' + (h.concept_photos ? ' + ' + esc(h.concept_photos) + ' concept' : '') : '') + (h.cost_aud != null ? ' · $' + esc(Number(h.cost_aud).toFixed(2)) : '') : 'Hand-built') + ' · ' + esc(h.views || 0) + ' views · ' + esc(h.chats || 0) + ' chats' + (h.last_view ? ' · last opened ' + esc(wdWhen(h.last_view)) : '') + '</small></span>' + (h.studio && (h.status === 'researched' || h.status === 'photos') ? '<button class="btn sm pri" data-sb-finish="' + esc(h.slug) + '" data-st="' + esc(h.status) + '">Finish build</button>' : '<a class="btn sm" target="_blank" rel="noopener" href="' + esc(h.site) + '?preview=1">Homepage</a>' + (h.report ? '<a class="btn sm ghost" target="_blank" rel="noopener" href="' + esc(h.report) + '?preview=1">Report</a>' : '') + '<button class="btn sm ghost" data-wd-copyhand="' + esc(h.site) + '" data-report="' + (h.report ? '1' : '') + '">Copy link' + (h.report ? 's' : '') + '</button>') + '</div>').join('') + '</section>';
    // v177 tidy list: template demos already upgraded to a Studio build are listed above (not twice); ones nobody
    // has opened go in a folded "older" group.
    const upgraded = new Set((d.hand_built || []).filter((h) => h.studio && h.demo_token && h.status === 'built').map((h) => h.demo_token));
    const rest = d.demos.filter((x) => !upgraded.has(x.token));
    const active = rest.filter((x) => (x.views || 0) > 0 || (x.chats || 0) > 0);
    const quiet = rest.filter((x) => !((x.views || 0) > 0 || (x.chats || 0) > 0));
    return hand + '<section class="wf-glass"><div class="wf-section-head"><div><h3>Older template demos</h3><p class="mu sm">Made by the old template builder. Open one to preview or change it with the Director. Your own views (preview links) never trigger alerts.' + (upgraded.size ? ' ' + esc(upgraded.size) + ' of these have been upgraded to Studio builds (listed above).' : '') + '</p></div></div>' +
      (active.length ? '<p class="lab" style="margin:6px 0">Opened by the business</p>' + active.map(row).join('') : '') +
      (quiet.length ? '<details style="margin-top:10px"><summary class="sm"><b>Never opened (' + esc(quiet.length) + ')</b></summary>' + quiet.map(row).join('') + '</details>' : '') +
      (!rest.length ? '<div class="empty">No template demos left. New concepts are Studio builds.</div>' : '') + '</section>';
  }
  function wdTeamHtml(b) {
    const rv = b.reviews || [], avg = (k) => rv.length ? (rv.reduce((n, r) => n + (r.scores[k] || 0), 0) / rv.length).toFixed(1) : '\\u2013';
    const keys = [['conversion', 'Conversion'], ['copy', 'Copy'], ['mobile_type', 'Mobile & type'], ['proof', 'Proof'], ['originality', 'Originality']];
    const rt = b.retro;
    return '<section class="wf-glass wd-team"><div class="wf-section-head"><div><span class="wf-eyebrow">OUTREACH DESIGN TEAM</span><h3>' + esc((b.team_roster || []).length) + ' specialists, training each other</h3><p class="mu sm">The Creative Director designs each concept, then a panel critiques it and fixes the words before anyone sees it. The team writes lessons for each other, and every week the Results Analyst learns from which concepts got opened, replies and bookings.</p></div><button class="btn sm" id="wdRetro">Run the weekly retro now</button></div>' +
      '<div class="wd-roster">' + (b.team_roster || []).map((t) => '<span class="wd-role" title="' + esc(t.job) + '"><b>' + esc(t.name) + '</b><small>' + esc(t.job) + '</small></span>').join('') + '</div>' +
      '<div class="wd-scores">' + keys.map(([k, l]) => '<div><strong>' + esc(avg(k)) + '</strong><span class="mu xs">' + esc(l) + '</span></div>').join('') + '<div><strong>' + esc(rv.length) + '</strong><span class="mu xs">concepts reviewed</span></div></div>' +
      (rt ? '<p class="sm wd-retro"><b>Last retro (' + esc(wdWhen(rt.at)) + '):</b> ' + esc(rt.summary) + ' <span class="mu">' + esc(rt.concepts) + ' concepts \\u00B7 ' + esc(rt.sent) + ' sent \\u00B7 ' + esc(rt.opened) + ' opened \\u00B7 ' + esc(rt.booked) + ' booked</span></p>' : '') +
      '<h4 class="wd-tl-h">What the team has taught itself</h4>' + ((b.team || []).length ? '<ul class="wd-lessons">' + b.team.slice().reverse().map((l) => '<li><span>' + esc(l.text) + '<small class="mu"> \\u00B7 ' + esc(l.from || '') + ' ' + esc(wdWhen(l.at)) + '</small></span><button class="btn sm ghost" data-wd-rmteam="' + esc(l.id) + '">Remove</button></li>').join('') + '</ul>' : '<p class="mu sm">Nothing yet. Lessons appear as the panel reviews concepts and the retro reads the results.</p>') + '</section>';
  }
  function wdBrainTab(d) {
    const b = d.brain;
    return wdTeamHtml(b) + '<section class="wf-glass"><div class="wf-section-head"><div><span class="wf-eyebrow">WEB DESIGN DIRECTOR</span><h3>Your designer’s memory</h3><p class="mu sm">It learns from every change you ask for, every design you approve and every website you show it. These lessons shape every new demo.</p></div></div>' +
      '<div class="wd-form"><div style="flex:1"><label class="lab">Teach it something</label><input class="in" id="wdLesson" placeholder="e.g. Always use the real team photo in the hero when there is one"></div><button class="btn pri" id="wdAddLesson">Save lesson</button></div>' +
      (b.lessons.length ? '<ul class="wd-lessons">' + b.lessons.slice().reverse().map((l) => '<li><span>' + esc(l.text) + '<small class="mu"> · ' + esc(l.from || '') + ' ' + esc(wdWhen(l.at)) + '</small></span><button class="btn sm ghost" data-wd-rmlesson="' + esc(l.id) + '">Remove</button></li>').join('') + '</ul>' : '<p class="mu sm">No lessons yet.</p>') + '</section>' +
      '<section class="wf-glass"><h3>Learn a style from any website</h3><p class="mu sm">Show it a site you love (Awwwards, a competitor, a brand you admire). It profiles the look and adds it to its style library.</p><div class="wd-form"><div><label class="lab">Website</label><input class="in" id="wdRef" placeholder="https://…"></div><div style="flex:1.4"><label class="lab">What you like about it (optional)</label><input class="in" id="wdRefNote" placeholder="e.g. the huge type and slow image zooms"></div><button class="btn pri" id="wdLearn">Learn this style</button></div>' +
      '<div class="wd-styles">' + Object.entries(b.styles).map(([k, s]) => '<div class="wd-style learned"><b>' + esc(s.name) + '</b><span class="mu sm">' + esc(s.mood) + '</span><small class="mu">Learned from ' + esc(String(s.from || '').replace(/^https?:[/][/]/, '').slice(0, 40)) + '</small><button class="btn sm ghost" data-wd-rmstyle="' + esc(k) + '">Remove</button></div>').join('') +
      Object.entries(b.builtin).map(([k, s]) => '<div class="wd-style"><b>' + esc(s.name) + '</b><span class="mu sm">' + esc(s.mood) + '</span><small class="mu">Best for ' + esc(s.fits) + '</small></div>').join('') + '</div></section>' +
      (b.approved.length ? '<section class="wf-glass"><h3>Designs you approved</h3>' + b.approved.slice().reverse().map((a) => '<p class="sm"><b>' + esc(a.name || a.industry || '') + '</b> <span class="mu">' + esc(a.style) + ' · ' + esc(a.combo) + '</span></p>').join('') + '</section>' : '');
  }
  function wdCostsTab(d) {
    const c = d.costs;
    const rows = [['Finding businesses', wdMoney(c.finding_aud)], ['Building and adjusting demos', wdMoney(c.demos_aud)], ['Total', wdMoney(c.total_aud)], ['Businesses found', c.leads], ['Demos built', c.demos], ['Called', c.called], ['Calls booked', c.booked], ['Won', c.won], ['Cost per business found', wdMoney(c.per_lead_aud)], ['Cost per demo', wdMoney(c.per_demo_aud)], ['Cost per booked call', wdMoney(c.per_booked_call_aud)], ['Cost per new client', wdMoney(c.per_client_aud)], ['Demo views (prospects)', c.views], ['Receptionist chats (prospects)', c.chats]];
    return '<section class="wf-glass"><h3>What this costs</h3><p class="mu sm">AI costs only (searches, design, changes), in AUD. Mark leads as Called / Call booked / Won so the per-call numbers stay true.</p><table class="wd-table">' + rows.map(([k, v]) => '<tr><td>' + esc(k) + '</td><td>' + esc(v) + '</td></tr>').join('') + '</table></section>' +
      '<section class="wf-glass"><h3>Recent searches</h3>' + (d.searches.length ? '<table class="wd-table">' + d.searches.map((s) => '<tr><td>' + esc(s.industry) + ' · ' + esc(s.area) + '</td><td>' + esc(s.found) + ' found</td><td>' + wdMoney(s.cost_aud) + '</td><td class="mu">' + esc(wdWhen(s.at)) + '</td></tr>').join('') + '</table>' : '<p class="mu sm">None yet.</p>') + '</section>';
  }
  async function wdEditor(el, token) {
    el.innerHTML = '<section class="wf-glass">' + sk(380) + '</section>';
    const r = await team('/website-demos/' + token);
    if (!still('demos', el)) return;
    const x = r.demo;
    let view = 'site', width = 'desk';
    const src = () => (view === 'site' ? r.site : r.report) + '?preview=1&v=' + Date.now();
    el.innerHTML = '<section class="wf-glass wd-ed-head"><button class="btn sm ghost" id="wdBack">← All demos</button><div><span class="wf-eyebrow">WEBSITE DEMO · ' + esc(String(x.style || '').toUpperCase()) + '</span><h2>' + esc(x.name) + '</h2><p class="mu sm">' + esc(x.why || '') + '</p>' + (x.critique ? '<p class="sm wd-crit">Design team review: <b>' + esc(Math.round(Object.values(x.critique.scores).reduce((a, b) => a + b, 0) / 5 * 10) / 10) + '/10</b> \\u00B7 ' + esc(x.critique.applied) + ' fix' + (x.critique.applied === 1 ? '' : 'es') + ' made before you saw it</p>' : '') + '<p class="mu sm">' + esc(x.images) + ' photos from their site · ' + (x.reviews && x.reviews.rating ? esc(x.reviews.rating + '★ ' + (x.reviews.source || '')) + ' · ' : '') + esc((x.reviews && x.reviews.items || []).length) + ' real reviews · cost so far ' + wdMoney(x.cost_aud) + '</p></div>' +
      '<div class="acts"><button class="btn' + (x.status === 'approved' ? '' : ' pri') + '" id="wdApprove">' + (x.status === 'approved' ? 'Approved ✓ (undo)' : 'Approve to send') + '</button><button class="btn" id="wdCopy">Copy links</button><button class="btn" id="wdMine">My link (not tracked)</button><a class="btn ghost" target="_blank" rel="noopener" href="' + esc(r.site) + '?preview=1">Open full screen</a></div></section>' +
      '<div class="wd-ed"><section class="wf-glass wd-prev"><div class="wd-prev-bar"><div class="wf-filters" style="margin:0"><button class="btn sm pri" data-wd-view="site">Homepage</button><button class="btn sm ghost" data-wd-view="report">Leak report</button></div><div class="wf-filters" style="margin:0"><button class="btn sm pri" data-wd-w="desk">Desktop</button><button class="btn sm ghost" data-wd-w="phone">Phone</button><button class="btn sm ghost" id="wdFs">Full screen</button></div></div><div class="wd-frame-wrap"><iframe id="wdFrame" title="Demo preview" src="' + esc(src()) + '"></iframe></div></section>' +
      '<section class="wf-glass wd-chat"><h3>Talk to the Director</h3><p class="mu sm">Tell it what to change. It replies with its plan first, and nothing changes until you press Build it. Tap a section to point at it.</p><div class="wd-map" id="wdMap"></div><div class="wd-log" id="wdLog">' + (x.chat || []).map((c) => '<div class="wd-m ' + (c.r === 'ty' ? 'me' : 'ai') + '">' + esc(c.t) + '</div>').join('') + '</div>' +
      '<textarea class="in" id="wdAsk" rows="3" placeholder="e.g. Make the hero darker and more premium, use the playground photo, add a pinned ‘A day here’ section"></textarea><div class="acts"><button class="btn pri" id="wdSend">Send</button><button class="btn" id="wdIdeas">Give me ideas</button><button class="btn" id="wdRegen">Regenerate (new design)</button><button class="btn ghost" id="wdUndo"' + (x.versions ? '' : ' disabled') + '>Undo</button></div>' +
      '<div id="wdIdeaList">' + wdIdeasHtml(x.ideas) + '</div></section></div>';
    const frame = $('#wdFrame', el), log = $('#wdLog', el), ask = $('#wdAsk', el);
    log.scrollTop = log.scrollHeight;
    const wrap = $('.wd-frame-wrap', el);
    const fit = () => { if (width === 'desk' && wrap.clientWidth < 1280 && !(wrap.classList.contains('wd-full') && wrap.clientWidth < 760)) { const k = wrap.clientWidth / 1440; frame.style.width = '1440px'; frame.style.height = (wrap.clientHeight / k) + 'px'; frame.style.transform = 'scale(' + k + ')'; frame.style.transformOrigin = '0 0'; } else { frame.style.width = ''; frame.style.height = ''; frame.style.transform = ''; } };
    fit(); addEventListener('resize', fit);
    const fsX = document.createElement('button'); fsX.className = 'wd-fs-x'; fsX.type = 'button'; fsX.textContent = '\\u2715 Close full screen';
    const fsHome = document.createComment('wd-frame');
    const fsOff = () => { if (!wrap.classList.contains('wd-full')) return; wrap.classList.remove('wd-full'); fsX.remove(); fsHome.replaceWith(wrap); document.body.style.overflow = ''; setTimeout(fit, 60); };
    $('#wdFs', el).onclick = () => { wrap.before(fsHome); document.body.append(wrap); wrap.classList.add('wd-full'); wrap.append(fsX); document.body.style.overflow = 'hidden'; setTimeout(fit, 60); };
    addEventListener('hashchange', fsOff);
    fsX.onclick = fsOff;
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && wrap.classList.contains('wd-full')) fsOff(); });
    const reload = () => { frame.src = src(); };
    const busy = (on, msg) => { $$('#wdSend,#wdIdeas,#wdRegen,#wdUndo,#wdApprove', el).forEach((b) => b.disabled = on); if (msg) { const m = document.createElement('div'); m.className = 'wd-m ai wd-wait'; m.textContent = msg; log.append(m); log.scrollTop = log.scrollHeight; } if (!on) $$('.wd-wait', log).forEach((n) => n.remove()); };
    const say = (t, who) => { const m = document.createElement('div'); m.className = 'wd-m ' + who; m.textContent = t; log.append(m); log.scrollTop = log.scrollHeight; };
    $('#wdBack', el).onclick = () => { WD_OPEN = null; VIEWS.demos(el); };
    $$('[data-wd-view]', el).forEach((b) => b.onclick = () => { view = b.dataset.wdView; $$('[data-wd-view]', el).forEach((x2) => x2.className = 'btn sm ' + (x2 === b ? 'pri' : 'ghost')); reload(); });
    $$('[data-wd-w]', el).forEach((b) => b.onclick = () => { width = b.dataset.wdW; $$('[data-wd-w]', el).forEach((x2) => x2.className = 'btn sm ' + (x2 === b ? 'pri' : 'ghost')); wrap.classList.toggle('phone', width === 'phone'); setTimeout(fit, 420); });
    const run = async (path, body, wait, after) => {
      busy(true, wait);
      try { const res = await team('/website-demos/' + token + path, { method: 'POST', body: body || {}, long: true }); busy(false); after && after(res); reload(); }
      catch (e) { busy(false); say('Not done: ' + e.message, 'ai'); }
    };
    const showMap = (mp) => { const box = $('#wdMap', el); if (!box || !mp) return; box.innerHTML = mp.map((q) => '<button type="button" class="wd-sec' + (q.missing ? ' warn' : '') + '" data-wd-sec="' + q.n + '"><b>' + q.n + '</b><span>' + esc(q.type + (q.variant ? ' · ' + q.variant : '')) + '<small>' + esc(q.title) + '</small></span>' + (q.missing ? '<em>⚠ no photo</em>' : '') + '</button>').join(''); $$('[data-wd-sec]', box).forEach((b) => b.onclick = () => { const q = mp[+b.dataset.wdSec - 1]; let rest = ask.value; if (rest.startsWith('Section ') && rest.includes('): ')) rest = rest.split('): ').slice(1).join('): '); ask.value = 'Section ' + q.n + ' (' + q.type + '): ' + rest; ask.focus(); }); };
    const build = () => run('/build-plan', {}, 'Building only the agreed changes… (about 30–90 seconds)', (res) => { say(res.summary + ' · ' + wdMoney(res.cost_aud), 'ai'); showMap(res.map); $('#wdUndo', el).disabled = false; });
    const plan = (changes) => { const box = document.createElement('div'); box.className = 'wd-plan'; box.innerHTML = '<b class="sm">The plan</b>' + changes.map((c) => '<div class="wd-pl">' + (c.section ? 'Section ' + c.section : 'Brand') + ': ' + esc(c.what) + (c.new_photo || c.photo_url ? ' <small class="mu">(new photo)</small>' : '') + '</div>').join('') + '<div class="acts"><button class="btn pri sm" data-wd-build>Build it</button><button class="btn sm ghost" data-wd-tweak>Change something</button></div>'; log.append(box); log.scrollTop = log.scrollHeight; box.querySelector('[data-wd-build]').onclick = () => { box.remove(); build(); }; box.querySelector('[data-wd-tweak]').onclick = () => { box.remove(); ask.focus(); }; };
    const send = (text) => { if (!text) return; say(text, 'me'); ask.value = ''; $$('.wd-plan', log).forEach((n) => n.remove()); busy(true, 'Reading the page and thinking…'); team('/website-demos/' + token + '/talk', { method: 'POST', body: { message: text }, long: true }).then((res) => { busy(false); if (res.built) { say(res.summary + ' · ' + wdMoney(res.cost_aud), 'ai'); showMap(res.map); reload(); $('#wdUndo', el).disabled = false; return; } say(res.reply, 'ai'); if (res.rule_saved) say('Saved as a photo rule for every future demo: ' + res.rule_saved, 'ai'); showMap(res.map); if (res.ready && res.changes && res.changes.length) plan(res.changes); }).catch((e) => { busy(false); say('Not sent: ' + e.message, 'ai'); }); };
    showMap(x.map);
    if (x.pending && x.pending.changes && x.pending.changes.length) plan(x.pending.changes);
    $('#wdSend', el).onclick = () => send(ask.value.trim());
    ask.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(ask.value.trim()); });
    $('#wdRegen', el).onclick = () => { const extra = ask.value.trim(); say('Regenerate a new design' + (extra ? ': ' + extra : ''), 'me'); ask.value = ''; run('/regenerate', { message: extra }, 'Creating a completely new design… (about a minute)', (res) => say(res.summary + ' · ' + wdMoney(res.cost_aud), 'ai')); };
    $('#wdUndo', el).onclick = () => run('/undo', {}, 'Undoing…', () => say('Back to the previous version.', 'ai'));
    $('#wdIdeas', el).onclick = async () => { busy(true, 'Thinking like an Awwwards judge…'); try { const res = await team('/website-demos/' + token + '/ideas', { method: 'POST', body: {}, long: true }); busy(false); $('#wdIdeaList', el).innerHTML = wdIdeasHtml(res.ideas); bindIdeas(); } catch (e) { busy(false); say('No ideas this time: ' + e.message, 'ai'); } };
    const bindIdeas = () => $$('[data-wd-apply]', el).forEach((b) => b.onclick = () => send(b.dataset.wdApply));
    bindIdeas();
    $('#wdApprove', el).onclick = async () => { try { await team('/website-demos/' + token + '/approve', { method: 'POST', body: { on: x.status !== 'approved' } }); toast(x.status === 'approved' ? 'Back to draft' : 'Approved ✓ The Director will learn from this design', 'ok'); wdEditor(el, token); } catch (e) { toast(e.message, 'warn'); } };
    $('#wdMine', el).onclick = async () => { const t = r.ty_site || r.site; try { await navigator.clipboard.writeText(t); toast('Your link copied. Opening it never counts as the lead and never alerts you.', 'ok'); } catch { toast(t); } };
    $('#wdCopy', el).onclick = async () => { const t = 'Homepage concept: ' + r.site + '\\nLeak report: ' + r.report; try { await navigator.clipboard.writeText(t); toast('Links copied (these are the client links, views will alert you)', 'ok'); } catch { toast(t); } };
  }
  function wdIdeasHtml(ideas) {
    if (!ideas || !ideas.length) return '';
    return '<div class="wd-ideas"><b class="sm">Ideas from the Director</b>' + ideas.map((i) => '<div class="wd-idea"><span><b>' + esc(i.title) + '</b>' + (i.why ? '<small class="mu"> ' + esc(i.why) + '</small>' : '') + '</span><button class="btn sm" data-wd-apply="' + esc(i.instruction || i.title) + '">Apply</button></div>').join('') + '</div>';
  }
  VIEWS.demos = async (el) => {
    if (WD_OPEN) return wdEditor(el, WD_OPEN);
    el.innerHTML = '<section class="wf-glass">' + sk(140) + '</section>';
    const d = await team('/website-demos');
    if (!still('demos', el)) return;
    const tabs = [['find', 'Find businesses'], ['demos', 'Demos (' + (d.demos.length + d.hand_built.length) + ')'], ['brain', 'Web Design Director'], ['costs', 'Costs']];
    const body = WD_TAB === 'demos' ? wdDemosTab(d) : WD_TAB === 'brain' ? wdBrainTab(d) : WD_TAB === 'costs' ? wdCostsTab(d) : wdFindTab(d);
    el.innerHTML = '<section class="wf-glass wf-intro"><div><span class="wf-eyebrow">STUDIO FLOW · WEBSITE DEMO STUDIO</span><h2>Find them. Build it. Book the call.</h2><p class="mu">Full-motion concept homepages in each business’s own brand, with the AI receptionist we sell, their real reviews and a leak report. Nothing is sent without you.</p></div></section>' + wdMetrics(d.costs) +
      '<div class="wf-filters wd-tabs">' + tabs.map(([k, v]) => '<button class="btn' + (WD_TAB === k ? ' pri' : ' ghost') + '" data-wd-tab="' + k + '">' + esc(v) + '</button>').join('') + '</div>' + body;
    $$('[data-wd-tab]', el).forEach((b) => b.onclick = () => { WD_TAB = b.dataset.wdTab; VIEWS.demos(el); });
    $$('[data-wd-open]', el).forEach((b) => b.onclick = () => { WD_OPEN = b.dataset.wdOpen; wdEditor(el, WD_OPEN); });
    $$('[data-wd-del]', el).forEach((b) => b.onclick = async (e) => { e.stopPropagation(); if (!confirm('Delete the demo for ' + b.dataset.name + '? Its links stop working.')) return; b.disabled = true; try { await team('/website-demos/' + b.dataset.wdDel, { method: 'DELETE' }); b.closest('.wd-row').remove(); toast('Demo deleted', 'ok'); } catch (x) { b.disabled = false; toast(x.message, 'bad'); } });
    $$('[data-wd-copyhand]', el).forEach((b) => b.onclick = async () => { const s0 = b.dataset.wdCopyhand, t = 'Homepage: ' + s0 + (b.dataset.report ? '\\nReport: ' + s0 + '/report' : ''); try { await navigator.clipboard.writeText(t); toast('Links copied', 'ok'); } catch { toast(t); } });
    $$('[data-wd-filter]', el).forEach((b) => b.onclick = () => { WD_FILTER = b.dataset.wdFilter; VIEWS.demos(el); });
    // v164 Studio builds: research first (about a minute), then the page is written and reviewed (a few minutes).
    const sbMsg = $('#sbMsg', el);
    const sbFinish = async (slug, btn, st) => { if (btn) btn.disabled = true; try { if (st !== 'photos') { if (sbMsg) sbMsg.textContent = 'Finding their own photos (website, booking pages, listings) and checking each one by eye. If there aren’t enough, making premium concept photos…'; const ph = await team('/studio-builds/' + slug + '/photos', { method: 'POST', body: {}, long: true }); toast(ph.real + ' of their own photos' + (ph.concept ? ' + ' + ph.concept + ' concept photos' : ''), 'ok'); } } catch (e) { if (sbMsg) sbMsg.textContent = 'Photos step stopped: ' + e.message + ' Building with what we have.'; } if (sbMsg) sbMsg.textContent = 'Designing and writing the page, then a critic checks it. This takes a few minutes…'; try { const r = await team('/studio-builds/' + slug + '/build', { method: 'POST', body: {}, long: 'xl' }); toast('Built: ' + r.name, 'ok'); if (sbMsg) sbMsg.innerHTML = 'Done. <a target="_blank" rel="noopener" href="' + esc(r.preview) + '">Open ' + esc(r.name) + '</a>' + (r.review && r.review.applied ? ' (the critic made ' + esc(r.review.applied) + ' fixes)' : '') + (r.cost_aud != null ? ' · cost $' + esc(Number(r.cost_aud).toFixed(2)) : ''); bust('demos'); setTimeout(() => VIEWS.demos(el), 1200); } catch (e) { if (sbMsg) sbMsg.textContent = 'The build stopped: ' + e.message + ' You can press Finish build to try that step again.'; if (btn) btn.disabled = false; } };
    $$('[data-sb-finish]', el).forEach((b) => b.onclick = () => sbFinish(b.dataset.sbFinish, b, b.dataset.st));
    const sbB = $('#sbBudget', el);
    if (sbB) sbB.onclick = async () => { const cur = d.studio_budget || {}; const v = prompt('Monthly budget for automatic Studio builds, in dollars (0 turns automatic builds off):', String(cur.monthly_aud == null ? 50 : cur.monthly_aud)); if (v == null) return; const n = Math.max(0, Math.round(+v || 0)); try { await team('/studio-builds/settings', { method: 'POST', body: { monthly_aud: n, on_interest: true } }); toast('Budget set to $' + n + ' a month', 'ok'); VIEWS.demos(el); } catch (e) { toast(e.message, 'warn'); } };
    const sbGo = $('#sbGo', el);
    if (sbGo) sbGo.onclick = async () => {
      const website = $('#sbSite', el).value.trim(), name = $('#sbName', el).value.trim(), area = $('#sbArea', el).value.trim(), direction = $('#sbDir', el).value.trim();
      if (!website && !name) return toast('Add a website, or a business name', 'warn');
      sbGo.disabled = true; sbMsg.textContent = 'Reading their site, photos, reviews and what’s holding it back…';
      try { const r = await team('/studio-builds', { method: 'POST', body: { website, name, industry: area, area, direction }, long: true }); await sbFinish(r.slug, null, 'researched'); } catch (e) { sbMsg.textContent = 'Couldn’t start: ' + e.message; }
      sbGo.disabled = false;
    };
    const msg = $('#wdMsg', el);
    const long = async (btn, path, body, wait, done) => { btn.disabled = true; const t = btn.textContent; btn.textContent = wait; if (msg) msg.textContent = ''; try { const r = await team(path, { method: 'POST', body, long: true }); done && done(r); } catch (e) { toast(e.message, 'warn'); if (msg) msg.textContent = 'Not done: ' + e.message; btn.disabled = false; btn.textContent = t; } };
    const f = $('#wdFind', el);
    if (f) f.onclick = () => { const industry = $('#wdInd', el).value.trim(), area = $('#wdArea', el).value.trim(); if (!industry || !area) return toast('Add an industry and an area', 'warn'); long(f, '/website-demos/find', { industry, area, count: +$('#wdN', el).value }, 'Searching and checking sites… (1–2 min)', (r) => { toast('Found ' + r.found + ' businesses · ' + wdMoney(r.cost_aud), 'ok'); WD_FILTER = 'new'; VIEWS.demos(el); }); };
    const bb = $('#wdBuild', el);
    if (bb) bb.onclick = () => { const website = $('#wdSite', el).value.trim(); if (!website) return toast('Add a website', 'warn'); long(bb, '/website-demos', { website, name: $('#wdName', el).value.trim() || undefined, direction: $('#wdDir', el).value.trim() || undefined }, 'Building… (about 2 minutes)', (r) => { toast('Demo ready · ' + wdMoney(r.cost_aud), 'ok'); WD_OPEN = r.token; wdEditor(el, r.token); }); };
    $$('[data-wd-build]', el).forEach((b) => b.onclick = () => long(b, '/website-demos/leads/' + b.dataset.wdBuild + '/build', {}, 'Building… (about 2 min)', (r) => { toast('Demo ready for ' + r.name + ' · ' + wdMoney(r.cost_aud), 'ok'); VIEWS.demos(el); }));
    $$('.wd-lead', el).forEach((card) => {
      const id = card.dataset.lead;
      $('.wd-status', card).onchange = async (e) => { try { await team('/website-demos/leads/' + id, { method: 'POST', body: { status: e.target.value } }); toast('Saved', 'ok'); VIEWS.demos(el); } catch (er) { toast(er.message, 'warn'); } };
      $('.wd-note', card).onchange = async (e) => { try { await team('/website-demos/leads/' + id, { method: 'POST', body: { note: e.target.value } }); toast('Note saved', 'ok'); } catch (er) { toast(er.message, 'warn'); } };
    });
    const al = $('#wdAddLesson', el);
    if (al) al.onclick = async () => { const t = $('#wdLesson', el).value.trim(); if (!t) return; try { await team('/website-demos/brain', { method: 'POST', body: { add: t } }); toast('Lesson saved', 'ok'); VIEWS.demos(el); } catch (e) { toast(e.message, 'warn'); } };
    $$('[data-wd-rmlesson]', el).forEach((b) => b.onclick = async () => { await team('/website-demos/brain', { method: 'POST', body: { remove: b.dataset.wdRmlesson } }).catch(() => {}); VIEWS.demos(el); });
    $$('[data-wd-rmteam]', el).forEach((b) => b.onclick = async () => { await team('/website-demos/brain', { method: 'POST', body: { remove_team: b.dataset.wdRmteam } }).catch(() => {}); VIEWS.demos(el); });
    const rtb = $('#wdRetro', el); if (rtb) rtb.onclick = async () => { rtb.disabled = true; rtb.textContent = 'Reviewing results\\u2026'; try { const r = await team('/website-demos/retro', { method: 'POST', body: {}, long: true }); toast(r.skipped ? 'Not enough concepts yet' : 'Retro done', 'ok'); VIEWS.demos(el); } catch (e) { toast(e.message, 'bad'); rtb.disabled = false; } };
    $$('[data-wd-rmstyle]', el).forEach((b) => b.onclick = async () => { await team('/website-demos/brain', { method: 'POST', body: { remove_style: b.dataset.wdRmstyle } }).catch(() => {}); VIEWS.demos(el); });
    const ls = $('#wdLearn', el);
    if (ls) ls.onclick = () => { const url = $('#wdRef', el).value.trim(); if (!url) return toast('Add a website', 'warn'); long(ls, '/website-demos/learn', { url, note: $('#wdRefNote', el).value.trim() }, 'Studying the site…', (r) => { toast('Learned: ' + (r.style && r.style.name || 'new style') + ' · ' + wdMoney(r.cost_aud), 'ok'); VIEWS.demos(el); }); };
  };`;
var STUDIO_APP_BUSINESS = `  function workflowRecordHtml(d) {
    const p=d.prospect,c=d.client;
    const tel=String(p.phone||'').replace(/[^+\\d]/g,'');
    const stages=['Researched','Growth Pack ready','Contacted','Pack sent / Awaiting decision-maker','Tried their front desk','Appointment recorded','Client setup','Pilot payment recorded','Live receptionist'];
    const stageIndex=stages.indexOf(d.stage);
    const source=String(p.source_url||'');const safeSource=/^https?:\\/\\//i.test(source)?source:'';
    return '<section class="wf-glass wf-intro"><div><a class="mu sm" href="#/today">← Today</a><h2>'+esc(p.business_name)+'</h2><div class="meta"><span class="chip c">'+esc(d.stage)+'</span><span class="mu sm">'+esc(p.contact_name||p.decision_maker||'Contact name not saved')+(p.contact_role?' · '+esc(p.contact_role.replace(/_/g,' ')):'')+'</span></div></div><div class="acts">'+(tel?'<a class="btn pri" href="tel:'+esc(tel)+'">Call '+esc(p.phone)+'</a>':'')+'<button class="btn" data-wf-next>Set next step</button><button class="btn ghost" data-wf-contact>Edit contact</button></div></section>'+workflowWarnings(d)+
      '<div class="wf-stages" aria-label="Recorded business stage">'+stages.map((stage,i)=>'<span class="'+(i===stageIndex?'on':'')+'"'+(i===stageIndex?' aria-current="step"':'')+'>'+esc(stage)+'</span>').join('')+'</div><p class="mu sm wf-caption">The highlighted stage comes from Studio records. An appointment outcome does not create a calendar booking; live status does not verify a paid subscription.</p>'+
      '<div class="wf-columns"><div class="wf-main"><section class="wf-glass" data-id="'+esc(p.id)+'"><h3>Contact &amp; Growth Pack</h3><p class="mu sm pv">'+esc(p.email||'No email saved')+(p.phone?' · '+esc(p.phone):'')+'</p>'+(d.demo?'<div class="acts"><a class="btn sm" href="'+esc(d.demo.url)+'?preview=1" target="_blank" rel="noopener">Preview Growth Pack</a>'+(d.demo.desk_url?'<a class="btn sm ghost" href="'+esc(d.demo.desk_url)+'?preview=1" target="_blank" rel="noopener">Front desk</a>':'')+'</div>':'')+callDemoCard({...p,demo:d.demo})+'</section>'+
      '<section class="wf-glass"><div class="wf-section-head"><h3>Call outcome</h3></div><p class="mu sm">Save what happened. Appointment booked records an arrangement you made; it does not create a booking or send an email.</p><label class="lab" for="wf-call-note">Call notes</label><textarea class="in" id="wf-call-note" rows="3" maxlength="2000">'+esc(p.call_notes||'')+'</textarea><div class="acts wf-outcomes">'+[['awaiting_decision_maker','Pack sent / Awaiting decision-maker'],['interested','Interested (confirmed)'],['booked','Appointment booked'],['voicemail','Voicemail'],['no_answer','No answer'],['not_interested','Not interested']].map(([v,l])=>'<button class="btn sm" data-wf-outcome="'+v+'">'+l+'</button>').join('')+'</div></section>'+
      '<section class="wf-glass"><div class="wf-section-head"><h3>Business timeline</h3><button class="btn sm" data-wf-note>Add note</button></div><p class="mu sm">'+esc(d.history_note)+'</p><ol class="wf-timeline">'+(d.events.length?d.events.map(e=>'<li><time>'+esc(workflowDate(e.at))+'</time><h4>'+esc(e.title)+'</h4><p>'+esc(e.text)+'</p></li>').join(''):'<li>No recorded activity yet.</li>')+'</ol></section></div>'+
      '<aside class="wf-aside"><section class="wf-glass"><h3>Your next steps</h3><p class="mu sm">Personal reminders. They do not send messages automatically.</p>'+(d.tasks.length?d.tasks.map(t=>'<article class="wf-reminder"><b>'+esc(t.title)+'</b><span class="chip">'+esc(workflowDate(t.due_at))+'</span><p class="mu sm">'+esc(t.details)+'</p><div class="acts"><button class="btn sm ok" data-wf-done="'+esc(t.id)+'">Done</button><button class="btn sm ghost" data-wf-cancel="'+esc(t.id)+'">Cancel</button></div></article>').join(''):'<p class="mu sm">No reminder set. Record the next step before leaving the call.</p>')+'<button class="btn" data-wf-next>Set next step</button></section>'+
      '<section class="wf-glass"><h3>Research &amp; delivery</h3><p class="mu sm">'+esc(p.evidence||'No research observation saved.')+'</p>'+(safeSource?'<a class="btn sm ghost" href="'+esc(safeSource)+'" target="_blank" rel="noopener">Open source</a>':'')+(c?'<p class="sm">Receptionist: '+esc(c.status)+'</p><a class="btn" href="#/clients/'+esc(c.id)+'">Open client setup</a>':'<p class="mu sm">No linked receptionist client record yet.</p><a class="btn sm" href="#/clients">Open clients</a>')+'</section></aside></div><p class="mu sm" data-wf-result role="status" aria-live="polite"></p>';
  }
  async function workflowEdit(el,d,mode) {
    const p=d.prospect;
    const local=new Date(Date.now()+864e5+10*36e5).toISOString().slice(0,16);
    const fields=mode==='contact'?[{id:'contact_name',label:'Contact name',value:p.contact_name||p.decision_maker||''},{id:'email',label:'Email',type:'email',value:p.email||''},{id:'phone',label:'Phone',type:'tel',value:p.phone||''}]:mode==='note'?[{id:'details',label:'Business note',type:'textarea',required:true}]:[{id:'kind',label:'Next step',type:'select',value:'follow_up',options:[['follow_up','Follow up'],['send_demo','Send their Growth Pack'],['task','Other task']]},{id:'due',label:'Date and time (Brisbane)',type:'datetime-local',value:local,required:true},{id:'details',label:'What did you agree to do?',type:'textarea',required:true}];
    const values=await modal({title:mode==='contact'?'Edit contact':mode==='note'?'Add business note':'Set next step',text:mode==='contact'?'Updates Studio contact details. Sending a demo still requires their permission.':mode==='next_step'?'This saves a personal reminder. It does not send an email.':'Save context for the next conversation.',fields,ok:'Save'});
    if(!values||!still('business',el))return;
    const payload={...values,mode,request_id:crypto.randomUUID()};if(mode==='next_step')payload.due_at=values.due+':00+10:00';
    try {await team('/business/'+encodeURIComponent(p.id),{method:'POST',body:payload});bust('calls','prospects','pending','summary');await VIEWS.business(el);}catch(e){const result=$('[data-wf-result]',el);if(result)result.textContent='Not saved: '+e.message;toast(e.message,'bad');}
  }
  VIEWS.business=async el=>{
    const id=ROUTE.arg;
    el.innerHTML='<section class="wf-glass">'+sk(120)+'</section>';
    if(!id){
      const d=await team('/workday');if(!still('business',el))return;
      el.innerHTML='<section class="wf-glass wf-intro"><div><span class="wf-eyebrow">YOUR BUSINESS WORKSPACE</span><h2>Find the full story.</h2><p class="mu">Open a business to call, send its demo, save a reminder and see its timeline.</p></div><a class="btn" href="#/today">Back to Today</a></section>'+workflowWarnings(d)+'<section class="wf-glass"><label class="lab" for="wf-search">Find by business, contact or email</label><input class="in" id="wf-search" type="search" placeholder="Start typing…"><div class="wf-directory" data-wf-directory></div></section>';
      const paint=()=>{const query=$('#wf-search',el).value.toLowerCase();const rows=d.businesses.filter(p=>[p.business_name,p.decision_maker,p.email].join(' ').toLowerCase().includes(query));$('[data-wf-directory]',el).innerHTML=rows.length?rows.map(p=>'<a class="wf-workitem" href="#/business/'+encodeURIComponent(p.id)+'"><span class="grow"><b>'+esc(p.business_name)+'</b><span class="mu sm wf-block">'+esc(p.decision_maker||p.email||'Contact details to confirm')+'</span></span><span class="chip">'+esc(p.stage)+'</span></a>').join(''):'<p class="mu">No matching businesses'+(d.complete?'.':'; some records could not load.')+'</p>';};
      $('#wf-search',el).addEventListener('input',paint);paint();return;
    }
    const d=await team('/business/'+encodeURIComponent(id));if(!still('business',el)||ROUTE.arg!==id)return;
    el.innerHTML=workflowRecordHtml(d);bindCallDemoMail(el);
    $$('[data-wf-next]',el).forEach(b=>b.onclick=()=>workflowEdit(el,d,'next_step'));
    $('[data-wf-note]',el).onclick=()=>workflowEdit(el,d,'note');$('[data-wf-contact]',el).onclick=()=>workflowEdit(el,d,'contact');
    $$('[data-wf-done],[data-wf-cancel]',el).forEach(b=>b.onclick=async()=>{b.disabled=true;try{await team('/business/'+encodeURIComponent(id)+'/tasks/'+(b.dataset.wfDone||b.dataset.wfCancel),{method:'POST',body:{cancel:!!b.dataset.wfCancel}});bust('pending','summary');await VIEWS.business(el);}catch(e){b.disabled=false;toast(e.message,'bad');}});
    $$('[data-wf-outcome]',el).forEach(b=>b.onclick=async()=>{const buttons=$$('[data-wf-outcome]',el);buttons.forEach(x=>x.disabled=true);try{await team('/prospects/'+encodeURIComponent(id),{method:'POST',body:{call_status:b.dataset.wfOutcome,call_notes:$('#wf-call-note',el).value}});bust('calls','prospects','pending','summary');await VIEWS.business(el);}catch(e){buttons.forEach(x=>x.disabled=false);toast(e.message,'bad');}});
  };`;
var STUDIO_APP_CALL_DEMO = `  const VNAME = { allied: "Allied health", dental: "Dental", aesthetics: "Aesthetics", psychology: "Psychology", medical: "Medical", property: "Property mgmt", trades: "Trades & services", coaching: "Coaches & consultants", multi: "Multi-location", other: "Other" };


  function callDemoCard(c) {
    if (!c.demo) return '<p class="mu sm">Their Growth Pack is still being put together. You can email it from here once it\u2019s ready.</p>';
    return '<section style="display:grid;gap:18px;margin:18px 0;padding:20px;border:1px solid var(--ln);border-radius:12px;min-width:0" data-demo-mail>' +
      '<h4 style="margin:0">' + (c.demo && c.demo.site ? 'Send their demo website while you talk' : 'Send their Growth Pack while you talk') + '</h4><div style="display:grid;gap:8px;min-width:0"><label class="lab" style="margin:0">Contact name (optional)</label><input class="in" style="width:100%;min-width:0;box-sizing:border-box;min-height:44px" data-demo-name autocomplete="name" value="' + esc(c.contact_name || c.decision_maker || '') + '"></div>' +
      '<label class="lab">Who are you speaking with?<select class="in" data-demo-role data-role="' + esc(c.contact_role || 'unknown') + '"><option value="unknown">Role not confirmed</option><option value="reception_admin">Reception / admin</option><option value="practice_manager">Practice manager</option><option value="owner">Owner</option><option value="decision_maker">Confirmed decision-maker</option></select></label>' +
      '<div style="display:grid;gap:8px;min-width:0"><label class="lab" style="margin:0">Email they gave you</label><input class="in" style="width:100%;min-width:0;box-sizing:border-box;min-height:44px" type="email" inputmode="email" autocomplete="email" data-demo-email value="' + esc(c.email || (c.public_email && c.public_email.email) || '') + '"></div>' +
      '<label class="sm" style="display:flex;align-items:flex-start;gap:10px;line-height:1.6;margin:0;padding:4px 0"><input style="flex:none;margin:5px 0 0" type="checkbox" data-demo-consent><span>They asked me to send it to this address</span></label>' +
      '<label class="sm" style="display:flex;gap:10px;line-height:1.6"><input type="checkbox" data-demo-followup><span>They agreed to one follow-up after trying their front desk</span></label>' +
      '<label class="sm" style="display:flex;gap:10px;line-height:1.6"><input type="checkbox" data-demo-test><span>Test email to myself (no follow-up or open alerts for 24 hours)</span></label>' +
      '<button class="btn pri" style="justify-self:start;min-height:44px" data-demo-draft>Draft the email</button><div data-demo-preview hidden><div style="display:grid;gap:18px;min-width:0"><div style="display:grid;gap:8px;min-width:0"><label class="lab" style="margin:0">Subject</label><input class="in" style="width:100%;min-width:0;box-sizing:border-box;min-height:44px" data-demo-subject maxlength="200"></div>' +
      '<div style="display:grid;gap:8px;min-width:0"><label class="lab" style="margin:0">Review or edit the email</label><textarea class="in" style="width:100%;min-width:0;box-sizing:border-box;min-height:220px;resize:vertical" data-demo-body rows="10"></textarea></div><button class="btn ok" style="justify-self:start;min-height:44px" data-demo-send>Send it now</button></div></div>' +
      '<p class="mu sm" style="margin:0;line-height:1.6" data-demo-result role="status" aria-live="polite">One requested email with their ' + (c.demo && c.demo.site ? 'demo website' : 'Growth Pack') + ' link. This does not enrol them in a campaign or book an appointment.</p></section>';
  }

  function bindCallDemoMail(body) {
    $$('[data-demo-mail]', body).forEach(box => {
      const card = box.closest('[data-id]'), email = $('[data-demo-email]', box), name = $('[data-demo-name]', box), consent = $('[data-demo-consent]', box);
      const draft = $('[data-demo-draft]', box), send = $('[data-demo-send]', box), preview = $('[data-demo-preview]', box), result = $('[data-demo-result]', box);
      const followup = $('[data-demo-followup]', box), test = $('[data-demo-test]', box), role = $('[data-demo-role]',box);
      role.value=role.dataset?.role||'unknown';
      let draftEmail = '', sending = false;
      const invalidate = () => { preview.hidden = true; draftEmail = ''; result.textContent = 'Contact changed. Draft again before sending.'; };
      [email, name, role, consent, followup, test].forEach(input => input.addEventListener('input', invalidate));
      const busy = on => { [draft, send, email, name, role, consent, followup, test, $('[data-demo-subject]',box), $('[data-demo-body]',box)].forEach(input => input.disabled = on); };
      draft.onclick = async () => {
        if (!email.value.trim() || !email.checkValidity()) { result.textContent = 'Enter the email address the clinic gave you.'; email.focus(); return; }
        if (!consent.checked) { result.textContent = 'Confirm they asked for it to be sent first.'; return; }
        busy(true); preview.hidden = true; result.textContent = 'Preparing their email…';
        try {
          const d = await team('/prospects/' + card.dataset.id + '/demo-email', {method:'POST', body:{mode:'draft', email:email.value.trim(), contact_name:name.value.trim(), contact_role:role.value, consent:true, followup_consent:followup.checked, test_send:test.checked}, long:true});
          if (d.contact_name) name.value = d.contact_name;
          draftEmail = d.email; $('[data-demo-subject]',box).value = d.subject; $('[data-demo-body]',box).value = d.body;
          preview.hidden = false; result.textContent = d.ai_drafted ? 'Draft ready. Review it, then send.' : 'Standard draft ready. Review it, then send.';
        } catch(e) { result.textContent = 'Draft not ready: ' + e.message; }
        finally { busy(false); }
      };
      send.onclick = async () => {
        if (sending || !draftEmail || draftEmail !== email.value.trim().toLowerCase() || !consent.checked) return;
        sending = true; busy(true); result.textContent = 'Sending…';
        try {
          const d = await team('/prospects/' + card.dataset.id + '/demo-email', {method:'POST', body:{mode:'send', email:draftEmail, contact_name:name.value.trim(), contact_role:role.value, consent:true, followup_consent:followup.checked, test_send:test.checked, subject:$('[data-demo-subject]',box).value, body:$('[data-demo-body]',box).value}, long:true});
          result.textContent = (d.already_sent ? 'Already sent' : 'Accepted by GHL for sending') + ' to ' + d.email + '. ' + (d.warning || 'Recorded as awaiting decision-maker unless interest or an appointment was already confirmed. No appointment was booked.') + (followup.checked && !test.checked ? ' One follow-up is enabled after they try their front desk; manage it in Demo follow-ups.' : ' Automatic follow-up is off.');
          bust('calls','prospects','summary','snapshot'); refreshBadges(true); send.textContent = 'Sent';
          $$('[data-o]',card).forEach(button => button.disabled = false);
        } catch(e) {
          result.textContent = e.message + ' If the connection dropped, check GHL Conversations before retrying.';
          send.textContent = 'Check send status'; send.disabled = false;
          // Repeating this request uses the same server-side key; it cannot send a duplicate.
        } finally { sending = false; }
      };
    });
  }`;
var STUDIO_APP_GROWTH = `  VIEWS.growth = async (el) => {
    const sub = ["queue", "calls", "followups", "campaign", "prospects", "costs", "scan"].includes(ROUTE.arg) ? ROUTE.arg : "queue";
    el.innerHTML =
      '<div class="grid" style="margin-bottom:18px"><section class="card c12"><div class="row sp"><div><h3>Growth engine</h3><p class="mu sm">Sales finds established businesses in the industries you switch on below, scans each website and writes the emails; you approve; GHL sends from your templates.</p><div class="row" id="gInd" style="gap:6px;flex-wrap:wrap;margin-top:10px"></div></div><div class="row gbtns"><button class="btn pri" id="gHunt">' + ic("search") + 'Run prospect hunt</button><button class="btn" id="gTarget">' + ic("target") + 'Targeted hunt\u2026</button><button class="btn" data-run="import_review">' + ic("db") + 'Review my imports</button><button class="btn" id="gReplies">' + ic("send") + 'Check replies</button><button class="btn ghost" data-run="brand_radar">' + ic("spark") + 'Brand radar</button><span id="gRadar"></span></div></div><div id="gSnap" class="snap"></div></section></div>' +
      '<div class="tbar"><div class="seg" id="gSeg">' + [["queue", "Ready to enrol"], ["calls", "Calls today"], ["followups", "Demo follow-ups"], ["campaign", "Campaign"], ["prospects", "Prospects"], ["costs", "Cost per lead"], ["scan", "Scan a site"]].map(([k, l]) => '<button data-g="' + k + '" class="' + (k === sub ? "on" : "") + '">' + l + ' <span data-gn="' + k + '"></span></button>').join("") + '</div></div><div id="gBody">' + sk(140) + "</div>";
    $$("#gSeg button", el).forEach((b) => (b.onclick = () => go("growth/" + b.dataset.g)));
    $$("[data-run]", el).forEach((b) => (b.onclick = () => runShift(b.dataset.run, b.textContent.trim(), b)));
    $("#gReplies", el).onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true;
      toast("Checking GHL for replies\u2026");
      try {
        const r = await team("/replies/check", { method: "POST", body: {}, long: true });
        toast(r.new ? r.new + (r.new > 1 ? " replies" : " reply") + " found. Sales drafted responses in Approvals \u2713" : "No new replies from prospects.", r.new ? "ok" : "");
        if (r.new) { bust("pending", "summary", "prospects"); refreshBadges(true); if (r.report_id) go("reports/" + r.report_id); }
      } catch (err) { toast(err.message, "bad"); }
      b.disabled = false;
    };
    $("#gHunt", el).onclick = (e) => runHunt({}, e.currentTarget);
    const IND = [["allied", "Allied health (physio, chiro, osteo, podiatry\u2026)"], ["dental", "Dental"], ["aesthetics", "Aesthetics & skin"], ["property", "Property management"], ["trades", "Trades & home services"], ["coaching", "Coaches & consultants"], ["multi", "Multi-location businesses"], ["psychology", "Psychology"], ["medical", "Medical / GP"]];
    const drawInd = (on) => {
      const box = $("#gInd", el); if (!box) return;
      box.innerHTML = '<span class="mu xs" style="align-self:center;margin-right:4px">Industries Sales hunts:</span>' + IND.map(([v, l]) => '<button class="chip' + (on.includes(v) ? " on" : "") + '" data-ind="' + v + '" aria-pressed="' + on.includes(v) + '" style="padding:6px 11px;border-radius:999px;border:1px solid ' + (on.includes(v) ? "rgba(56,189,248,.6)" : "var(--ln)") + ";background:" + (on.includes(v) ? "rgba(56,189,248,.16)" : "transparent") + ";color:" + (on.includes(v) ? "#fff" : "var(--mu)") + ';font-size:12.5px;font-weight:600;cursor:pointer">' + (on.includes(v) ? "\u2713 " : "") + esc(l.split(" (")[0]) + "</button>").join("");
      $$("[data-ind]", box).forEach((b) => (b.onclick = async () => {
        const v = b.dataset.ind, next = on.includes(v) ? on.filter((x) => x !== v) : on.concat(v);
        if (!next.length) return toast("Keep at least one industry on.", "bad");
        try { await team("/settings", { method: "POST", body: { outreach: { on: next } } }); bust("settings", "snapshot"); toast((on.includes(v) ? "Stopped hunting " : "Now hunting ") + b.textContent.replace("\u2713 ", "")); drawInd(next); } catch (err) { toast(err.message, "bad"); }
      }));
    };
    team("/settings").then((st) => { const o = (st.settings || st).outreach; drawInd(o && Array.isArray(o.on) && o.on.length ? o.on : ["allied", "dental", "aesthetics", "property", "trades", "coaching", "multi"]); }).catch(() => drawInd(["allied", "dental", "aesthetics", "property", "trades", "coaching", "multi"]));
    $("#gTarget", el).onclick = async () => {
      const v = await modal({
        title: "Targeted prospect hunt", text: "Sales finds and researches businesses that fit, then queues the best for your approval.", ok: "Start hunt",
        fields: [
          { id: "vertical", label: "Industry", type: "select", value: "trades", options: [["allied", "Allied health (physio, chiro, osteo, podiatry\u2026)"], ["dental", "Dental"], ["aesthetics", "Aesthetics & skin"], ["property", "Property management"], ["trades", "Trades & home services"], ["coaching", "Coaches & consultants"], ["multi", "Multi-location businesses"], ["psychology", "Psychology"], ["medical", "Medical / GP"]] },
          { id: "city", label: "Where", value: "Brisbane", placeholder: "e.g. Gold Coast, Sydney inner west" },
          { id: "count", label: "How many to research", type: "number", value: 10, min: 3, step: 1 },
        ],
      });
      if (!v) return;
      runHunt({ vertical: v.vertical, city: v.city || "Brisbane", count: Math.max(3, Math.min(15, +v.count || 10)) }, $("#gTarget", el));
    };
    D.snapshot().then((x) => {
      if (!still("growth", el) || !x || !x.today) return;
      const t = x.today, wk = x.week || {}, en = wk.enrolled_by_vertical || {}, tg = wk.targets || {};
      $("#gSnap", el).innerHTML = '<div class="snap-row">' + [["Analysed", t.analysed], ["Queued", t.queued], ["Waiting on you", t.waiting_approval], ["Enrolled", t.enrolled], ["Replies", t.replies], ["Booked", t.booked], ["Calls logged", t.calls_logged]].map(([l, v]) => '<div><b class="pv">' + (v || 0) + '</b><span>' + l + "</span></div>").join("") + '</div><p class="mu xs" style="margin-top:10px">Today \xB7 This week enrolled: ' + Object.keys(tg).map((v) => esc(VNAME[v] || v) + " " + (en[v] || 0) + "/" + tg[v]).join(" \xB7 ") + "</p>" +
        (x.demos && x.demos.built ? '<p class="mu xs" style="margin-top:6px">\u{1F4E6} Growth Packs: ' + x.demos.built + " built (" + x.demos.good + " ready to send) \xB7 " + x.demos.opened + " opened \xB7 " + x.demos.chatted + " tried their front desk" + (x.demos.hot && x.demos.hot.length ? ' \xB7 <b style="color:var(--ok,#3ddc97)">call first: ' + esc(x.demos.hot.join(", ")) + "</b>" : "") + "</p>" : "") +
        (x.pipeline ? '<p class="mu xs" style="margin-top:6px">This week\\'s pipeline: ' + x.pipeline.drafted + " drafted \u2192 " + x.pipeline.approved + " approved" + (x.pipeline.send_rate != null ? " (" + x.pipeline.send_rate + "%)" : "") + " \xB7 " + x.pipeline.rejected + " rejected \xB7 " + x.pipeline.refused + " refused by checks \xB7 " + x.pipeline.waiting + " waiting" + (x.pipeline.median_hours_to_approve != null ? " \xB7 approval takes ~" + x.pipeline.median_hours_to_approve + "h" : "") + "</p>" : "") +
        ((x.compliance_flags || []).length ? '<div class="stack" style="margin-top:10px">' + x.compliance_flags.map((f) => '<div class="item sm" style="border-color:rgba(251,191,36,.45)">\u26A0 ' + esc(f) + "</div>").join("") + "</div>" : "");
    }).catch(() => {});
    team("/reports?kind=shift&limit=30").then((r) => {
      const radar = (r.reports || []).find((x) => x.subkind === "brand_radar");
      if (radar && still("growth", el)) $("#gRadar", el).innerHTML = '<a class="btn ghost" href="#/reports/' + esc(radar.id) + '">Latest radar \xB7 ' + esc(ago(radar.created_at)) + "</a>";
    }).catch(() => {});
    Promise.allSettled([D.pending(), D.calls(), D.prospects()]).then(([p, c, pr]) => {
      if (!still("growth", el)) return;
      const n = { queue: (p.value || []).filter((a) => a.type === "campaign_enrol").length, calls: (c.value || []).length, prospects: (pr.value || []).filter((x) => x.status !== "skipped").length };
      for (const [k, v] of Object.entries(n)) { const s = $('[data-gn="' + k + '"]', el); if (s && v) s.innerHTML = '<span class="chip c" style="padding:0 6px">' + v + "</span>"; }
    });
    const body = $("#gBody", el);
    await GROWTH[sub](body, el);
  };
  const GROWTH = {

    async followups(body, el) {
      const d = await team('/demo-followups');
      if (!still('growth',el)) return;
      body.innerHTML = '<section class="card"><h3>Demo follow-ups</h3><p class="mu sm">One email after a successful chat, at least 24 hours later during Brisbane weekday hours. Opens and voice connections alone do not trigger an email. Replies, bookings and other outreach stop it. Tests and unapproved follow-ups stay off.</p><button class="btn" data-followup-pause>' + (d.paused ? 'Resume automatic follow-ups' : 'Pause automatic follow-ups') + '</button><p class="mu sm">' + (d.paused ? 'Paused. Pending follow-ups will wait.' : 'Running on the existing hourly schedule. Due emails wait for fresh GHL checks.') + '</p></section>' +
        (d.actions.length ? d.actions.map(a => '<section class="card"><h4>' + esc(a.title) + '</h4><p class="sm">' + esc(a.params.email) + ' · ' + esc(a.status === 'done' ? (a.result?.skipped ? 'Stopped' : 'Accepted by GHL') : a.status === 'failed' ? 'Needs checking in GHL; no automatic retry' : a.status) + '</p><p class="mu sm">Due: ' + esc(new Date(a.params.due_at).toLocaleString('en-AU',{timeZone:APP_TZ_V})) + ' ' + APP_TZ_V.split('/').pop().replace(/_/g, ' ') + ' time</p><details><summary>Read email and result</summary><p class="sm">' + esc(a.params.subject) + '</p><pre style="white-space:pre-wrap">' + esc(a.params.body) + '</pre><p class="mu sm">' + esc(a.result?.reason || a.result?.error || a.result?.held || '') + '</p></details>' + (a.status === 'pending' ? '<button class="btn bad" data-followup-cancel="' + esc(a.id) + '">Cancel follow-up</button>' : '') + '</section>').join('') : '<p class="mu">No follow-ups yet. They appear after an agreed demo email is sent and someone successfully uses the chat.</p>');
      $('[data-followup-pause]',body).onclick = async e => { e.currentTarget.disabled = true; try { await team('/demo-followups',{method:'POST',body:{paused:!d.paused}}); await GROWTH.followups(body,el); } catch(x) { toast(x.message,'bad'); e.currentTarget.disabled=false; } };
      $$('[data-followup-cancel]',body).forEach(b => b.onclick = async () => { b.disabled=true; try { await team('/demo-followups/'+b.dataset.followupCancel+'/cancel',{method:'POST',body:{}}); bust('pending'); await GROWTH.followups(body,el); } catch(x) { toast(x.message,'bad'); b.disabled=false; } });
    },

    async queue(body, el) {
      const Q = (await D.pending()).filter((a) => a.type === "campaign_enrol");
      if (!still("growth", el)) return;
      if (!Q.length) { body.innerHTML = '<div class="empty">Nothing waiting. Run a prospect hunt and Sales will queue researched businesses here.</div>'; return; }
      body.innerHTML = '<div class="tbar" style="position:static"><label class="row sm"><input type="checkbox" class="check" id="qAll"> Select all</label><span class="grow"></span><button class="btn pri" id="qGo" disabled>Approve selected</button></div>' +
        Q.map((a, i) => { const p = a.params || {}; return '<div class="item card qitem" style="--d:' + Math.min(i, 8) * 40 + 'ms" data-id="' + esc(a.id) + '"><input type="checkbox" class="check" value="' + esc(a.id) + '" aria-label="Select ' + esc(p.business_name) + '"><div class="grow"><div class="row sp" style="flex-wrap:nowrap"><div class="grow"><h4>' + esc(p.business_name) + '</h4><div class="meta"><span class="chip">' + esc(VNAME[p.vertical] || p.vertical || "") + '</span>' + leakChip(p.leak_score) + '<span class="pv">' + esc(p.email) + "</span>" + (p.phone ? '<span class="pv">' + esc(p.phone) + "</span>" : "") + "</div></div></div>" +
          '<p class="sm" style="margin-top:8px"><b>' + esc(p.subject) + "</b></p><details><summary>Read email 01 and evidence</summary><div class=\\"pre\\">" + esc(p.body) + '</div><p class="mu sm" style="margin-top:8px">' + esc(p.evidence || "") + (p.evidence_url ? ' <a href="' + esc(p.evidence_url) + '" target="_blank" rel="noopener">source</a>' : "") + '</p><p class="mu2 xs">' + esc(p.consent_basis || "") + '</p></details><div class="acts">' + (p.report_token ? '<a class="btn sm" href="/leak-report/' + esc(p.report_token) + '" target="_blank" rel="noopener">' + ic("reports") + 'Leak report</a>' : "") + '<a class="btn sm" href="#/approvals">Edit in Approvals</a><button class="btn sm bad" data-rej>Reject\u2026</button></div></div></div>'; }).join("");
      const boxes = () => $$(".qitem input[type=checkbox]", body), go_ = $("#qGo", body), all = $("#qAll", body);
      const sync = () => { const n = boxes().filter((b) => b.checked).length; go_.disabled = !n; go_.textContent = n ? "Approve " + n + " for the campaign" : "Approve selected"; };
      boxes().forEach((b) => (b.onchange = sync));
      all.onchange = () => { boxes().forEach((b) => (b.checked = all.checked)); sync(); };
      go_.onclick = async () => {
        const ids = boxes().filter((b) => b.checked).map((b) => b.value);
        if (!ids.length) return;
        const ok = await modal({ title: "Enrol " + ids.length + " business" + (ids.length > 1 ? "es" : "") + "?", text: "They join your GHL outreach campaign. Email 01 goes out on the workflow's schedule.", ok: "Enrol " + ids.length });
        if (!ok) return;
        go_.disabled = true; go_.textContent = "Enrolling\u2026";
        try {
          const r = await team("/actions/bulk-approve", { method: "POST", body: { ids }, long: true });
          const bad = r.results.filter((x) => !x.ok);
          toast(r.approved + " enrolled" + (bad.length ? " \xB7 " + bad.length + " held back: " + bad[0].error : ""), bad.length ? "" : "ok");
          bust("pending", "summary", "campaign", "prospects"); refreshBadges(true); render();
        } catch (e) { toast(e.message, "bad"); sync(); }
      };
      $$("[data-rej]", body).forEach((b) => (b.onclick = async () => {
        const row = b.closest("[data-id]");
        const v = await modal({ title: "Reject this prospect?", text: "Why not? Sales learns from it.", fields: [{ id: "note", label: "Reason", type: "textarea", rows: 3 }], ok: "Reject", danger: true });
        if (!v) return;
        try { await team("/actions/" + row.dataset.id + "/reject", { method: "POST", body: { note: v.note } }); toast("Rejected. The team will learn from it."); bust("pending", "summary"); refreshBadges(true); row.remove(); } catch (e) { toast(e.message, "bad"); }
      }));
    },
    async calls(body, el) {
      const K = await D.calls();
      if (!still("growth", el)) return;
      if (!K.length) { body.innerHTML = '<div class="empty">No calls due yet. Businesses show up here 1\u20133 days after their Growth Pack email, or straight away if they only publish a phone number.</div>'; return; }
      body.innerHTML = K.map((c, i) => '<div class="item card" style="--d:' + Math.min(i, 8) * 40 + 'ms" data-id="' + esc(c.id) + '"><div class="row" style="flex-wrap:nowrap;align-items:flex-start"><span class="score ' + ((c.score || 0) >= 75 ? "hi" : "") + '">' + (c.score ?? "\u2013") + '</span><div class="grow"><h4>' + esc(c.business_name) + '</h4><div class="meta"><span>' + esc(VNAME[c.vertical] || c.vertical || "") + "</span>" + (c.location ? "<span>\xB7 " + esc(c.location) + "</span>" : "") + "<span>\xB7 " + (c.phone_only ? "phone only, call first" : c.emailed_days_ago != null ? "emailed " + c.emailed_days_ago + "d ago" : "not emailed yet") + '</span></div></div><a class="btn ok" href="tel:' + esc(String(c.phone).replace(/[^+\\d]/g, "")) + '">' + ic("phone") + '<span class="pv">' + esc(c.phone) + "</span></a></div>" +
        (c.public_email ? '<div class="sm" style="margin-top:10px"><b>Email after the call:</b> <a href="mailto:' + esc(c.public_email.email) + '">' + esc(c.public_email.email) + '</a> <span class="mu">\u00B7 listed on ' + esc(c.public_email.source) + ' \u00B7 never emailed automatically</span></div>' : '') +
        (c.decision_maker ? '<div class="sm" style="margin-top:10px"><b>Ask for:</b> ' + esc(c.decision_maker) + (c.owner_role ? " (" + esc(c.owner_role) + ")" : "") + (c.owner_source ? ' <span class="mu">\u00B7 found on ' + esc(c.owner_source) + "</span>" : "") + "</div>" : '<div class="mu sm" style="margin-top:10px">Owner not found yet. Ask: \u201cWho looks after the website and marketing there?\u201d</div>') +
        (c.rank ? '<div class="sm" style="margin-top:6px"><b>Google:</b> ' + esc(c.rank.line) + ' <span class="mu">for \u201c' + esc(c.rank.keyword) + '\u201d</span></div>' : (c.website ? '<div style="margin-top:6px"><button type="button" class="btn sm ghost" data-rank="' + esc(c.id) + '" data-site="' + esc(c.website) + '" data-loc="' + esc(c.location || '') + '" data-kw="' + esc(((c.trade || ({ allied: 'physio', dental: 'dentist', medical: 'gp', trades: 'plumber', coaching: 'coach', beauty: 'beauty salon', fitness: 'gym', realestate: 'real estate agent' })[c.vertical] || c.vertical || '') + ' ' + String(c.location || '').split(',')[0]).trim()) + '">Check where they rank on Google</button></div>' : '')) +
        (c.demo ? '<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">' + (c.demo.site ? '<span class="chip c">\u{1F310} Demo website ready</span><a class="btn sm" href="' + esc(c.demo.url) + '?preview=1" target="_blank" rel="noopener">Open their demo</a>' : (c.demo.hot ? '<span class="chip ok">\u{1F525} ' + (c.demo.chats ? "tried their front desk" : "opened their pack") + "</span>" : '<span class="chip c">\u{1F4E6} Growth Pack ready</span>') + '<a class="btn sm" href="' + esc(c.demo.url) + '?preview=1" target="_blank" rel="noopener">Open Growth Pack</a>') + (c.demo.desk_url ? '<a class="btn sm ghost" href="' + esc(c.demo.desk_url) + '?preview=1" target="_blank" rel="noopener">Front desk</a>' : '') + '<button class="btn sm ghost" data-copy-demo="' + esc(c.demo.url) + '">' + (c.demo.site ? "Copy demo link" : "Copy pack link") + '</button></div>' : "") +
        '<details open><summary>Call notes</summary><p class="sm" style="margin-top:8px"><b>Noticed:</b> ' + esc(c.observation || "") + '</p><div class="pre">' + esc(c.opener || "") + '</div><ul class="sm" style="margin:8px 0 0 18px">' + (c.questions || []).map((x) => "<li>" + esc(x) + "</li>").join("") + '</ul><p class="mu sm" style="margin-top:8px">' + esc(c.close || "") + "</p></details>" +
        '<a class="btn sm" href="#/business/' + esc(c.id) + '">Timeline &amp; next step</a>' + callDemoCard(c) + '<div class="acts">' + [["awaiting_decision_maker", "Pack sent / Awaiting decision-maker", ""], ["booked", "Appointment booked", "ok"], ["interested", "Interested (confirmed)", ""], ["voicemail", "Voicemail", ""], ["no_answer", "No answer", ""], ["not_interested", "Not interested", "bad"]].map(([k, l, cl]) => '<button class="btn sm ' + cl + '" data-o="' + k + '">' + l + "</button>").join("") + "</div></div>").join("");
      bindCallDemoMail(body);
      $$("[data-o]", body).forEach((b) => (b.onclick = async () => {
        const row = b.closest("[data-id]"), o = b.dataset.o;
        let notes = "";
        let callEmail = "";
        if (["awaiting_decision_maker", "booked", "interested", "not_interested"].includes(o)) { const v = await modal({ title: o === "booked" ? "Record an existing appointment" : "Quick notes from the call", text: o === "booked" ? "This only logs the outcome. Arrange the appointment in your booking calendar first." : "Use Send their Growth Pack above to email the link. Saving this outcome does not send email.", fields: [{ id: "n", label: "Notes (optional)", type: "textarea", rows: 3 }], ok: "Save outcome" }); if (!v) return; notes = v.n; }
        try { await team("/prospects/" + row.dataset.id, { method: "POST", body: { call_status: o, call_notes: notes, call_email: callEmail || undefined } }); toast(o === "booked" ? "Booked! Logged \u2713" : o === "no_answer" || o === "voicemail" ? "Logged \u2713 Command is drafting a follow-up email about the call for your OK" : "Logged \u2713", "ok"); bust("calls", "prospects"); row.remove(); } catch (e) { toast(e.message, "bad"); }
      }));
    },
    async campaign(body, el) {
      const C = await D.campaign();
      if (!still("growth", el)) return;
      if (!C || !C.setup) { body.innerHTML = '<div class="empty">Campaign status isn\\'t available yet.</div>'; return; }
      const st = C.setup, stats = C.stats || {}, cfg = C.config || {}, tc = stats.ghl_tag_counts || {};
      body.innerHTML = '<div class="grid"><section class="card c7"><div class="row sp"><div><h3>' + esc(st.campaign || cfg.name || "Outreach campaign") + '</h3><p class="mu sm">' + esc(cfg.workflow_name || "") + ' \xB7 sends from your GHL templates</p></div><span class="chip ' + (st.ready ? "ok" : "warn") + '">' + (st.ready ? "Ready" : "Setup needed") + "</span></div>" +
        (st.ready ? "" : '<div class="stack" style="margin-top:14px">' + (st.problems || []).map((x) => '<div class="item sm">' + esc(x) + "</div>").join("") + "</div>") +
        (st.workflow_unreadable && !st.ready ? '<div class="item" style="margin-top:12px;border-color:rgba(56,189,248,.4)"><p class="sm">Checked GHL yourself? Confirm the workflow <b>' + esc(cfg.workflow_name || "") + "</b> is <b>published</b> and its trigger is the tag <b>" + esc(cfg.entry_tag || "") + '</b>.</p><div class="acts"><button class="btn pri sm" id="cConf">' + ic("check") + "Yes, it's published</button></div></div>" : "") +
        ((st.warnings || []).length ? '<div class="stack" style="margin-top:12px">' + st.warnings.map((x) => '<p class="mu xs">' + esc(x) + "</p>").join("") + "</div>" : "") +
        '<div class="stack" style="margin-top:18px">' + Object.entries(cfg.targets || {}).map(([v, t]) => { const n = (stats.enrolled_by_vertical || {})[v] || 0; return '<div><div class="row sp sm"><span>' + esc(VNAME[v] || v) + '</span><b>' + n + " / " + t + '</b></div><span class="bar" style="margin-top:6px"><i style="width:' + Math.max(2, Math.min(100, (n / t) * 100)) + '%"></i></span></div>'; }).join("") + "</div>" +
        '<div class="row" style="margin-top:18px"><button class="btn" id="cChk">' + ic("refresh") + "Re-check GHL setup</button></div></section>" +
        '<section class="card c5"><h2>Results so far</h2><div class="stack" style="margin-top:14px">' + [["Sydney 100 (previous)", tc["sf-sydney-oct2026"]], ["Replied", tc["outreach-replied"]], ["Booked", tc["outreach-booked"]], ["Opted out", tc["outreach-opted-out"]], ["Sent today", stats.sent_today]].map(([l, v]) => '<div class="row sp"><span class="mu">' + l + '</span><b class="pv">' + (v ?? "\u2013") + "</b></div>").join("") + '</div><p class="mu xs" style="margin-top:14px">Daily cap: ' + esc(cfg.daily_cap ?? 25) + " enrolments. Raise it only once your sending domains are warmed up.</p></section></div>";
      const conf = $("#cConf", body);
      if (conf) conf.onclick = async () => {
        const ok = await modal({ title: "Confirm the GHL workflow", text: "Only confirm if " + (cfg.workflow_name || "the workflow") + " is published, has been test-sent, and starts when the tag " + (cfg.entry_tag || "") + " is added. Approved clinics get that tag and the workflow sends the emails.", ok: "Confirm" });
        if (!ok) return;
        try { await team("/settings", { method: "POST", body: { campaign: { workflow_confirmed: true } } }); CACHE.set("campaign", { at: Date.now(), p: team("/campaign?fresh=1") }); toast("Confirmed. Approved clinics can now be enrolled.", "ok"); render(); } catch (err) { toast(err.message, "bad"); }
      };
      $("#cChk", body).onclick = async (e) => { e.target.disabled = true; try { CACHE.set("campaign", { at: Date.now(), p: team("/campaign?fresh=1") }); render(); } catch (err) { toast(err.message, "bad"); } };
    },
    async prospects(body, el) {
      const [P, RS] = await Promise.all([D.prospects(), team("/rescan").catch(() => null)]);
      if (!still("growth", el)) return;
      const counts = P.reduce((m, x) => ((m[x.status] = (m[x.status] || 0) + 1), m), {});
      const LANES = [["all", "All"], ["to_send", "Ready"], ["needs_research", "Needs research"], ["queued", "Queued"], ["sent", "Sent"], ["nurture", "Nurture"], ["replied", "Replied"], ["won", "Won"], ["do_not_contact", "Do not contact"]];
      let lane = "all";
      try { lane = sessionStorage.getItem("pLane") || "all"; } catch {}
      const rows = P.filter((x) => (lane === "all" ? !["skipped", "do_not_contact"].includes(x.status) : x.status === lane));
      body.innerHTML = '<div class="row sp" style="margin:0 2px 10px;flex-wrap:nowrap"><p class="mu sm" style="margin:0">' + (counts.to_send || 0) + " to contact \xB7 " + (counts.sent || 0) + " contacted \xB7 " + (counts.replied || 0) + " replied \xB7 " + (counts.nurture || 0) + " nurture \xB7 " + (counts.won || 0) + " won</p>" + '<button class="btn sm ghost" id="pTidy">' + ic("refresh") + 'Tidy</button></div><div class="seg" id="pLane" style="overflow-x:auto;max-width:100%;margin:0 0 14px">' + LANES.map(([k, l]) => '<button data-l="' + k + '" class="' + (k === lane ? "on" : "") + '">' + l + (k !== "all" && counts[k] ? " " + counts[k] : "") + "</button>").join("") + "</div>" +
        (rows.length ? rows.map((x, i) => '<div class="item card" style="--d:' + Math.min(i, 8) * 30 + 'ms" data-id="' + esc(x.id) + '"><div class="row" style="flex-wrap:nowrap;align-items:flex-start"><span class="score ' + ((x.score || 0) >= 75 ? "hi" : "") + '">' + (x.score ?? "\u2013") + '</span><div class="grow"><h4>' + esc(x.business_name) + '</h4><div class="meta">' + [x.niche, x.location].filter(Boolean).map((s) => "<span>" + esc(s) + "</span>").join("<span>\xB7</span>") + (x.website ? '<a href="' + esc(x.website) + '" target="_blank" rel="noopener">' + esc(String(x.website).replace(/^https?:\\/\\//, "").replace(/\\/$/, "")) + "</a>" : "") + '</div></div>' + leakChip(x.leak_score) + (!x.email ? '<span class="chip" title="No published email: call them">phone only</span>' : "") + (x.leak_report && x.leak_report.packet && x.leak_report.packet.score != null ? '<span class="chip c" title="' + esc(x.leak_report.packet.score_reason || "") + '">Score ' + x.leak_report.packet.score + " \xB7 " + esc(x.leak_report.packet.track || "") + "</span>" : "") + (x.leak_report && x.leak_report.packet && x.leak_report.packet.route === "needs_draft" ? '<span class="chip warn">needs email draft</span>' : "") + '<span class="chip">' + esc(String(x.status).replace(/_/g, " ")) + "</span></div>" +
          (x.leak ? '<p class="sm" style="margin-top:8px">' + esc(x.leak) + "</p>" : "") + (x.evidence ? '<details><summary>Evidence and opener</summary>' + (x.leak_report && x.leak_report.strengths && x.leak_report.strengths.length ? '<p class="sm" style="margin-top:6px">' + x.leak_report.strengths.map((t) => "\u2713 " + esc(t.finding)).join("<br>") + "</p>" : "") + (x.leak_report && x.leak_report.scan_version !== 2 ? '<p class="xs" style="margin-top:6px;color:#fde68a">Old scan: re-scan before using these findings.</p>' : "") + '<p class="mu sm" style="margin-top:6px">' + esc(x.evidence) + '</p><div class="pre">' + esc(x.opener || "") + "</div></details>" : "") +
          '<div class="acts"><a class="btn sm" href="#/business/' + esc(x.id) + '">Timeline &amp; next step</a>' + (/^[a-f0-9]{40}$/.test(x.demo_token || "") ? '<a class="btn sm pri" href="/demo/' + esc(x.demo_token) + '?preview=1" target="_blank" rel="noopener">Demo</a><button class="btn sm ghost" data-copy-demo="' + esc(location.origin + "/demo/" + x.demo_token) + '">Copy demo link</button><button class="btn sm ghost" data-a="rebuild" title="Refresh the demo from their website (same link)">Refresh demo</button>' : x.website && ["allied", "dental", "aesthetics"].includes(x.vertical) ? '<button class="btn sm" data-a="demo">' + (x.demo_token === "failed" ? "Retry demo" : "Build demo") + "</button>" : "") + (x.report_token ? '<a class="btn sm" href="/leak-report/' + esc(x.report_token) + '" target="_blank" rel="noopener">Leak report</a>' : "") + '' + (x.email && x.email_subject && ["to_send", "nurture"].includes(x.status) ? '<button class="btn sm pri" data-a="queue">Queue for campaign</button>' : "") + '<button class="btn sm" data-a="draft">Draft email</button><button class="btn sm" data-a="replied">Replied</button><button class="btn sm ok" data-a="won">Won</button><button class="btn sm ghost" data-a="skipped">Skip</button><button class="btn sm ghost" data-a="do_not_contact" title="Never contact this business">Do not contact</button></div>' + (x.research_cost_aud ? '<p class="mu2 xs" style="margin-top:6px">Research cost $' + Number(x.research_cost_aud).toFixed(2) + (x.source === "manual_import" ? " \xB7 from your import" : "") + "</p>" : "") + "</div>").join("")
          : '<div class="empty">No prospects yet. Run a prospect hunt and Sales will find, analyse and score Australian businesses for you.</div>');
      $$("#pLane button", body).forEach((b) => (b.onclick = () => { try { sessionStorage.setItem("pLane", b.dataset.l); } catch {} render(); }));
      Promise.resolve(RS).then((r) => {
        if (!still("growth", el) || !r || !r.waiting) return;
        const bar = document.createElement("div");
        bar.className = "item"; bar.style.cssText = "margin-bottom:14px;border-color:rgba(251,191,36,.45)";
        bar.innerHTML = '<p class="sm"><b>' + r.waiting + (r.waiting === 1 ? " prospect was" : " prospects were") + ' checked with the old scanner.</b> Their findings and drafts may be wrong, so they can\\'t be enrolled until they\\'re re-checked.' + (r.renderer ? "" : " Connect the Browser binding first for the most accurate results.") + '</p><div class="acts"><button class="btn pri sm" id="pRescan">' + ic("refresh") + "Re-scan with the new scanner</button></div>";
        body.prepend(bar);
        $("#pRescan", bar).onclick = async (e) => {
          const b = e.currentTarget; b.disabled = true;
          try {
            let h = (await team("/rescan", { method: "POST", body: { limit: 15 }, long: true })).hunt;
            for (let i = 0; i < 10 && h.status === "running"; i++) { h = (await team("/hunt/step", { method: "POST", body: { id: h.id }, long: true })).hunt; $$(".toast").forEach((x) => x.remove()); toast(h.done + " of " + h.candidates.length + " re-checked \xB7 " + h.results.queued + " new drafts"); }
            toast("Re-scan done: " + h.results.queued + " new drafts, " + h.results.call_only + " to call", "ok");
            bust("pending", "prospects", "calls", "snapshot"); refreshBadges(true);
            if (h.report_id) go("reports/" + h.report_id); else render();
          } catch (err) { toast(err.message, "bad"); b.disabled = false; }
        };
      }).catch(() => {});
      $("#pTidy", body).onclick = async (e) => {
        e.currentTarget.disabled = true;
        try {
          const r = await team("/prospects/reconcile", { method: "POST", body: {}, long: true });
          const parts = [r.relinked.length && r.relinked.length + " re-linked to GHL", r.reset_to_call.length && r.reset_to_call.length + " put back on the call list", r.skipped_off_target.length && r.skipped_off_target.length + " off-target skipped", r.holds_queued.length && r.holds_queued.length + " campaign holds in Approvals"].filter(Boolean);
          toast(parts.length ? parts.join(" \xB7 ") : "Everything's already in sync \u2713", "ok");
          bust("prospects", "calls", "pending"); refreshBadges(true); render();
        } catch (err) { toast(err.message, "bad"); }
      };
      $$("[data-a]", body).forEach((b) => (b.onclick = async () => {
        const row = b.closest("[data-id]"), id = row.dataset.id, a = b.dataset.a, x = P.find((p) => p.id === id);
        if (a === "rebuild") {
          b.disabled = true; b.textContent = "Refreshing\u2026 (~40s)";
          try { const r = await team("/demos/build", { method: "POST", body: { prospect_id: id, force: true } }); toast("Demo refreshed \u2713 Same link, new look", "ok"); window.open(r.url, "_blank", "noopener"); b.textContent = "Refreshed"; }
          catch (err) { toast(err.message, "bad"); b.disabled = false; b.textContent = "Refresh demo"; }
          return;
        }
        if (a === "demo") {
          b.disabled = true; b.textContent = "Building\u2026 (~30s)";
          try { const r = await team("/demos/build", { method: "POST", body: { prospect_id: id } }); toast(r.quality === "good" ? "Demo ready \u2713" : "Demo built, but the site had little detail: check it before sending", r.quality === "good" ? "ok" : "warn"); bust("prospects"); window.open(r.url, "_blank", "noopener"); b.textContent = "Demo built"; }
          catch (err) { toast(err.message, "bad"); b.disabled = false; b.textContent = "Retry demo"; }
          return;
        }
        if (a === "queue") {
          b.disabled = true;
          try { await team("/prospects/" + id + "/queue", { method: "POST", body: {} }); toast(x.business_name + " is in Ready to enrol \u2713", "ok"); bust("pending", "prospects", "snapshot"); refreshBadges(true); b.remove(); }
          catch (err) { toast(err.message, "bad"); b.disabled = false; }
          return;
        }
        if (a === "draft") { go("team/head_of_sales"); setTimeout(() => teamSend("Draft a personalised outreach email for prospect " + x.business_name + " (" + x.website + ", prospect id " + id + "). Their biggest leak: " + x.leak + ". If they publish a business email on their site, propose it with propose_outreach_email; if not, tell me the best way to reach them."), 150); return; }
        b.disabled = true;
        try { await team("/prospects/" + id, { method: "POST", body: { status: a } }); toast(x.business_name + ": " + (a === "won" ? "won! \u{1F389}" : a.replace("_", " ")), "ok"); bust("prospects", "calls", "costs"); if (a === "skipped" || a === "do_not_contact") row.remove(); else { const c = $(".chip", row); if (c) c.textContent = a; b.disabled = false; } } catch (e) { toast(e.message, "bad"); b.disabled = false; }
      }));
    },
    async costs(body, el) {
      const C = await D.costs().catch((e) => ({ error: e.message }));
      if (!still("growth", el)) return;
      if (!C || C.error) { body.innerHTML = '<div class="empty">' + esc((C && C.error) || "Costs aren't available yet.") + "</div>"; return; }
      const t = C.totals || {}, f = C.funnel || {}, per = C.cost_per || {}, pr = C.pricing || {};
      const $$m = (v) => (v == null ? "\u2013" : "$" + Number(v).toFixed(v < 10 ? 2 : 0));
      const step = (label, n, cost) => '<div class="c2 card cost"><div class="lab">' + label + '</div><b class="pv">' + (n ?? 0) + '</b><div class="mu sm">' + $$m(cost) + " each</div></div>";
      body.innerHTML = (C.logging ? "" : '<div class="item" style="margin-bottom:14px;border-color:rgba(251,191,36,.45)"><p class="sm"><b>One step to turn this on:</b> run <b>005_acquisition.sql</b> in Supabase (SQL editor). Until then costs aren\\'t logged.</p></div>') +
        '<div class="grid">' + step("Researched", f.researched, per.researched_lead) + step("Enrolled", f.enrolled, per.enrolment) + step("Replied", f.replied, per.reply) + step("Booked call", f.booked, per.booked_call) + step("Client won", f.won, per.client_won) +
        '<div class="c2 card cost"><div class="lab">Spent (30 days)</div><b class="pv">' + $$m(t.acquisition_aud) + '</b><div class="mu sm">acquisition</div></div></div>' +
        '<div class="grid" style="margin-top:14px"><section class="card c7"><h3>Where the tokens went</h3><p class="mu sm">Last ' + esc(C.days) + " days \xB7 " + Number(t.tokens || 0).toLocaleString() + " tokens \xB7 " + (t.web_searches || 0) + " web searches \xB7 all AI $" + Number(t.ai_aud || 0).toFixed(2) + '</p><div class="stack" style="margin-top:12px">' +
        (Object.entries(C.by_source || {}).sort((a, b) => b[1].cost_aud - a[1].cost_aud).map(([k, v]) => '<div class="row sp sm"><span>' + esc(k.replace(/_/g, " ")) + ' <span class="mu2">\xB7 ' + v.runs + (v.runs === 1 ? " run" : " runs") + (v.prospects ? " \xB7 " + v.prospects + (v.prospects === 1 ? " lead" : " leads") : "") + '</span></span><b class="pv">$' + v.cost_aud.toFixed(2) + "</b></div>").join("") || '<p class="mu sm">Nothing logged yet. Costs appear after the next run.</p>') +
        '</div></section><section class="card c5"><h3>Prices used</h3><p class="mu xs">Edit these to match your Anthropic invoice.</p><div class="stack sm" style="margin-top:10px">' +
        [["Input, per 1M tokens (USD)", pr.input_per_m], ["Output, per 1M tokens (USD)", pr.output_per_m], ["Web search, per 1,000 (USD)", pr.web_search_per_k], ["USD \u2192 AUD", pr.usd_aud], ["Per email sent (AUD)", pr.email_aud]].map(([l, v]) => '<div class="row sp"><span class="mu">' + l + '</span><b class="pv">' + esc(v) + "</b></div>").join("") +
        '</div><div class="row" style="margin-top:14px"><button class="btn sm" id="cPr">' + ic("sliders") + 'Edit prices</button></div><p class="mu2 xs" style="margin-top:12px">' + esc(C.note || "") + "</p></section></div>";
      // v175 exact costs from the meter
      const X = C.exact || {};
      const m4 = (v) => (v == null ? "\u2013" : "$" + Number(v).toFixed(v < 0.1 ? 4 : v < 10 ? 2 : 0));
      const nf = (v) => Number(v || 0).toLocaleString();
      if (X.rows) {
        const P = X.per_lead || {}, S = X.studio_builds || {}, B = X.billed;
        const tile = (l, v, sub) => '<div class="c2 card cost"><div class="lab">' + l + '</div><b class="pv">' + m4(v) + '</b><div class="mu sm">' + sub + '</div></div>';
        body.insertAdjacentHTML("beforeend", '<h2 style="margin:22px 0 10px">Exact AI costs</h2><p class="mu sm" style="margin-bottom:12px">Every Claude call metered at the published price of the exact model used, since ' + esc(new Date(X.since).toLocaleDateString("en-AU", { day: "numeric", month: "short" })) + ' (' + nf(X.rows) + ' calls). Amounts in AUD at ' + esc(X.usd_aud) + ' per US dollar.</p>' +
          '<div class="grid">' + tile("All AI", X.total_aud, "total") + tile("Per lead found", P.finding_per_researched_lead, "finding + report + demo prep") + tile("Writing, per lead contacted", P.outreach_per_contacted, "outreach writing") + tile("Per reply", P.acquisition_per_reply, "all sales AI") + tile("Per booked call", P.acquisition_per_booked_call, "all sales AI") + tile("Per client", P.acquisition_per_client, "all sales AI") + '</div>' +
          '<div class="grid" style="margin-top:14px"><section class="card c7"><h3>By model</h3><div class="stack sm" style="margin-top:10px">' +
          Object.entries(X.by_model || {}).sort((a, b) => b[1].aud - a[1].aud).map(([k, v]) => '<div class="item"><div class="row sp"><b>' + esc(k) + '</b><b>' + m4(v.aud) + '</b></div><div class="mu xs">' + nf(v.calls) + ' calls \u00b7 ' + nf(v.input) + ' in \u00b7 ' + nf(v.output) + ' out \u00b7 ' + nf(v.cache_write) + ' cache written \u00b7 ' + nf(v.cache_read) + ' cache read' + (v.web_searches ? ' \u00b7 ' + nf(v.web_searches) + ' web searches' : '') + '</div>' + (v.rates ? '<div class="mu2 xs">US$ per 1M tokens: ' + v.rates.input + ' in, ' + v.rates.output + ' out, ' + v.rates.cache_write_5m + ' cache write, ' + v.rates.cache_read + ' cache read</div>' : '') + '</div>').join('') +
          '</div></section><section class="card c5"><h3>By job</h3><div class="stack sm" style="margin-top:10px">' +
          Object.entries(X.by_stage || {}).sort((a, b) => b[1].aud - a[1].aud).map(([k, v]) => '<div class="row sp sm"><span>' + esc(k.replace(/_/g, " ")) + ' <span class="mu2">\u00b7 ' + nf(v.calls) + ' calls</span></span><b>' + m4(v.aud) + '</b></div>').join('') +
          '</div><p class="sm" style="margin-top:14px"><b>Studio builds:</b> ' + esc(S.by_claude || 0) + ' by Claude on your subscription' + (S.claude_avg_aud != null ? ' (avg ' + m4(S.claude_avg_aud) + ' for research and photos)' : '') + ', ' + esc(S.by_api || 0) + ' by Command' + (S.api_avg_aud != null ? ' (avg ' + m4(S.api_avg_aud) + ' each)' : '') + '.</p>' +
          (B ? '<p class="sm" style="margin-top:8px"><b>Check against Anthropic:</b> billed US$' + esc(B.anthropic_usd) + ', metered US$' + esc(B.metered_usd) + (B.coverage != null ? ' (' + esc(B.coverage) + '% matched)' : '') + '.</p>' : '<p class="mu xs" style="margin-top:8px">Add an Anthropic Admin key to check these against what Anthropic actually billed.</p>') +
          '</section></div>');
      } else if (X.on) body.insertAdjacentHTML("beforeend", '<p class="mu sm" style="margin-top:18px">' + esc(X.note || "The exact cost meter is on. Figures build up from here.") + '</p>');
      $("#cPr", body).onclick = async () => {
        const v = await modal({ title: "Prices for cost tracking", ok: "Save", fields: [
          { id: "input_per_m", label: "Input, USD per 1M tokens", type: "number", value: pr.input_per_m, step: 0.01 },
          { id: "output_per_m", label: "Output, USD per 1M tokens", type: "number", value: pr.output_per_m, step: 0.01 },
          { id: "cache_read_per_m", label: "Cache read, USD per 1M tokens", type: "number", value: pr.cache_read_per_m, step: 0.01 },
          { id: "cache_write_per_m", label: "Cache write, USD per 1M tokens", type: "number", value: pr.cache_write_per_m, step: 0.01 },
          { id: "web_search_per_k", label: "Web search, USD per 1,000", type: "number", value: pr.web_search_per_k, step: 0.01 },
          { id: "usd_aud", label: "USD \u2192 AUD rate", type: "number", value: pr.usd_aud, step: 0.01 },
          { id: "email_aud", label: "Per email sent, AUD", type: "number", value: pr.email_aud, step: 0.001 },
        ] });
        if (!v) return;
        try { await team("/settings", { method: "POST", body: { pricing: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, +x])) } }); bust("costs"); toast("Prices saved \u2713", "ok"); render(); } catch (e) { toast(e.message, "bad"); }
      };
    },
    async scan(body) {
      body.innerHTML = '<section class="card"><h3>Scan any website</h3><p class="mu sm">See a clinic\\'s site the way a patient does: what\\'s working, where enquiries slip through (with the exact wording from their site), and what we couldn\\'t confirm.</p><form class="row" id="sF" style="margin-top:14px;flex-wrap:nowrap"><input class="in" id="sU" placeholder="www.example.com.au" autocomplete="off" inputmode="url"><select class="in" id="sV" style="max-width:150px"><option value="allied">Allied health</option><option value="dental">Dental</option><option value="aesthetics">Aesthetics</option><option value="property">Property</option><option value="other">Other</option></select><button class="btn pri">' + ic("search") + 'Scan</button></form></section><div id="sOut" style="margin-top:14px"></div>';
      $("#sF", body).onsubmit = async (e) => {
        e.preventDefault();
        const u = $("#sU", body).value.trim();
        if (!u) return;
        const out = $("#sOut", body);
        out.innerHTML = '<div class="card">' + sk(18, "50%") + '<div style="height:12px"></div>' + sk(80) + "</div>";
        try { const r = await team("/scan", { method: "POST", body: { url: u, vertical: $("#sV", body) ? $("#sV", body).value : "allied" }, long: true }); out.innerHTML = scanV2Html(r); }
        catch (err) { out.innerHTML = '<div class="empty">' + esc(err.message) + "</div>"; }
      };
    },
  };
  function leakChip(n) {
    if (n == null || n === "") return "";
    const k = n >= 60 ? "bad" : n >= 35 ? "warn" : "ok";
    return '<span class="chip ' + k + '" title="Revenue leak score (higher = more leaking)">Leak ' + esc(n) + "</span>";
  }
  function scanV2Html(r) {
    const L = r.leak || {}, conf = (L.checks || []).filter((c) => c.confidence === "confirmed"), unc = (L.checks || []).filter((c) => c.confidence !== "confirmed");
    return '<section class="card"><div class="row sp" style="flex-wrap:nowrap;align-items:flex-start"><div class="grow"><h3>' + esc(L.url || "") + '</h3><p class="mu xs">' + (L.rendered ? "Viewed in a real browser" : "Quick check only (browser scanner not connected), so nothing is claimed as missing") + " \xB7 " + (L.pages_checked || []).length + ' pages</p></div><span class="score ' + ((L.leak_score || 0) >= 40 ? "hi" : "") + '" title="Opportunity score">' + (L.leak_score ?? "\u2013") + "</span></div>" +
      ((L.strengths || []).length ? '<h2 style="margin-top:14px">Working well</h2><ul class="sm" style="margin:6px 0 0 18px">' + L.strengths.map((x) => "<li>" + esc(x.finding) + "</li>").join("") + "</ul>" : "") +
      '<h2 style="margin-top:14px">Opportunities</h2>' + (conf.length ? '<ul class="sm" style="margin:6px 0 0 18px">' + conf.map((c) => "<li><b>" + esc(c.label) + ":</b> " + esc(c.finding) + (c.evidence && c.evidence.page ? ' <span class="mu2 xs">(' + esc(String(c.evidence.page).replace(/^https?:\\/\\/(www\\.)?/, "")) + ")</span>" : "") + "</li>").join("") + "</ul>" : '<p class="mu sm">No clear gaps confirmed on the website.</p>') +
      (unc.length ? '<p class="mu xs" style="margin-top:12px">Couldn\\'t confirm: ' + unc.map((c) => esc(c.label)).join(", ") + "</p>" : "") +
      (r.contact && (r.contact.emails || []).length ? '<p class="mu xs" style="margin-top:8px">Published: ' + esc(r.contact.emails.join(", ")) + "</p>" : "") + "</section>";
  }
  function scanHtml(rep) {
    if (!rep.ok && rep.error) return '<div class="empty">' + esc(rep.url || "") + ": " + esc(rep.error) + "</div>";
    const h = rep.home || {};
    const chips = (arr, none) => (arr && arr.length ? arr.map((x) => '<span class="chip ok">' + esc(x) + "</span>").join(" ") : '<span class="chip">' + none + "</span>");
    const yes = (b) => (b ? '<span class="chip ok">yes</span>' : '<span class="chip bad">missing</span>');
    return '<section class="card"><div class="row" style="flex-wrap:nowrap;align-items:flex-start"><div class="grow"><h3>' + esc(h.title || rep.url) + '</h3><p class="mu sm">' + esc(rep.url) + " \xB7 " + ((rep.load_ms || 0) / 1000).toFixed(1) + "s \xB7 " + (rep.https ? "HTTPS" : "not secure") + " \xB7 " + (h.viewport ? "mobile-ready" : "not mobile-ready") + '</p></div><span class="score ' + (rep.opportunity_score >= 60 ? "hi" : "") + '" style="width:64px;height:64px;font-size:22px" title="Opportunity score">' + rep.opportunity_score + "</span></div>" +
      '<div class="grid" style="margin-top:16px;gap:10px">' + [["Booking", chips(h.booking, "none")], ["Chat", chips(h.chat, "none")], ["Tracking", chips(h.tracking, "none")], ["Platform", chips(h.platform, "unknown")]].map(([k, v]) => '<div class="c3 item"><div class="lab" style="margin:0 0 6px">' + k + "</div>" + v + "</div>").join("") + "</div>" +
      ((rep.gaps || []).length ? '<h2 style="margin-top:18px">Opportunities</h2><ul class="sm" style="margin:8px 0 0 18px">' + rep.gaps.map((g) => "<li>" + esc(g.text) + "</li>").join("") + "</ul>" : "") +
      '<div class="row sm" style="margin-top:16px;gap:8px">SEO: title ' + (h.title_length || 0) + " chars \xB7 meta " + (h.meta_description_length ? h.meta_description_length + " chars" : '<span class="chip bad">missing</span>') + " \xB7 H1 " + yes(h.h1 && h.h1.length) + " \xB7 schema " + yes(h.local_business_schema) + " \xB7 sitemap " + yes(rep.sitemap_xml) + (h.emails && h.emails.length ? " \xB7 " + esc(h.emails[0]) : "") + "</div></section>";
  }
`;
// v365 (58b8b20) Studio's own examples inside shared app code: the chat's suggestions on Studio's own Command (a client
// copy shows its own list, so these never appeared there), the Clients screen's "(like Moonmane)" and Sub-account care's
// "/support Karinya" example; on a client's build each is "" and 038 uses plain wording or nothing.
var STUDIO_APP_SUGG = `["Build my most important tasks for today", "Show me moonmane.com", "Brief me on the business today", "What needs my approval?", "How are we tracking to the monthly target?", "Who should I call today?", "Run a prospect hunt for dental clinics", "What did the team do overnight?"]`;
var STUDIO_APP_CLIENT_EG = " (like Moonmane)";
var STUDIO_APP_SUPPORT_EG = "/support Karinya: tour reminders aren’t sending";
