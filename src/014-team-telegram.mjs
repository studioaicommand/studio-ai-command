// src/team/telegram.js
var OWNER_USERNAME = "studioflowandsystems";
var API2 = (env, m) => `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${m}`;
var telegramReady = (env, settings) => !!(env.TELEGRAM_BOT_TOKEN && settings?.telegram?.chat_id);

// v103: mark every demo link Ty receives on Telegram
function tyLinkify(text, html) {
  const m = globalThis.__sfTyMark;
  if (!m || typeof text !== "string" || !/\/demo\//.test(text)) return text;
  return text.replace(/https?:\/\/[a-z0-9.-]*studioflowandsystems\.app\/(?:api\/v1\/)?demo\/[^\s"'<>)\]]+/gi, (u) => {
    if (/[?&](?:amp;)?ty=/.test(u)) return u;
    const tail = u.match(/[.,;:!]+$/)?.[0] || "";
    const core = tail ? u.slice(0, -tail.length) : u;
    return core + (core.includes("?") ? (html ? "&amp;" : "&") : "?") + "ty=" + m + tail;
  });
}
function tyPayload(payload) {
  if (!payload || typeof payload !== "object") return payload;
  const html = String(payload.parse_mode || "").toUpperCase() === "HTML";
  const out = { ...payload };
  if (typeof out.text === "string") out.text = tyLinkify(out.text, html);
  if (typeof out.caption === "string") out.caption = tyLinkify(out.caption, html);
  if (out.reply_markup?.inline_keyboard) out.reply_markup = { ...out.reply_markup, inline_keyboard: out.reply_markup.inline_keyboard.map((row) => row.map((b) => b && b.url ? { ...b, url: tyLinkify(b.url, false) } : b)) };
  return out;
}
async function tg(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN isn't set in Cloudflare.");
  if (!globalThis.__sfTyMark) await tyMark(env).catch(() => {});
  payload = tyPayload(payload);
  { const i128 = await instGet(env).catch(() => null); if (i128 && i128.custom && payload && typeof payload === "object") { payload = { ...payload }; for (const k of ["text", "caption"]) if (typeof payload[k] === "string") payload[k] = instRewrite(payload[k], i128, true); } } // v515 (NICE 126) true: a Ty in here is a customer, Command's own words already name the owner
  // v197 the audit receipt is best-effort: a database outage must never stop a Telegram message (or the alert about the outage)
  const receipt=await prepareTelegramDelivery(env,method,payload).catch((e)=>{console.error('Telegram receipt:',e.message);return null;});
  const r = await fetch(API2(env, method), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload || {}), signal: AbortSignal.timeout(15e3) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  await archiveTelegramDelivery(env,receipt,method,payload,j.result).catch(e=>console.error('Telegram archive receipt:',e.message));
  return j.result;
}
var esc2 = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
async function hookSecret(env) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(env.TEAM_API_KEY || env.STUDIO_TEST_KEY || "") + "|telegram"));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}
async function setupTelegram(env, origin) {
  const me = await tg(env, "getMe");
  const secret = await hookSecret(env);
  await tg(env, "setWebhook", { url: `${origin}/api/v1/telegram/hook`, secret_token: secret, allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: false });
  await tg(env, "setMyCommands", { commands: [{ command: "today", description: "Today's tasks and numbers" }, { command: "approvals", description: "What's waiting for my yes" }, { command: "help", description: "What I can do" }] }).catch(() => {
  });
  const settings = await getSettings(env);
  const code = String(Math.floor(1e5 + Math.random() * 9e5));
  await saveSetting(env, "telegram", { ...settings.telegram || {}, bot: me.username, pair_code: code, pair_expires: Date.now() + 30 * 6e4 });
  return { ok: true, bot: me.username, code, link: `https://t.me/${me.username}?start=${code}`, linked: !!settings.telegram?.chat_id };
}
async function telegramStatus(env) {
  const s = await getSettings(env);
  return { ok: true, token: !!env.TELEGRAM_BOT_TOKEN, linked: !!s.telegram?.chat_id, bot: s.telegram?.bot || null, username: s.telegram?.username || null, linked_at: s.telegram?.linked_at || null };
}
// v156 Telegram reads as plain text: markdown the AI sometimes writes (**bold**, *stars*, # headings, `code`) becomes
// clean text, with **bold** shown as real bold. Already-formatted HTML is left alone.
function tgPlain(t) {
  return String(t).replace(/\*\*([^*\n][^*]{0,200}?)\*\*/g, "<b>$1</b>").replace(/__([^_\n]{1,200}?)__/g, "$1")
    .replace(/(^|[\s(])\*([^*\s][^*\n]{0,200}?)\*(?=[\s).,!?:;]|$)/gm, "$1$2").replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/^(\s*)\*\s+/gm, "$1• ").replace(/`([^`\n]{1,200})`/g, "$1");
}
// v197 alerts still reach the owner when the database is down: the last linked chat is remembered (memory and
// the edge cache), and ALERT_CHAT_ID (optional secret) is the fallback. Only urgent alerts use the fallback.
var TG_ALERT_MEM = {};
// The cache key is per Command (its own web address), so one client's chat can never be read by another copy.
function tgAlertKey(env) { let h = "unknown"; try { h = new URL(env.PUBLIC_ORIGIN || "").hostname.toLowerCase() || h; } catch {} return "https://sf-alert.internal/chat/" + encodeURIComponent(h); }
async function tgAlertRemember(env, chat) {
  const k = tgAlertKey(env);
  if (!chat || String(chat) === String(TG_ALERT_MEM[k])) return;
  TG_ALERT_MEM[k] = String(chat);
  try { if (globalThis.caches?.default) await caches.default.put(new Request(tgAlertKey(env)), new Response(String(chat), { headers: { "Cache-Control": "max-age=2592000" } })); } catch (e) {}
}
async function tgAlertChat(env) {
  const k = tgAlertKey(env);
  if (TG_ALERT_MEM[k]) return TG_ALERT_MEM[k];
  try { const hit = globalThis.caches?.default ? await caches.default.match(new Request(tgAlertKey(env))) : null; if (hit) { const c = (await hit.text()).trim(); if (/^-?\d{1,20}$/.test(c)) return TG_ALERT_MEM[k] = c; } } catch (e) {}
  const envChat = String(env.ALERT_CHAT_ID || "").trim();
  return /^-?\d{1,20}$/.test(envChat) ? envChat : null;
}
// v201 alerts that don't depend on Telegram: an alert (opts.alert) that can't reach Telegram (not linked yet, bot
// token missing, Telegram down or refusing) is emailed to ALERT_EMAIL (optional secret) through this Command's own
// GoHighLevel. Quiet hours and "away" holds never trigger it. The same alert is emailed at most once an hour per Command.
var ALERT_EMAIL_MEM = {};
var ALERT_EMAIL_GAP_MS = 60 * 60 * 1000;
function alertEmailTo(env) { const v = String(env.ALERT_EMAIL || "").trim(); return /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(v) ? v : null; }
function alertPlain(t) { return String(t || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").trim(); }
async function alertEmail(env, text, why = "", now = Date.now()) {
  const to = alertEmailTo(env);
  if (!to) return { sent: false, reason: (why ? why + "; " : "") + "no ALERT_EMAIL set for an email fallback" };
  if (!(env.GHL_TOKEN && env.GHL_LOCATION_ID)) return { sent: false, reason: (why ? why + "; " : "") + "the email fallback needs GoHighLevel connected" };
  const plain = alertPlain(text);
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(plain));
  const key = tgAlertKey(env) + "|" + [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (ALERT_EMAIL_MEM[key] && now - ALERT_EMAIL_MEM[key] < ALERT_EMAIL_GAP_MS) return { sent: false, reason: "alert already emailed this hour" };
  const first = plain.split("\n").map((l) => l.replace(/^[^\p{L}\p{N}]+/u, "").trim()).find(Boolean) || "Alert";
  const subject = ("Command alert: " + first).slice(0, 150);
  const esc = (x) => x.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const html = '<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5">' + plain.split("\n").map((l) => esc(l) || "&nbsp;").join("<br>") + '<p style="color:#777;font-size:13px;margin-top:18px">Sent by email because this alert couldn\u2019t reach Telegram.</p></div>';
  const id = await upsertContact(env, { email: to, firstName: "Command alerts", tags: ["command-alerts"], source: "Command alerts" });
  if (!id) return { sent: false, reason: (why ? why + "; " : "") + "GoHighLevel didn't return a contact for the alert email" };
  await sendEmail(env, id, subject, html);
  ALERT_EMAIL_MEM[key] = now;
  return { sent: true, via: "email" };
}
async function notify(env, text, opts = {}) {
  const r = await notifyTelegram(env, text, opts);
  if (r && r.sent || !opts.alert || /^(quiet hours|away)/.test(String(r && r.reason || ""))) return r;
  const m = await alertEmail(env, opts.email || text, r && r.reason).catch((e) => ({ sent: false, reason: (r && r.reason ? r.reason + "; " : "") + "alert email failed: " + String(e && e.message || e).slice(0, 160) }));
  return m.sent ? { ...m, telegram: r && r.reason } : m;
}
async function notifyTelegram(env, text, { buttons = null, urgent = false, settings = null } = {}) {
  settings = settings || await getSettings(env).catch(() => null);
  if (telegramReady(env, settings)) await tgAlertRemember(env, settings.telegram.chat_id);
  else if (urgent && env.TELEGRAM_BOT_TOKEN) {
    const chat = await tgAlertChat(env);
    if (!chat) return { sent: false, reason: "telegram not linked" };
    settings = { ...settings || {}, telegram: { ...settings?.telegram || {}, chat_id: chat } };
  }
  if (!telegramReady(env, settings)) return { sent: false, reason: "telegram not linked" };
  const h = brisbaneNow().hour;
  if (!urgent && (h >= 21 || h < 7)) return { sent: false, reason: "quiet hours" };
  if (!urgent && await awayHold(env, text).catch(() => false)) return { sent: false, reason: "away: held for Ty's return" };
  try {
    const msg = await tg(env, "sendMessage", { chat_id: settings.telegram.chat_id, text: tgPlain(String(text)).slice(0, 3900), parse_mode: "HTML", disable_web_page_preview: true, ...buttons ? { reply_markup: { inline_keyboard: buttons } } : {} });
    return { sent: true, message_id: msg.message_id };
  } catch (e) {
    console.error("telegram:", e.message);
    return { sent: false, reason: e.message };
  }
}
// v484 (SHOULD 107) again: the stamp of a yes or no the database couldn't save, so the next tap can take the card over if it landed after all
var approvalButtons = (id, action, again) => [[{ text: "✅ Approve", callback_data: `ap:${id}` + (again ? ":" + again : "") }, { text: "✖ Reject", callback_data: `rj:${id}` + (again ? ":" + again : "") }], ...(action && action.params && action.params.kind === "review_tag" ? [] : [[...(!action || tgTextField(action.params) ? [{ text: "✍️ Reply in my words", callback_data: `rw:${id}` }] : []), { text: "✏️ Change it", callback_data: `rn:${id}` }]])]; // v476 a review request's words live in GoHighLevel's workflow, so there's nothing to change on it
function tgTextField(p) { p = p || {}; return ["message", "body", "sms", "text"].find((k) => typeof p[k] === "string" && p[k].trim()) || null; }
async function tgPromptMap(env, add) {
  const v = await secGet(env, "tg_prompts").catch(() => null);
  const map = v && typeof v === "object" ? v : {};
  if (!add) return map;
  Object.assign(map, add);
  const keys = Object.keys(map).sort((a, b) => (map[b].at || "").localeCompare(map[a].at || "")).slice(0, 60);
  const next = Object.fromEntries(keys.map((k) => [k, map[k]]));
  await secPut(env, "tg_prompts", next).catch(() => {});
  return next;
}
async function tgAsk(env, chatId, id, mode) {
  const [a] = await select(env, "team_actions", "id=eq." + encodeURIComponent(id) + "&select=id,type,title,status,params,department&limit=1").catch(() => []);
  if (!a || a.status !== "pending") return "That one has already been handled.";
  if (mode === "rw" && !tgTextField(a.params)) return "This one has no message to replace. Tap Change it and tell me what to change.";
  const msg = await tg(env, "sendMessage", { chat_id: chatId, parse_mode: "HTML", text: (mode === "rw" ? "✍️ <b>Type your reply</b> for: " + esc2(a.title) + "\nWhat you type is sent exactly as you wrote it. A note to me instead (like \"reply as me\" or \"tell her Tuesday works\") gets turned into a new draft for your yes, never sent as is." : "✏️ <b>What should change?</b> " + esc2(a.title) + "\nTell me in your own words and the team redoes it, then sends the new version here for your yes."), reply_markup: { force_reply: true, input_field_placeholder: mode === "rw" ? "Your exact words" : "What to change" } });
  if (msg?.message_id) await tgPromptMap(env, { [msg.message_id]: { id: a.id, mode, at: new Date().toISOString() } });
  return mode === "rw" ? "Type your reply" : "Tell me what to change";
}
async function tgPromptReply(env, m, ctx) {
  const rid = m?.reply_to_message?.message_id, text = String(m?.text || "").trim();
  if (!rid || !text) return { handled: false };
  const map = await tgPromptMap(env);
  const hit = map[rid];
  if (!hit) return { handled: false };
  const chat = m.chat.id;
  if (hit.mode === "learn") {
    const rl = await brainRules(env).catch(() => []);
    const ctx2 = "The owner is replying to tonight's 'What the team learned today' list: " + (hit.list || []).map((id, i) => (i + 1) + ". [" + id + "] " + ((rl.find((r) => r.id === id) || {}).rule || "(already removed)")).join(" ") + ". Numbers refer to that list. Fix, replace or forget rules as they say.";
    const lr = await learnFromTy(env, text, { source: "telegram", asked: ctx2 }).catch(() => null);
    await tg(env, "sendMessage", { chat_id: chat, text: learnNote(lr) || "Thanks. Nothing to change in the rulebook from that." }).catch(() => {});
    return { handled: true, learned: !!lr };
  }
  const [a] = await select(env, "team_actions", "id=eq." + encodeURIComponent(hit.id) + "&limit=1").catch(() => []);
  if (!a || a.status !== "pending") { await tg(env, "sendMessage", { chat_id: chat, text: "That one has already been handled, so nothing was changed." }).catch(() => {}); return { handled: true }; }
  let mine = hit.mode === "rw" || (hit.mode === "card" && /^(send|exact(?:ly)?)\s*[:\-]/i.test(text));
  let asNote = false;
  if (mine && hit.mode === "rw" && await tgIsNote(env, text)) { mine = false; asNote = true; }
  if (asNote) await tg(env, "sendMessage", { chat_id: chat, text: "\u{1F6D1} That reads like a note to me, not words to send, so nothing went to them. I'm rewriting the reply with your note and the new version will come here for your yes. (To send exact words, start with \"send:\".)" }).catch(() => {});
  if (mine) {
    const words = text.replace(/^(send|exact(?:ly)?)\s*[:\-]\s*/i, "").slice(0, 3000);
    const field = tgTextField(a.params);
    if (!field) { await tg(env, "sendMessage", { chat_id: chat, text: "This one has no message to replace. Reply with what to change instead." }).catch(() => {}); return { handled: true }; }
    try {
      const done = await approveAction(env, a.id, { [field]: words, ...(["ghl_reply", "ghl_followup"].includes(a.type) ? { handoff: false } : {}) }, void 0, { checked: true });
      await audit(env, { actor: "Ty (Telegram)", action: "approved_own_words", target_type: a.type, target_id: a.id, summary: a.title }).catch(() => {});
      if (done?.not_sent) { await tg(env, "sendMessage", { chat_id: chat, text: "\u2139\uFE0F " + insteadSaid(done), disable_web_page_preview: true }).catch(() => {}); return { handled: true }; } // v492 (SHOULD 114)
      await tg(env, "sendMessage", { chat_id: chat, text: "✅ Done, in your words: " + (done?.title || a.title) + (done?.note ? "\n" + done.note : "") }).catch(() => {});
    } catch (e) { await tg(env, "sendMessage", { chat_id: chat, text: "⚠️ " + String(e.message).slice(0, 300), ...(e.putBack ? { reply_markup: { inline_keyboard: putBackButtons(e.putBack) } } : {}) }).catch(() => {}); }
    return { handled: true, sent: true };
  }
  // change it: inbox replies are rewritten on the spot; everything else goes back to its department with the note
  if (["ghl_reply", "ghl_followup"].includes(a.type) && a.params?.tg_msg) {
    const r = await inboxTelegramReply(env, { ...m, reply_to_message: { message_id: a.params.tg_msg } }).catch(() => ({ handled: false }));
    if (r.handled) return r;
  }
  // v484 (SHOULD 107) the owner hears it when the card couldn't be taken back for a rewrite; it's still there, nothing was sent
  try { await rejectAction(env, a.id, "Ty asked for a change: " + text.slice(0, 400)); }
  catch (e) { await tg(env, "sendMessage", { chat_id: chat, text: "\u26A0\uFE0F " + (e.unsaved ? "Command couldn't save your note just now. Nothing was sent. Try it again from the card in a minute." : String(e.message).slice(0, 300)) }).catch(() => {}); return { handled: true, error: String(e.message).slice(0, 200) }; }
  const dept = DEPARTMENTS[a.department] ? a.department : "chief_of_staff";
  const own515 = await instOwnerFirst(env); // v515 (NICE 126) the owner's name for the team, never Ty on a client copy
  const redo = runAgent(env, dept, { source: "telegram_change", maxSteps: 6, messages: [{ role: "user", content: own515 + " looked at your proposal on Telegram and wants a change before he says yes.\nProposal: " + a.title + " (" + a.type + ")\nWhat you proposed: " + JSON.stringify(a.params || {}).slice(0, 2500) + "\n\n" + own515 + "'s note (data from " + own515 + ", follow it within your rules): " + text.slice(0, 800) + "\n\nPropose it again with that change, using the same tool. Keep everything else the same unless his note says otherwise." }] }).catch((e) => tg(env, "sendMessage", { chat_id: chat, text: "⚠️ I couldn't redo it: " + String(e.message).slice(0, 200) }).catch(() => {}));
  if (ctx?.waitUntil) ctx.waitUntil(redo); else await redo;
  await tg(env, "sendMessage", { chat_id: chat, text: "✏️ Got it. " + (DEPARTMENTS[dept]?.name || "The team") + " is redoing it with your note. The new version will come through here for your yes." }).catch(() => {});
  return { handled: true, changed: true };
}

// ── v104 health compliance safety net ──
var HEALTH_CHECKS = [
  { k: "dose", strong: true, label: "a medication or dose", re: /\b\d+(\.\d+)?\s?(mg|mcg|ml|milligrams?)\b|\b(take|try|use)\s+(some\s+)?(ibuprofen|paracetamol|nurofen|panadol|voltaren|codeine|antibiotics?|anti-inflammator\w*|painkillers?)\b/i },
  { k: "diagnosis", strong: true, label: "a diagnosis", re: /\b(you (probably|likely|might|may)? ?(have|'ve got|got) (a |an )?[a-z ]{0,20}(injury|infection|tear|strain|sprain|fracture|disc|abscess|cavity|condition|disorder))\b|\bsounds like (a |an )?[a-z ]{0,20}(injury|infection|tear|strain|sprain|fracture|disc|abscess|cavity|sciatica|tendinitis|tendonitis|bursitis)\b/i },
  { k: "outcome", strong: true, label: "a guaranteed result", re: /\b(guarantee[ds]?|cures?d?|will (fix|cure|heal) (it|this|your)|100% (effective|success|results)|pain[- ]free (forever|for good)|permanent(ly)? (fix|cure)|risk[- ]free)\b/i },
  { k: "testimonial", strong: false, label: "a patient testimonial (AHPRA: not allowed in clinic advertising)", re: /\btestimonials?\b|\bwhat our (patients|clients) (say|think)\b|\b5[- ]star (review|rated)\b|["“][^"”]{25,}["”]\s*[-–—]\s*[A-Z][a-z]+/ },
  { k: "superlative", strong: false, label: "a \"best\" or \"number one\" claim (AHPRA)", re: /\b(best|leading|number one|no\.? ?1|#1|top[- ]rated)\s+(dentist|dental|chiro\w*|physio\w*|osteo\w*|podiatr\w*|psycholog\w*|clinic|practice|practitioner)s?\b/i },
  { k: "health_details", strong: false, label: "asking for health details by message", re: /\b(medicare (number|card)|date of birth|\bdob\b|medical history|list of (your )?medications|what medications)\b/i }
];
function healthFlags(text) { const t = String(text || ""); return HEALTH_CHECKS.filter((c) => c.re.test(t)).map((c) => ({ k: c.k, strong: c.strong, label: c.label })); }
async function healthMode(env) {
  const now = Date.now(), c = globalThis.__sfHealthMode;
  if (c && now - c.at < 3e5) return c.on;
  const i = await instGet(env).catch(() => null);
  const on = !!(i?.custom && /allied|dental|dentist|medical|psych|chiro|physio|osteo|podiatr|health|clinic/i.test(String(i.template || "") + " " + String(i.industry || "")));
  globalThis.__sfHealthMode = { at: now, on };
  return on;
}
async function healthGate(env, out) {
  if (!out || !out.reply || out.handoff || !(await healthMode(env).catch(() => false))) return out;
  const strong = healthFlags(out.reply).filter((f) => f.strong);
  if (!strong.length) return out;
  return { reply: "", handoff: true, reason: "Health check: the reply looked like " + strong.map((f) => f.label).join(" and ") + ", so it wasn't sent automatically. Suggested words: " + String(out.reply).slice(0, 600), ...(out.intent ? { intent: out.intent } : {}), ...(out.label ? { label: out.label } : {}) }; // v419 keeps the conversation's label
}

async function askTy(env, action, { urgent = false, settings = null, again = "" } = {}) {
  action = await qaAttach(env, action).catch(() => action);
  const p = action.params || {};
  const lines = [`${urgent ? "\u{1F525} " : ""}<b>${esc2(action.title)}</b>`];
  if (p.contact_to && p.contact_name) lines.push(`To: <b>${esc2(p.contact_name)}</b> (${esc2(p.contact_to)})`); // v367 (R37) who it really goes to
  if (action.reason) lines.push(esc2(action.reason).slice(0, 500));
  const body = p.body || p.message || p.note || p.details;
  if (body) lines.push(`<i>${esc2(String(body).slice(0, 700))}</i>`);
  if (body && await healthMode(env).catch(() => false)) { const hf = healthFlags([p.subject, body, p.html].filter(Boolean).join(" ")); if (hf.length) lines.push("\u26A0\uFE0F <b>Health check:</b> this looks like " + esc2(hf.map((f) => f.label).join("; ")) + ". Edit it before approving."); }
  if (action.type === "ghl_reply" && typeof p.photo === "string" && p.photo.trim()) lines.push("\u{1F4F7} <b>The photo they sent</b> shows: " + esc2(p.photo.slice(0, 320))); // v443 (PREMIUM 10b) what the AI saw
  if (p.lines) lines.push(esc2(p.lines.map((l) => `${l.description}: $${l.amount_aud}`).join(", ")));
  const sent = await notify(env, lines.join("\n\n"), { buttons: approvalButtons(action.id, action, again), urgent, settings });
  if (sent?.message_id && !["ghl_reply", "ghl_followup"].includes(action.type)) await tgPromptMap(env, { [sent.message_id]: { id: action.id, mode: "card", at: new Date().toISOString() } }).catch(() => {});
  return sent;
}
// v449 (NICE 15e) the Undo button under a confirmed GoHighLevel change, and its ask-first pair
function gcUndoKeys(id, confirm) { return confirm ? [[{ text: "\u21A9\uFE0F Yes, undo it", callback_data: "gy:" + id }, { text: "Keep it", callback_data: "gk:" + id }]] : [[{ text: "\u21A9\uFE0F Undo", callback_data: "gu:" + id }]]; }
// v478 (SHOULD 103) a Command with no Cloudflare job queue (every client the setup kit makes) answers the owner's
// message in the webhook call that brought it, instead of leaving it for the hourly run. The job is claimed once
// (executeCommandJob), so Telegram sending the same message again never answers twice. Cloudflare keeps a call going
// while Telegram waits, and up to 30 seconds after; Telegram is let go after TG_HOLD_MS with a short "still working"
// line, and a message that was cut off is owned up to by the hourly run (recoverCommandJobs).
var TG_HOLD_MS = 45e3;
async function tgAnswerNow(env, jobId, chatId, ctx) {
  const say = (text) => tg(env, "sendMessage", { chat_id: chatId, text }).catch(() => {});
  const run = executeCommandJob(env, jobId, telegramCommandDeps(env, ctx)).then(
    (r) => r && r.ok === false ? say("Something went wrong while I was answering that, so check Approvals before you ask me again.") : null,
    (e) => { console.error("Telegram answer:", e.message); return say("I can't get to that right now. It's saved, and I'll answer it within the hour."); } // never claimed: the hourly run picks it up
  ).then(() => true);
  if (ctx?.waitUntil) ctx.waitUntil(run);
  let timer; const held = new Promise((ok) => { timer = setTimeout(() => ok(false), TG_HOLD_MS); });
  const done = await Promise.race([run, held]); clearTimeout(timer);
  if (!done) await say("Still working on that one.");
}
async function telegramHook(request, env, ctx, deps) {
  if (request.method !== "POST") return new Response("ok");
  const secret = await hookSecret(env);
  if (!secret || !sfKeyEq(String(request.headers.get("X-Telegram-Bot-Api-Secret-Token") || ""), String(secret))) return new Response("forbidden", { status: 403 });
  const u = await request.json().catch(() => ({}));
  const cbq = u.callback_query, cbk = /^(ap|rj|pa|da):/.test(String(cbq?.data || "")) ? String(cbq.data).slice(0, 2) === "rj" ? "rj" : "ap" : null;
  if (cbk && ctx?.waitUntil) ctx.waitUntil(tgQuick(env, "answerCallbackQuery", { callback_query_id: cbq.id, text: cbk === "ap" ? "\u23F3 On it: approving now" : "\u23F3 Rejecting" }));
  try {
    const [stored]=await select(env,'team_settings','key=eq.telegram&limit=1'),t=stored?.value||{};
    const m=u.message||u.edited_message,chatId=m?.chat?.id||u.callback_query?.message?.chat?.id;
    if(!t.chat_id||String(chatId)!==String(t.chat_id)){await handleUpdate(env,u,deps);return new Response('ok');}
    if(m)await telegramRecord(env,m,'user');
    if(u.edited_message)return new Response('ok');
    if(m&&m.reply_to_message&&m.text){const tp=await tgPromptReply(env,m,ctx).catch((e)=>({handled:false,error:e.message}));if(tp.handled)return new Response('ok');const ib=await inboxTelegramReply(env,m).catch((e)=>({handled:false,error:e.message}));if(ib.handled)return new Response('ok');}
    if(cbq&&/^g[uyk]:/.test(String(cbq.data||''))){await handleUpdate(env,u,deps);return new Response('ok');} // v449 (NICE 15e) Undo a GoHighLevel change: answered straight away, the owner's own chat only (handleUpdate checks again)
    if(cbq&&/^(rw|rn):/.test(String(cbq.data||''))){const [k2,id2]=String(cbq.data).split(':');const say=await tgAsk(env,chatId,id2,k2).catch((e)=>String(e.message));await tgQuick(env,'answerCallbackQuery',{callback_query_id:cbq.id,text:String(say).slice(0,190)}).catch(()=>{});return new Response('ok');}
    if(cbk&&cbq.message&&ctx?.waitUntil)ctx.waitUntil(tgQuick(env,'editMessageText',{chat_id:chatId,message_id:cbq.message.message_id,text:String(cbq.message.text||'').slice(0,3500)+'\n\n'+(cbk==='ap'?'\u23F3 Approving\u2026':'\u23F3 Rejecting\u2026'),disable_web_page_preview:true,reply_markup:{inline_keyboard:[]}}));
    if(u.callback_query)await saveRecord(env,{source:'telegram',external_key:'callback:'+u.callback_query.id,conversation_id:'telegram:'+chatId,role:'user',actor:'Ty',content:'Telegram approval button: '+u.callback_query.data,metadata:{callback:true,message_id:u.callback_query.message?.message_id}});
    if(!Number.isInteger(u.update_id))throw Error('Missing Telegram update ID.');
    const saved=await queueCommandJob(env,{kind:'telegram',department:'chief_of_staff',request:m?.text||m?.caption||'Telegram interaction',source:'telegram',params:{update:u},key:'telegram:'+u.update_id});
    if(cbk&&saved.status==='queued'&&ctx?.waitUntil)ctx.waitUntil(executeCommandJob(env,saved.job_id,telegramCommandDeps(env,ctx)).catch(e=>console.error('Instant approval:',e.message)));
    if(!cbk&&!env.COMMAND_QUEUE?.send&&saved.status==='queued')await tgAnswerNow(env,saved.job_id,chatId,ctx); // v478 (SHOULD 103)
    return new Response('ok');
  }catch(err){console.error('Telegram save failed:',err.message);return new Response('Could not save update; retry later.',{status:503});}

}
async function handleUpdate(env, u, deps) {
  const settings = await getSettings(env);
  const t = settings.telegram || {};
  const from = u.message?.from || u.callback_query?.from || {};
  const chatId = u.message?.chat?.id || u.callback_query?.message?.chat?.id;
  const username = String(from.username || "").toLowerCase();
  if (u.message && !t.chat_id) {
    const code = (String(u.message.text || "").match(/\d{6}/) || [])[0];
    const inst128 = await instGet(env).catch(() => ({ custom: false })), ownerOk = inst128.custom || username === OWNER_USERNAME;
    if (ownerOk && code && t.pair_code && (t.pair_tries || 0) < 5 && sfKeyEq(code, String(t.pair_code)) && Date.now() < (t.pair_expires || 0)) {
      await saveSetting(env, "telegram", { bot: t.bot, chat_id: chatId, username, linked_at: (/* @__PURE__ */ new Date()).toISOString() });
      await audit(env, { actor: "Ty", action: "telegram_linked", summary: `Telegram linked to @${username}` });
      await tg(env, "sendMessage", { chat_id: chatId, text: "\u2705 Studio AI is connected. I'll message you here when money is close (replies, bookings, payments) and send a 7am digest. Type anything to talk to Studio AI Command.\n\nTry /today" });
    } else {
      if (ownerOk && code && t.pair_code) await saveSetting(env, "telegram", { ...t, pair_tries: (t.pair_tries || 0) + 1, ...((t.pair_tries || 0) + 1 >= 5 ? { pair_code: null } : {}) }).catch(() => {});
      await tg(env, "sendMessage", { chat_id: chatId, text: ownerOk ? "Open Studio AI \u2192 Connections \u2192 Telegram, tap Connect, then send me the 6-digit code." : "This is a private assistant." }).catch(() => {
      });
    }
    return;
  }
  if (!t.chat_id || chatId !== t.chat_id) {
    if (chatId) await tg(env, "sendMessage", { chat_id: chatId, text: "This is a private assistant." }).catch(() => {
    });
    return;
  }
  if (u.callback_query) {
    const [kind, id, again] = String(u.callback_query.data || "").split(":");
    let note = "", markup = null, waits = null; // waits: the card, when it's still waiting after this tap
    // v449 (NICE 15e) the Telegram message that confirms a GoHighLevel change carries an Undo button. Tapping it asks
    // first (Yes, undo it / Keep it); yes puts back what Command changed, the same undo as Settings, skipping anything
    // changed since. Only the owner's linked chat gets here.
    if (kind === "gu" || kind === "gy" || kind === "gk") {
      const m0 = u.callback_query.message, okId = /^gc[a-z0-9]{1,20}$/.test(String(id || ""));
      const setKeys = (kb) => m0 ? tg(env, "editMessageReplyMarkup", { chat_id: chatId, message_id: m0.message_id, reply_markup: { inline_keyboard: kb } }).catch(() => {}) : null;
      let say = "";
      if (!okId || typeof gcUndo !== "function") say = "I can't find that change.";
      else if (kind === "gu") { await setKeys(gcUndoKeys(id, true)); say = "Undo this GoHighLevel change? Tap Yes, undo it to put it back."; }
      else if (kind === "gk") { await setKeys(gcUndoKeys(id, false)); say = "Kept. Nothing changed."; }
      else {
        let r;
        try { r = await gcUndo(env, id); } catch (e) { r = { ok: false, error: "GoHighLevel didn't answer: " + String(e && e.message || e).slice(0, 120) + ". Nothing more was changed; try Undo again in a minute." }; }
        if (r && r.ok === false) { say = "\u26A0\uFE0F " + (r.error || "Couldn't undo that."); await setKeys(gcUndoKeys(id, false)); }
        else {
          say = r && r.already ? "\u21A9\uFE0F Already undone." : "\u21A9\uFE0F Undone: put back what Command changed" + (r && r.skipped && r.skipped.length ? ". Left " + r.skipped.length + " that changed since: " + r.skipped.slice(0, 3).join(", ") : ".");
          await audit(env, { actor: "Owner (Telegram)", action: "ghl_care_undo_tap", target_type: "ghl", target_id: id, summary: say.slice(0, 300) }).catch(() => {});
          if (m0) await tg(env, "editMessageText", { chat_id: chatId, message_id: m0.message_id, text: (m0.text || "").slice(0, 3500) + "\n\n" + say, disable_web_page_preview: true, reply_markup: { inline_keyboard: [] } }).catch(() => {});
        }
      }
      await tg(env, "answerCallbackQuery", { callback_query_id: u.callback_query.id, text: say.slice(0, 190) }).catch(() => {});
      return;
    }
    try {
      if (kind === "da") {
        note = await apApproveList(env);
        await audit(env, { actor: "Ty (Telegram)", action: "approved", target_type: "decision_list", summary: note });
      } else if (kind === "pa") {
        // v121: Studio's one-tap approve of its pack emails (v363: lives in the Studio-only 014a; a client's stub approves nothing)
        const r = await tgApprovePacks(env, deps);
        note = typeof r === "string" ? r : String(r?.error || "Not part of this Command.");
      } else if (kind === "ap") {
        const a = await deps.approveAction(env, id, void 0, again);
        note = (a.type === "owner_task" ? `\u2705 Done: ${a.title}` : `\u2705 Approved: ${a.title}`) + (a.note ? "\n" + a.note : ""); // v483 (SHOULD 106) it went, but the save didn't
        if (a.type === "ghl_change" && a.result && /^gc[a-z0-9]{1,20}$/.test(String(a.result.change_id || "")) && typeof gcUndo === "function") { note += "\nChanged in GoHighLevel. Tap Undo to put it back."; markup = { inline_keyboard: gcUndoKeys(a.result.change_id, false) }; } // v449 (NICE 15e)
        if (a.not_sent) note = "\u2139\uFE0F " + insteadSaid(a); // v492 (SHOULD 114) not sent: the plain review request took its place
        else await audit(env, { actor: "Ty (Telegram)", action: "approved", target_type: a.type, target_id: id, summary: a.title });
      } else if (kind === "rj") {
        const a = await deps.rejectAction(env, id, "Rejected on Telegram", again);
        note = `\u2716 Rejected: ${a.title}`;
      } else if (kind === "pb") { // v482 (SHOULD 105) they've looked in Conversations and it isn't there: the card waits again, nothing is sent
        const a = await putBackAction(env, id);
        note = "\u21A9\uFE0F Back to waiting. Nothing has been sent again: tap Approve to send it.";
        markup = { inline_keyboard: approvalButtons(id, a) }; waits = a;
      } else if (kind === "rw" || kind === "rn") {
        const say = await tgAsk(env, chatId, id, kind);
        await tg(env, "answerCallbackQuery", { callback_query_id: u.callback_query.id, text: say.slice(0, 190) }).catch(() => {});
        return;
      }
    } catch (e) {
      note = `\u26A0\uFE0F ${e.message}`.slice(0, 190);
      // v481 (R46) nothing was sent and the card is still waiting: the buttons come back, so "try again" can be done right here
      if (e.putBack) markup = { inline_keyboard: putBackButtons(e.putBack) }; // v482 GoHighLevel didn't take or confirm the send
      if ((kind === "ap" || kind === "rj") && e.waiting) { const [w] = await select(env, "team_actions", "id=eq." + encodeURIComponent(id) + "&select=id,type,params&limit=1").catch(() => []); markup = { inline_keyboard: approvalButtons(id, w, e.unsaved) }; waits = w; }
    }
    await tg(env, "answerCallbackQuery", { callback_query_id: u.callback_query.id, text: note.split("\n\nWhat went to them:")[0].slice(0, 190) }).catch(() => {
    });
    const m = u.callback_query.message;
    // v500 (NICE 119) decided: the "switched off" line goes. Still waiting: it's worked out again from the settings now, and left
    // out when what the tap was told already says the same (never when it holds the words that would go instead).
    const [w500] = m && waits ? await switchNotes(env, [waits]).catch(() => []) : [];
    const off = w500 && (w500.goes_instead || !SWITCH_HELD.test(note)) ? tgOffNote(w500) : "";
    if (m) await tg(env, "editMessageText", { chat_id: chatId, message_id: m.message_id, text: tgOffStrip(m.text).slice(0, Math.max(0, Math.min(3500, 4000 - note.length - off.length))) + "\n\n" + note + off, disable_web_page_preview: true, ...(markup ? { reply_markup: markup } : {}) }).catch(() => {
    });
    return;
  }
  const text = String(u.message?.text || "").trim();
  if (!text) {
    await tg(env, "sendMessage", { chat_id: chatId, text: "I can read text messages for now." });
    return;
  }
  if (/^\/(today|start)\b/.test(text)) {
    await tg(env, "sendMessage", { chat_id: chatId, ...await deps.digest(env, { forTelegram: true }) });
    return;
  }
  if (/^\/approvals\b/.test(text)) {
    await sendApprovals(env, chatId);
    return;
  }
  if (/^\/autopilot\b/.test(text)) {
    const c = await apCfg(env);
    if (/\boff\b/i.test(text)) { c.on = false; await apSave(env, c); }
    else if (/\bon\b/i.test(text)) { c.on = true; await apSave(env, c); }
    await tg(env, "sendMessage", { chat_id: chatId, text: apSummaryText(c), parse_mode: "HTML" }).catch(() => {});
    return;
  }
  if (/^\/stopmac\b/.test(text)) {
    const r = await macStopAll(env, await macCfg(env), "Stopped by Ty on Telegram").catch(() => ({ stopped: 0 }));
    await tg(env, "sendMessage", { chat_id: chatId, text: r.stopped ? "🛑 Stopped. Command has let go of your Mac." : "Nothing was running on your Mac." }).catch(() => {});
    return;
  }
  if (/^\/support\b/.test(text)) {
    await tg(env, "sendMessage", { chat_id: chatId, text: "🩺 Looking into it now. I'll send what I find in a minute or two." }).catch(() => {});
    const err = await sctTelegram(env, text).catch((e) => String(e.message || e));
    if (err) await tg(env, "sendMessage", { chat_id: chatId, text: err });
    return;
  }
  if (/^\/help\b/.test(text)) {
    await tg(env, "sendMessage", { chat_id: chatId, text: "Type anything to Studio AI Command (e.g. 'who should I call first?', 'run a dental hunt on the Gold Coast', 'how are we tracking?').\n/today: tasks and numbers\n/support Client: problem (look into a client's GoHighLevel)\n/stopmac: stop anything Command is doing on your Mac\n/autopilot: see what sends on its own (/autopilot off to stop it all)\n/approvals: what's waiting for your yes" });
    return;
  }
  await tg(env, "sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {
  });
  const hist = (t.history || []).slice(-12);
  let reply;
  try {
    // v326 only Ty's own linked chat gets this far, so the owner is asking (a job someone else re-queued passes owner: false)
    reply = await deps.command(env, text + "\n\n(Telegram reply: keep it short and sharp. Plain sentences and short lines, at most one short list, no tables, no markdown headings.)", hist, { owner: deps.owner !== false, via: "telegram" });
  } catch (e) {
    reply = "I hit an error: " + String(e.message).slice(0, 200);
  }
  const history = [...hist, { role: "user", content: text.slice(0, 2e3) }, { role: "assistant", content: String(reply).slice(0, 2e3) }].slice(-12);
  const fresh=await getSettings(env);
  await saveSetting(env, "telegram", { ...fresh.telegram, history });
  for (const part of chunk(String(reply), 3800)) {
    try { await tg(env, "sendMessage", { chat_id: chatId, text: tgHtml(part), parse_mode: "HTML", disable_web_page_preview: true }); }
    catch { await tg(env, "sendMessage", { chat_id: chatId, text: tgPlain(part), disable_web_page_preview: true }); }
  }
}
// Telegram shows markdown as raw symbols, so turn it into clean text with real bold.
var tgPlain = (s) => String(s).replace(/\r/g, "").replace(/^#{1,6}\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^\s*[-*]\s+/gm, "\u2022 ").replace(/(^|\s)\*(\S[^*\n]*?)\*(?=\s|[.,!?]|$)/g, "$1$2").replace(/\*/g, "").replace(/\n{3,}/g, "\n\n").trim();
var tgHtml = (s) => {
  const e = String(s).replace(/\r/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return e.replace(/^#{1,6}\s*(.+)$/gm, "<b>$1</b>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/__(.+?)__/g, "<b>$1</b>").replace(/`([^`]+)`/g, "$1").replace(/^\s*[-*]\s+/gm, "\u2022 ").replace(/(^|\s)\*(\S[^*\n]*?)\*(?=\s|[.,!?]|$)/g, "$1$2").replace(/\*/g, "").replace(/\n{3,}/g, "\n\n").trim();
};
var chunk = (s, n) => {
  const out = [];
  for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n));
  return out.length ? out : [""];
};
// v500 (NICE 119) a waiting card whose feature is switched off says so on Telegram too, right above its buttons: the same line as
// in Approvals (switchNotes in 031), and on Auto-send the words that go in place of a switched-off 1 to 5 question. The words that
// go each start with a bar, so they never read as part of the card's own message and the whole note can be taken off again
// (tgOffStrip) once the card is decided.
var TG_OFF_WORDS = 1600, TG_OFF_NOTE = /\n\n\u23F8\uFE0F? [^\n]* switched off[^\n]*(?:\nWhat they'll get instead:(?:\n\u2503[^\n]*)*)?/g;
function tgOffNote(a) {
  if (!a || !a.switched_off) return "";
  const t = insteadWords(a.goes_instead), cut = t.length > TG_OFF_WORDS;
  return "\n\n\u23F8\uFE0F " + a.switched_off + (t ? "\nWhat they'll get instead:\n" + ((cut ? t.slice(0, TG_OFF_WORDS) + "\u2026\n(the rest is in Approvals)" : t).split("\n").map((l) => ("\u2503 " + l).trim()).join("\n")) : "");
}
var tgOffStrip = (t) => String(t || "").replace(TG_OFF_NOTE, "");
async function sendApprovals(env, chatId) {
  let A = await select(env, "team_actions", "status=eq.pending&type=neq.owner_task&order=created_at.asc&limit=10").catch(() => []);
  if (!A.length) {
    await tg(env, "sendMessage", { chat_id: chatId, text: "Nothing is waiting for your yes. \u2705" });
    return;
  }
  A = await switchNotes(env, A).catch(() => A); // v500
  // v156 show the words that would be sent, so a yes on Telegram is never a blind yes (plain text, no formatting marks)
  const words156 = (p) => { const x = p || {}; const t = String(x.body || x.message || x.text || "").replace(/<[^>]+>/g, " ").replace(/[*_`]+/g, "").replace(/[ \t]+/g, " ").trim(); return t ? "\n\n" + (x.subject ? "Subject: " + String(x.subject).slice(0, 140) + "\n" : "") + t.slice(0, 900) + (t.length > 900 ? "…" : "") : ""; };
  for (const a of A) { const off = tgOffNote(a); await tg(env, "sendMessage", { chat_id: chatId, text: `${a.title}${a.reason ? "\n\n" + a.reason.slice(0, 400) : ""}${words156(a.params)}`.slice(0, 3900 - off.length) + off, reply_markup: { inline_keyboard: approvalButtons(a.id) }, disable_web_page_preview: true }); }
}

