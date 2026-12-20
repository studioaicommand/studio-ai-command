// v413 (PREMIUM 2a) "Do AI assistants recommend you?" Once a month (each month in the Command's own time zone, from
// 6am, so a new Command gets its first check on its first day), Command asks an AI assistant with web search three
// questions a local would ask about this business's own offers in its own place ("Who's the best place for a beginner
// pottery course in Paddington?"), the way ChatGPT-style answers are given, and keeps for each one: whether the
// business was named, where it came in the list of businesses named, and who was named instead. Nothing is sent to
// anyone; the value report, Value and Money show it (v414, 2b: aiSeenSummary below).
// - The questions come from the owner's offers (Settings › Offers), then the services Command learned from their
//   website, then their industry; the place is the location in their profile (or their time zone's city).
// - The AI is asked directly, NOT through the client prompt (whose banner says "this Command belongs to ..."), so the
//   answer isn't steered towards the business: it is never told whose Command this is.
// - Metered like every AI call (job "ai_visibility"), on that Command's own AI key, inside its monthly AI limit: with no
//   AI key, the AI paused, the monthly limit reached or the AI out of credit, nothing is asked and the check waits.
// - Capped: 3 questions, up to 3 web searches each, and AI_SEEN_MAX_USD (default US$0.50) a month; a check that stops
//   at the cap keeps what it has. A question that fails is asked again on the next hourly run, the answered ones are
//   kept, and after 3 tries the month keeps what it has, so a broken key never costs more than 3 runs a month.
// - Stored in team_settings key ai_seen: { months: { "YYYY-MM": { at, place, questions: [{ q, named, rank,
//   competitors, excerpt, at }], named, asked, cost_usd, done, capped }, ... }, tries: { "YYYY-MM": n } }, last 12.
// GET /value/ai-seen and POST /value/ai-seen/check (both owner only, like the rest of /value).
var AI_SEEN_KEY = "ai_seen";
var AI_SEEN_Q = 3;
var AI_SEEN_TRIES = 3;
var AI_SEEN_KIND = { allied_health: "physio", dental: "dentist", aesthetics_beauty: "beauty salon", property_management: "property manager", trades: "tradie", childcare_education: "childcare centre", fitness_wellness: "gym", courses_coaching: "coach", professional_services: "accountant", hospitality: "cafe", other: "local business" };
function aiSeenMaxUsd(env) { const v = +(env && env.AI_SEEN_MAX_USD); return v > 0 && v < 20 ? v : 0.5; }
// A short plain name for an offer or service: no price, no long description
function aiSeenTerm(x) {
  let t = typeof x === "string" ? x : String((x && (x.name || x.title)) || "");
  t = t.replace(/\s*[(\[].*$/, "").replace(/\s+[-–—|·:]\s+.*$/, "").replace(/\$\s?\d.*$/, "").replace(/\s+/g, " ").trim();
  if (t.length < 3 || t.length > 60 || !/\p{L}/u.test(t)) return "";
  return /^[A-Z][a-z]/.test(t) && !/^[A-Z][a-z]+\s+[A-Z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
}
function aiSeenTerms(i, offers, services) {
  const seen = new Set(), out = [];
  const add = (t) => { const k = String(t || "").toLowerCase(); if (t && !seen.has(k)) { seen.add(k); out.push(t); } };
  for (const o of offers || []) add(aiSeenTerm(o));
  for (const s of services || []) add(aiSeenTerm(s));
  if (out.length < AI_SEEN_Q) add(aiSeenTerm(i && i.industry));
  if (!out.length) add(AI_SEEN_KIND[i && i.template] || AI_SEEN_KIND.other);
  return out.slice(0, AI_SEEN_Q);
}
// Three questions a local would type into an AI assistant
function aiSeenQuestions(i, offers, services, place) {
  const t = aiSeenTerms(i, offers, services), kind = aiSeenTerm(i && i.industry) || AI_SEEN_KIND[i && i.template] || t[0];
  const a = t[0], b = t[1] || kind || a, c = t[2] || a;
  return [
    "Who's the best place for " + a + " in " + place + "?",
    "Can you recommend somewhere for " + b + " near " + place + "?",
    "Where should I go for " + c + " around " + place + "? I'd like somewhere with great reviews."
  ];
}
function aiSeenNorm(s) {
  return " " + String(s || "").toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(the|pty|ltd|limited|co|inc)\b/g, " ").replace(/\s+/g, " ").trim() + " ";
}
// Is this name (or this text) the business?
function aiSeenIsUs(name, us) {
  const a = aiSeenNorm(name), b = aiSeenNorm(us);
  if (b.trim().length < 3 || a.trim().length < 3) return false;
  if (a === b || a.includes(b)) return true;
  // "Test Academy Paddington" vs "Test Academy": the shorter must still be a real name, not one common word
  return b.includes(a) && (a.trim().split(" ").length >= 2 || a.trim().length >= 8);
}
function aiSeenParse(text, us) {
  const raw = String(text || "");
  let names = [];
  const m = raw.match(/NAMED:\s*(\[[\s\S]*?\])\s*$/m) || raw.match(/NAMED:\s*(\[[\s\S]*\])/);
  if (m) { try { const j = JSON.parse(m[1]); if (Array.isArray(j)) names = j.map((x) => String(typeof x === "string" ? x : (x && x.name) || "").replace(/\s+/g, " ").trim().slice(0, 80)).filter((x) => x.length > 1); } catch {} }
  const answer = raw.replace(/\n?\s*NAMED:[\s\S]*$/, "").trim();
  const at = names.findIndex((n) => aiSeenIsUs(n, us));
  const named = at >= 0 || aiSeenNorm(answer).includes(aiSeenNorm(us)) && aiSeenNorm(us).trim().length >= 3;
  const comp = [], ck = new Set();
  for (const n of names) { const k = aiSeenNorm(n); if (aiSeenIsUs(n, us) || ck.has(k)) continue; ck.add(k); comp.push(n); }
  return { named: !!named, rank: at >= 0 ? at + 1 : null, competitors: comp.slice(0, 5), excerpt: answer.replace(/\s+/g, " ").slice(0, 600) };
}
var AI_SEEN_SYSTEM = "You are a helpful AI assistant, like ChatGPT or Google's AI answers, answering a question from someone who lives in PLACE, Australia. Search the web first, then answer the way you normally would: name the specific local businesses you would recommend, best first, with a short reason for each. Recommend on merit from what you find. Keep the answer under 200 words.\n\nAfter your answer, end with one last line exactly like this:\nNAMED: [\"First business\", \"Second business\"]\nlisting every business you named in your answer, in the order you recommended them (NAMED: [] if you named none).";
// One question, asked straight to the AI (metered by the fetch wrapper as job ai_visibility). Never through the client
// prompt: the answer must not know whose Command is asking.
async function aiSeenAsk(env, q, place, loc) {
  const model = env.AI_SEEN_MODEL || (typeof WSD_FAST === "function" ? WSD_FAST(env) : "claude-haiku-5-5");
  const body = { model, max_tokens: 900, system: AI_SEEN_SYSTEM.replace("PLACE", place), tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3, user_location: loc }], messages: [{ role: "user", content: q }] };
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    const e = new Error("AI " + r.status + ": " + t.replace(/\s+/g, " ").slice(0, 200));
    e.capped = AI_CAP_RE.test(t) || /allowance|AI limit|monthly limit/i.test(t);
    throw e;
  }
  const d = await r.json();
  const text = (d.content || []).filter((c) => c && c.type === "text").map((c) => c.text || "").join("").trim();
  const usd = typeof meterCost === "function" ? meterCost(d.model || model, d.usage).usd || 0 : 0;
  return { text, usd };
}
function aiSeenMonthOf(now) { return String(now.date || "").slice(0, 7); }
async function aiSeenRead(env) {
  const rows = await select(env, "team_settings", "key=eq." + AI_SEEN_KEY + "&select=value&limit=1"); // throws: never rebuilt from {}
  const v = rows && rows[0] && rows[0].value;
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
async function aiSeenSave(env, v) {
  const months = Object.keys(v.months || {}).sort().reverse().slice(0, 12);
  const out = { months: Object.fromEntries(months.map((k) => [k, v.months[k]])), tries: Object.fromEntries(Object.entries(v.tries || {}).filter(([k]) => months.includes(k) || k >= (months[0] || ""))) };
  await upsert(env, "team_settings", [{ key: AI_SEEN_KEY, value: out, updated_at: new Date().toISOString() }], "key");
  return out;
}
// The hourly job (and Check now). Returns CRON_NOT_DUE when there's nothing to do or it has to wait.
async function aiSeenMonthly(env, { force = false, when = new Date() } = {}) {
  const idle = typeof CRON_NOT_DUE !== "undefined" ? CRON_NOT_DUE : null;
  if (!env.ANTHROPIC_API_KEY) return force ? { ok: false, skipped: "no_ai_key", error: "Command has no AI key, so it can't ask the AI assistants yet." } : idle;
  const i = (await instGet(env).catch(() => null)) || {};
  if (i.unread) return force ? { ok: false, error: "Couldn't read the business profile, so nothing was asked. Try again in a minute." } : idle;
  if (typeof planPortfolio === "function" && i.custom && (await planPortfolio(env).catch(() => false))) return force ? { ok: false, skipped: "portfolio", error: "A portfolio Command has no business of its own to check." } : idle;
  const now = await localNow(env, when), month = aiSeenMonthOf(now);
  if (!force && now.hour < 6) return idle;
  const st = await aiSeenRead(env);
  const months = { ...(st.months || {}) }, tries = { ...(st.tries || {}) };
  let cur = months[month];
  if (!force && cur && cur.done) return idle;
  if (!force && (+tries[month] || 0) >= AI_SEEN_TRIES) return idle;
  if (force && cur && cur.at && Date.now() - Date.parse(cur.at) < 6e5 && cur.done) return { ok: true, recent: true, result: cur, note: "Checked a few minutes ago, so it wasn't asked again." };
  // the monthly AI limit: wait, and don't count it as a try
  if (typeof meterHardStop === "function" && (await meterHardStop().catch(() => false))) return force ? { ok: false, skipped: "ai_limit", error: "This month's AI limit has been reached, so the AI assistants weren't asked. It runs again once there's room." } : idle;
  const place = typeof instPlace === "function" && i.custom ? instPlace(i) : String(i.location || "Brisbane").trim() || "Brisbane";
  const offers = ((await secGet(env, "client_offers").catch(() => null)) || {}).items || [];
  const kb = i.custom ? (await secGet(env, "instance_kb").catch(() => null)) || {} : {};
  const qs = aiSeenQuestions(i, offers, Array.isArray(kb.services) ? kb.services : [], place);
  if (!cur || force || !Array.isArray(cur.questions) || cur.place !== place) cur = { place, questions: qs.map((q) => ({ q })), cost_usd: 0 };
  else cur = { ...cur, questions: cur.questions.map((x) => ({ ...x })) };
  const tz = now.tz || "Australia/Brisbane";
  const loc = { type: "approximate", ...(/^Australia\//.test(tz) ? { country: "AU" } : {}), city: String(place).split(",")[0].trim().slice(0, 60) || tzPlace(tz), timezone: tz };
  const cap = aiSeenMaxUsd(env);
  let spent = +cur.cost_usd || 0, failed = "", capped = false, aiStop = false;
  for (const x of cur.questions) {
    if (x.at) continue;
    if (spent >= cap) { capped = true; break; }
    try {
      const a = await aiSeenAsk(env, x.q, place, loc);
      spent += a.usd;
      Object.assign(x, aiSeenParse(a.text, i.business_name || ""), { at: new Date().toISOString() });
    } catch (e) {
      if (e && e.capped) { aiStop = true; break; }
      failed = String((e && e.message) || e).slice(0, 200);
    }
  }
  const answered = cur.questions.filter((x) => x.at);
  cur.cost_usd = Math.round(spent * 1e6) / 1e6;
  cur.asked = answered.length;
  cur.named = answered.filter((x) => x.named).length;
  cur.at = new Date().toISOString();
  if (capped) cur.capped = true;
  if (!aiStop && failed) tries[month] = (+tries[month] || 0) + 1;
  cur.done = answered.length === cur.questions.length || capped || (+tries[month] || 0) >= AI_SEEN_TRIES;
  if (!cur.done && failed) cur.error = failed; else delete cur.error;
  months[month] = cur;
  await aiSeenSave(env, { months, tries });
  if (aiStop && !answered.length) return force ? { ok: false, skipped: "ai_limit", error: "The AI is out of credit or at its limit, so the AI assistants weren't asked. It runs again once there's room." } : idle;
  if (!cur.done && failed) return { ok: false, error: "Asked " + answered.length + " of " + cur.questions.length + " questions; the rest is asked again next hour (" + failed + ")", result: cur };
  return { ok: true, month, result: cur };
}
// v414 (PREMIUM 2b) What the screens and the monthly value report show: the newest finished month (up to the month
// given, so a report never uses a check from after it was due), compared with the finished month before it:
// "Named in 2 of 3 AI answers (up from 1)", one plain tip from what the answers showed, and each question with where the
// business came or who was named instead. Built from what was kept; nothing is asked here.
function aiSeenTermOf(q) { const m = String(q || "").match(/\bfor (.+?) (?:in|near|around) /); return m ? m[1].trim() : ""; }
function aiSeenSummary(st, upto) {
  const all = (st && st.months) || {};
  const ks = Object.keys(all).filter((k) => (!upto || k <= upto) && all[k] && all[k].done && +all[k].asked > 0).sort().reverse();
  if (!ks.length) return null;
  const cur = all[ks[0]], prev = ks[1] ? all[ks[1]] : null;
  const qs = (cur.questions || []).filter((x) => x && x.at);
  const named = qs.filter((x) => x.named).length, asked = qs.length;
  let line = "Named in " + named + " of " + asked + " AI answer" + (asked === 1 ? "" : "s");
  if (prev) { const pn = +prev.named || 0; line += pn === named ? " (the same as last month)" : " (" + (named > pn ? "up" : "down") + " from " + pn + ")"; }
  const count = {};
  for (const x of qs) for (const c of x.competitors || []) { const k = aiSeenNorm(c); if (!count[k]) count[k] = { name: c, n: 0 }; count[k].n++; }
  const instead = Object.values(count).sort((a, b) => b.n - a.n).slice(0, 3).map((x) => x.name);
  const missed = qs.filter((x) => !x.named).map((x) => aiSeenTermOf(x.q)).filter(Boolean);
  const place = String(cur.place || "").trim() || "your area", first = aiSeenTermOf(qs[0] && qs[0].q);
  const tip = !named ? "Ask happy customers to mention " + (first ? first + " and " : "") + place + " in their Google reviews. AI assistants lean on reviews when they choose who to name."
    : named < asked ? "You weren't named when someone asked about " + (missed[0] || "one of your services") + ". A clear line about " + (missed[0] || "it") + " in " + place + " on your website and Google profile helps AI assistants find you for it."
    : "Keep the Google reviews coming, and ask happy customers to mention " + place + ", so you stay the business AI assistants name.";
  return { month: ks[0], at: cur.at || null, place: cur.place || "", named, asked, prev: prev ? { month: ks[1], named: +prev.named || 0, asked: +prev.asked || 0 } : null, line, tip, named_instead: instead, missed, questions: qs.map((x) => ({ q: x.q, named: !!x.named, rank: x.rank || null, competitors: x.competitors || [] })) };
}
// For the value report on the 1st: the newest finished check up to the report's own day, or null (never blocks the report)
async function aiSeenForReport(env, when = new Date()) {
  try { const now = await localNow(env, when); return aiSeenSummary(await aiSeenRead(env), aiSeenMonthOf(now)); } catch { return null; }
}
function aiSeenView(st) {
  const ks = Object.keys((st && st.months) || {}).sort().reverse();
  const pick = (k) => { const m = st.months[k] || {}; return { month: k, at: m.at || null, place: m.place || "", named: +m.named || 0, asked: +m.asked || 0, done: !!m.done, capped: !!m.capped, questions: (m.questions || []).filter((x) => x.at).map((x) => ({ q: x.q, named: !!x.named, rank: x.rank || null, competitors: x.competitors || [], excerpt: x.excerpt || "" })) }; };
  return { latest: ks.length ? pick(ks[0]) : null, summary: aiSeenSummary(st), history: ks.slice(0, 6).map((k) => { const m = pick(k); return { month: k, named: m.named, asked: m.asked }; }) };
}
async function aiSeenRoute(p, m, body, env) {
  if (p === "/value/ai-seen" && m === "GET") {
    const st = await aiSeenRead(env).catch(() => null);
    if (!st) return json({ ok: false, error: "Couldn't read the AI assistant check right now. Try again in a minute." }, 503);
    return json({ ok: true, ...aiSeenView(st) });
  }
  if (p === "/value/ai-seen/check" && m === "POST") {
    const r = await aiSeenMonthly(env, { force: true });
    return json(r && typeof r === "object" ? r : { ok: false, error: "Nothing to check right now." }, r && r.ok === false && !r.skipped && /couldn't read/i.test(r.error || "") ? 503 : 200);
  }
  return null;
}
