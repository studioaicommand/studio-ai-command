// v203 Tells Ty on Telegram when the Deploy Command workflow fails, stops or rolls back.
// Run by .github/workflows/deploy.yml only when the job failed or was cancelled. Reads how the deploy ended from
// backup/deploy-result.json (written by scripts/deploy.mjs; no secrets in it) and the test step's outcome.
// Needs two GitHub secrets: DEPLOY_ALERT_TELEGRAM_TOKEN (a Telegram bot token) and DEPLOY_ALERT_CHAT_ID (Ty's chat).
// Without them it prints the message and does nothing else. It never fails the workflow itself (always exits 0).
import fs from "node:fs";

export function readResult(file = "backup/deploy-result.json") {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

// Plain words: what happened, whether the live Command changed, and what (if anything) Ty must do.
export function deployMessage({ result, jobStatus = "failure", testsOutcome = "", runUrl = "", commit = "" } = {}) {
  const st = result?.stage || "";
  if (jobStatus === "success" && (!st || st === "live" || st === "already_live")) return null; // nothing to report
  const ver = commit ? " (" + String(commit).slice(0, 7) + ")" : "";
  const site = result?.origin ? result.origin.replace(/^https?:\/\//, "") : "the live Command";
  const detail = result?.detail ? "\nWhy: " + result.detail : "";
  const run = runUrl ? "\nRun: " + runUrl : "";
  let head, body;
  if (st === "restore_failed") {
    head = "🚨 URGENT: Deploy Command failed AND the automatic restore failed" + ver + ".";
    body = site + " may be broken right now. Open the run, download \"live-backup-and-new-worker\" and paste backup/live-before-deploy.js into the Cloudflare editor (Workers > the Command worker > Edit code > Deploy)." + detail;
  } else if (st === "rolled_back") {
    head = "⚠️ Deploy Command rolled back" + ver + ".";
    body = "The new version didn't pass its live and health check, so the previous version was put back automatically. " + site + " is running the version from before this deploy. Nothing for you to do now; the build task will look at why." + detail;
  } else if (["config", "bad_build", "backup_failed", "upload_failed", "stopped"].includes(st)) {
    head = "⚠️ Deploy Command stopped before changing anything" + ver + ".";
    body = site + " is unchanged." + detail + (st === "config" ? "\nFix: GitHub > Settings > Secrets and variables > Actions: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must both be there." : "");
  } else if (!st && testsOutcome === "failure") {
    head = "⚠️ Deploy Command stopped: the tests failed" + ver + ".";
    body = "Nothing was deployed, so " + site + " is unchanged. The build task will fix the failing test.";
  } else if (jobStatus === "cancelled") {
    head = "⚠️ Deploy Command was cancelled" + ver + ".";
    body = st === "live" ? "The new version had already gone live and passed its check." : (st ? "It had reached: " + st + "." : "It may have stopped part-way. Check " + site + " opens, and run Deploy Command again if it doesn't.");
  } else if (st === "live" || st === "already_live") {
    head = "⚠️ Deploy Command finished with an error after the deploy" + ver + ".";
    body = "The new version is live and passed its health check; only a later step (saving the backup download) failed.";
  } else {
    head = "⚠️ Deploy Command failed before the deploy finished" + ver + ".";
    body = "It stopped without saying how it ended. Check " + site + " opens; if it doesn't, open the run and follow the restore steps in README.md.";
  }
  return head + "\n" + body + run;
}

export async function notify(env = process.env, fetchImpl = globalThis.fetch) {
  const text = deployMessage({
    result: readResult(env.DEPLOY_RESULT_FILE || "backup/deploy-result.json"),
    jobStatus: env.JOB_STATUS || "failure", testsOutcome: env.TESTS_OUTCOME || "", runUrl: env.RUN_URL || "", commit: env.COMMIT || "",
  });
  if (!text) return { sent: false, reason: "nothing to report" };
  const token = env.DEPLOY_ALERT_TELEGRAM_TOKEN || "", chat = env.DEPLOY_ALERT_CHAT_ID || "";
  const safe = token ? text.split(token).join("[hidden]") : text;
  console.log(safe);
  if (!token || !chat) { console.log("(No DEPLOY_ALERT_TELEGRAM_TOKEN / DEPLOY_ALERT_CHAT_ID secrets, so Ty wasn't messaged.)"); return { sent: false, reason: "no secrets", text: safe }; }
  const api = (env.TELEGRAM_API || "https://api.telegram.org").replace(/\/+$/, "");
  try {
    const r = await fetchImpl(api + "/bot" + token + "/sendMessage", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: safe, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(+(env.NOTIFY_TIMEOUT_MS || 15000)),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) { console.log("Telegram refused the alert (HTTP " + r.status + ")."); return { sent: false, reason: "telegram refused", text: safe }; }
    console.log("✔ Ty was told on Telegram.");
    return { sent: true, text: safe };
  } catch (e) {
    console.log("Couldn't reach Telegram: " + String(e?.message || e).split(token).join("[hidden]"));
    return { sent: false, reason: "telegram unreachable", text: safe };
  }
}

if (import.meta.url === "file://" + process.argv[1]) { await notify().catch(() => {}); process.exit(0); }
