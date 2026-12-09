// v204 Outside check that Studio's own Command is alive (SHOULD 2d).
// Run every hour by .github/workflows/health-watch.yml, outside Cloudflare, so it still works when the worker,
// its cron or its database is down (the in-worker alerts can't report their own death).
// Reads ORIGIN/api/v1/instance/health (no business data in it) and alerts Ty on Telegram when:
//   - the site doesn't answer at all, or answers with an error,
//   - the database is down (ok/db false),
//   - the hourly run is more than STALE_MINUTES (default 120) old, or has never been recorded.
// A problem is alerted once, reminded every REMIND_HOURS (default 6) while it lasts, and "back to normal" is sent
// when it clears. That memory lives in STATE_FILE, carried between runs by the workflow's cache.
// Needs the same two GitHub secrets as the deploy alert: DEPLOY_ALERT_TELEGRAM_TOKEN and DEPLOY_ALERT_CHAT_ID.
// Without them it prints the message only. It never fails the workflow (always exits 0) and never prints the token.
import fs from "node:fs";
import path from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One reading of the health endpoint, retried once after a short wait so a single blip isn't an alert.
export async function check(env = process.env, fetchImpl = globalThis.fetch) {
  const origin = String(env.ORIGIN || "https://studioflowandsystems.app").replace(/\/+$/, "");
  const timeout = +(env.HEALTH_TIMEOUT_MS || 15000), retryMs = +(env.RETRY_MS ?? 20000);
  let last = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await sleep(retryMs);
    try {
      const r = await fetchImpl(origin + "/api/v1/instance/health", { headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(timeout) });
      let j = null; try { j = await r.json(); } catch {}
      last = { status: r.status, body: j };
      if (r.ok && j && j.ok === true && j.db !== false) break; // good answer: no retry needed
      if (r.status === 503 && j && j.db === false) break;        // the worker itself says the database is down: real
    } catch (e) { last = { status: 0, error: String(e?.name === "TimeoutError" ? "timed out" : e?.message || e).slice(0, 200) }; }
  }
  return { origin, ...last };
}

// What's wrong, in one stable code plus plain words. null = all good.
export function diagnose(reading, env = process.env) {
  const stale = +(env.STALE_MINUTES || 120);
  const b = reading?.body;
  if (!reading || reading.status === 0) return { code: "unreachable", text: "doesn't answer (" + (reading?.error || "no response") + ")" };
  if (!b || typeof b !== "object") return { code: "bad_answer", text: "answers with an error (HTTP " + reading.status + ")" };
  if (b.db === false || b.ok === false) return { code: "db_down", text: "is up but can't read its database" };
  if (b.hourly_run_minutes_ago == null) return { code: "never_ran", text: "has no record of its hourly run" };
  if (+b.hourly_run_minutes_ago > stale) return { code: "stale", text: "hasn't done its hourly run for " + ago(+b.hourly_run_minutes_ago) };
  return null;
}
const ago = (m) => m >= 120 ? Math.round(m / 60) + " hours" : m + " minutes";

const FIX = {
  unreachable: "Open the site. If it won't load, check Cloudflare > Workers > the Command worker (or roll back: README.md, Restore).",
  bad_answer: "Open the site. If Command won't load, the last deploy may be bad: roll back with the steps in README.md.",
  db_down: "Check Supabase (status.supabase.com, and that the project isn't paused). Command's own alert should also have reached you.",
  never_ran: "Check Cloudflare > Workers > the Command worker > Settings > Triggers: the hourly cron must be there.",
  stale: "Check Cloudflare > Workers > the Command worker > Settings > Triggers (the hourly cron) and its Logs for errors.",
};

// Decide what (if anything) to send, given the last remembered state. Returns { message, state }.
export function decide(problem, prev, { now = Date.now(), remindHours = 6, origin = "", runUrl = "" } = {}) {
  const site = String(origin).replace(/^https?:\/\//, "") || "Studio's Command";
  const run = runUrl ? "\nCheck: " + runUrl : "";
  prev = prev && typeof prev === "object" ? prev : { code: null };
  if (!problem) {
    if (prev.code) return { message: "✅ " + site + " is back to normal (its hourly run and database answer again).", state: { code: null, since: null, alerted_at: null } };
    return { message: null, state: { code: null, since: null, alerted_at: null } };
  }
  const same = prev.code === problem.code;
  const since = same && prev.since ? prev.since : now;
  if (same && prev.alerted_at && now - prev.alerted_at < remindHours * 3600e3) return { message: null, state: { code: problem.code, since, alerted_at: prev.alerted_at } };
  const lead = same ? "⚠️ Still a problem: " : "🚨 ";
  const lasting = same ? " (since " + ago(Math.round((now - since) / 6e4)) + " ago)" : "";
  const message = lead + site + " " + problem.text + lasting + ".\n" + (FIX[problem.code] || "") + "\n(Outside check from GitHub, every hour.)" + run;
  return { message, state: { code: problem.code, since, alerted_at: now } };
}

export function readState(file) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } }
export function writeState(file, s) { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(s)); } catch {} }

export async function sendTelegram(text, env = process.env, fetchImpl = globalThis.fetch) {
  const token = env.DEPLOY_ALERT_TELEGRAM_TOKEN || "", chat = env.DEPLOY_ALERT_CHAT_ID || "";
  const safe = token ? text.split(token).join("[hidden]") : text;
  console.log(safe);
  if (!token || !chat) { console.log("(No DEPLOY_ALERT_TELEGRAM_TOKEN / DEPLOY_ALERT_CHAT_ID secrets, so Ty wasn't messaged.)"); return { sent: false, reason: "no secrets" }; }
  const api = (env.TELEGRAM_API || "https://api.telegram.org").replace(/\/+$/, "");
  try {
    const r = await fetchImpl(api + "/bot" + token + "/sendMessage", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: safe, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(+(env.NOTIFY_TIMEOUT_MS || 15000)),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) { console.log("Telegram refused the alert (HTTP " + r.status + ")."); return { sent: false, reason: "telegram refused" }; }
    console.log("✔ Ty was told on Telegram.");
    return { sent: true };
  } catch (e) {
    console.log("Couldn't reach Telegram: " + String(e?.message || e).split(token || "\u0000").join("[hidden]"));
    return { sent: false, reason: "telegram unreachable" };
  }
}

export async function watch(env = process.env, fetchImpl = globalThis.fetch) {
  const file = env.STATE_FILE || ".health-watch/state.json";
  const reading = await check(env, fetchImpl);
  const problem = diagnose(reading, env);
  const prev = readState(file);
  const { message, state } = decide(problem, prev, { now: +(env.NOW_MS || Date.now()), remindHours: +(env.REMIND_HOURS || 6), origin: reading.origin, runUrl: env.RUN_URL || "" });
  let sent = { sent: false, reason: "nothing to report" };
  if (message) sent = await sendTelegram(message, env, fetchImpl);
  else console.log(problem ? "Still " + problem.code + "; already told Ty recently." : "✔ " + reading.origin + " is healthy (hourly run " + reading.body?.hourly_run_minutes_ago + " min ago).");
  // If the alert didn't get through, don't remember it as sent, so the next run tries again.
  if (message && problem && !sent.sent) state.alerted_at = prev?.code === problem.code ? prev.alerted_at || null : null;
  if (message && !problem && !sent.sent) { writeState(file, prev); return { problem, message, ...sent }; }
  writeState(file, state);
  return { problem, message, ...sent };
}

if (import.meta.url === "file://" + process.argv[1]) { await watch().catch((e) => console.log("health watch error: " + (e?.message || e))); process.exit(0); }
