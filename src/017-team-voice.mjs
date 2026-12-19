// src/team/voice.js
function realtimeInput(env, extra = {}) {
  const interrupt = String(env.VOICE_INTERRUPT || "on").toLowerCase() !== "off";
  const turn = String(env.VOICE_TURN || "semantic").toLowerCase() === "server" ? { type: "server_vad", threshold: 0.75, prefix_padding_ms: 400, silence_duration_ms: 800, create_response: true, interrupt_response: interrupt } : { type: "semantic_vad", eagerness: ["low", "medium", "high", "auto"].includes(env.VOICE_EAGERNESS) ? env.VOICE_EAGERNESS : "low", create_response: true, interrupt_response: interrupt };
  const noise = String(env.VOICE_NOISE || "far_field").toLowerCase();
  return { ...extra, turn_detection: turn, ...noise === "off" ? {} : { noise_reduction: { type: noise === "near_field" ? "near_field" : "far_field" } } };
}

// v389 (SHOULD 74, Ty 17 Dec: website voice died silently when the OpenAI balance hit -$0.11) OpenAI refusing a voice
// call for credit or quota (HTTP 429 insufficient_quota, 402, billing limit or inactive billing) is told apart from any
// other failure. Command keeps one small record (openai_credit: when voice was last refused for credit and where, and when
// a call last started fine), so Health shows "Voice is off: the OpenAI balance is empty" until a call starts again; the
// owner is told on Telegram at most once a day (one claim row per day, openai_credit_alert:<day>); the visitor is told
// voice isn't available and to type in the chat instead.
var OAI_CREDIT_KEY = "openai_credit";
var OAI_CREDIT_RE = /insufficient_quota|billing_hard_limit|billing_not_active|exceeded your current quota|check your plan and billing|credit balance is too low|account is not active/i;
var OAI_CREDIT_OWNER = "Voice is off: the OpenAI balance is empty. Top up at platform.openai.com › Billing, and voice works again straight away.";
var OAI_CREDIT_VISITOR = "Voice isn't available right now, but I'm here in the chat: type your message and I'll help straight away.";
var OAI_CREDIT_WHERE = { widget: "your website receptionist", command: "voice with Command", site: "the Studio website" };
async function oaiCreditRefused(r) {
  if (!r || r.ok) return false;
  if (r.status === 402) return true;
  if (![400, 403, 429].includes(r.status)) return false;
  const t = await r.clone().text().catch(() => "");
  return OAI_CREDIT_RE.test(t);
}
function oaiCreditView(v) {
  v = v && typeof v === "object" && !Array.isArray(v) ? v : {};
  const out_at = typeof v.out_at === "string" && Number.isFinite(Date.parse(v.out_at)) ? v.out_at : null;
  const ok_at = typeof v.ok_at === "string" && Number.isFinite(Date.parse(v.ok_at)) ? v.ok_at : null;
  const out = !!out_at && (!ok_at || Date.parse(ok_at) < Date.parse(out_at));
  return { credit_out: out, since: out ? out_at : null, where: out ? OAI_CREDIT_WHERE[v.where] || null : null, note: out ? OAI_CREDIT_OWNER : null };
}
async function oaiCreditGet(env) { return oaiCreditView(await secGet(env, OAI_CREDIT_KEY).catch(() => null)); }
async function oaiCreditOut(env, where) {
  const at = new Date().toISOString(), day = brisbaneNow().date;
  globalThis.__sfOaiCredit = { at: Date.now(), out: true };
  const prev = (await secGet(env, OAI_CREDIT_KEY).catch(() => null)) || {};
  await secPut(env, OAI_CREDIT_KEY, { ...(prev && typeof prev === "object" && !Array.isArray(prev) ? prev : {}), out_at: at, where }).catch(() => {});
  // once a day: the first refusal of the day saves the day's claim row; any other copy finds it there and stays quiet
  let first;
  try { const saved = await insertIgnore(env, "team_settings", [{ key: "openai_credit_alert:" + day, value: { at, where } }], "key"); first = Array.isArray(saved) ? saved.length > 0 : !!saved; }
  catch { first = globalThis.__sfOaiAlertDay !== day; }
  if (!first) return { alerted: false };
  globalThis.__sfOaiAlertDay = day;
  await notify(env, "🔇 <b>Voice is off: the OpenAI balance is empty</b>\nOpenAI refused " + (OAI_CREDIT_WHERE[where] || "a voice call") + " because the account is out of credit. Top up at platform.openai.com › Billing, and voice works again straight away.\nUntil then visitors are told to type in the chat, and chat keeps working.", { urgent: true, alert: true }).catch(() => {});
  return { alerted: true };
}
// A call started fine: voice has credit again. Read at most every 5 minutes per copy, saved only when it was off.
async function oaiCreditOk(env) {
  const c = globalThis.__sfOaiCredit;
  if (c && !c.out && Date.now() - c.at < 5 * 6e4) return;
  const prev = await secGet(env, OAI_CREDIT_KEY).catch(() => null);
  const v = oaiCreditView(prev);
  if (v.credit_out) await secPut(env, OAI_CREDIT_KEY, { ...prev, ok_at: new Date().toISOString() }).catch(() => {});
  globalThis.__sfOaiCredit = { at: Date.now(), out: false };
}
