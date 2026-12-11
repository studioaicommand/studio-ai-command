# Studio AI Command

The source for Studio AI Command, the Cloudflare Worker at https://studioflowandsystems.app (worker `studio-intelligence-core-cb9c`). Data lives in Supabase; secrets live in Cloudflare (never in this repo).

## How a version is made (from v109)
- `src/` is the source of truth: 46 organised files, joined in the order listed in `src/ORDER`. Edit the file you need directly.
- `python3 build.py` joins them into `worker.mjs` (the file Cloudflare runs) and stamps a new app version from a hash of the source, so the deploy can confirm the new code is live.
- Every change gets a test in `test/`. `bash scripts/test-all.sh` builds and runs every test.
- Add a `RELEASE_NOTES` entry for anything the agents should learn, so the Update Announcer teaches every bot after the deploy.
- `legacy/` keeps the old patch chain (`worker-original-backup.mjs` + `patch-v01..v108.py` + `build-worker.py`) as history only. It is no longer built.

## Deploying (safe)
GitHub > Actions > **Deploy Command** > Run workflow > type `DEPLOY`. It:
1. Builds and runs every test. If anything fails, it stops.
2. Downloads the live version as a backup.
3. Uploads only the new code. Bindings, secrets, variables, crons and routes stay exactly as they are.
4. Checks the live app serves the new version and is healthy. If not, it restores the backup automatically.

The backup and the new worker are kept as a download on the run for 90 days.

If the tests fail, the deploy stops, it rolls back or the restore itself fails, the run messages Ty on Telegram in plain words (v203, `scripts/notify-deploy.mjs`; how the deploy ended is in `backup/deploy-result.json`). Needs two more repository secrets: `DEPLOY_ALERT_TELEGRAM_TOKEN` (a Telegram bot token) and `DEPLOY_ALERT_CHAT_ID` (Ty's chat ID). Without them the message is only printed in the run log.

**Health watch** (v204, `.github/workflows/health-watch.yml` + `scripts/watch-health.mjs`): every hour, from GitHub (outside Cloudflare), it reads `https://studioflowandsystems.app/api/v1/instance/health` and messages Ty on Telegram if the site doesn't answer, its database is down, or its hourly run is over 2 hours old. Once per problem, a reminder every 6 hours, and "back to normal" when it clears (memory kept in the Actions cache). Read-only, never deploys. Uses the same two `DEPLOY_ALERT_*` secrets. Run it by hand: Actions > Health watch > Run workflow. v205: it also checks every client Command listed in the repository variable `CLIENT_ORIGINS` (Settings > Secrets and variables > Actions > Variables; web addresses separated by commas or new lines). Client alerts go to Ty only, one combined message per run, each client with its own memory. v206: the client kit adds each new client's address to `CLIENT_ORIGINS` itself through the Mac's GitHub CLI sign-in (`gh`), only ever adding; without `gh` it prints the exact step.

Needs two repository secrets: `CLOUDFLARE_API_TOKEN` (Cloudflare token from the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`.

Manual fallback: paste `worker.mjs` (from the run's download) into the Cloudflare editor.

## Client copies
`kit/` holds the white-label client tools (new client, update all clients).

## Teaching the team about changes
Every patch that changes how the AI team should behave adds an entry to `RELEASE_NOTES` (patch-v106.py onward): the rules to teach, an optional `retire` regex for old rules/strategy memories it replaces, and `studio_only` when it does not apply to client Commands. After deploy, the Update Announcer pins those rules into the shared rulebook and tells Ty on Telegram.

## Optional settings (Cloudflare > Workers > Settings > Variables)
- `AI_GATEWAY` = `<account id>/<gateway name>`: sends every Claude call through Cloudflare AI Gateway (cost and logs per call). Falls back to Anthropic directly if the gateway fails. `AI_GATEWAY_TOKEN` (secret) if the gateway is authenticated.
- `ALERT_CHAT_ID` (secret, v197): Telegram chat for urgent alerts when the database can't say which chat is linked.
- `ALERT_EMAIL` (secret, v201): email address for alerts that can't reach Telegram (not linked yet, Telegram down or refusing). Sent through that Command's own GoHighLevel, at most once an hour per alert. Used for: database down/back, hourly jobs failing, a client Command down or needing a fix (Studio), AI limit reached, AI out of credit. New client copies get it from the kit question "Owner's email for urgent alerts" (v202).

- `REALTIME_COST_USD_PER_MIN` (v233, default 0.10) and `VOICE_CALL_MAX_MIN` (default 16): a live voice call with Command is metered by its real length at this rate (the US$0.30 start estimate covers the first 3 minutes) and hung up past the cap or a client's hard AI limit. From v234 the website receptionist's voice calls are metered the same way (same rate, capped at 5.5 minutes, each receptionist's calls kept under its own key).
- `CF_LLM_USD_PER_M_IN` / `CF_LLM_USD_PER_M_OUT` (v252, defaults 0.293 / 2.253) and `CF_EMBED_USD_PER_M` (default 0.067): USD per million tokens for Workers AI text answers (the free model tried first for short structured jobs) and memory embeddings. They count toward a client's AI allowance (Workers AI's own token counts when given, else about 4 characters a token) and stop at the hard monthly limit; the Memory index waits, keeping its place, until the allowance resets.

## Background health
- `GET /api/v1/team/cron-health`: last hourly run, each job's result and time, anything skipped, jobs failing several runs in a row (Telegram alert at 3).
