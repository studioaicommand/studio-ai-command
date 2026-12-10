// v225 The lost-leads offer gets its own page. Businesses emailed about "money already in your business" land on a
// Lost Revenue Report made for them: what we found (their real findings only), where money usually slips, a calculator
// they fill in with their own numbers, how it comes back, and one button to book the free 30-minute lost revenue check.
// Never says AI, software, automation, app or bot. No prices.
function lrEsc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
var LR_BANNED = /\b(AI|A\.I\.|artificial intelligence|software|automation|automated|automate|chat ?bot|bot|app)\b/i;
// v225 Studio Flow's own work shown on the report (live client sites).
var LR_WORK = [
  ["Moonmane", "Hair salon", "The top answer when people ask Google about low-tox hair, bringing in bookings from people who\u2019d never heard of the salon.", "moonmane.com", "moonmane"],
  ["LeakStop", "Shower repairs", "A rebuilt website, local search and Google Business Profile, so the phone rings from people who need it now.", "leakstop.com.au", "leakstop"],
  ["Lady in Red", "Mentoring, pure.LOVE", "A premium website with her booking system built in, so people go from reading to booking a call in a few clicks.", "katiatrotsenko.com", "ladyinred"],
  ["Pure Life Force", "Men\u2019s coaching, Sunshine Coast", "Bookings, follow-ups and onboarding all in one place, with the website set up to be found on Google.", "purelifeforce.com.au", "purelifeforce"]
];
function lrIsLost(pd) { return !!(pd && pd.p && pd.p.leak_report && pd.p.leak_report.pitch === "revenue_recovery"); }
// Only confirmed problems from the public website, in plain words, and only ones that don't mention technology.
function lrFindings(lr) {
  const out = [];
  const lt = lr && lr.live_test;
  if (lt && lt.result && lt.result !== "waiting") {
    const s = lt.summary || (lt.result === "replied" ? "We sent an honest enquiry and got a reply in " + (lt.reply_minutes || 0) + " minutes." : "We sent an honest enquiry and it didn't get a reply within 48 hours.");
    if (!LR_BANNED.test(s)) out.push({ k: "We tested it", t: s });
  }
  for (const c of (lr && lr.checks) || []) {
    if (out.length >= 3) break;
    const bad = c.status === "fail" || c.status === "warn";
    const sure = !c.confidence || c.confidence === "confirmed";
    const t = String(c.finding || "").trim();
    if (bad && sure && t && !LR_BANNED.test(t) && c.key !== "tracking" && c.key !== "site") out.push({ k: c.label || "What we saw", t });
  }
  return out.slice(0, 3);
}
function lrStrength(lr) {
  const sn = lr && lr.packet && lr.packet.snapshot;
  if (sn && +sn.google_rating >= 4.3 && +sn.google_reviews >= 20) return "People clearly love what you do: " + (+sn.google_rating).toFixed(1) + " stars from " + (+sn.google_reviews) + " Google reviews. That's exactly why every enquiry that slips through costs you.";
  const s = ((lr && lr.strengths) || []).map((x) => (x && x.finding) || x).find((x) => x && !LR_BANNED.test(String(x)));
  return s ? String(s) : "";
}
function lrDefaults(lr) {
  const e = lr && lr.estimate;
  const value = Math.max(50, Math.min(5000, Math.round(+(e && e.value_per) || 150)));
  const perMonth = e && e.missed_per_month ? (+e.missed_per_month[0] + +e.missed_per_month[1]) / 2 : 8;
  const week = Math.max(1, Math.min(20, Math.round(perMonth / 4.3)));
  return { value, week, past: 80 };
}
function lostPage(pd) {
  const p = pd.p || {}, lr = p.leak_report || {};
  const name = lrEsc(pd.name), first = p.decision_maker ? lrEsc(String(p.decision_maker).split(/\s+/)[0]) : "";
  const finds = lrFindings(lr), strength = lrStrength(lr), dv = lrDefaults(lr);
  const findHtml = finds.length ? '<section class="sec"><p class="eb">What we found</p><h2>A few things we noticed when we looked at ' + name + '.</h2><div class="finds">' + finds.map((f, i) => '<div class="find"><span class="fn">0' + (i + 1) + '</span><div><span class="fk">' + lrEsc(f.k) + '</span><p>' + lrEsc(f.t) + '</p></div></div>').join("") + '</div>' + (strength ? '<p class="good">' + lrEsc(strength) + '</p>' : "") + '</section>' : (strength ? '<section class="sec"><p class="good">' + lrEsc(strength) + '</p></section>' : "");
  const tiles = [
    ["Enquiries nobody got back to", "A message on Instagram, a form on the website, a text on Saturday. It gets seen, then buried while you're with a client."],
    ["Missed calls with no call back", "Calls that come in while you're busy or after hours. Most people don't leave a message. They ring the next business."],
    ["Quotes and bookings that went quiet", "Someone was interested, asked a question, then life got busy. Nobody followed up, so they never booked."],
    ["Past clients who drifted away", "People who loved coming to you but haven't been back in six months or more. Not unhappy, just never invited back."]
  ];
  const steps = [
    ["Everything in one place", "Calls, emails, Instagram, Facebook, website and texts all land in one inbox, so nothing gets lost across fifty open tabs."],
    ["Every enquiry followed up", "Missed calls get a text back straight away, and anyone who goes quiet gets a friendly follow-up until they book or say no thanks."],
    ["Past clients invited back", "A personal check-in goes to people you haven't seen in a while, in your voice. It's the easiest revenue there is."]
  ];
  return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>' + name + ' · Lost Revenue Report</title>' +
    '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet"><style>' +
    ':root{--bg:#060D1A;--bg2:#0B1628;--ink:#F2F5FA;--mu:#9DAEC6;--line:rgba(160,190,230,.14);--acc:#3B8CFF;--sky:#16C1F3;--gold:#E8C98A}*{box-sizing:border-box}html,body{margin:0}body{font:16px/1.65 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}a{color:inherit}' +
    'h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:500;letter-spacing:-.015em;margin:0}' +
    '.bar{border-bottom:1px solid var(--line);background:rgba(6,13,26,.82);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);position:sticky;top:0;z-index:3}.bar .in{max-width:1040px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px}.bar img{height:28px;width:auto;display:block}.bar .tag{font-size:12.5px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bar .tag b{color:var(--ink);font-weight:600}' +
    '.hero{background:radial-gradient(900px 520px at 88% -20%,rgba(59,140,255,.20),transparent 62%),radial-gradient(700px 460px at -10% 30%,rgba(22,193,243,.07),transparent 60%);border-bottom:1px solid var(--line)}.hero .in{max-width:1040px;margin:0 auto;padding:72px 20px 64px}' +
    '.eb{font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--sky);margin:0 0 14px}.hero h1{font-size:clamp(34px,5.4vw,58px);line-height:1.06;max-width:820px;margin-bottom:20px}.hero h1 em{font-style:italic;color:var(--gold)}.lead{font-size:clamp(17px,2vw,19px);color:var(--mu);max-width:680px;margin:0 0 30px}' +
    '.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:50px;padding:0 26px;border-radius:999px;background:linear-gradient(135deg,var(--acc),var(--sky));color:#fff;font-weight:700;text-decoration:none;box-shadow:0 10px 30px rgba(59,140,255,.28)}.btn:hover{filter:brightness(1.06)}.sub{font-size:13.5px;color:var(--mu);margin-top:12px}' +
    '.wrap{max-width:1040px;margin:0 auto;padding:0 20px}.sec{padding:64px 0;border-bottom:1px solid var(--line)}.sec h2{font-size:clamp(26px,3.4vw,36px);line-height:1.15;max-width:760px;margin-bottom:26px}' +
    '.finds{display:grid;gap:14px}.find{display:flex;gap:18px;align-items:flex-start;background:var(--bg2);border:1px solid var(--line);border-radius:18px;padding:20px 22px}.fn{font-family:Fraunces,Georgia,serif;font-size:26px;color:var(--gold);line-height:1;min-width:36px}.fk{display:block;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--sky);margin-bottom:4px}.find p{margin:0;font-size:17px}.good{margin:22px 0 0;padding:16px 20px;border-left:3px solid var(--gold);background:rgba(232,201,138,.06);border-radius:0 14px 14px 0;color:#E9DFC9;max-width:760px}' +
    '.tiles{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}@media(max-width:760px){.tiles{grid-template-columns:1fr}}.tile{background:var(--bg2);border:1px solid var(--line);border-radius:18px;padding:22px}.tile h3{font-size:20px;margin-bottom:8px}.tile p{margin:0;color:var(--mu)}' +
    '.calc{display:grid;grid-template-columns:1.1fr .9fr;gap:18px;align-items:stretch}@media(max-width:820px){.calc{grid-template-columns:1fr}}.in3{background:var(--bg2);border:1px solid var(--line);border-radius:20px;padding:22px;display:grid;gap:16px}.in3 label{display:grid;gap:6px;font-size:14px;color:var(--mu)}.in3 input{font:600 20px Inter,sans-serif;color:var(--ink);background:#08121F;border:1px solid rgba(160,190,230,.25);border-radius:12px;padding:12px 14px;width:100%}.in3 input:focus{outline:2px solid var(--acc);outline-offset:1px}.res{border-radius:20px;padding:26px;background:linear-gradient(160deg,#10284A,#0A1830);border:1px solid rgba(59,140,255,.35);display:flex;flex-direction:column;justify-content:center;gap:6px}.res .lbl{font-size:13px;color:var(--mu)}.res .big{font-family:Fraunces,Georgia,serif;font-size:clamp(38px,6vw,54px);color:var(--gold);line-height:1.05}.res .yr{font-size:17px}.res small{color:var(--mu);margin-top:8px}' +
    '.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;counter-reset:s}@media(max-width:820px){.steps{grid-template-columns:1fr}}.step{background:var(--bg2);border:1px solid var(--line);border-radius:18px;padding:22px}.step:before{counter-increment:s;content:counter(s);display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,var(--acc),var(--sky));font-weight:700;margin-bottom:14px}.step h3{font-size:20px;margin-bottom:8px}.step p{margin:0;color:var(--mu)}.note2{margin-top:18px;color:var(--mu);font-size:15px}' +
    '.work{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}@media(max-width:820px){.work{grid-template-columns:1fr}}.wk{display:flex;flex-direction:column;text-decoration:none;background:linear-gradient(160deg,#0E2142,#0A1630);border:1px solid var(--line);border-radius:18px;overflow:hidden;transition:transform .2s,border-color .2s}.wb{display:flex;flex-direction:column;flex:1;padding:20px 22px 22px}.shot{display:block;background:#0A1426;border-bottom:1px solid var(--line)}.dots{display:flex;align-items:center;gap:6px;padding:9px 12px;background:#0D1A30}.dots i{width:9px;height:9px;border-radius:50%;background:rgba(160,190,230,.28)}.dots em{font-style:normal;font-size:11.5px;color:var(--mu);margin-left:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.shot img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;object-position:top}.wk:hover{transform:translateY(-3px);border-color:rgba(59,140,255,.5)}.wk .ind{font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--sky)}.wk h3{font-size:22px;margin:6px 0 8px}.wk p{margin:0 0 16px;color:var(--mu);flex:1}.wk .dom{font-weight:600;color:#CFE3FF}.web{margin-top:22px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;padding:20px 22px;border:1px dashed rgba(160,190,230,.3);border-radius:18px}.web p{margin:0;max-width:620px}.web2{margin-top:22px;display:grid;grid-template-columns:1fr 1fr;align-items:stretch;border:1px solid rgba(59,140,255,.35);border-radius:20px;overflow:hidden;background:linear-gradient(160deg,#10284A,#0A1830)}.web2>.wr:only-child{grid-column:1/-1}@media(max-width:820px){.web2{grid-template-columns:1fr}}.web2 .shot{border-bottom:0;border-right:1px solid var(--line)}.web2 .shot img{height:100%;min-height:220px}.web2 .wr{padding:26px;display:flex;flex-direction:column;justify-content:center;gap:10px}.web2 h3{font-size:24px}.web2 p{margin:0;color:var(--mu)}.web2 form{margin:6px 0 0}.web2 .btn{border:0;cursor:pointer;font:700 16px Inter,sans-serif;align-self:flex-start;margin-top:6px}.btn2{display:inline-flex;align-items:center;min-height:46px;padding:0 22px;border-radius:999px;border:1px solid rgba(160,190,230,.4);color:var(--ink);font-weight:700;text-decoration:none}.btn2:hover{border-color:var(--sky)}' +
    '.ty{display:flex;gap:22px;align-items:center;background:var(--bg2);border:1px solid var(--line);border-radius:22px;padding:24px}.ty img{width:84px;height:84px;border-radius:50%;object-fit:cover;flex:none;border:2px solid rgba(232,201,138,.5)}.ty p{margin:0 0 6px;font-size:17px}.ty small{color:var(--mu)}@media(max-width:560px){.ty{flex-direction:column;align-items:flex-start}}' +
    '.cta{padding:72px 0 80px;text-align:center}.cta h2{font-size:clamp(28px,4vw,42px);max-width:720px;margin:0 auto 14px}.cta p{color:var(--mu);max-width:600px;margin:0 auto 26px}footer{border-top:1px solid var(--line);color:var(--mu);font-size:13px;text-align:center;padding:26px 20px 40px}' +
    '</style></head><body>' +
    '<header class="bar"><div class="in"><img src="/demo-assets/logo.png" alt="Studio Flow &amp; Systems" width="117" height="28"><div class="tag">Prepared for <b>' + name + '</b></div></div></header>' +
    '<section class="hero"><div class="in"><p class="eb">Lost Revenue Report</p><h1>' + (first ? first + ", here’s" : "Here’s") + ' where ' + name + ' is quietly <em>losing bookings</em>.</h1><p class="lead">When you’re busy doing the actual work, enquiries come in from everywhere: the phone, email, Instagram, Facebook, the website, texts. Some slip through. Not because you don’t care, but because there’s only one of you. This report shows where that money usually goes, and how to bring it back.</p><a class="btn" href="' + PACK_BOOK + '" target="_blank" rel="noopener">Book your free lost revenue check</a><p class="sub">30 minutes, free, no obligation.</p></div></section>' +
    '<main class="wrap">' + findHtml +
    '<section class="sec"><p class="eb">Where money usually slips</p><h2>Most established businesses lose clients in the same four places.</h2><div class="tiles">' + tiles.map((t) => '<div class="tile"><h3>' + t[0] + '</h3><p>' + t[1] + '</p></div>').join("") + '</div></section>' +
    '<section class="sec"><p class="eb">Your numbers</p><h2>What it could be worth to ' + name + '.</h2><div class="calc"><div class="in3">' +
    '<label>Enquiries that slip through in a typical week<input id="lrW" type="number" inputmode="numeric" min="0" max="200" value="' + dv.week + '"></label>' +
    '<label>Average value of a new client ($)<input id="lrV" type="number" inputmode="numeric" min="0" max="100000" value="' + dv.value + '"></label>' +
    '<label>Past clients you haven’t seen in 6 months or more<input id="lrP" type="number" inputmode="numeric" min="0" max="100000" value="' + dv.past + '"></label>' +
    '</div><div class="res"><span class="lbl">If you won back half the missed enquiries and 1 in 10 past clients came back</span><span class="big" id="lrM">\u2014</span><span class="yr">a month, or <b id="lrY">\u2014</b> a year</span><small>These are your numbers, not ours. Change them to match your business.</small></div></div></section>' +
    '<section class="sec"><p class="eb">How it comes back</p><h2>One hub that catches what slips through and brings people back.</h2><div class="steps">' + steps.map((s) => '<div class="step"><h3>' + s[0] + '</h3><p>' + s[1] + '</p></div>').join("") + '</div><p class="note2">We set it up for you, in your brand, on what you already use. Nothing goes to a customer without your OK.</p></section>' +
    '<section class="sec"><p class="eb">Some of our work</p><h2>Websites that bring people in, and the system behind them.</h2><div class="work">' + LR_WORK.map((w) => '<a class="wk" href="https://' + w[3] + '" target="_blank" rel="noopener"><span class="shot"><span class="dots"><i></i><i></i><i></i><em>' + w[3] + '</em></span><img src="/demo-assets/work/' + w[4] + '.jpg" alt="' + w[0] + ' website" loading="lazy" onerror="this.parentNode.style.display=\'none\'"></span><span class="wb"><span class="ind">' + w[1] + '</span><h3>' + w[0] + '</h3><p>' + w[2] + '</p><span class="dom">' + w[3] + ' \u2192</span></span></a>').join("") + '</div>' + lrWebBox(pd) + '</section>' +
    '<section class="sec"><div class="ty"><img src="/demo-assets/ty.jpg" alt="Ty Brazel" width="84" height="84"><div><p>“I put this together after looking at how people find and reach ' + name + '. On the call I’ll show you exactly where enquiries are slipping and what they’re worth. If it’s not useful, no hard feelings.”</p><small>Ty Brazel, Studio Flow &amp; Systems</small></div></div></section>' +
    '</main>' +
    '<section class="cta"><div class="wrap"><h2>See exactly where your money is slipping.</h2><p>A free 30-minute lost revenue check. You’ll leave with a clear picture of what’s being missed and what it’s worth, whether or not we work together.</p><a class="btn" href="' + PACK_BOOK + '" target="_blank" rel="noopener">Book your free lost revenue check</a></div></section>' +
    '<footer>Ty Brazel · Studio Flow &amp; Systems · Brisbane · Prepared for ' + name + '</footer>' +
    '<script>(function(){var f=function(id){var v=parseFloat(document.getElementById(id).value);return isFinite(v)&&v>0?v:0};var fm=function(n){return "$"+Math.round(n).toLocaleString("en-AU")};function go(){var m=f("lrW")*4.33*0.5*f("lrV")+f("lrP")*0.1*f("lrV")/12;m=Math.round(m);document.getElementById("lrM").textContent=fm(m);document.getElementById("lrY").textContent=fm(m*12)}["lrW","lrV","lrP"].forEach(function(id){document.getElementById(id).addEventListener("input",go)});go()})();</script>' +
    '</body></html>';
}
// v225 Live screenshots of our work for the report, captured with the same browser the demos use and kept for 2 weeks.
async function lrWorkShot(env, key) {
  const w = LR_WORK.find((x) => x[4] === key);
  if (!w) return null;
  const k = "lrwork_" + key, v = await secGet(env, k).catch(() => null);
  if (v && v.b64 && Date.now() - Date.parse(v.at || 0) < 14 * 864e5) return v.b64;
  const b = await screenshot(env, "https://" + w[3]).catch(() => null);
  if (b) { await secPut(env, k, { b64: b, at: new Date().toISOString() }).catch(() => {}); return b; }
  return (v && v.b64) || null;
}
async function lrWorkWarm(env) { for (const w of LR_WORK) await lrWorkShot(env, w[4]).catch(() => {}); }
// v225 Mirrors the Growth Pack: their own homepage, designed on request. Press the button and Claude builds it with their
// photos, they get an email when it's ready and Ty gets a call alert (same flow as /pack/build).
function lrWebBox(pd) {
  const tok = lrEsc(pd.d && pd.d.token), name = lrEsc(pd.name);
  const site = pd.p && pd.p.website ? String(pd.p.website).replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
  const shot = tok ? '<span class="shot"><span class="dots"><i></i><i></i><i></i><em>' + lrEsc(site || "your website today") + '</em></span><img src="/demo/' + tok + '/shot.jpg" alt="' + name + ' website today" loading="lazy" onerror="this.parentNode.style.display=\'none\'"></span>' : "";
  let right;
  if (pd.site) right = '<h3>Your new homepage is ready</h3><p>Built for ' + name + ', in your own style with your own photos, and made to turn visitors into bookings.</p><a class="btn" href="' + lrEsc(pd.site) + '" target="_blank" rel="noopener">See your new homepage</a>';
  else if (pd.requested) right = '<h3>Your new homepage is being designed</h3><p>In your own style with your own photos. It\u2019s ready later today, and I\u2019ll email you the link as soon as it is.</p>';
  else if (pd.canBuild) right = '<h3>Want to see your website redesigned?</h3><p>Press the button and I\u2019ll design a new homepage for ' + name + ': built to be found on Google and to turn visitors into bookings, in your own style with your own photos. It\u2019s ready later today and I\u2019ll email you the link. No cost, no obligation.</p><form method="post" action="/demo/' + tok + '/pack/build"><button class="btn" type="submit">Design my new homepage</button></form>';
  else right = '<h3>Need a new website too?</h3><p>We design websites built to be found on Google and to turn visitors into bookings, in your own style with your own photos. Ask about it on the call.</p><a class="btn2" href="' + PACK_BOOK + '" target="_blank" rel="noopener">Talk about a website</a>';
  return '<div class="web2">' + shot + '<div class="wr">' + right + '</div></div>';
}
