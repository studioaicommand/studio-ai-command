// v294 Gmail watch (Ty, 16 Dec: "I need Command linked to my Gmail so it reminds me of emails that come through").
// Command can't read Gmail itself without a Google-verified app, so a tiny Google Apps Script in the owner's own Google
// account does the reading (it only ever runs as them) and posts new mail to this Command's private Gmail address every
// 10 minutes. Command tells the owner on Telegram: each new real email in Primary as it lands, and once a day the emails
// still waiting for their reply. Newsletters, promotions, no-reply senders and mail the owner sent never ping.
async function gmKey(env) {
  const seed = "gmail:" + (env.TEAM_API_KEY || env.STUDIO_TEST_KEY || "studio");
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
var GM_SKIP_FROM = /(no-?reply|do-?not-?reply|notifications?@|newsletter|mailer-daemon|bounce|marketing@|news@|updates?@|support@(stripe|github|google|apple|facebook|meta|cloudflare|supabase)|@(mail\.)?(facebookmail|linkedin|instagram|tiktok|youtube)\.com)/i;
var gmEsc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
function gmClean(x) {
  const s = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
  return { id: s(x && x.id, 80), from: s(x && x.from, 200), subject: s(x && x.subject, 200) || "(no subject)", snippet: s(x && x.snippet, 300), link: /^https:\/\/mail\.google\.com\//.test(String(x && x.link || "")) ? s(x.link, 300) : "", age_h: Math.max(0, Math.round(+(x && x.age_h) || 0)) };
}
async function gmailWebhook(request, env) {
  const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
  const url = new URL(request.url);
  const key = url.pathname.replace(/^\/api\/v1\/inbox\/gmail\/?/, "").replace(/\/+$/, "");
  if (!key || !sfKeyEq(key, await gmKey(env))) return J({ ok: false }, 404);
  if (request.method !== "POST") return J({ ok: true, hint: "Your Gmail watch posts here every 10 minutes." });
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return J({ ok: false, error: "Send JSON." }, 400);
  const fresh = (Array.isArray(b.new) ? b.new : []).slice(0, 25).map(gmClean).filter((x) => x.id && !GM_SKIP_FROM.test(x.from));
  const waiting = (Array.isArray(b.waiting) ? b.waiting : []).slice(0, 25).map(gmClean).filter((x) => x.id && !GM_SKIP_FROM.test(x.from));
  // seen list: a message is only ever announced once; a waiting thread is reminded at most once a day
  const rd = await secGetStrict(env, "gmail_watch").catch(() => ({ ok: false }));
  if (!rd.ok) return J({ ok: false, error: "busy, try again" }, 503); // the script retries next run, so nothing is lost or doubled
  const st = rd.value || {}, now = Date.now();
  const seen = new Set(Array.isArray(st.seen) ? st.seen : []);
  const reminded = st.reminded && typeof st.reminded === "object" ? st.reminded : {};
  const newOnes = fresh.filter((x) => !seen.has(x.id));
  const due = waiting.filter((x) => !(reminded[x.id] && now - reminded[x.id] < 20 * 36e5));
  const line = (x, extra) => "• <b>" + gmEsc(x.from.replace(/\s*<[^>]+>\s*$/, "") || x.from) + "</b>: " + gmEsc(x.subject) + (extra ? " <i>(" + extra + ")</i>" : "") + (x.snippet ? "\n  " + gmEsc(x.snippet.slice(0, 160)) : "") + (x.link ? "\n  <a href=\"" + gmEsc(x.link) + "\">Open in Gmail</a>" : "");
  let sent = 0;
  if (newOnes.length) {
    const r = await notify(env, "📧 <b>New email" + (newOnes.length > 1 ? "s (" + newOnes.length + ")" : "") + "</b>\n" + newOnes.slice(0, 8).map((x) => line(x)).join("\n") + (newOnes.length > 8 ? "\n…and " + (newOnes.length - 8) + " more in Gmail." : "")).catch(() => null);
    if (r && r.sent) sent++;
  }
  if (due.length) {
    const r = await notify(env, "⏳ <b>Still waiting for your reply</b>\n" + due.slice(0, 8).map((x) => line(x, x.age_h >= 48 ? Math.round(x.age_h / 24) + " days" : x.age_h + "h")).join("\n")).catch(() => null);
    if (r && r.sent) sent++;
  }
  // record only what was told (a Telegram failure leaves it for the next run)
  const told = new Set();
  if (newOnes.length && sent) newOnes.forEach((x) => told.add(x.id));
  const seenList = [...seen, ...told].slice(-600);
  const rem = Object.fromEntries(Object.entries(reminded).filter(([, t]) => now - t < 7 * 864e5));
  if (due.length && sent) due.forEach((x) => { rem[x.id] = now; });
  await secPut(env, "gmail_watch", { seen: seenList, reminded: rem, last: new Date(now).toISOString(), last_counts: { new: newOnes.length, waiting: due.length } });
  return J({ ok: true, new: newOnes.length, waiting: due.length });
}
function gmScript(hook) {
  return `// Command Gmail watch. Runs in your own Google account; it only sends Command the sender, subject,
// first line and a link for mail in your Primary inbox. Setup: paste this into script.google.com,
// choose the function "startCommandWatch" and press Run once (allow it), then close the tab. That's all.
var COMMAND_URL = ${JSON.stringify(hook)};
function startCommandWatch() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("checkCommandWatch").timeBased().everyMinutes(10).create();
  checkCommandWatch();
}
function commandWatchItem(th) {
  var msgs = th.getMessages(), last = msgs[msgs.length - 1];
  return { id: last.getId(), from: last.getFrom(), subject: th.getFirstMessageSubject(), snippet: last.getPlainBody().replace(/\\s+/g, " ").slice(0, 300),
    link: "https://mail.google.com/mail/u/0/#inbox/" + th.getId(), age_h: Math.round((Date.now() - last.getDate().getTime()) / 36e5) };
}
function checkCommandWatch() {
  var me = Session.getActiveUser().getEmail().toLowerCase();
  var fresh = GmailApp.search("in:inbox category:primary is:unread newer_than:1d -from:me", 0, 20).map(commandWatchItem);
  var waiting = GmailApp.search("in:inbox category:primary older_than:1d newer_than:7d -from:me", 0, 40).filter(function (th) {
    var m = th.getMessages(); return m[m.length - 1].getFrom().toLowerCase().indexOf(me) < 0;
  }).slice(0, 15).map(commandWatchItem);
  UrlFetchApp.fetch(COMMAND_URL, { method: "post", contentType: "application/json", payload: JSON.stringify({ new: fresh, waiting: waiting }), muteHttpExceptions: true });
}
`;
}
// v380 (SHOULD 74) the watch notices when it stops: the owner's script posts every 10 minutes, so once nothing has come
// for over an hour Settings says "Not heard from Gmail since ..." instead of Connected, and after 3 hours the hourly run
// sends the owner one calm Telegram (once per silence: it is tied to the last post it saw, so a post clears it and a
// later silence is told again). A watch that was never set up is left alone; a database blip just waits for next hour.
var GM_STALE_MS = 36e5, GM_ALERT_MS = 3 * 36e5;
function gmFresh(st, now = Date.now()) { const t = Date.parse((st && st.last) || ""); return Boolean(t) && now - t <= GM_STALE_MS; }
async function gmStaleTick(env, now = Date.now()) {
  const idle = typeof CRON_NOT_DUE !== "undefined" ? CRON_NOT_DUE : null;
  const rd = await secGetStrict(env, "gmail_watch").catch(() => ({ ok: false }));
  if (!rd.ok) return idle;
  const st = rd.value || {}, t = Date.parse(st.last || "");
  if (!t) return idle; // never set up
  if (now - t <= GM_ALERT_MS) return { ok: true };
  const ar = await secGetStrict(env, "gmail_watch_alert").catch(() => ({ ok: false }));
  if (!ar.ok) return idle;
  if (ar.value && ar.value.for_last === st.last) return { ok: true, told: true };
  const tz = typeof localTz === "function" ? await localTz(env).catch(() => "Australia/Sydney") : "Australia/Sydney";
  const when = new Date(t).toLocaleString("en-AU", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const r = await notify(env, "📧 <b>Your Gmail watch has gone quiet</b>\nNothing has come in from your Gmail since " + gmEsc(when) + ", so new emails aren't reaching you here. Google sometimes stops the little script (a password change or a new sign-in can do it).\n\nTo start it again: open script.google.com, open your Gmail watch project, choose <b>startCommandWatch</b> and press <b>Run</b>. Settings › Security › Gmail has the steps.").catch(() => null);
  if (r && r.sent) await secPut(env, "gmail_watch_alert", { for_last: st.last, at: new Date(now).toISOString() });
  return { ok: true, told: Boolean(r && r.sent) };
}
async function gmRoute(p, m, env, url) {
  if (p !== "/gmail-watch") return null;
  if (m !== "GET") return null;
  const hook = String(env.PUBLIC_ORIGIN || url.origin).replace(/\/$/, "") + "/api/v1/inbox/gmail/" + (await gmKey(env));
  const st = (await secGet(env, "gmail_watch").catch(() => null)) || {};
  return new Response(JSON.stringify({ ok: true, connected: gmFresh(st), stale: Boolean(st.last) && !gmFresh(st), last: st.last || null, last_counts: st.last_counts || null, hook, script: gmScript(hook) }), { headers: { "content-type": "application/json" } });
}
