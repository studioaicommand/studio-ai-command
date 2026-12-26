// v175 Exact AI cost meter. Every call to Claude (and OpenAI images, Google Places) is metered where it happens, at
// the published price for the exact model used: input, output, 5-minute and 1-hour cache writes, cache reads, web
// searches, and Haiku's long-prompt rate. Each call is tagged with the job that made it (lead finding, leak report,
// Studio build, chat…) from the code path, so cost per lead, per demo and per reply are real, not estimates.
// Prices: USD per million tokens, from Anthropic's pricing page (checked 9 Dec 2026). Ty can override any of them
// in Settings (pricing.models). Images and Places are per-call estimates, reconciled monthly with the billed totals.
var METER_PRICES = [
  [/fable-5-2|mythos-5-2/, { in: 8, out: 40, w5: 10, w1: 16, hit: 0.2 }],
  [/fable-5-1|mythos-5-1|fable-5(?!-)|mythos-5(?!-)/, { in: 10, out: 50, w5: 12.5, w1: 20, hit: 0.25 }],
  [/opus-5-5/, { in: 4, out: 20, w5: 5, w1: 8, hit: 0.2 }],
  [/sonnet-5-5/, { in: 2, out: 10, w5: 2.5, w1: 4, hit: 0.1 }],
  [/haiku-5-5/, { in: 0.1, out: 0.5, w5: 0.125, w1: 0.2, hit: 0.01, long: { in: 0.5, out: 2.5, w5: 0.625, w1: 1, hit: 0.05 } }],
  [/opus-5(?!-5)|opus-4-[5-8]/, { in: 5, out: 25, w5: 6.25, w1: 10, hit: 0.5 }],
  [/sonnet-5(?!-5)/, { in: 2, out: 10, w5: 2.5, w1: 4, hit: 0.2 }],
  [/opus-4(?:-1|-0|$|-2025)|opus-4(?!-)/, { in: 15, out: 75, w5: 18.75, w1: 30, hit: 1.5 }],
  [/sonnet-4|sonnet-3/, { in: 3, out: 15, w5: 3.75, w1: 6, hit: 0.3 }],
  [/haiku-4-5/, { in: 1, out: 5, w5: 1.25, w1: 2, hit: 0.1 }]
];
var METER_WEB_SEARCH_USD = 10 / 1000;
function meterRates(model, settings) {
  const m = String(model || "").toLowerCase();
  const own = settings?.pricing?.models && settings.pricing.models[m];
  if (own && +own.in >= 0 && +own.out >= 0) return { in: +own.in, out: +own.out, w5: +own.w5 || +own.in * 1.25, w1: +own.w1 || +own.in * 2, hit: +own.hit || +own.in * 0.1, custom: true };
  const hit = METER_PRICES.find(([re]) => re.test(m));
  return hit ? hit[1] : { ...METER_PRICES[8][1], unknown: true };
}
// The exact USD cost of one Messages API response.
function meterCost(model, u, settings) {
  if (!u) return { usd: 0 };
  let r = meterRates(model, settings);
  const cc = u.cache_creation || {};
  const w1 = +cc.ephemeral_1h_input_tokens || 0;
  const w5 = cc.ephemeral_5m_input_tokens != null ? +cc.ephemeral_5m_input_tokens || 0 : Math.max(0, (+u.cache_creation_input_tokens || 0) - w1);
  const inp = +u.input_tokens || 0, out = +u.output_tokens || 0, hit = +u.cache_read_input_tokens || 0;
  if (r.long && inp + w5 + w1 + hit > 1e5) r = { ...r, ...r.long };
  const searches = +(u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
  const usd = (inp * r.in + out * r.out + w5 * r.w5 + w1 * r.w1 + hit * r.hit) / 1e6 + searches * METER_WEB_SEARCH_USD;
  return { usd, inp, out, w5, w1, hit, searches, fetches: +(u.server_tool_use && u.server_tool_use.web_fetch_requests) || 0, unknown: !!r.unknown };
}
// Which job made this call, read from the code path (innermost match wins).
var METER_STAGES = [
  [/\b(sbBuild|sbAsk|sbSave|brDeliver|brBackup)\b/, "studio_build", "head_of_sales"],
  [/\bsbPhotos\b/, "studio_photos", "head_of_sales"],
  [/\b(sbStart|packConceptBuild)\b/, "studio_research", "head_of_sales"],
  [/\bbuildDemo\b/, "demo_research", "head_of_sales"],
  [/\b(leakScan|leakFor\w*|scanV2|siteScan)\b/i, "leak_report", "head_of_sales"],
  // v262 these use the quick structured ask (wsdAsk) too, so they must come before the template_demo rule
  [/\b(spokenBrief|voiceBriefing|awayTick)\b/, "voice", "chief_of_staff"],
  [/\b(mailPitchCheck)\b/, "replies", "head_of_sales"],
  // v352 the shared quick-ask helpers (wsdAsk, wsdLog…, moved to 022b in v333 and used by the DM desk, Google search
  // check, owner finder, social screen and more) no longer count as template_demo on their own: only real website demo
  // steps do, so AI costs by job show where the money actually goes.
  [/\b(wsd(?!(?:Ask|Log|Usage|Aud|Now|Id)\b)\w+|demoDirector\w*)\b/, "template_demo", "head_of_sales"],
  [/\b(finder\w*|idealClient\w*|hunt\w*|prospectHunt\w*|nosite\w*|noSite\w*|findBusinesses\w*)\b/i, "lead_finding", "head_of_sales"],
  [/\b(ah[A-Z]\w*)\b/, "after_hours", "head_of_sales"],
  [/\b(outreach\w*|campaign\w*|enrol\w*|dm[A-Z]\w*|writeEmail\w*|coldEmail\w*|sequence\w*)\b/, "outreach_writing", "head_of_sales"],
  [/\b(siteDemoChat|demoChat\w*|widget\w*|receptionist\w*)\b/i, "receptionist", "head_of_sales"],
  [/\b(callLabel\w*)\b/, "call_labels", "head_of_sales"], // v415 (PREMIUM 3a) the label on each synced phone call
  [/\b(aiSeen\w*)\b/, "ai_visibility", "head_of_marketing"], // v413 (PREMIUM 2a) the monthly AI assistant check
  [/\b(reply\w*|inbox\w*|draftReply\w*)\b/i, "replies", "head_of_sales"],
  [/\b(commandChat)\b/, "command_chat", "chief_of_staff"],
  [/\b(agResearchOne|agTick)\b/, "background_jobs", "chief_of_staff"],
  [/\b(macStep|macClaude)\b/, "mac_control", "chief_of_staff"],
  [/\b(sct\w+|scCheck|scRun\w*)\b/, "client_care", "chief_of_staff"],
  [/\b(brain\w*|learn\w*)\b/i, "learning", "chief_of_staff"]
];
function meterStage() {
  const lim = Error.stackTraceLimit; Error.stackTraceLimit = 40;
  const st = String(new Error().stack || ""); Error.stackTraceLimit = lim;
  const frames = st.split("\n").slice(2);
  // The most specific job anywhere on the path wins (a Studio build's research counts as the Studio build).
  let best = -1;
  for (const f of frames) {
    const fn = (f.match(/at (?:async )?([\w$.]+)/) || [])[1] || "";
    if (!fn || /^(meter\w*|wrapped|fetch|callClaude|Object\.|Array\.|Promise\.)/.test(fn)) continue;
    METER_STAGES.forEach(([re], i) => { if (re.test(fn) && (best < 0 || i < best)) best = i; });
  }
  return best >= 0 ? { stage: METER_STAGES[best][1], dept: METER_STAGES[best][2] } : { stage: "other", dept: "chief_of_staff" };
}
var METER_Q = [];
function meterPush(rec) { METER_Q.push(rec); if (METER_Q.length > 400) METER_Q.splice(0, METER_Q.length - 400); meterGo(); }
// v499 (SHOULD 124) Every save still going is kept, not only the newest. A cost is saved a moment after its AI call is
// answered, then the month's limit is checked and the owner told: Cloudflare cuts all of that off once the request has
// ended, unless the request is asked to wait. Only the newest save used to be waited for, and only by the next request,
// so a cost could go missing from the month's AI spend or the owner never be told the limit was reached.
var METER_GOING = new Set(), METER_GONE_MS = 6e4;
function meterGo() {
  const s = { at: Date.now() };
  METER_GOING.add(s);
  s.p = meterDrain().catch(() => {}).finally(() => METER_GOING.delete(s));
  globalThis.__sfMeterP = Promise.all([...METER_GOING].map((x) => x.p));
}
// Waits for every save going right now; saves that start later are waited for by the request that made them. One that
// never ends (its own request was cut off, say the visitor closed the page) holds nobody longer than METER_SETTLE_MS
// (default 25s, inside Cloudflare's 30s), and after a minute it's no longer waited for.
async function meterSaves() {
  for (const s of METER_GOING) if (Date.now() - s.at > METER_GONE_MS) METER_GOING.delete(s);
  if (!METER_GOING.size) return;
  let timer = null;
  const enough = new Promise((ok) => { timer = setTimeout(ok, cfRate(globalThis.__sfMeterEnv, "METER_SETTLE_MS", 25e3)); });
  try { await Promise.race([Promise.all([...METER_GOING].map((s) => s.p)), enough]); } finally { clearTimeout(timer); }
}
async function meterDrain() {
  const env = globalThis.__sfMeterEnv;
  if (!env || !METER_Q.length) return;
  const rows = METER_Q.splice(0);
  const settings = await getSettings(env).catch(() => ({}));
  const fx = +(settings?.pricing?.usd_aud) > 0.5 ? +settings.pricing.usd_aud : 1.55;
  AI_RES.fx = fx;
  try {
    await insert(env, "team_usage", rows.map((r) => ({ department: r.dept, source: "meter:" + r.stage, model: r.model, calls: 1, input_tokens: r.inp || 0, output_tokens: r.out || 0, cache_write_tokens: (r.w5 || 0) + (r.w1 || 0), cache_read_tokens: r.hit || 0, web_searches: r.searches || 0, cost_usd: Math.round(r.usd * 1e6) / 1e6, cost_aud: Math.round(r.usd * fx * 1e6) / 1e6, prospects: 0, enrols: 0 })));
  } catch (e) { console.error("meter:", String(e.message).slice(0, 160)); return; }
  // v383 a call's reservation is freed only once its real cost is saved (a failed save keeps it until it expires)
  await Promise.all(rows.filter((r) => r.resv).map((r) => aiReserveFree(env, r.resv)));
  await meterLiveCheck(env, rows.some((r) => r.tight)).catch(() => {});
}
// v383 (SHOULD 77) The live check above acts only after a call is paid for, so every call already on its way when the
// limit was crossed still went through (50 website chats at once with A$10 left: all 50 answered by the AI). Now, on a
// Command with a hard monthly AI limit this month, every AI call through the meter (Claude, OpenAI images and voice)
// first saves a short-lived reservation row in team_settings (key aires:<time>:<running number>:<random>, value
// { at, aud }) of what it is likely to cost: its own request's worst case (input at ~4 characters a token plus all of
// max_tokens, at the model's price) or what the last call of the same job cost in this copy, whichever is more. It goes
// ahead only while the month total (the hourly figure plus every usage row since it was counted) plus the reservations
// made before its own is under the limit; otherwise its reservation is removed and it gets the same "allowance reached"
// answer as the hard stop, without the limit being saved on (nothing more was spent; the live check saves it once the
// calls on their way are paid for). So calls at once are let through in order until the money left is spoken for, and
// the month ends at most one call past the limit. A reservation is removed once the call's real cost is saved, or at
// once when the call fails; one older than AI_RESERVE_TTL_MS (default 6 minutes, past every AI time limit) counts for
// nothing and is tidied away. Like the live check this never guesses: if the status, the reservation or the usage rows
// can't be read or saved, the call goes ahead as before (the hourly check and the live check stay the backstop).
// A Command with no hard limit this month (Studio's own) writes no reservation and makes no extra database call
// beyond reading its status.
var AI_RES = { seq: 0, last: 0, tidy: 0, fx: 1.55, lastUsd: {} };
function aiReserveKey(t, n, rnd) { return "aires:" + String(Math.max(0, Math.floor(t))).padStart(15, "0") + ":" + String(n % 1e6).padStart(6, "0") + ":" + rnd; }
function aiReserveEstUsd(kind, url, init, who, env) {
  let usd = 0;
  try {
    if (kind === "claude") {
      const b = JSON.parse(init && typeof init.body === "string" ? init.body : "{}");
      const r = meterRates(b.model || "", null);
      const tin = Math.ceil(JSON.stringify([b.system || "", b.messages || [], b.tools || []]).length / 4);
      const tout = Math.min(Math.max(0, +b.max_tokens || 4096), 128000);
      usd = (tin * r.in + tout * r.out) / 1e6;
    } else if (kind === "image") usd = +(env && env.IMAGE_COST_USD) || 0.04;
    else if (kind) usd = meterVoiceCost(kind, init, env || {}).usd;
  } catch {}
  const seen = +AI_RES.lastUsd[who.stage + "|" + kind] || 0;
  return Math.max(usd, seen, 0);
}
async function aiReserveFree(env, key) {
  if (typeof key !== "string" || !/^aires:\d{15}:\d{6}:[0-9a-f]{12}$/.test(key)) return;
  await remove(env, "team_settings", "key=eq." + encodeURIComponent(key)).catch(() => {});
}
async function aiReserve(env, usd) {
  let fu = null;
  try { const rows = await select(env, "team_settings", "key=eq.fair_use_status&select=value&limit=1"); fu = Array.isArray(rows) && rows[0] && rows[0].value; } catch { return null; }
  // v387 (red team R39) a month already saved as stopped is refused here, and this copy remembers it, so a copy that read
  // "limit not on" less than a minute before (meterHardStop's memory) makes no more AI calls once another copy saved it on
  if (fu && fu.hard && String(fu.month || "") === aiMonth()) { globalThis.__sfHardStop = { at: Date.now(), v: true }; return { refused: true, total: +fu.spend_aud || 0 }; }
  if (!fu || fu.month !== aiMonth() || fu.hard || !(+fu.hard_aud > 0)) return null;
  const since = Date.parse(fu.counted_to || fu.at || "");
  if (!Number.isFinite(since)) return null;
  const ttl = cfRate(env, "AI_RESERVE_TTL_MS", 36e4);
  const t = Math.max(Date.now(), AI_RES.last); AI_RES.last = t;
  const rnd = [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const key = aiReserveKey(t, ++AI_RES.seq, rnd);
  const aud = Math.round(Math.max(0, +usd || 0) * (+AI_RES.fx > 0.5 ? +AI_RES.fx : 1.55) * 1e4) / 1e4;
  try { await call(env, "POST", "team_settings", [{ key, value: { at: t, aud }, updated_at: new Date(t).toISOString() }], "return=minimal"); }
  catch { return null; }
  let ahead = 0, extra = 0;
  try {
    const rows = await select(env, "team_settings", "select=key,value&key=like." + encodeURIComponent("aires:") + "*&key=gte." + encodeURIComponent(aiReserveKey(t - ttl, 0, "")) + "&key=lt." + encodeURIComponent(key) + "&limit=5000");
    if (!Array.isArray(rows)) throw new Error("reservations read failed");
    for (const r of rows) {
      const k = String((r && r.key) || ""), m = k.match(/^aires:(\d{15}):\d{6}:[0-9a-f]{0,12}$/);
      if (!m || k >= key || t - +m[1] >= ttl) continue;
      ahead += Math.max(0, +(r.value && r.value.aud) || 0);
    }
    extra = await fairUseSpend(env, new Date(since));
  } catch { await aiReserveFree(env, key); return null; }
  // tidy (at most once a minute per copy): expired reservations are read, then each is removed by its exact key, so a
  // filter the database didn't apply can never remove anything but an expired reservation
  if (t - AI_RES.tidy > 6e4) {
    AI_RES.tidy = t;
    const cut = aiReserveKey(t - ttl, 0, "");
    select(env, "team_settings", "select=key&key=like." + encodeURIComponent("aires:") + "*&key=lt." + encodeURIComponent(cut) + "&limit=200")
      .then((old) => Promise.all((Array.isArray(old) ? old : []).map((r) => String((r && r.key) || "")).filter((k) => /^aires:\d{15}:\d{6}:[0-9a-f]{12}$/.test(k) && k < cut).map((k) => aiReserveFree(env, k))))
      .catch(() => {});
  }
  const total = Math.round(((+fu.spend_aud || 0) + extra + ahead) * 100) / 100;
  if (total >= +fu.hard_aud) { await aiReserveFree(env, key); console.error("AI call held: A$" + total + " of A$" + fu.hard_aud + " spent or on its way"); return { refused: true, total }; }
  // v499 the money left may not cover this call: the limit is checked as soon as its real cost is saved (meterLiveCheck)
  return { key, tight: total + aud >= +fu.hard_aud };
}
// v308 (red team R6c) the hard monthly AI limit flips as the money is spent, not only in the hourly check: after the
// meter saves its rows, the month total is the hourly figure plus every usage row made since that figure was counted
// (all isolates' rows, read from the database). At or past the limit the status is saved hard, this isolate stops at
// once (others within a minute, meterHardStop) and the owner gets the same one note as the hourly check. Only a flip
// to hard is ever saved (never a lower snapshot over a newer one); a failed read changes nothing. At most one check per
// METER_LIVE_CHECK_MS (default 30s) per isolate, except (v499) after a call the money left might not cover (tight): that
// one is always checked, or checked again once the check already running is done. Before, a call that crossed the limit
// within 30 seconds of the last check left the owner untold until the next hourly run, with the AI already refusing
// calls. Copies with no hard limit this month (Studio's own) never flip.
var METER_LIVE = { at: 0, busy: false, again: false };
async function meterLiveCheck(env, tight) {
  if (!env) return;
  // v499 a check cut off halfway counts as busy for a minute, not for as long as this copy of Command runs
  if (METER_LIVE.busy && Date.now() - METER_LIVE.at < METER_GONE_MS) { if (tight) METER_LIVE.again = true; return; }
  if (!tight && Date.now() - METER_LIVE.at < cfRate(env, "METER_LIVE_CHECK_MS", 3e4)) return;
  METER_LIVE.busy = true;
  try {
    do { METER_LIVE.again = false; METER_LIVE.at = Date.now(); await meterLiveOnce(env); } while (METER_LIVE.again);
  } finally { METER_LIVE.busy = false; }
}
async function meterLiveOnce(env) {
  const rows = await select(env, "team_settings", "key=eq.fair_use_status&select=value&limit=1");
  const fu = Array.isArray(rows) && rows[0] && rows[0].value; const month = aiMonth();
  if (!fu || fu.month !== month || fu.hard || !(+fu.hard_aud > 0)) return;
  const since = Date.parse(fu.counted_to || fu.at || "");
  if (!Number.isFinite(since)) return;
  const t0 = new Date(Date.now() - 1e3).toISOString();
  const extra = await fairUseSpend(env, new Date(since));
  const total = Math.round(((+fu.spend_aud || 0) + extra) * 100) / 100;
  if (total < +fu.hard_aud) return;
  globalThis.__sfHardStop = { at: Date.now(), v: true };
  const st = { ...fu, spend_aud: total, pct: fu.cap_aud ? Math.round(total / fu.cap_aud * 100) : null, paused: !!fu.cap_aud && total >= fu.cap_aud, hard: true, at: new Date().toISOString(), counted_to: t0, live: true };
  await saveSetting(env, "fair_use_status", st);
  await notify(env, await fairUseHardNote(env, month, total), { urgent: true, alert: true }).catch(() => {});
}
// v226 Every Claude call has a time limit and one calm retry when Anthropic is overloaded (529).
// A call that runs past AI_TIMEOUT_MS (default 120s) is stopped and answered with AI_SLOW_MSG instead of hanging;
// a caller's own time limit (Command chat) gets the same answer. Overloaded twice: same answer. Never retried on a
// timeout, so the wait never doubles. Marked with x-sf-ai so callers (callClaude, the AI Gateway) don't retry again.
var AI_SLOW_MSG = "The AI is slow right now and didn't answer in time. Nothing was lost; please try again in a minute.";
function aiSlowRes(kind, status) {
  return new Response(JSON.stringify({ type: "error", error: { type: kind === "timeout" ? "timeout_error" : "overloaded_error", message: AI_SLOW_MSG } }), { status, headers: { "content-type": "application/json", "x-sf-ai": kind } });
}
function aiOverloaded(status, text) { return status === 529 || ((status === 503 || status === 500) && /overloaded/i.test(String(text || ""))); }
async function aiGuardFetch(orig, input, init) {
  const env = globalThis.__sfMeterEnv || {};
  // A caller can ask for a longer limit (Command chat: 150s, scheduled jobs 300s) with x-sf-ai-limit; its own signal still counts too.
  let h = null, asked = 0;
  const ih = init && init.headers;
  try {
    if (ih && typeof ih.get === "function") { if (ih.has("x-sf-ai-limit")) { h = new Headers(ih); asked = +h.get("x-sf-ai-limit") || 0; h.delete("x-sf-ai-limit"); } }
    else if (ih && typeof ih === "object" && !Array.isArray(ih)) { const k = Object.keys(ih).find((x) => x.toLowerCase() === "x-sf-ai-limit"); if (k) { asked = +ih[k] || 0; h = { ...ih }; delete h[k]; } }
  } catch { h = null; }
  const ms = Math.max(50, asked || +env.AI_TIMEOUT_MS || 12e4), wait = Math.max(0, env.AI_RETRY_MS != null && env.AI_RETRY_MS !== "" ? +env.AI_RETRY_MS : 2e3);
  const once = async () => {
    const ctrl = new AbortController(), theirs = init && init.signal;
    let timer = null, timedOut = false;
    const stop = () => { try { ctrl.abort(theirs && theirs.reason); } catch {} };
    if (theirs) { if (theirs.aborted) stop(); else theirs.addEventListener("abort", stop, { once: true }); }
    const limit = new Promise((res) => { timer = setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch {} res(null); }, ms); });
    try {
      const call = orig(input, { ...(init || {}), ...(h ? { headers: h } : {}), signal: ctrl.signal });
      const r = await Promise.race([call.catch((e) => { if (timedOut) return null; throw e; }), limit]);
      if (!r) return aiSlowRes("timeout", 504);
      return r;
    } catch (e) {
      if (/TimeoutError|AbortError/.test(String(e && e.name)) || /timed? ?out|aborted/i.test(String(e && e.message))) return aiSlowRes("timeout", 504);
      throw e;
    } finally { if (timer) clearTimeout(timer); if (theirs) theirs.removeEventListener("abort", stop); }
  };
  let r = await once();
  if (r.headers.get("x-sf-ai")) { console.error("AI call stopped: no answer within " + (ms / 1e3).toFixed(ms < 1e4 ? 1 : 0) + "s"); return r; }
  if (r.status >= 500 && aiOverloaded(r.status, await r.clone().text().catch(() => ""))) {
    if (wait) await new Promise((ok) => setTimeout(ok, wait));
    r = await once();
    if (r.headers.get("x-sf-ai")) return r;
    if (r.status >= 500 && aiOverloaded(r.status, await r.clone().text().catch(() => ""))) { console.error("AI overloaded twice, giving up for now"); return aiSlowRes("overloaded", 529); }
  }
  return r;
}
// v231 OpenAI voice is metered too, so a client's voice calls and voice notes count toward their AI allowance and stop
// at the hard limit like everything else. OpenAI doesn't say what a live call cost when it starts, so each is an
// estimate (Settings can't see minutes): a live call REALTIME_CALL_COST_USD (default US$0.30, about 3 minutes), speech
// TTS_COST_USD_PER_1K_CHARS (default US$0.015, about a minute of speech). The Costs screen reconciles with OpenAI's bill
// when OPENAI_ADMIN_KEY is set. Hanging up and other OpenAI calls are not voice and pass straight through.
var METER_LIMIT_MSG = "This Command's AI allowance for the month has been reached. It resets on the 1st, or Studio Flow can raise it.";
function meterVoiceKind(url, init) {
  // v232 ElevenLabs voice notes (a client's own ElevenLabs voice) are voice too
  if (/^https:\/\/api\.elevenlabs\.io\/v1\/text-to-speech\//.test(url)) return String((init && init.method) || "GET").toUpperCase() === "POST" ? "eleven" : "";
  if (!/^https:\/\/api\.openai\.com\//.test(url)) return "";
  if (String((init && init.method) || "GET").toUpperCase() !== "POST") return "";
  if (/\/v1\/realtime\/calls\/?(\?|$)/.test(url)) return "realtime";
  if (/\/v1\/audio\/speech(\?|$)/.test(url)) return "speech";
  if (/\/v1\/chat\/completions(\?|$)/.test(url)) {
    try { const b = JSON.parse(typeof init.body === "string" ? init.body : "{}"); if ((b.modalities || []).includes("audio") || b.audio) return "speech"; } catch {}
  }
  return "";
}
function meterVoiceCost(kind, init, env) {
  const num = (v, d) => (v != null && v !== "" && Number.isFinite(+v) && +v >= 0 ? +v : d);
  if (kind === "realtime") {
    let model = "gpt-realtime";
    try { const sess = init && init.body && typeof init.body.get === "function" ? init.body.get("session") : null; const m = sess && JSON.parse(String(sess)).model; if (m) model = String(m).slice(0, 60); } catch {}
    return { model, usd: num(env.REALTIME_CALL_COST_USD, 0.3) };
  }
  if (kind === "eleven") {
    // v232 estimate per 1,000 characters spoken (ELEVENLABS_COST_USD_PER_1K_CHARS, default US$0.30, ElevenLabs' dearest
    // self-serve rate, so a client's allowance is never under-counted); the client's own ElevenLabs bill is the exact figure.
    let model = "elevenlabs", chars = 0;
    try { const b = JSON.parse(typeof init.body === "string" ? init.body : "{}"); model = "elevenlabs/" + String(b.model_id || "voice").slice(0, 48); chars = String(b.text || "").length; } catch {}
    return { model, usd: Math.max(1, chars) / 1000 * num(env.ELEVENLABS_COST_USD_PER_1K_CHARS, 0.3) };
  }
  let model = "openai-speech", chars = 0;
  try {
    const b = JSON.parse(typeof init.body === "string" ? init.body : "{}");
    model = String(b.model || model).slice(0, 60);
    chars = typeof b.input === "string" ? b.input.length : (b.messages || []).filter((x) => x.role === "user").reduce((a, x) => a + String(x.content || "").length, 0);
  } catch {}
  return { model, usd: Math.max(1, chars) / 1000 * num(env.TTS_COST_USD_PER_1K_CHARS, 0.015) };
}
// v232 Cloudflare Workers AI voice notes don't go through fetch (env.AI.run), so the voice note asks here first and
// records itself after: stopped at the hard limit like every other AI call, metered at CF_TTS_COST_USD_PER_1K_CHARS
// (default US$0.03 per 1,000 characters, Cloudflare's listed Aura-2 rate).
async function meterRunVoice(env, model, text, run) {
  if (await meterHardStop()) throw new Error(METER_LIMIT_MSG);
  const who = meterStage();
  const out = await run();
  try {
    const v = env && env.CF_TTS_COST_USD_PER_1K_CHARS, rate = v != null && v !== "" && Number.isFinite(+v) && +v >= 0 ? +v : 0.03;
    meterPush({ ...who, model, usd: Math.max(1, String(text || "").length) / 1000 * rate, stage: who.stage === "other" ? "voice" : who.stage });
  } catch {}
  return out;
}
// v252 Workers AI text answers (freeAsk, FREE_AI_MODEL) and memory embeddings (memEmbed) don't go through fetch either,
// so they ask here first and record themselves after, like meterRunVoice: stopped at a client's hard monthly limit and
// written to that Command's own usage. Cloudflare bills per token; when Workers AI doesn't say how many it used, they
// are estimated at 4 characters a token. Rates (USD per million tokens, overridable): CF_LLM_USD_PER_M_IN (default
// 0.293) and CF_LLM_USD_PER_M_OUT (default 2.253), Cloudflare's listed Llama 3.3 70B fast rates; CF_EMBED_USD_PER_M
// (default 0.067), the listed bge-base rate.
function cfRate(env, k, d) { const v = env && env[k]; return v != null && v !== "" && Number.isFinite(+v) && +v >= 0 ? +v : d; }
function cfTok(chars) { return Math.max(1, Math.ceil(Math.max(0, +chars || 0) / 4)); }
function cfLlmCost(env, inChars, out) {
  const u = out && typeof out === "object" && out.usage ? out.usage : null;
  const tin = u && +u.prompt_tokens > 0 ? +u.prompt_tokens : cfTok(inChars);
  let outText = "";
  try { const r = out && typeof out === "object" && "response" in out ? out.response : out; outText = typeof r === "string" ? r : JSON.stringify(r ?? ""); } catch {}
  const tout = u && +u.completion_tokens >= 0 && u.completion_tokens != null ? +u.completion_tokens : cfTok(outText.length);
  return (tin * cfRate(env, "CF_LLM_USD_PER_M_IN", 0.293) + tout * cfRate(env, "CF_LLM_USD_PER_M_OUT", 2.253)) / 1e6;
}
function cfEmbedCost(env, chars) { return cfTok(chars) * cfRate(env, "CF_EMBED_USD_PER_M", 0.067) / 1e6; }
async function meterRunAI(env, model, run, cost) {
  if (await meterHardStop()) throw new Error(METER_LIMIT_MSG);
  const who = meterStage();
  const out = await run();
  try { const usd = +cost(out); meterPush({ ...who, model: String(model || "workers-ai").slice(0, 80), usd: Number.isFinite(usd) && usd > 0 ? usd : 0 }); } catch {}
  return out;
}
// v233 A live voice call with Command is metered by its real length, not only the start estimate. The start books
// REALTIME_CALL_COST_USD (default US$0.30) and remembers the call (OpenAI's call ID, start time, what's been booked) in
// this Command's own team_settings. While the call is on, the app ticks once a minute (and once at hang-up); each tick
// books the minutes since the start at REALTIME_COST_USD_PER_MIN (default US$0.10, so the start estimate covers the
// first 3 minutes) less what's already booked. The length comes from the server's clock, never the browser's. A tick
// past the hard monthly limit, or past VOICE_CALL_MAX_MIN (default 16, the app ends calls at 15), hangs the call up
// at OpenAI and tells the app to stop. A tick for a call this Command didn't start does nothing.
var VOICE_LIVE_KEY = "voice_live";
function voiceNum(v, d) { return v != null && v !== "" && Number.isFinite(+v) && +v >= 0 ? +v : d; }
function voiceCallId(res) {
  try { const m = String((res && res.headers && res.headers.get("location")) || "").match(/(rtc_[A-Za-z0-9_-]{4,100})/); return m ? m[1] : null; } catch { return null; }
}
// v234 o.key keeps each website receptionist's calls apart from Command's own and from every other receptionist's
// (key voice_live_w_<receptionist id>), so one receptionist can never tick or end another's call.
// v264 one row per call (key <scope>:<call id>), so two calls starting or ticking in the same instant can never
// overwrite each other's record. A call remembered the old way (one list per scope) is still read, ticked and ended.
const voiceRowKey = (key, id) => key + ":" + id;
const voiceFresh = (c) => c && typeof c.id === "string" && Number.isFinite(+c.at) && Date.now() - c.at < 3 * 36e5;
async function voiceLiveLoad(env, key = VOICE_LIVE_KEY) {
  const [row] = await select(env, "team_settings", `key=eq.${encodeURIComponent(key)}&select=value&limit=1`);
  const calls = row && row.value && Array.isArray(row.value.calls) ? row.value.calls : [];
  return calls.filter(voiceFresh);
}
async function voiceLiveSave(env, calls, key = VOICE_LIVE_KEY) {
  await upsert(env, "team_settings", [{ key, value: { calls: calls.slice(-20) }, updated_at: new Date().toISOString() }], "key");
}
async function voiceCallLoad(env, key, id) {
  const [row] = await select(env, "team_settings", `key=eq.${encodeURIComponent(voiceRowKey(key, id))}&select=value&limit=1`);
  const c = row && row.value && Array.isArray(row.value.calls) ? row.value.calls[0] : null;
  return voiceFresh(c) && c.id === id ? c : null;
}
async function voiceCallSave(env, key, c) {
  await upsert(env, "team_settings", [{ key: voiceRowKey(key, c.id), value: { calls: [c] }, updated_at: new Date().toISOString() }], "key");
}
async function voiceLiveStart(env, res, model, o = {}) {
  const id = voiceCallId(res);
  if (!id) return null;
  const key = o.key || VOICE_LIVE_KEY;
  try {
    await voiceCallSave(env, key, { id, at: Date.now(), billed: voiceNum(env.REALTIME_CALL_COST_USD, 0.3), model: String(model || "gpt-realtime").slice(0, 60), ...(typeof o.claim === "string" ? { claim: o.claim } : {}) });
    // tidy: records of calls that never said goodbye (closed tab) are dropped after 3 hours
    await remove(env, "team_settings", "key=like." + encodeURIComponent(key + ":rtc_") + "*&updated_at=lt." + encodeURIComponent(new Date(Date.now() - 3 * 36e5).toISOString())).catch(() => {});
    // v290 every new call also ends and bills this scope's calls that ran past their limit without the app ticking
    await voiceSweep(env, { key }).catch(() => {});
    return id;
  } catch (e) { console.error("voice live start:", String(e && e.message).slice(0, 120)); return null; }
}
async function voiceHangup(env, id) {
  try {
    const r = await fetch("https://api.openai.com/v1/realtime/calls/" + encodeURIComponent(id) + "/hangup", { method: "POST", headers: { Authorization: "Bearer " + env.OPENAI_API_KEY }, signal: AbortSignal.timeout(1e4) });
    return r.ok || r.status === 404 || r.status === 410;
  } catch { return false; }
}
// o (v234, website receptionist): key, maxMin (its own cap), limitMsg and maxMsg (visitor wording), stage.
async function voiceLiveTick(env, id, end, o = {}) {
  if (typeof id !== "string" || !/^rtc_[A-Za-z0-9_-]{4,100}$/.test(id)) return { ok: false, error: "Unknown call." };
  const key = o.key || VOICE_LIVE_KEY;
  let c = null, legacy = null;
  try {
    c = await voiceCallLoad(env, key, id);
    if (!c) { legacy = await voiceLiveLoad(env, key); c = legacy.find((x) => x.id === id) || null; }
  } catch { return { ok: false, error: "Couldn't read the call just now." }; }
  if (!c) return { ok: false, error: "Unknown call." };
  const maxMin = o.maxMin != null ? o.maxMin : voiceNum(env.VOICE_CALL_MAX_MIN, 16), rate = voiceNum(env.REALTIME_COST_USD_PER_MIN, 0.1);
  const ran = (Date.now() - c.at) / 6e4, mins = Math.min(maxMin, Math.max(0, ran));
  const owed = Math.round(mins * rate * 1e4) / 1e4, extra = Math.round((owed - (+c.billed || 0)) * 1e4) / 1e4;
  if (extra >= 0.001) { try { meterPush({ ...meterStage(), model: c.model, usd: extra, stage: o.stage || "voice" }); } catch {} c.billed = owed; }
  let stop = "";
  if (!end) {
    globalThis.__sfHardStop = null;
    if (await meterHardStop()) stop = o.limitMsg || METER_LIMIT_MSG;
    else if (ran >= maxMin) stop = o.maxMsg || "Voice ended after " + Math.round(maxMin) + " minutes. Start again to continue.";
  }
  // v304 (red team R24) "end" from the app is only a request: the WebRTC call stays live at OpenAI until the server
  // hangs it up too. So every end (the app's goodbye, the limit) is hung up at OpenAI first; only a confirmed hang-up
  // frees the call's place and forgets it. An unconfirmed one keeps the call (billed) marked "ending", so the next
  // sweep (the hourly run, or any new call start in this scope) tries the hang-up again, and its place stays taken.
  let done = false;
  if (end || stop) {
    if (await voiceHangup(env, id)) done = true;
    else c.ending = true;
  }
  if (done) await voiceClaimEnd(env, c, mins); // v303 its place is free again; its minutes count toward the month
  if (legacy) await voiceLiveSave(env, done ? legacy.filter((x) => x.id !== id) : legacy, key).catch(() => {});
  else if (done) await remove(env, "team_settings", "key=eq." + encodeURIComponent(voiceRowKey(key, id))).catch(() => {});
  else await voiceCallSave(env, key, c).catch(() => {});
  return { ok: true, minutes: Math.round(mins * 10) / 10, seconds: Math.round(mins * 60), stop: stop || null };
}
// v290 (red team R12, R18) The server hangs up and bills every live call itself, whatever the browser does. A call
// whose app never ticks (a script, a closed laptop, a phone with timers paused) used to run on unbilled and unended.
// voiceSweep reads every remembered call (Command's own voice_live and each website receptionist's voice_live_w_<id>,
// per-call rows and the old one-list rows), and any call past its limit (Command 16 minutes, a website receptionist
// 5.5) or any call at all once the hard monthly AI limit is on is billed its real minutes (capped at the limit, less
// what's booked) and hung up at OpenAI. It runs in the hourly job and on every new call start (that caller's scope
// only). A hang-up OpenAI doesn't confirm keeps the call (billed) so the next sweep tries again, never billing twice.
function voiceScopeOpts(env, scope) {
  return scope === VOICE_LIVE_KEY
    ? { maxMin: voiceNum(env.VOICE_CALL_MAX_MIN, 16), stage: "voice" }
    : { maxMin: (typeof CLIENT_VOICE_MAX_SECONDS === "number" ? CLIENT_VOICE_MAX_SECONDS + 30 : 330) / 60, stage: "receptionist" };
}
async function voiceSweep(env, o = {}) {
  const only = o.key || null;
  const rows = await select(env, "team_settings", "key=like." + encodeURIComponent((only || VOICE_LIVE_KEY) + "*") + "&select=key,value&limit=1000");
  globalThis.__sfHardStop = null;
  const hard = await meterHardStop().catch(() => false);
  const rate = voiceNum(env.REALTIME_COST_USD_PER_MIN, 0.1);
  const out = { live: 0, ended: 0, billed_usd: 0, hangup_failed: 0 };
  for (const row of Array.isArray(rows) ? rows : []) {
    const m = String((row && row.key) || "").match(/^(voice_live(?:_w_[A-Za-z0-9-]{1,60})?)(?::(rtc_[A-Za-z0-9_-]{4,100}))?$/);
    if (!m || (only && m[1] !== only)) continue;
    const scope = m[1], perCall = !!m[2], { maxMin, stage } = voiceScopeOpts(env, scope);
    const calls = row.value && Array.isArray(row.value.calls) ? row.value.calls : [];
    let changed = false;
    const keep = [];
    for (const c of calls) {
      if (!c || typeof c.id !== "string" || !/^rtc_[A-Za-z0-9_-]{4,100}$/.test(c.id) || !Number.isFinite(+c.at) || (perCall && c.id !== m[2])) continue;
      out.live++;
      const ran = (Date.now() - +c.at) / 6e4;
      if (!hard && ran < maxMin && !c.ending) { keep.push(c); continue; } // v304 a goodbye whose hang-up OpenAI didn't confirm is retried
      const owed = Math.round(Math.min(maxMin, Math.max(0, ran)) * rate * 1e4) / 1e4, extra = Math.round((owed - (+c.billed || 0)) * 1e4) / 1e4;
      if (extra >= 0.001) { try { meterPush({ ...meterStage(), model: c.model || "gpt-realtime", usd: extra, stage }); } catch {} c.billed = owed; out.billed_usd = Math.round((out.billed_usd + extra) * 1e4) / 1e4; changed = true; }
      if (await voiceHangup(env, c.id)) { out.ended++; changed = true; await voiceClaimEnd(env, c, Math.min(maxMin, Math.max(0, ran))); }
      else { out.hangup_failed++; keep.push(c); }
    }
    if (!changed) continue;
    if (perCall) {
      if (keep.length) await voiceCallSave(env, scope, keep[0]).catch(() => {});
      else await remove(env, "team_settings", "key=eq." + encodeURIComponent(row.key)).catch(() => {});
    } else await voiceLiveSave(env, keep, scope).catch(() => {});
  }
  return out;
}
// v303 (red team R12b, R18) Voice calls are counted and capped when they start, from the server's own records, never
// from what a browser reports later. Every call start first saves its own claim row (key vstart:<scope>:<time>:<random>,
// scope "cmd" for Command's own voice, "w_<receptionist id>" for each website receptionist) before OpenAI is called,
// then counts the claims up to its own: so calls started all at once can't all read "nobody on". At most
// VOICE_CALLS_AT_ONCE (default 3) calls are on at once per scope; a website receptionist also refuses the 21st call of
// the day and any call once this month's calls come to its A$ voice cap, counted from the claims (a call that never
// said goodbye counts its real minutes up to its limit). A claim that can't be saved or read refuses the call (fail
// closed). A refused claim, or one whose OpenAI start failed, is removed so it holds no place. Ending a call (the app's
// last tick, the limit, or the server's sweep) marks its claim ended with its minutes. Old claims are tidied away.
var VOICE_AT_ONCE = 3;
const vClaimScope = (key) => key === VOICE_LIVE_KEY ? "cmd" : "w_" + String(key || "").replace(/^voice_live_w_/, "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
const vClaimTs = (t) => String(Math.max(0, Math.floor(t))).padStart(15, "0");
const vClaimRe = /^vstart:(cmd|w_[A-Za-z0-9-]{0,60}):(\d{15}):[0-9a-f]{12}$/;
// o: key (voice_live scope), maxMin, daily (max calls a day, website only), dayStart (ms), monthStart (ms),
// monthCapAud and audPerMin (website only). Returns { ok, claim } or { ok:false, why: "busy"|"at_once"|"daily"|"month" }.
async function voiceClaim(env, o = {}) {
  const scope = vClaimScope(o.key || VOICE_LIVE_KEY), pre = "vstart:" + scope + ":", t = Date.now();
  const atOnce = Math.max(1, Math.floor(voiceNum(env.VOICE_CALLS_AT_ONCE, VOICE_AT_ONCE)) || VOICE_AT_ONCE);
  const maxMin = +o.maxMin > 0 ? +o.maxMin : voiceNum(env.VOICE_CALL_MAX_MIN, 16);
  const mine = pre + vClaimTs(t) + ":" + [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const drop = () => remove(env, "team_settings", "key=eq." + encodeURIComponent(mine)).catch(() => {});
  // v304 (R24) first retry the hang-ups of this scope's calls whose goodbye OpenAI didn't confirm (and end overdue ones),
  // so a call that is really over frees its place before the places are counted
  await voiceSweep(env, { key: o.key || VOICE_LIVE_KEY }).catch(() => {});
  try { await call(env, "POST", "team_settings", [{ key: mine, value: { at: t }, updated_at: new Date(t).toISOString() }], "return=minimal"); }
  catch { return { ok: false, why: "busy" }; }
  let rows;
  const from = Math.min(t - (maxMin + 1) * 6e4, Number.isFinite(o.dayStart) ? o.dayStart : t, Number.isFinite(o.monthStart) ? o.monthStart : t);
  try { rows = await select(env, "team_settings", "select=key,value&key=like." + encodeURIComponent(pre) + "*&key=gte." + encodeURIComponent(pre + vClaimTs(from - 6e4)) + "&key=lte." + encodeURIComponent(mine) + "&limit=5000"); }
  catch { await drop(); return { ok: false, why: "busy" }; }
  // places are taken in order of the claim's own key (time, then random), so two starts at once never both count the other
  const mineRows = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.key === "string" && vClaimRe.test(r.key) && r.key.startsWith(pre) && r.key <= mine);
  if (!mineRows.some((r) => r.key === mine)) mineRows.push({ key: mine, value: { at: t } }); // its own place always counts
  const at = (r) => { const v = r.value && Number.isFinite(+r.value.at) ? +r.value.at : +r.key.split(":")[2]; return v; };
  const minsOf = (r) => r.value && r.value.ended && Number.isFinite(+r.value.mins) ? Math.max(0, +r.value.mins) : Math.min(maxMin, Math.max(0, (t - at(r)) / 6e4));
  const live = mineRows.filter((r) => !(r.value && r.value.ended) && t - at(r) < (maxMin + 1) * 6e4).length;
  let why = "";
  if (live > atOnce) why = "at_once";
  else if (Number.isFinite(o.daily) && Number.isFinite(o.dayStart) && mineRows.filter((r) => at(r) >= o.dayStart).length > o.daily) why = "daily";
  else if (+o.monthCapAud > 0 && +o.audPerMin > 0 && Number.isFinite(o.monthStart)) {
    const spent = mineRows.filter((r) => r.key !== mine && at(r) >= o.monthStart).reduce((a, r) => a + minsOf(r) * o.audPerMin, 0);
    if (spent >= +o.monthCapAud) why = "month";
  }
  if (why) { await drop(); return { ok: false, why }; }
  // tidy: a receptionist's claims are kept for the month (32 days), Command's only for a day (it has no day or month cap)
  await remove(env, "team_settings", "key=like." + encodeURIComponent(pre) + "*&key=lt." + encodeURIComponent(pre + vClaimTs(t - (scope === "cmd" ? 1 : 32) * 864e5))).catch(() => {});
  return { ok: true, claim: mine, release: drop };
}
// A call has ended (hung up, or the app said goodbye): its claim stops counting as on, and keeps its minutes for the month.
async function voiceClaimEnd(env, c, mins) {
  const k = c && typeof c.claim === "string" ? c.claim : "";
  if (!vClaimRe.test(k)) return;
  await upsert(env, "team_settings", [{ key: k, value: { at: +k.split(":")[2], ended: true, mins: Math.round(Math.max(0, +mins || 0) * 100) / 100 }, updated_at: new Date().toISOString() }], "key").catch(() => {});
}
// Install once per isolate, inside any other fetch wrapper (so it sees the original call either way).
async function meterHardStop() {
  const env = globalThis.__sfMeterEnv; if (!env) return false;
  const c = globalThis.__sfHardStop;
  if (c && Date.now() - c.at < 6e4) return c.v;
  let v = false;
  try {
    const [row] = await select(env, "team_settings", "key=eq.fair_use_status&select=value&limit=1");
    const fu = row && row.value; const m = aiMonth();
    v = !!(fu && fu.hard && String(fu.month || "") === m);
  } catch { v = !!(c && c.v); }
  globalThis.__sfHardStop = { at: Date.now(), v };
  return v;
}
function meterInstall(env, ctx) {
  globalThis.__sfMeterEnv = env;
  if (globalThis.__sfMeterOn) return;
  globalThis.__sfMeterOn = true;
  // fetch may be a plain value (Workers) or an accessor (a test harness): call through whichever is there.
  const desc = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const acc = desc && desc.get && desc.set;
  const plain = globalThis.fetch;
  const orig = acc ? (i, o) => desc.get.call(globalThis)(i, o) : plain;
  const meterFetch = async function meterFetch(input, init) {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    const isClaude = /anthropic/.test(url) && /\/v1\/messages(\?|$)/.test(url) && !/count_tokens|batches/.test(url);
    const isImg = /api\.openai\.com\/v1\/images\/(generations|edits)/.test(url);
    const isPlaces = /places\.googleapis\.com/.test(url);
    // v231 OpenAI voice: a live voice call starting (realtime), a voice note (speech) and the spoken fallback (chat with audio)
    const voice = meterVoiceKind(url, init);
    if (!isClaude && !isImg && !isPlaces && !voice) return orig(input, init);
    // v187 a client's hard monthly AI limit stops every AI call, wherever it comes from (v231: voice too)
    if ((isClaude || isImg || voice) && await meterHardStop()) return new Response(JSON.stringify({ type: "error", error: { type: "permission_error", message: METER_LIMIT_MSG } }), { status: 403, headers: { "content-type": "application/json", "x-sf-ai": "limit" } });
    const who = meterStage();
    let model = "";
    try { model = JSON.parse(init && typeof init.body === "string" ? init.body : "{}").model || ""; } catch {}
    // v383 (SHOULD 77) the money left this month is spoken for before the call, not after it is paid for
    const rkind = isClaude ? "claude" : isImg ? "image" : voice;
    let resv = null, tight = false;
    if (rkind) {
      const env0 = globalThis.__sfMeterEnv;
      const got = env0 ? await aiReserve(env0, aiReserveEstUsd(rkind, url, init, who, env0)).catch(() => null) : null;
      if (got && got.refused) return new Response(JSON.stringify({ type: "error", error: { type: "permission_error", message: METER_LIMIT_MSG } }), { status: 403, headers: { "content-type": "application/json", "x-sf-ai": "limit" } });
      resv = got && got.key ? got.key : null; tight = !!(got && got.tight);
    }
    let res;
    try { res = isClaude ? await aiGuardFetch(orig, input, init) : await orig(input, init); }
    catch (e) { if (resv) await aiReserveFree(globalThis.__sfMeterEnv, resv); throw e; }
    const seen = (usd) => { if (rkind && Number.isFinite(+usd) && +usd > 0) AI_RES.lastUsd[who.stage + "|" + rkind] = +usd; };
    let kept = false;
    try {
      if (isClaude && res.ok && !/event-stream/.test(res.headers.get("content-type") || "")) {
        const d = await res.clone().json();
        const c = meterCost(d.model || model, d.usage);
        seen(c.usd); meterPush({ ...who, model: d.model || model, ...c, resv, tight }); kept = !!resv;
      } else if (isImg && res.ok) {
        const d = await res.clone().json().catch(() => ({}));
        const n = Math.max(1, (d.data || []).length);
        const iu = n * (+globalThis.__sfMeterEnv?.IMAGE_COST_USD || 0.04);
        seen(iu); meterPush({ ...who, model: model || "openai-image", usd: iu, stage: who.stage === "other" ? "images" : who.stage, resv, tight }); kept = !!resv;
      } else if (voice && res.ok) {
        const v = meterVoiceCost(voice, init, globalThis.__sfMeterEnv || {});
        seen(v.usd); meterPush({ ...who, model: v.model, usd: v.usd, stage: who.stage === "other" ? "voice" : who.stage, resv, tight }); kept = !!resv;
      } else if (isPlaces && res.ok) {
        meterPush({ ...who, model: "google-places", usd: +globalThis.__sfMeterEnv?.PLACES_COST_USD || 0.032 });
      }
    } catch {}
    // a failed call, a stream (not metered here) or one whose cost couldn't be read frees its place at once
    if (resv && !kept) await aiReserveFree(globalThis.__sfMeterEnv, resv);
    return res;
  };
  if (acc) Object.defineProperty(globalThis, "fetch", { configurable: true, get: () => meterFetch, set: (f) => desc.set.call(globalThis, f) });
  else globalThis.fetch = meterFetch;
}
// Once a request, cron run or queue batch is done: write anything still waiting, and keep it open until every AI cost
// is saved and the limit checked.
function meterSettle(ctx) {
  if (!ctx || !ctx.waitUntil) return;
  if (METER_Q.length) meterGo();
  if (METER_GOING.size) ctx.waitUntil(meterSaves());
}
// v499 The same for work that carries on after the answer (a customer's message answered in the background, the hourly
// jobs): a request's ctx whose waitUntil also waits for the AI costs still being saved when that work ends.
function meterCtx(ctx) {
  if (!ctx || typeof ctx.waitUntil !== "function") return ctx;
  const waitUntil = (p) => ctx.waitUntil(Promise.resolve(p).finally(meterSaves));
  return new Proxy(ctx, { get(t, k) { if (k === "waitUntil") return waitUntil; const v = t[k]; return typeof v === "function" ? v.bind(t) : v; } });
}

// v175 The exact view: by model (tokens and the rates used), by job, cost per lead at each step, Studio builds by who
// built them, and a check against what Anthropic actually billed (when the Admin key is set).
var METER_FINDING = ["lead_finding", "leak_report", "demo_research", "after_hours"];
async function meterBreakdown(env, settings, usage, funnel, since, pr) {
  const rows = usage.filter((r) => String(r.source || "").startsWith("meter:"));
  if (!rows.length) return { on: true, rows: 0, note: "The meter has just been switched on. Exact figures build up from here." };
  const first = rows.reduce((a, r) => (r.created_at && r.created_at < a ? r.created_at : a), new Date().toISOString());
  const byModel = {}, byStage = {};
  for (const r of rows) {
    const m = r.model || "unknown", st = String(r.source).slice(6);
    const b = (byModel[m] ||= { calls: 0, input: 0, output: 0, cache_write: 0, cache_read: 0, web_searches: 0, usd: 0, aud: 0 });
    b.calls += r.calls || 1; b.input += r.input_tokens || 0; b.output += r.output_tokens || 0; b.cache_write += r.cache_write_tokens || 0; b.cache_read += r.cache_read_tokens || 0; b.web_searches += r.web_searches || 0; b.usd += +r.cost_usd || 0; b.aud += +r.cost_aud || 0;
    const s = (byStage[st] ||= { calls: 0, aud: 0, usd: 0 });
    s.calls += r.calls || 1; s.aud += +r.cost_aud || 0; s.usd += +r.cost_usd || 0;
  }
  for (const [m, b] of Object.entries(byModel)) { const rt = /claude/.test(m) ? meterRates(m, settings) : null; b.rates = rt ? { input: rt.in, output: rt.out, cache_write_5m: rt.w5, cache_write_1h: rt.w1, cache_read: rt.hit } : null; b.usd = round(b.usd, 4); b.aud = round(b.aud, 4); }
  for (const s of Object.values(byStage)) { s.aud = round(s.aud, 4); s.usd = round(s.usd, 4); }
  const aud = (names) => names.reduce((a, n) => a + ((byStage[n] && byStage[n].aud) || 0), 0);
  const totalAud = Object.values(byStage).reduce((a, s) => a + s.aud, 0);
  const acqAud = rows.filter(isAcq).reduce((a, r) => a + (+r.cost_aud || 0), 0);
  const per = (v, n) => (n ? round(v / n, 4) : null);
  const idx = await sbIndex(env).catch(() => []);
  const built = idx.filter((x) => x.status === "built" && x.at >= since);
  for (const x of built) if (!x.built_by) { const rec = await secGet(env, "sbuild:" + x.slug).catch(() => null); x.built_by = (rec && rec.built_by) || "api"; }
  const claude = built.filter((x) => x.built_by === "claude"), api = built.filter((x) => x.built_by !== "claude");
  const avg = (a) => (a.length ? round(a.reduce((s, x) => s + (+x.cost_aud || 0), 0) / a.length, 2) : null);
  let billed = null;
  if (env.ANTHROPIC_ADMIN_KEY && typeof plAnthropic === "function") {
    const b = await plAnthropic(env, new Date(first), new Date()).catch(() => null);
    const metAnth = rows.filter((r) => /claude/.test(r.model || "")).reduce((a, r) => a + (+r.cost_usd || 0), 0);
    if (b != null) billed = { anthropic_usd: b, metered_usd: round(metAnth, 2), coverage: b ? Math.round((metAnth / b) * 100) : null, since: first };
  }
  return {
    on: true, since: first, rows: rows.length,
    total_aud: round(totalAud, 2), acquisition_aud: round(acqAud, 2), usd_aud: pr.usd_aud,
    by_model: byModel, by_stage: byStage,
    per_lead: {
      finding_per_researched_lead: per(aud(METER_FINDING), funnel.researched),
      outreach_per_contacted: per(aud(["outreach_writing"]), funnel.enrolled),
      acquisition_per_researched_lead: per(acqAud, funnel.researched),
      acquisition_per_reply: per(acqAud, funnel.replied),
      acquisition_per_booked_call: per(acqAud, funnel.booked),
      acquisition_per_client: per(acqAud, funnel.won)
    },
    studio_builds: { by_claude: claude.length, by_api: api.length, claude_avg_aud: avg(claude), api_avg_aud: avg(api), note: "Claude builds use Ty's subscription: the page itself costs nothing extra, only Command's research and photos." },
    billed
  };
}
