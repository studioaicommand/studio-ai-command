# Studio AI Intelligence: build status

## Needs Ty
_(Only things Ty can do: deploy clicks, secrets, logins, payments. Exact steps. Remove a line once done.)_
- So the kit can add new clients to the outside watch itself (v206, once, 3 minutes): on the Mac you run the kit from, open Terminal and run `brew install gh`, then `gh auth login` (GitHub.com > HTTPS > log in with a web browser), signed in as an account that can edit studioaicommand/studio-ai-command. Without it the kit just prints the line to add by hand.
- Before the first paying client: Supabase is on the Free plan, which has no automatic database backups. Upgrade the organisation to Pro (Supabase › Organization › Billing, about US$25 a month plus about US$10 per client database) so every client database is backed up daily. (found 10 Dec)
- Deploy anything pushed after the last deploy: GitHub > Actions > Deploy Command > Run workflow > type DEPLOY.
- Optional but recommended (v197): add a secret ALERT_CHAT_ID to Studio's Command (Cloudflare > Workers > the Command worker > Settings > Variables and secrets > Add > Secret, name ALERT_CHAT_ID, value = your Telegram chat ID, the number Command is linked to). It's the backup address for "database down" alerts after a restart; without it, alerts use the chat remembered from the last healthy hour.
- Recommended (v201): add a secret ALERT_EMAIL to Studio's Command (Cloudflare > Workers > the Command worker > Settings > Variables and secrets > Add > Secret, name ALERT_EMAIL, value = the email address you want alerts at). If Telegram isn't working, alerts (database down, hourly jobs failing, a client down) are emailed there through Studio's GoHighLevel. For clients set up before v202, add the same secret to their worker with the client owner's email; new clients get it from the kit (v202 asks for it, no deploy needed for the kit).
- To get deploy alerts (v203): GitHub > studio-ai-command > Settings > Secrets and variables > Actions > New repository secret. Add DEPLOY_ALERT_TELEGRAM_TOKEN = the bot token of Studio's Telegram bot (the same value as TELEGRAM_BOT_TOKEN in Cloudflare, or a new bot from @BotFather) and DEPLOY_ALERT_CHAT_ID = your Telegram chat ID (the number Command is linked to; if you use a new bot, send it "hi" first). No deploy needed. Until then, a failed deploy only shows in the Actions run. The same two secrets switch on the hourly Health watch (v204): once added, check it with Actions > Health watch > Run workflow (a healthy run sends nothing; the log says "is healthy").

- (done 10 Dec) Test Academy is live at test-academy.studioflowandsystems.app, connected in Client Commands, healthy, and in the hourly health watch (CLIENT_ORIGINS). Every client update goes there first.

## Client readiness backlog (ranked)
_Worked through top to bottom by the "Command readiness build" scheduled task (every 2 hours). Rules: BROKEN items first, then BLOCKER, SHOULD, NICE. Skip items marked "Needs Ty" or "IN PROGRESS (chat)" (being built in Ty's chat session right now). Split big items. Mark done with date, version and test name._

_Client-ready means: a new client is set up from kit/ in under an hour with no code edits, and runs safely without Ty watching. Full definition: docs/CLIENT-READY.md. QA: qa/QA-CHECKLIST.md._

### Client Readiness Report (audit 9 Dec 2026)
**Works today for a client Command:** each client gets its own worker, database and sealed keys (kit/New client Command, ~5 min, test/kit-v130). Auth on every team API, roles, passkeys. Studio outreach jobs, hunts, demos and showcases are off on client copies. Approvals in Telegram (approve, reject, reply in my words, change it) and the web Inbox. Drafts follow the client's writing voice; opt-outs stop everything. Messages, Telegram and emails are rebranded to the client. Good-fit lead finder from the client's brief. Per-client AI cost meter, fair-use cap on background AI, trial pause, Studio console sees each client's health and cost. Data export (/trust/export). Studio deploy has backup, health check and rollback.
**Broken or half-built:** see BLOCKERs below (auto-send on clients, client can flip to Studio, Studio routes reachable, Studio calendars, Studio-shaped brief and reply prompts, uncapped foreground AI, silent failures, unsafe client updates, website receptionist off/untinted).
**Missing:** automated billing, ad-to-enrolment tracking, pipeline per offer, offers editor, Instagram/Gmail/phone setup steps, eject runbook, most Test Academy journeys.

### BLOCKER
1. **DONE v182** Autopilot can auto-send emails/SMS to a client's customers by default after 10 unedited approvals, including overnight, while Settings says "always asks". Make autopilot studio-only (off and unreachable on client copies unless the client switches a message type on), never first contact, never outside 7am to 9pm. `src/063-autopilot.mjs`, `src/028-team-policy.mjs:47,64`, `src/008-team-settings.mjs:8-11`.
2. **DONE v182** A client owner can turn their copy into "Studio's own Command" (`POST /instance {is_studio:true}`), which removes fair-use and trial limits and opens Studio features/data. Refuse it on any copy with FLEET_TOKEN or a non-studio host; remove the button. `src/024-team-instance.mjs:79-84`, `src/038-app-assets.mjs:2088`.
3. **DONE v183** Studio-only routes are reachable on client copies: /outreach*, /outreach-chat, /nosite, /studio-builds, /afterhours, /autopilot, /mac-link, /browser, /owner-find, /growth-pack, /leak-scan, /outreach-scoreboard, /outreach-repair, plus public /api/v1/leak and /api/v1/onboard (handled before the gate). Gate them with a data-separation test. `src/041-team-api.mjs:45-103`, `src/045-team-members.mjs:590,968`.
4. **DONE v184** Client bookings use Studio's calendar IDs: add GHL_CALENDAR_ID (and calendar picker) to the kit and Get set up keys; never fall back to `CALENDARS` on a client copy. `src/006-config.mjs:14-18`, `src/028-team-policy.mjs:119`, `src/034-team-tools.mjs:1145,4014`, `src/030-team-campaign.mjs:921`, `src/045-team-members.mjs:1134`.
5. **DONE v189** Inbox reply and phone prompts are Studio-shaped ("sent to Studio Flow & Systems", "HAND TO TY", existing-client project talk) and ignore the owner's brief and offers. Route through instPrompt and feed the client's brief/offers. `src/044-team-hub.mjs:1186-1196,2315`, `src/059-mac.mjs:75`, `src/034-team-tools.mjs:869-874`, `src/045-team-members.mjs:538-552`.
6. **DONE v185** Morning brief on a client copy shows Studio outreach (researched/emailed/booked, "I'll run a clinic hunt", "Ty's calls"). Build a client brief: enquiries, replies waiting, approvals, bookings, enrolments, inbox. `src/028-team-policy.mjs:67-99`, `src/041-team-api.mjs:583-589`, `src/008-team-settings.mjs:32`, `src/024-team-instance.mjs:14`.
7. **DONE v186** Verify and fix: inbound emails are probably never drafted (sweep's channel check doesn't match GHL "TYPE_EMAIL"). `src/044-team-hub.mjs:509,543-551`.
8. **DONE v187** Foreground AI spend has no hard cap (Command chat, inbox, studio builds, voice): add a per-client monthly hard cap that pauses with a clear message and alerts Ty. `src/034-team-tools.mjs:870-890`, `src/060-studio-build.mjs:122`, `src/018-team-widget.mjs:209`.
9. **DONE v197** (first half v182: a client copy fails closed when its profile can't be read.) Supabase down meant no alerts anywhere: the hourly run now pings the database itself and alerts through a remembered chat or ALERT_CHAT_ID; Telegram sends no longer need the database.
10. **DONE v191 (except database migrations, see SHOULD 19)** Client updates are unsafe: "Update all clients" has no test, a shallow health check (brand endpoint only), updates a real client first, never applies install.sql migrations, and there is no client rollback after the run. Move it to a tested script in scripts/ with real health (database + hourly run), explicit canary, migrations and rollback. `kit/Update all clients.command:41-65`, `scripts/deploy.mjs`.
11. **DONE v190** Website receptionist for clients: the /w/ widget is off by default (receptionist_product) and its orb colour isn't the client's brand; website chat defaults to "approve" so visitors wait. Give each client their own branded website assistant that knows their offers. `kit/New client Command.command:120`, `src/045-team-members.mjs:592`, `src/018-team-widget.mjs:257-260`, `src/044-team-hub.mjs:511`.
12. **DONE v188** Verify the GHL key check: it calls GET /locations/{id} (needs locations.readonly) but the setup instructions don't list that scope. Fix the check or the instructions. `src/041-team-api.mjs:829,840`.
13. **DONE v209** Billing: monthly Stripe subscriptions (Ty chose Stripe, 10 Dec). Clients › Client Commands › Set up monthly billing makes a Stripe Payment Link (monthly plan + optional one-off setup, AUD, no GST). Hourly "Monthly billing" job reads the subscription: first payment marks paid and converts a trial; a missed payment tells Ty and the owner (Stripe pay-now link); 7 days unpaid or after cancelling pauses background AI (chat, inbox, phone keep running); paying switches it back on. Test: test/billing-v209.mjs. Also v208: prospect hunts keep inside the hourly run's 4-minute limit (test/hunt-budget-v208.mjs).
14. Test Academy journeys: scripts/academy.sh (done 9 Dec, runs every test/academy-*.mjs; 11 journeys so far incl. approvals, Telegram down, bad data, health) plus tests for brief on a client copy, receptionist chat, phone, approve/edit/skip, Telegram down, Supabase down, Anthropic out of credit, bad data, limits hit. (Done so far: GHL key expired, test/academy-ghl-expired-v181.mjs; Anthropic out of credit, v199, test/academy-ai-credit-v199.mjs. Brief, receptionist chat, approve/edit/skip, Telegram down, Supabase down, bad data and limits hit are covered by v185 to v197 academy tests. Phone receptionist journey done v200, test/academy-phone-v200.mjs.) **DONE 9 Dec v200** (every listed journey now has an academy test; voicemails on a non-AI line are SHOULD 28).

### SHOULD
1. **DONE v193** brandedEmail falls back to Ty's signature and links on a cold worker; load the client profile itself. `src/015-team-email-brand.mjs:34-39,87,119-122`.
2. Alerts that don't depend on Telegram (split 9 Dec):
   - 2a. **DONE 9 Dec v201** Email fallback: an alert that can't reach Telegram is emailed to ALERT_EMAIL through the Command's own GoHighLevel. Test: test/academy-alert-email-v201.mjs.
   - 2b. **DONE 9 Dec v202** Kit asks for the owner's alert email and sets ALERT_EMAIL on the new client's worker. Test: test/academy-kit-alert-email-v202.mjs.
   - 2c. **DONE 9 Dec v203** Telegram to Ty when the Deploy Command workflow's tests fail, the deploy stops, rolls back or the restore fails (secrets: see Needs Ty). Test: test/deploy-alert-v203.mjs.
   - 2d. **DONE 9 Dec v204** Outside check that Studio's own hourly run is alive: hourly GitHub workflow "Health watch" reads /api/v1/instance/health and tells Ty on Telegram (site down, database down, hourly run over 2 hours old). Test: test/health-watch-v204.mjs.
   - 2e. **DONE 9 Dec v205** Outside watch for each client Command: the hourly Health watch also reads every client's /api/v1/instance/health (list in the CLIENT_ORIGINS repository variable) and tells Ty only, one combined message per run, each client with its own memory. Test: test/health-watch-clients-v205.mjs.
   - 2f. **DONE 10 Dec v206** The kit adds the new client's web address to CLIENT_ORIGINS itself through the Mac's GitHub CLI sign-in (`gh`), only ever adding; if gh is missing, not signed in or the list can't be read for sure, it changes nothing and prints and saves the exact manual step. Test: test/academy-kit-watch-v206.mjs.
3. **DONE v195** Client monitoring: run regardless of the outreach module, check hourly not 6-hourly, flag a client whose hourly run never started. `src/044-team-hub.mjs:147`, `src/025-team-fleet.mjs:23,33`.
4. **DONE v191** Deploy health check passes on a 401: scripts/deploy.mjs now needs the app to load and /api/v1/instance/health to answer with the database up (confirmed 9 Dec, test/update-clients-v191.mjs).
5. Timeouts and 429 retries (split 10 Dec):
   - 5a. **DONE 10 Dec v208** Supabase: every call through the database library has a 15-second limit; reads retry once on a 5xx, network error or timeout and up to twice on 429 (Retry-After honoured, max 2s); writes retry only on 429 so nothing is saved twice; a database that keeps failing pauses retries for 60 seconds for that database only. Test: test/academy-db-retry-v208.mjs.
   - 5b. **DONE 10 Dec v215** GoHighLevel: every call through `src/002-lib-ghl.mjs` has a 20-second limit (GHL_TIMEOUT_MS); a 429 is retried up to twice for any call (Retry-After honoured, max 2s); timeouts, network errors and 5xx are retried once for reads only (GET and contact searches), so a customer message is never sent twice; a GHL account that keeps failing pauses retries for 60 seconds for that account only. Test: test/academy-ghl-retry-v215.mjs (test/academy-inbox-errors-v212.mjs now fails GHL for a whole sweep, since one blip is absorbed by the retry). Same run: test/health-v156.mjs was red on main after v214 (client check alerts only after two failed checks); it now runs two checks and also asserts one alone doesn't alert. Also covers most of SHOULD 21.
   - 5e. **DONE 10 Dec v222** Direct GoHighLevel fetches outside the library: rechecked, the key checks (8s), Voice AI call logs (through the library), subcare (15s), pipelines and bookings (12 to 15s) already had a time limit; the only ones without were the login-code SMS (GoHighLevel) and Telegram sends. They now stop after 10s, never retry, and a hung SMS falls back to Telegram in time. Test: test/academy-login-timeout-v222.mjs.
   - 5c. **DONE 10 Dec v226** Anthropic: every Claude call (all paths go through the meter's fetch guard) has a time limit (AI_TIMEOUT_MS, default 120s; Command chat keeps 150s and scheduled jobs 300s), one retry after 2s on 529/overloaded, never a retry on a timeout, and a plain "The AI is slow right now... nothing was lost" answer instead of hanging or a raw error; callClaude and the AI Gateway don't retry on top. Test: test/academy-ai-slow-v226.mjs.
   - 5d. **DONE 10 Dec v230** Direct Supabase fetches outside the library: sign-in's security settings and sealed security log (secGet/secPut/secRest) and the Studio website lead copy now stop after SUPABASE_TIMEOUT_MS (default 15s); "forget this memory" goes through the library (time limit, 429 retry, a failed delete now says so instead of "ok"). Health, cron ping and the site db() already had limits. A sweep in the test fails if any new /rest/v1/ fetch has no time limit. Test: test/academy-db-direct-v230.mjs.
6. **DONE v193** Take outreach tools out of the agents' toolset on client copies. `src/034-team-tools.mjs:3713-3717`.
7. **DONE v213** (customer replies on a client copy are never held for a decision list or sent in Approve all; test/academy-approvals-safe-v213.mjs) Client-safe approval defaults: "Approve all" can send 10 customer messages in one tap; timed decision lists delay replies to 8am/12pm/4pm. `src/063-autopilot.mjs:62-93`.
8. **DONE v196** Offers store: a place for the client to list offers and prices (not capped at 25 scraped services) that feeds inbox, phone, website assistant and drafts. `src/038-app-assets.mjs:268`, `src/045-team-members.mjs:541`.
9. **DONE v235 (see 36a)** Setup steps for the GHL inbox webhook, Instagram (via GHL) and Gmail two-way sync, each checked, in Get set up and the SOP. `src/041-team-api.mjs:823-834`.
10. **DONE v220** (Money › Where clients come from: leads, won, value and conversion per channel from their GoHighLevel pipelines; Google Ads by gclid/utm, Meta by fbclid/utm, then GHL source; monthly spend per channel gives cost per lead and per new client; test/sources-v220.mjs. Capture relies on GHL forms and calendars recording UTMs, which they do by default.) Ad-to-enrolment tracking: capture UTM/fbclid/gclid, lead source, cost per enrolment.
11. **DONE v220** (same card: each pipeline with leads per stage, open value, won and lost) Pipeline view per offer (GHL pipelines).
12. **DONE v236 (see 36b)** Phone receptionist: guided or automated setup instead of 8 manual GHL steps. `src/034-team-tools.mjs:775-782`.
13. Per-client AI keys and voice metering (split 10 Dec):
   - 13a. **ALREADY DONE (checked 10 Dec)** Per-client Anthropic key: the kit asks for the client's own Anthropic key (and optional OpenAI key) and seals them on that client's worker only, so no AI Gateway metadata is needed to split cost.
   - 13b. **DONE 10 Dec v231** OpenAI voice is metered and capped: a live voice call with Command or the website receptionist (realtime) and voice notes (speech, and the spoken fallback) are written to that Command's own usage (estimate: REALTIME_CALL_COST_USD, default US$0.30 a call; TTS_COST_USD_PER_1K_CHARS, default US$0.015), count toward the client's AI allowance, and stop at the hard monthly limit with the plain allowance message (no OpenAI call goes out). Studio is metered but never hard-stopped. Test: test/academy-voice-meter-v231.mjs.
   - 13c. **DONE 10 Dec v232** ElevenLabs and Cloudflare Workers AI voice notes are metered and capped like 13b: written to that Command's own usage by length (ELEVENLABS_COST_USD_PER_1K_CHARS, default US$0.30, ElevenLabs' dearest self-serve rate so an allowance is never under-counted; CF_TTS_COST_USD_PER_1K_CHARS, default US$0.03, Cloudflare's Aura-2 rate; both overridable without a code change), and past the hard limit no ElevenLabs, Workers AI or OpenAI fallback call goes out. Test: test/academy-voice-meter-v232.mjs.
   - 13d. **DONE 10 Dec v233** (Command's own live voice calls) A live call is metered by its real length: the start books the US$0.30 estimate and remembers OpenAI's call ID in that Command's own database; the app ticks once a minute and at hang-up and the server books the minutes since the start (its own clock, never the browser's) at REALTIME_COST_USD_PER_MIN (default US$0.10, so the estimate covers the first 3 minutes) less what's booked; past the hard monthly limit or VOICE_CALL_MAX_MIN (default 16) the call is hung up at OpenAI and the app stops with the plain message. Test: test/academy-voice-length-v233.mjs.
   - 13e. **DONE 10 Dec v234** Website receptionist voice calls (`src/018-team-widget.mjs` voiceStart/voiceEnd, max 5 minutes) still book only the US$0.30 start estimate in the meter (their per-minute cost only lands in client_conversations.cost_aud). Remember the call at start and book the server-measured length at voice-end (bounded by the start time and CLIENT_VOICE_MAX_SECONDS), and hang up past the hard limit. Smaller risk: at most about 2 minutes under per call. Now: the start remembers the call under that receptionist's own key, the panel ticks once a minute and at hang-up, the server books the real length (its own clock, capped at 5.5 minutes) and hangs up past the cap or the hard limit with visitor wording. Test: test/academy-widget-voice-length-v234.mjs.
14. **DONE v217** (export pages to 500,000 rows and includes offers; full offboarding steps in docs/RUNBOOK.md; test/export-paging-v217.mjs) Eject: offboarding runbook (GHL sub-account transfer, database handover, worker move), export paging past 20,000 rows, include settings. `src/051-trust.mjs:131`.
15. **DONE v217** (guide now says Studio keeps a sealed emergency key, runs the database in its cloud accounts and reads GoHighLevel nightly, read only; removed the unproven "backed up daily") Client guide honesty: say plainly that Studio holds a backup key, owns the database org and has sub-account read access (or move databases to client-owned orgs). `kit/HOW TO SET UP A CLIENT.txt`, `src/057-subcare.mjs`.
16. **DONE v216** (template courses_coaching: students, not-therapy and distress rules with Lifeline, no guaranteed results; Test Academy uses it; test/template-courses-v216.mjs) Online course / meditation school industry template (Zen Academy). `src/024-team-instance.mjs:3-12`.
17. **DONE 9 Dec (docs)** Client docs: one-page client onboarding guide, Ty's internal runbook (setup, support, 24-hour fix promise), and a health/status view across all clients.
18. **DONE v219 (logo and colour)** The kit asks for their logo file (drag it in) and puts it on their Command; colour was already asked. Optional Queue/AI/Browser bindings still open. Kit: optional Queue/AI/Browser bindings; ask for logo and accent colour. `kit/New client Command.command:102`.

19. **DONE v218** ("Update all clients" asks for a Supabase access token and runs kit/install.sql on each client's own database before its new code; a failed database update stops before that client is touched; test/update-clients-db-v218.mjs) Client database migrations: apply new install.sql changes to existing client databases during "Update all clients" (needs each client's database connection; currently a manual SQL run).
20. **NOT NEEDED (10 Dec)** Command never holds a Gmail token: Gmail and Outlook run through GoHighLevel's 2-way sync, so an expired Google login shows up in GoHighLevel, not as a Command error. (Possible later: sub-account care flags "no emails in for 3 days".) Test gap (QA 9 Dec): Gmail token expired. No test that the client sees a clear "reconnect Gmail" message and the hourly run doesn't crash-loop or alert every hour.
21. **DONE 11 Dec v240** (test/academy-ghl-outage-v240.mjs: GoHighLevel down 8 hours through the real hourly run, a different failure each hour (503, hang, network error, 500, 429): every run finishes, the inbox sweep builds a streak, the owner gets exactly one calm heads-up in their own chat, nothing is sent, the waiting message is kept and drafted once into approvals when GoHighLevel is back, Studio's console sees the failing job then sees it clear. Fix: the phone job no longer counts as broken during an outage on a Command that never used the phone, and an outage no longer wipes the memory that the phone worked.) Earlier: test/academy-ghl-retry-v215.mjs (5xx, timeouts, network errors and 429 on the inbox sweep and on an approved send). ~~Test gap (QA 9 Dec): GoHighLevel fully down (5xx, timeouts, 429). Only an expired key is tested (academy-ghl-expired-v181). Pairs with SHOULD 5.~~
22. **DONE v216** (test/academy-isolation-v216.mjs: two client copies as separate workers; keys, fleet token, memory, profile and database writes never cross) Test gap (QA 9 Dec): cross-client isolation. No test with two client copies proving client A's key, API, receptionist or export can't read client B's data.
23. **DONE v217** (test/academy-telegram-v217.mjs) Test gap (QA 9 Dec): client's own Telegram bot. No academy test that a client's alerts and approvals go to the client's chat and never to Ty's Studio chat.
24. **COVERED (QA 9 Dec 23:15)** by test/academy-db-down-v197.mjs (alerts reach the owner's remembered chat or ALERT_CHAT_ID; one Command never learns another's chat). ~~Test gap: Supabase down on a client copy.~~
25. **DONE v217** (test/fleet-blip-v214.mjs: a stopped hourly run alerts Ty; never-ran already in fleet-watch-v195) Test gap (QA 9 Dec): cron health across clients. No test that Ty is alerted when a client's hourly run stops (cron-v111 covers Studio's own run). Pairs with SHOULD 3.
26. **DONE v200** Test Academy phone receptionist journey (last open part of BLOCKER 14): a call summary or voicemail on a client copy lands in the client's inbox and approvals, uses the client's offers, and never mentions Studio.
27. **DONE v213** (no AI: asks for name and number and passes them to the team as a lead; test/academy-widget-offline-v213.mjs) Website receptionist when the AI is down (found v199): the visitor sees "please try again or call us" and their question is lost. Offer to take their name and number instead and pass it to the owner as a lead.
28. **DONE v219** (a missed call or voicemail on a client's own line becomes a text-back draft or call-back card with the transcript, once; test/academy-missed-call-v219.mjs) Voicemails and missed calls on a client's normal (non-AI) GHL phone line (found v200): v200 follows up calls the AI phone receptionist answered (GHL Voice AI call logs). A missed call or voicemail on the business's own number arrives as a GHL TYPE_CALL / voicemail message, which the inbox doesn't handle yet. Turn it into a "Call back" card (with the voicemail transcript when GHL has one) in the owner's approvals.
29. **DONE v212** (kept and retried, owner told after 3 failed tries; test/academy-inbox-errors-v212.mjs) Test gap (QA 9 Dec 23:15): inbox sweep loses a customer message on any error except "AI paused". `src/044-team-hub.mjs` inboxSweep marks the conversation seen even when inboxHandle returns `{error}` (a GHL read failure, a database insert failing, a bad payload), and the job still reports ok, so nothing is retried, no streak builds and nobody is alerted. No test feeds an erroring message through the sweep and checks it is kept for the next run (as v199 does for AI paused) or counted as a failure.
30. **DONE v216** for the billing desk (a Stripe error is reported to the hourly run, nothing is marked paid, it retries next hour; test/billing-desk-stripe-down-v216.mjs). heldApprovedTick and inboxFollowups still treat a failed read as empty (backstopped by the v197 database ping). Test gap (QA 9 Dec 23:15): billing desk goes silent when Stripe fails. `src/034-team-tools.mjs` billingDesk does `listInvoices(...).catch(() => null)`, so an expired or revoked Stripe key reads as "no unpaid invoices" and the hourly job reports ok forever; failed-payment chasing stops with no alert. No test for a Stripe error. Same pattern: heldApprovedTick and inboxFollowups treat a failed database read as an empty list (partly backstopped by v197's database ping).
31. **DONE v216** (27 tables, 13 steps, Test Academy first, Desktop path) Kit doc out of date (QA 10 Dec 05:15): `kit/HOW TO SET UP A CLIENT.txt` "Update every client" step 3 says the update starts with "any client with \"test\" in its web name"; scripts/update-clients.mjs (v191) uses only CANARY or command-test-academy and refuses otherwise. Say "make Test Academy first (New Test Academy.command), or set CANARY", and fix "22 tables" (27) at the same time (NICE 4). Mark NICE 5 done (v191 already picks the canary explicitly).
32. **DONE v216** (test/kit-docs-v216.mjs) Test gap (QA 10 Dec 05:15): no test checks kit docs against the code (table count, Get set up step count, update canary rule), so docs drift silently each version.
33. **DONE v212** (needs the link ID, AUD, full price; test/topup-v198.mjs) Test gap (QA 10 Dec 11:15): extra AI top-up can be credited for the wrong payment. `src/067-topup.mjs` topupVerify only checks the Payment Link when `link_id` is set (it's optional in Clients › Client Commands › Extra AI, and is skipped when the session has no payment_link), and never compares what was paid (`amount_total`/currency) with the pack price. With no link_id, a client can open any of Studio's other Stripe Payment Links with `?client_reference_id=<their ref>` (the ref is in their own buy link), pay the cheaper price, then visit /api/v1/topup/done?session_id=... and get US$50 x quantity of AI. Fix: require link_id before the buy link is pushed to clients (or match the session's line item price), and check amount_total >= pack price x quantity. Test: a paid session from another payment link with no link_id set, and an underpaid session, must not credit. test/topup-v198.mjs only covers link_id set. Related: topupTick reads Stripe with `.catch(() => null)`, so a bad Stripe key silently stops catching missed redirects (same pattern as SHOULD 30).
34. **DONE v227** (fails closed, retryable; test/stream2-v224.mjs) Test gap (QA 10 Dec 17:15): second sender's warm-up limit fails open. `src/070-stream2.mjs` s2Today does `select(...).catch(() => [])`, so when the database read fails or times out the lost-leads stream counts 0 sent today and `enrolInCampaign` (`src/030-team-campaign.mjs:123-125`) enrols past the 10/20/30-a-day warm-up on the new ty@outreach.studioflowandsystems.com.au domain. Fail closed (throw a retryable error like stream 1) and add a behavioural test with a failing count read. Studio-only, matters once Ty switches stream 2 on.
36. **Guided channel setup** (Ty, 10 Dec, top of the queue after the items above): one guided flow in Get set up that connects a client's GHL inbox webhook, Instagram (via GHL), Gmail/Outlook 2-way sync and the phone receptionist, checks each one live and shows green ticks, so onboarding is truly under an hour. Supersedes the manual steps in 9 and 12. Split 10 Dec:
   - 36a. **DONE 10 Dec v235** Get set up has 15 steps: a new "Instant replies" step shows the client's own webhook address (copy button) and the Customer Replied workflow steps, and only shows Done once GoHighLevel really calls it; the email step and a new "Instagram and Facebook messages" step tick themselves once a real inbound email or DM is in the client's GoHighLevel inbox (an outbound-only email doesn't count; manual tick kept as a fallback, shown as "ticked" not "checked live"). Reads only that Command's own location; Studio's fleet view never sees the address. Test: test/academy-channels-v235.mjs (two clients, GHL down, wrong address).
   - 36b. **DONE 11 Dec v236** Get set up's phone step is a guided list of the GoHighLevel Voice AI steps (Phone script builder in Today › Phone calls for the prompt, welcome message and knowledge base; this Command's own webhook address shown for the post-call workflow, event = call) and shows Done by itself once the receptionist's first real call reaches this Command (post-call webhook or the hourly call-log read); trial calls, a key without the Voice AI scope or GoHighLevel down never tick it; manual "It's working" kept as a fallback. Test: test/academy-phone-setup-v236.mjs (two clients, trial call, no scope, GHL down).
   - 36c. **IN PROGRESS (chat)** Google Calendar and Google reviews step checked live (a GHL calendar with a connected Google/Outlook calendar; Google Business Profile reviews visible), manual tick as fallback.
   - 36d. **DONE v239** (setupProgress adds yes/no per channel; Client Commands shows ✓/✗ chips for Instant replies, Email, DMs, Phone; test/fleet-channels-v239.mjs) Studio console: show each client's channel ticks (webhook / email / DMs / phone, yes or no only) in Clients › Client Commands, so Ty sees who is stuck on which channel.
37. **DONE v237** (safe fixes: reply task due within the hour + needs-reply tag on each waiting enquiry, client accounts only, undo record and Undo button, Telegram summary, audit; needs contacts.write on the token, says so if missing; risky fixes stay as instructions; also fixed scLoad dropping last_run; test/subcare-fix-v237.mjs) **Sub-account care step 3** (Ty, 10 Dec): safe, reversible fixes to a client's GHL sub-account done automatically (with an undo record), anything risky goes to Ty for approval.
38. **DONE v229** (the v149 value report already ran on the 1st by Telegram; client owners now also get it by email in their brand, to ALERT_EMAIL; test/value-email-v229.mjs) **Monthly "your results" report to each client** (Ty, 10 Dec): enquiries caught, bookings, revenue recovered (from the value ledger), reviews gained, in their brand, emailed on the 1st and shown in their Command. Retention.
39. **DONE v229** (Studio side: hourly client check spots a month with $1,500+ value and 3x+ return, saves a referral ask and a case study draft to Reports and tells Ty; nothing auto-sent; test/client-wins-v229.mjs) **Referral asks and case studies after a great month** (Ty, 10 Dec): when a client's monthly results beat a threshold, draft a referral ask to the owner and a short case study for Studio (both approval-gated).
40. **DONE v237** (AI tool propose_business_update → owner approves → saved to biz_updates, read first by every client AI through instBrief, dated ones expire; Settings › What's changed panel; phone receptionist on GHL still needs its own knowledge base updated, noted on approval; test/biz-updates-v237.mjs) **Changes by text** (Ty, 10 Dec): a client texts or messages a change ("new hours over Christmas", "add this service"); Command updates their website facts, front desk knowledge and offers, shows a preview, and applies it on their OK.
41. **DONE v228** (receptionist script on screen and Telegram, permission-first email style tested against standard, DMs match the offer; test/gate-script-v228.mjs, test/email-style-v228.mjs) **Sales helpers for Ty** (Ty, 10 Dec): receptionist script and owner-busy handling on every call sheet item, a short permission-first cold email as a third test style, and Instagram/Facebook DM drafts for salons and clinics (approval-gated).
42. **DONE v240** (first version: on any client Command the owner connects their other locations with connect codes; Money › All locations ranks sites with value, return, bookings, hours, waiting approvals, health and channel ticks, totals, and plain needs-attention notes; reads only status totals; owner-only; RUNBOOK section; test/locations-v240.mjs. Later: shared playbooks across sites, board-ready monthly roll-up report) **Portfolio view for multi-business owners / PE groups** (Ty, 10 Dec, longer term): one Command over many locations or businesses with roll-up value, leaks and health per site.
43. **DONE v238** (secGetStrict tells "no row" from "couldn't read"; start/verify/sign-out-all refuse with "try again in a minute" when unreadable and never write blank defaults; sessions keep the last good state; test/signin-failclosed-v238.mjs) Found v230: sign-in's lockout fails open when the database read fails. secLoad treats an unreadable `security_state` as fails 0, not locked, min_iat 0, so while the database is down or slow, 5-wrong-codes lockout and used-challenge rejection don't apply (2FA itself still needs a fresh Telegram/SMS code). Refuse code checks with "try again in a minute" when security_state can't be read (only when two-step is on); test with a failing read. `src/045-team-members.mjs` secLoad/secRoute verify.
35. **DONE v238** (test/kit-logo-v238.mjs: real kit uploads the dragged-in file with escaped spaces as kind logo with exact bytes, the client Command stores it and serves it at /app/logo.webp; missing or wrong-type files warn and upload nothing) Test gap (QA 10 Dec 17:15): the kit's logo question (v219) has no test that the logo file actually lands on the new client's Command (brand profile, emails, receptionist). A client would see Studio's or no logo with nothing failing.
44. **DONE v233** for Command's live voice (see 13d; website receptionist calls are 13e). Test gap (QA 10 Dec 23:15): long voice calls are under-counted against a client's AI limit. v231 (`src/062-meter.mjs` meterVoiceCost) books every OpenAI realtime call at a flat REALTIME_CALL_COST_USD (default US$0.30, about 3 minutes) when it starts, whatever its length, and the hard-stop is only checked when a call starts. A client whose website or Command voice calls run 20 to 30 minutes is billed by OpenAI several times what the meter shows and can pass the hard monthly limit unnoticed. test/academy-voice-meter-v231.mjs only checks the start-of-call estimate. Add a test (and a fix) that meters a long call by its actual length or a per-minute rate, or reconciles with OPENAI_ADMIN_KEY before the limit.
45. **DONE v238** (fairUseSpend pages 1,000 rows at a time up to 300k; a failed read keeps the last status for the month and the hard stop, never A$0; test/fairuse-paging-v238.mjs) Found (QA 11 Dec 05:15): the hard monthly AI limit under-counts a busy client and fails open on a database blip. `fairUseCheck` (`src/034-team-tools.mjs:918-920`) sums the month's spend from `team_usage` with `limit=5000` in one plain GET (no paging, no order), and the meter writes one row per AI call (`src/062-meter.mjs:81`), so once a client passes 5,000 AI calls in a month (inbox drafts, receptionist chat turns, agent tool loops, voice ticks) the rest of the month's spend is never counted and the hard stop may never trip. Supabase's API usually returns at most 1,000 rows per request by default, which would make the real cap 1,000 calls. Also `.catch(() => [])` on that read means a failed or timed-out read counts as A$0 spent, saves `fair_use_status` with `hard:false`, and `meterHardStop` then lets every AI call through until the next good hourly check. Fix: sum in the database (a view/RPC or PostgREST aggregate) or page it, and keep the last status when the read fails. Test gap: no test with more than 5,000 (or 1,000) usage rows, and none for a failed spend read.
46. **DONE v238** (Brisbane time, like billing: aiMonth/aiMonthStart, used by the limit, meter hard stop, top-ups and the client view; Anthropic billing reads stay UTC; test/ai-month-v238.mjs) Test gap (QA 11 Dec 05:15): the hard AI limit's rollover on the 1st has no test, and the AI month is UTC (`aiMonth`, `src/034-team-tools.mjs:866`; `meterHardStop`, `src/062-meter.mjs:251`), while billing months use Brisbane time (`monthKey`, `src/020-team-clients.mjs:317`). A Sydney client who hit the limit stays stopped until 11am AEDT on the 1st, and the spend window starts then too. Decide on local or UTC, then add a test that crosses midnight on the 1st.

### NICE
1. **DONE v241** (health checks GoHighLevel live with the setup-step scopes and counts this Command's own calendars; a broken key reads as not working; test/academy-calendars-v184.mjs) Health endpoint: live GHL check, drop hardcoded calendar values. `src/041-team-api.mjs:803`.
2. **DONE v241** (the quick per-IP limits are now counted per Command web address, so one client's busy traffic never blocks another's visitors; the limits that protect money were already per client in each Command's own database and hold across data centres: receptionist chats a day, sessions, sign-in lockouts, the monthly AI limit; test/security-v71.mjs) Rate limits per client and not per data centre. `src/045-team-members.mjs:1101-1110`.
3. **DONE v241** (scripts/client-build.mjs: every client gets a client build without prospect showcases, other clients' website demos, Studio's calendars and ideal-client notes, 247 KB lighter, same version stamp; build.py writes worker-client.mjs, Update all clients always sends it, the kit converts Studio's copy or stops; Studio's website assistant and public trial are Studio-only; test/client-build-v241.mjs) Strip Studio showcase, brief and calendar data out of client builds. `src/065-command-showcases.mjs`, `src/006-config.mjs`.
4. **DONE** Fix kit doc mismatches (22 vs 27 tables, 11 vs 13 steps, Desktop paths). `kit/HOW TO SET UP A CLIENT.txt`.
5. **DONE** "Update all clients": pick the canary explicitly, not any name with "test".
7. Found v232: Workers AI text answers (FREE_AI_MODEL in the team API) and memory embeddings (`@cf/baai/bge-base-en-v1.5`, `src/036-team-runner.mjs`) run through env.AI.run and aren't metered or stopped at the hard limit. Cost is tiny (Cloudflare's free tier covers most of it), so NICE; wrap them with meterRunVoice's pattern if a client's Cloudflare bill ever shows it. `src/034-team-tools.mjs:3069`.
8. Found v234: live voice calls are remembered in one team_settings row per scope (Command's own, or each website receptionist) by read-then-write, so two calls starting or ticking in the same instant on the same receptionist can drop one record; that call then falls back to the US$0.30 start estimate (under-count, never double). Rare at a 20-calls-a-day cap; fix with one row per call (key voice_live_<scope>_<call id>) if it ever shows. `src/062-meter.mjs` voiceLiveStart/voiceLiveTick.
6. **DONE v241** (every test finds worker.mjs and repo files relative to itself) Test harness (QA 9 Dec): 151 tests hard-code `/home/claude/w/worker.mjs`, so the suite only runs from that exact folder (150 false failures elsewhere). Default to the repo's own worker.mjs.

### Done
- 11 Dec, v236: Get set up guides the phone receptionist and checks it live (SHOULD 36b, supersedes 12). The phone step lists the GoHighLevel Voice AI steps (with the Phone script builder and this Command's own post-call webhook address) and ticks itself once the receptionist's first real call reaches the Command; trial calls, a missing Voice AI scope or GoHighLevel down never show Done; the manual tick stays as a fallback. Test: test/academy-phone-setup-v236.mjs.
- 10 Dec, v234: website receptionist voice calls count toward a client's AI allowance by their real length (SHOULD 13e). When a visitor starts a voice call, the US$0.30 estimate is booked and the call is remembered under that receptionist's own key; the chat panel checks in once a minute and at hang-up, and the server books the real minutes since the start (its own clock, never the visitor's) at US$0.10 a minute, up to the 5-minute call limit plus 30 seconds. The conversation's cost now uses that measured length too (an older panel without the call ID still falls back to the visitor's count, capped). If the client passes the hard monthly limit mid-call, or a call runs past the cap, it's hung up at OpenAI and the visitor is asked to type instead (no talk of allowances). Studio's receptionist clients are metered but never hard-stopped. One receptionist can't tick or end another's call, Command's own calls and website calls can't touch each other, and each Command's calls stay in its own database. Test: test/academy-widget-voice-length-v234.mjs.
- 10 Dec, v233: long voice calls with Command count properly toward a client's AI allowance (SHOULD 13d, QA 44). The start of a live voice call books the US$0.30 estimate as before and remembers the call in that Command's own database; while the call is on, the app checks in once a minute (and at hang-up) and the server books the real minutes since the start at US$0.10 a minute (REALTIME_COST_USD_PER_MIN, overridable) less what's already booked, using its own clock so a browser can't change it. If the client passes the hard monthly limit mid-call, or a call runs past 16 minutes (VOICE_CALL_MAX_MIN; the app already ends at 15), the call is hung up at OpenAI and the owner sees the plain allowance message. Studio is metered the same way and never hard-stopped; one Command can't tick or end another's call. Test: test/academy-voice-length-v233.mjs.
- 10 Dec, v232: ElevenLabs and Cloudflare voice notes count toward a client's AI allowance (SHOULD 13c). A client who picked their own ElevenLabs voice or a Cloudflare voice has each voice note written to its own usage by length (estimates: US$0.30 per 1,000 characters for ElevenLabs, US$0.03 for Cloudflare; both overridable), so the month's AI spend, fair-use cap and hard limit include them. Past the hard limit the voice note is refused with the plain allowance message and nothing goes out (no ElevenLabs, no Workers AI, and no fall-through to OpenAI voice). Studio's own Command is metered the same way and never hard-stopped; one Command's voice use never lands in another's database. Test: test/academy-voice-meter-v232.mjs.
- 10 Dec, v231: OpenAI voice counts toward a client's AI allowance (SHOULD 13b). Live voice calls (Command's voice and the website receptionist's voice) and voice notes are now written to that Command's own usage with the model used, so the month's AI spend, fair-use cap and hard limit include them; past the hard limit no voice call or voice note reaches OpenAI and the owner sees "This Command's AI allowance for the month has been reached" (never "check OpenAI billing"), and a website visitor is asked to type instead. Costs are estimates (US$0.30 a live call, US$0.015 per 1,000 characters spoken; both overridable), reconciled with OpenAI's bill on the Costs screen when OPENAI_ADMIN_KEY is set. Studio's own Command is metered the same way and never hard-stopped. Test: test/academy-voice-meter-v231.mjs.
- 10 Dec, v230: no direct database call can hang (SHOULD 5d). Sign-in's security settings and sealed security log, saved demo pages and the Studio website lead copy stop after the database time limit (SUPABASE_TIMEOUT_MS, default 15s) and carry on as "nothing saved", so a hung Supabase can't freeze the sign-in screen; "forget this memory" now goes through the database library (time limit, retried when the database says busy, never repeated on a 5xx, and an error is shown instead of a false "ok"). One client's hanging database never slows another client's sign-in. Test: test/academy-db-direct-v230.mjs (also sweeps the built worker for any Supabase fetch without a time limit).
- 10 Dec, v226: a slow or overloaded AI never hangs a Command (SHOULD 5c). Every Claude call has a time limit (AI_TIMEOUT_MS, default 120s; Command chat 150s, scheduled agent jobs 300s, its own shorter limits still count) and gets one retry 2 seconds later when Anthropic says it's overloaded (529); a timeout is never retried, so the wait never doubles. The owner sees "The AI is slow right now and didn't answer in time. Nothing was lost; please try again in a minute."; the inbox keeps the customer's message for the next sweep and drafts it then, the website receptionist still answers the visitor, nothing is sent. The runner and the AI Gateway don't stack their own retries on top. Test: test/academy-ai-slow-v226.mjs.
- 10 Dec, v222: sign-in never hangs on a stuck GoHighLevel or Telegram (SHOULD 5e). The login-code SMS (two GoHighLevel calls) and Telegram sends now stop after 10 seconds (GHL_TIMEOUT_MS / TELEGRAM_TIMEOUT_MS can lower it); a hung SMS falls back to "code on Telegram" in time, both hung gives the clear "couldn't send your login code" answer, and nothing is retried so no code goes twice. All other direct GoHighLevel calls already had a limit. Test: test/academy-login-timeout-v222.mjs.
- 10 Dec, v208: the database library no longer hangs or gives up on a blip (SHOULD 5a). Every Supabase call has a time limit (15s), reads are retried once on a 5xx, network error or timeout and up to twice when the database says it's busy (429); writes are retried only on 429, so a customer record or approval is never saved twice; a database that's down stops retrying for a minute so the hourly run doesn't wait three times as long, and that pause is per database, so one client's outage never affects another. Test: test/academy-db-retry-v208.mjs.
- 10 Dec, v206: new clients are watched from day one (SHOULD 2f). Step 5 of the kit now adds the client's web address (e.g. https://test-academy.studioflowandsystems.app) to the CLIENT_ORIGINS repository variable the hourly Health watch reads, using the Mac's own GitHub CLI sign-in (no token asked for or saved; only the address goes to GitHub). It keeps every existing address, adds the new one once, skips it if already listed (any case, trailing slash) and checks the change took. If gh isn't installed or signed in, or the current list can't be read for sure, it never touches the variable (so the list can't be wiped), the kit still finishes, and it prints the exact step and records "Outside watch: NOT YET" in the private details. A test run never calls the real gh. Kit docs and SOP updated. Kit-only, no worker change. Test: test/academy-kit-watch-v206.mjs (runs the real kit with a fake gh; the watch script reads the result back).
- 9 Dec, v204: outside health watch for Studio's own Command (SHOULD 2d). A new GitHub workflow "Health watch" runs every hour at :23, outside Cloudflare, and reads https://studioflowandsystems.app/api/v1/instance/health (status fields only). It tells Ty on Telegram if the site doesn't answer or errors (with the roll-back pointer), the database is down, or the hourly run is over 2 hours old or has never run (with where to look). One blip that answers on a retry isn't an alert; each problem is sent once, reminded every 6 hours, and "back to normal" is sent when it clears; an alert Telegram didn't take is tried again next hour. Read-only (no Cloudflare secrets, never deploys), uses the same DEPLOY_ALERT_* secrets as v203, never prints the token, can't fail. No worker change. Test: test/health-watch-v204.mjs (reads the real built worker's health answer).
- 9 Dec, v203: Ty hears on Telegram when Deploy Command goes wrong (SHOULD 2c). scripts/deploy.mjs now records how every run ended in backup/deploy-result.json (live, already live, rolled back, restore failed, or stopped before changing anything: missing secrets, bad build, no backup, upload refused; no secrets in it). A new last step in the Deploy workflow runs only when the job failed or was cancelled and sends one plain message: tests failed so nothing was deployed; stopped with live unchanged (and which secrets to add if that was the cause); rolled back to the previous version; or URGENT restore failed with the exact by-hand restore steps. It names the commit and links the run, never prints the bot token, sends nothing on a good deploy or without its two secrets, and can't fail the run itself. Also fixed: a network error while downloading the backup now stops cleanly instead of crashing. Workflow and scripts only, no worker change. Test: test/deploy-alert-v203.mjs (runs the real deploy.mjs against a fake Cloudflare and site).
- 9 Dec, v202: the kit asks "Owner's email for urgent alerts when Telegram is down (optional)" (Test Academy asks it too) and sets it as the ALERT_EMAIL secret on that client's own worker only. Skipped means none is set (Studio's own ALERT_EMAIL is never copied), a mistyped address stops the kit before anything is created, and the private details file records which address was set. End to end, the client worker built from the kit's own settings emails a database-down alert to that address through the client's own GoHighLevel. Kit docs and SOP updated. Kit-only, no worker change. Test: test/academy-kit-alert-email-v202.mjs (kit-v130 and kit-academy-v194 answers updated).
- 9 Dec, v201: alerts that don't depend on Telegram (SHOULD 2a). If an alert can't reach Telegram (not linked yet, bot token missing, Telegram down or refusing), it's emailed to ALERT_EMAIL (new optional secret) through that Command's own GoHighLevel, in the same wording (calm on a client copy, technical on Studio's), at most once an hour per alert. Covers database down/back, hourly jobs failing, a client Command down or needing a fix, AI limit reached and AI out of credit. Quiet hours and ordinary pings never fall back to email; a Command without ALERT_EMAIL sends nothing, and one Command never uses another's address or GoHighLevel. Test: test/academy-alert-email-v201.mjs.
- 9 Dec, v200: Test Academy phone receptionist journey (finishes BLOCKER 14). On a client copy, a call the phone receptionist answered lands in Inbox › Phone calls and the owner's own Telegram; if the caller wasn't booked in, a short text back written from the client's own brief and offers waits in the owner's approvals (Telegram and the web Inbox), and urgent calls (or ones that need a person, or when the AI is paused) become a "Call back" card with no words. Nothing is sent until the owner approves; opted-out callers and GHL test calls get nothing; no duplicates. Also fixed: "Reply in my words" on a client copy told the AI "Ty (the owner)"; it now names the client's owner. Studio's own Command is unchanged. Test: test/academy-phone-v200.mjs.
- 9 Dec, v199: Test Academy "AI out of credit" journey. When Anthropic refuses for credit or spend limit, a client owner is told once, calmly (Studio is fixing it, nothing is lost; never sent to console.anthropic.com), and Studio's hourly client check tells Ty to top up the Anthropic account. Found and fixed: a customer message that arrived while the AI was out of credit (or past the monthly allowance) was marked handled and never drafted; the inbox now keeps it and drafts it once the AI is back. Studio's own wording is unchanged. Test: test/academy-ai-credit-v199.mjs.
- 9 Dec, v198: "You've reached your AI limit, buy more". Clients see an AI allowance card (Settings) and the limit message has an "Add US$50 more AI" link (Ty's Stripe Payment Link with their Command's reference). Studio checks each payment with Stripe itself, credits it once, and the client's AI restarts straight away; an hourly check catches missed redirects. Ty sets the link once in Clients › Client Commands › Extra AI for clients. Test: test/topup-v198.mjs.
- 9 Dec, v197: database down is no longer silent. The hourly run pings the database itself; if it can't answer, the owner gets one urgent alert (calm wording on a client copy, Supabase details on Studio's), a reminder every 6 hours while it stays down, and a "back" message. Alerts go to the chat remembered from the last healthy hour (kept per Command, never shared between copies) or ALERT_CHAT_ID. Found and fixed: every Telegram message first wrote an audit receipt to the database, so with the database down no Telegram message could be sent at all; the receipt is now best-effort. Test: test/academy-db-down-v197.mjs.
- 9 Dec, v196: Offers and prices for clients (Settings › Brand & features › Offers and prices, one per line). Inbox replies, the phone receptionist, the website receptionist and the AI team quote these and win over scraped facts; owner-only (staff and managers can't see prices). Test: test/academy-offers-v196.mjs.
- 9 Dec, v195: Studio checks every client Command hourly (was 6-hourly, and no longer only when outreach is on), flags a client whose hourly run has never run, and tells Ty when a client hits the monthly AI limit. Test: test/fleet-watch-v195.mjs.
- 9 Dec: v181 to v196 deployed and live (each deploy passed the new database health check).
- 9 Dec: kit/"New Test Academy.command" makes Studio's test client in one step (only the keys are asked for). Test: test/kit-academy-v194.mjs.
- 9 Dec, v194: client hard AI ceiling set to US$100 a month for now (Ty's call), converted at the meter's rate (A$155); a lower fair-use cap still applies at 125%. Test: test/academy-ai-limit-v187.mjs (updated).
- 9 Dec (docs): client one-page guide updated (website receptionist, AI allowance, honest data access wording, leaving), and docs/RUNBOOK.md for Ty (24-hour fix promise, common problems, updating clients, support access, a client leaving). The health/status view is the Studio console's Client Commands page plus each copy's /api/v1/instance/health.
- 9 Dec, v193: a client's AI team is never offered Studio's prospecting and demo tools (and they're refused if called); client emails are always in the client's brand, even straight after a restart (never Ty's signature). Test: test/academy-tools-v193.mjs.
- 9 Dec, v192: Test Academy approvals journey: approve with edits sends the owner's words, skip sends nothing and the team learns the owner's reason (named as the client's owner, not Ty), a card can't send twice, and Telegram down doesn't stop the Inbox. Found and fixed: an SMS or email card with no words was being sent empty; now it's refused with a plain message. Test: test/academy-approvals-v192.mjs.
- 9 Dec, v191: safe client updates. scripts/update-clients.mjs (run by kit/Update all clients.command): test client first (CANARY or command-test-academy, never a real client by itself), backup before touching anyone, real health check (new version live and database answers via new /api/v1/instance/health), automatic restore and stop on failure, and --rollback any time later from kept backups. Studio deploys now use the same real health check (a 401 or database outage no longer passes). Tests: test/update-clients-v191.mjs, test/academy-health-v191.mjs.
- 9 Dec, v190: every client Command has its own website receptionist (Settings › Brand & features › Website receptionist gives one line of code). It reuses the full widget, answers from the client's brief, offers and website facts, uses their booking link, and its orb is tinted to their brand colour, even with Studio's "Sell AI receptionists" off. Test: test/academy-website-v190.mjs.
- 9 Dec, v189: a client's inbox replies and phone receptionist work from the owner's own brief, services and FAQs; replies are written as the client's team assistant, addressed to the client's business and handed to the client's owner. Test: test/academy-replies-v189.mjs.
- 9 Dec, v188: the GoHighLevel key check now uses the scopes the setup step asks for (reads contacts and conversations for that Location ID) instead of locations.readonly, so correctly made keys aren't refused. Test: test/setup-v132.mjs (updated: a key without the locations scope connects).
- 9 Dec, v187: hard monthly AI limit on client copies: at 125% of the fair-use cap (A$250 when none is set) every AI call stops (chat, inbox, website/phone answers, builds, images), the owner is told once, it resets on the 1st. Test: test/academy-ai-limit-v187.mjs.
- 9 Dec, v186: confirmed and fixed: customer emails were never drafted (GHL calls them TYPE_EMAIL). A client's inbox now drafts email replies for approval and sends them back threaded with a subject; Studio keeps email with the reply watch, and email opt-outs still work. Test: test/academy-email-v186.mjs.
- 9 Dec, v185: a client's morning brief greets the owner and covers their bookings today (own calendar), messages handled, replies waiting, tasks and target, with no Studio outreach; the AI briefing and sales shift prompts no longer talk about Ty's demo calls. Test: test/academy-brief-v185.mjs.
- 9 Dec, v184: a client's Command reads its own booking calendars (discovered from their GHL location, cached a day, or GHL_CALENDAR_ID if set) and never Studio's. Test: test/academy-calendars-v184.mjs.
- 9 Dec, v183: Studio-only features (outreach, demos, studio builds, Mac/browser control, sub-account care, public leak test, onboarding form, link and bridge endpoints) answer "not found" on client copies, checked before anything else; also fixes a v182 slip where a client copy with no profile yet could error. Test: test/academy-studio-routes-v183.mjs.
- 9 Dec, v182: client copies never auto-send (autopilot and decision lists off unless the client opts in; never overnight); a client copy can't turn itself into Studio's; a client copy stays a client copy when its profile can't be read. Test: test/academy-safety-v182.mjs.
- 9 Dec, v181: a background job that reports an error (expired GHL key, failed sync) now counts as failed, builds a streak and alerts; phone sync isn't flagged before Voice AI is set up; `Client setups/` ignored by git. Test: test/academy-ghl-expired-v181.mjs.

## QA log
_(Newest first. Written by the "Command QA run" scheduled task every 6 hours.)_

### QA 11 Dec 2026 05:15 AEDT: 197/200, 0 broken
- **Full suite** (`bash scripts/test-all.sh`, at v234): 197/200 passed. Build OK. Nothing newly broken (new since last run and passing: academy-voice-meter-v232, academy-voice-length-v233, academy-widget-voice-length-v234).
- **Test Academy** (`bash scripts/academy.sh`): 34/34 journeys passed (new: voice-meter-v232, voice-length-v233, widget-voice-length-v234).
- **Skipped: needs desktop Chrome / browser helper** (not broken; same failure as last run):
  - test/chrome-v91.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent3.mjs` / `FAIL: Command Link 3 checks in`
  - test/autopilot-v92.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent4.mjs` / `FAIL: Command Link 4+ checks in and the DM Desk sees it`
  - test/browser-v55.mjs: `FAIL: The Mac helper checks in as a full browser agent`
- **Harness note:** from the QA workspace clone 165 tests fail with `ERR_MODULE_NOT_FOUND ... /home/claude/w/worker.mjs` (NICE 6 still open); QA tested a fresh clone of main at /home/claude/w. The workspace checkout was on a detached HEAD; QA reset it to origin/main.
- **Exploratory (untested checklist journey: the hard AI limit's monthly total and rollover on the 1st):** found that `fairUseCheck` sums the month's spend from at most 5,000 `team_usage` rows (one row per AI call, no paging), so a busy client is under-counted and may never hit the hard limit, and a failed spend read counts as A$0 and lifts the stop (SHOULD 45). The AI month is UTC while billing uses Brisbane time, so a Sydney client's limit lifts at 11am AEDT on the 1st; rollover is untested (SHOULD 46). SHOULD 44 (flat US$0.30 per voice call) now fixed by v233/v234 and tested. SHOULD 43 (sign-in lockout fails open) still open. Secrets pattern scan (sk-, JWT, Slack, AWS) outside test/: clean.
- **Checklist:** voice metering line moved to full PASS (v232 to v234 tests); hard AI limit line now partial (SHOULD 45); limits-hit and usage-per-client lines note the new gaps. Still UNTESTED: Instagram DMs connected, phone receptionist setup steps, usage/cost per client; logo applied (SHOULD 35).

### QA 10 Dec 2026 23:15 AEDT: 194/197, 0 broken
- **Full suite** (`bash scripts/test-all.sh`, at v231): 194/197 passed. Build OK. Nothing newly broken (new since last run and passing: academy-ai-slow-v226, academy-db-direct-v230, academy-voice-meter-v231, value-email-v229, client-wins-v229, gate-script-v228, email-style-v228; stream2-v224 now also covers the fail-closed warm-up limit from v227).
- **Test Academy** (`bash scripts/academy.sh`): 31/31 journeys passed (new: ai-slow-v226, db-direct-v230, voice-meter-v231).
- **Skipped: needs desktop Chrome / browser helper** (not broken; same failure as last run):
  - test/chrome-v91.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent3.mjs` / `FAIL: Command Link 3 checks in`
  - test/autopilot-v92.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent4.mjs` / `FAIL: Command Link 4+ checks in and the DM Desk sees it`
  - test/browser-v55.mjs: `FAIL: The Mac helper checks in as a full browser agent`
- **Harness note:** from the QA workspace clone 164 tests fail with `ERR_MODULE_NOT_FOUND ... /home/claude/w/worker.mjs` (NICE 6 still open); QA tested a fresh clone of main at /home/claude/w.
- **Exploratory (newest code, v226 to v231, voice metering):** the hard-stop keeps its last known answer if the database read fails (doesn't fail open). Found: every OpenAI realtime voice call is booked at a flat US$0.30 when it starts, whatever its length, so long website/Command voice calls are under-counted against a client's hard AI limit (SHOULD 44, untested). SHOULD 43 (sign-in lockout fails open on a database error) still open. Secrets pattern scan (sk-, JWT, Slack, AWS) outside test/: clean.
- **Checklist:** new lines for voice metering (v231, partial), AI slow (v226), direct database time limits (v230, partial: SHOULD 43) and the monthly results email (v229); stream-2 warm-up line updated (fails closed since v227). Still UNTESTED: Instagram DMs connected, phone receptionist setup steps, usage/cost per client; logo applied (SHOULD 35).

### QA 10 Dec 2026 17:15 AEDT: 187/190, 0 broken
- **Full suite** (`bash scripts/test-all.sh`, at v225): 187/190 passed. Build OK. Nothing newly broken (23 tests new since last run, all passing, incl. stream2-v224, lost-revenue-v225, pitch-revenue-v221, sources-v220, kit-docs-v216, billing-desk-stripe-down-v216, export-paging-v217, fleet-blip-v214).
- **Test Academy** (`bash scripts/academy.sh`): 28/28 journeys passed (new: db-retry-v208, inbox-errors-v212, approvals-safe-v213, widget-offline-v213, ghl-retry-v215, isolation-v216, telegram-v217, missed-call-v219, login-timeout-v222).
- **Skipped: needs desktop Chrome / browser helper** (not broken; same failure as last run):
  - test/chrome-v91.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent3.mjs` / `FAIL: Command Link 3 checks in`
  - test/autopilot-v92.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent4.mjs` / `FAIL: Command Link 4+ checks in and the DM Desk sees it`
  - test/browser-v55.mjs: `FAIL: The Mac helper checks in as a full browser agent`
- **Harness note:** from the QA workspace clone 162 tests fail with `ERR_MODULE_NOT_FOUND ... /home/claude/w/worker.mjs` (NICE 6 still open); QA tested a fresh clone of main at /home/claude/w.
- **Exploratory (cron jobs without error handling, plus the new v224 second sender):** every hourly job runs through cronRun, which catches throws, times out each step, counts a returned `{error}` as a failure and alerts on a streak: no unguarded cron job found. Found in v224: the second sender's warm-up limit fails open. `s2Today` (`src/070-stream2.mjs`) reads today's count with `.catch(() => [])`, so a failed or timed-out database read counts as 0 sent and `enrolInCampaign` keeps enrolling past the 10/20/30-a-day warm-up on the brand-new outreach domain (stream 1's count has no catch, so it fails closed). test/stream2-v224.mjs only regex-checks the source and doesn't cover it (SHOULD 34). Also: `enrolled_at`/`campaign` are only written when the action has a prospect_id, so an enrol without one never counts toward the stream-2 limit. Studio-only (outreach is off on client copies). Secrets pattern scan (sk-, JWT, Slack, AWS) outside test/: clean.
- **Checklist:** 13 lines moved from UNTESTED/FAIL to PASS or N/A to match tests added v208 to v222 (Telegram bot, isolation, missed calls, inbox errors, GHL retry, kit docs, sources/pipelines, export, billing desk); new lines for login timeout, widget offline, DB retry, approvals-safe and a Studio outreach section. Still UNTESTED: Instagram DMs connected, phone receptionist setup steps, usage/cost per client; logo applied is untested (SHOULD 35).

### QA 10 Dec 2026 11:15 AEDT: 166/169, 0 broken
- **Full suite** (`bash scripts/test-all.sh`, at v207): 166/169 passed. Build OK. Nothing newly broken (new since last run and passing: health-watch-v204, health-watch-clients-v205, academy-kit-watch-v206, call-points-v207).
- **Test Academy** (`bash scripts/academy.sh`): 19/19 journeys passed (new: academy-kit-watch-v206).
- **Skipped: needs desktop Chrome / browser helper** (not broken; same failure as last run):
  - test/chrome-v91.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent3.mjs` / `FAIL: Command Link 3 checks in`
  - test/autopilot-v92.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent4.mjs` / `FAIL: Command Link 4+ checks in and the DM Desk sees it`
  - test/browser-v55.mjs: `FAIL: The Mac helper checks in as a full browser agent`
- **Harness note:** a clone anywhere but `/home/claude/w` fails 157 tests with `ERR_MODULE_NOT_FOUND ... /home/claude/w/worker.mjs` (NICE 6 still open). The QA workspace's own checkout had again diverged from origin/main (ahead 50, behind 50); QA left it untouched and tested a fresh clone of main at /home/claude/w.
- **Exploratory (client data and money crossing between Commands):** fleet routes on client copies (fleet-trial, fleet-topup, fleet-topup-config) all need the copy's own FLEET_TOKEN; client keys are sealed per worker. Found a client-reachable gap in extra-AI top-ups: with no Payment Link id saved, any paid Stripe checkout carrying a client's reference is credited at the full pack price, and the amount paid is never checked (SHOULD 33, untested). Minor: fleet-topup compares FLEET_TOKEN with `!==` while fleet-trial uses safeEqual. Secrets pattern scan (sk-, JWT, Slack, AWS) across the whole repo: clean. Kit doc mismatch from last run (update canary rule, 22 vs 27 tables) still there (SHOULD 31).
- **Checklist:** new PASS lines for the outside health watch (v204/v205) and kit adding clients to it (v206); top-up line marked partial (SHOULD 33).

### QA 10 Dec 2026 05:15 AEDT: 162/165, 0 broken
- **Full suite** (`bash scripts/test-all.sh`, at v203): 162/165 passed. Build OK. Nothing newly broken (new since last run and passing: deploy-alert-v203, topup-v198, academy-alert-email-v201, academy-kit-alert-email-v202).
- **Test Academy** (`bash scripts/academy.sh`): 18/18 journeys passed.
- **Skipped: needs desktop Chrome / browser helper** (not broken; same failure as last run):
  - test/chrome-v91.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent3.mjs` / `FAIL: Command Link 3 checks in`
  - test/autopilot-v92.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent4.mjs` / `FAIL: Command Link 4+ checks in and the DM Desk sees it`
  - test/browser-v55.mjs: `FAIL: The Mac helper checks in as a full browser agent`
- **Harness note:** still needs the `/home/claude/w` link (NICE 6 open; 157 tests hard-code it now). The QA workspace clone had history unrelated to origin/main (main was rewritten upstream); QA reset its local copy to origin/main before testing.
- **Exploratory (kit docs vs code):** "HOW TO SET UP A CLIENT.txt" still says "Update all clients" updates "any client with "test" in its web name" first; since v191 the script only uses CANARY or command-test-academy and stops with an error otherwise, so Ty following the doc before making Test Academy hits a confusing stop (SHOULD 31). Still says 22 tables (install.sql: 27; NICE 4). Client guide's AI allowance section doesn't mention the v198 "Add US$50 more AI" button. Secrets pattern scan (sk-, JWT, Slack, AWS): clean.
- **Checklist:** new PASS lines for v198 top-up, v201 alert email, v202 kit alert email, v203 deploy alerts; new FAIL (docs) line for kit doc mismatch.

### QA 9 Dec 2026 23:15 AEDT: 159/162, 0 broken
- **Full suite** (`bash scripts/test-all.sh`, at v200): 159/162 passed. Build OK. Nothing newly broken.
- **Test Academy** (`bash scripts/academy.sh`): 16/16 journeys passed (new since last run: academy-db-down-v197, academy-offers-v196, academy-ai-credit-v199, academy-phone-v200). kit-academy-v194 and update-clients-v191 pass in the full suite.
- **Skipped: needs desktop Chrome / browser helper** (not broken; same failure as last run, the spawned helper can't load `playwright-core` here):
  - test/chrome-v91.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent3.mjs` / `FAIL: Command Link 3 checks in`
  - test/autopilot-v92.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent4.mjs` / `FAIL: Command Link 4+ checks in and the DM Desk sees it`
  - test/browser-v55.mjs: `FAIL: The Mac helper checks in as a full browser agent`
- **Harness note:** still needs the `/home/claude/w` link to the clone (NICE 6 open). The clone was also shallow and couldn't fast-forward until unshallowed.
- **Exploratory (cron error handling):** cronRun itself is solid (every job wrapped, timeout, `{error}` counts as a failure, streak alert at 3, database ping). Gaps are inside jobs that swallow errors and report ok: inbox sweep marks a customer message seen after an error and never retries it (SHOULD 29); billing desk treats a Stripe failure as "nothing unpaid" (SHOULD 30). Also noted: a job that times out keeps running in the background while the next steps start.
- **Checklist:** Supabase down, offers, AI out of credit and phone receptionist journeys now PASS; cron-health across clients PASS partial (fleet-watch-v195 asserts "never run" only, not a run that stopped). SHOULD 24 covered by v197; new test gaps SHOULD 29 and 30.

### QA 9 Dec 2026 17:15 AEDT: 152/155, 0 broken
- **Full suite** (`bash scripts/test-all.sh`): 152/155 passed. Build OK.
- **Test Academy** (`bash scripts/academy.sh`): 12/12 journeys passed (incl. new academy-tools-v193).
- **Skipped: needs desktop Chrome / browser helper** (not broken; all three fail the same way, the spawned helper can't load `playwright-core` in this workspace):
  - test/chrome-v91.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent3.mjs` / `FAIL: Command Link 3 checks in`
  - test/autopilot-v92.mjs: `Cannot find package 'playwright-core' imported from /tmp/claude-0/agent/agent4.mjs` / `FAIL: Command Link 4+ checks in and the DM Desk sees it`
  - test/browser-v55.mjs: `FAIL: The Mac helper checks in as a full browser agent` (same cause; headless Chromium agent, skippable with SKIP_BROWSER=1)
- **Harness note:** 151 tests hard-code `/home/claude/w/worker.mjs`. In a clone anywhere else, 150 of them fail with `ERR_MODULE_NOT_FOUND`. QA ran via a `/home/claude/w` link to the clone (no test changes). See NICE 6.
- **Exploratory (secrets):** `git grep` for sk-, JWT, Slack, AWS, sk_live/rk_live, GitHub tokens, Google keys, private keys and committed .env files: clean (only obvious fakes in test/).
- **Checklist:** lead finder now PASS (test/finder-v156.mjs); kit onboarding and limits-hit PASS partial; new line for v193 tools/brand. Test gaps added as SHOULD 20 to 25.


## Where we are (9 Dec 2026)
- **v180: Command showcases.** `/demo/<slug>` can now serve the REAL Command app, branded for one prospect, with sample data answered in the browser (same mechanism as `/command-demo`). Nothing is sent.
  - First one: `/demo/zen-academy-command` for Tom Cronin (The Zen Academy): his teal, TOMCRONIN wordmark, Academy/Vedic/retreat/corporate sample data, over-50s focus.
  - Ty gets a Telegram ping when it's opened (not for his own views or link-preview bots). Client copies never serve showcases. Kept out of search engines.
  - To add one: `demo-src/showcases/<slug>/meta.json` + `fixtures.json` (see `scripts/showcase-zen-fixtures.py`), then `python3 scripts/gen-showcases.py`.
  - The demo runtime (`demo-src/command-demo.js`) now reads owner, banner and logo from the fixtures (Harbour stays the default).
  - Test: `test/showcase-v180.mjs`.

## Where we are (12 Nov 2026)
- **v60: email rules** (Studio AI tool `email_rules`).
  - Rules block a sender or keyword; there's an AI pitch and phishing filter, a log and a sweep (dry run first).
  - Deletes run through the GHL inbox webhook as `DELETE /conversations/{id}`, and the contact is tagged `blocked-sender`.
  - Safe tags are never touched.
  - Needs GHL scopes conversations.write and contacts.write.
- **v59: the Playball standard.**
  - WSD_STANDARD is prepended to the Director and critique prompts.
  - New sections: finder, quote and founder.
  - Up to 6 AI photos per demo.
  - "More of our work" (Katia and PLF screenshots via Browser Rendering, stored as wsdimg:work-*).
  - Delete-demo button (`DELETE /website-demos/:token`).
- **v58: designer 2.** In the repo, tests pass; Ty deploys it with Deploy Command.
  - **Photos always show.** Prospect photos are served through `/demo/img/p/<token>/<hash>`, fetched with their site as the referrer, and cached at the edge. Only photos in that demo are served. This fixes the blank gradient boxes caused by sites blocking hotlinking.
  - **AI images.** `wsdImagesFix` runs on every build. It drops photos that are blocked or tiny (under 14KB), then generates up to 4 on-brand photos with OpenAI `gpt-image-2.5-flare` (env `WSD_IMAGE_MODEL` overrides; falls back to `gpt-image-1`). Settings: 1536x1024, medium quality, webp. They're stored as team_settings `wsdimg:<id>` and served from `/demo/img/<id>.webp`. Usage is logged as `demo_images`. The demo banner says some photos are AI concept images. The designer can ask for specific shots with `gen_images`.
  - **Design DNA.** `spec.dna` sets corners, cards, image shape, section bands, headings, buttons and texture. It's picked so it never matches the last 4 demos.
  - **7 new moments.** Zoom-through hero, big-type list, panels, flip cards, circle reveal, expand and compare (before/after). These are added to the signature rotation.
  - **Spacing.** Section padding is roughly halved, and pinned sections are shorter.
  - **getSettings** now skips `wsd*:*` keys (demo pages and images), with a fallback to the full query.
- **v57: instant approvals and a single daily email number.** It's in the repo and the tests pass. Ty deploys it with Deploy Command.
  - **Telegram Approve/Reject:**
    - The button answers straight away.
    - The buttons are removed so they can't be tapped twice, and the card shows "Approving…".
    - The approval runs straight away instead of waiting in the queue. The atomic job claim means the queue can't run it twice.
  - **Campaign enrolment limit:** it's the higher of the outreach warm-up capacity and the campaign daily_cap. The cap is now editable as "Minimum emails per day" in Outreach settings (5 to 200, default 25).
  - **Held approvals:** emails Ty approved that the limit held back keep `result.approved` and send themselves between 7am and 7pm (every 15 minutes, up to 12 per tick). Approvals shows "Approved. Waiting for room…".
  - Code: `v57-team.js` and `patch-v57.py`. Test: `test/approvals-v57.mjs`.
- **v56 (email tracking) is in the repo.** The GHL workflow "SF | Command | Email Events -> Command" posts opened/clicked/bounced/unsubscribed/complained events to the inbox webhook with `event=email_*`. They're counted in team_settings `email_stats` (unique per person per day). Bounces are tagged `email-bounced` + `hold-do-not-send`, and unsubscribes and complaints get `outreach-opted-out`. The counts appear in the snapshot and the morning brief. Code: `v56-team.js`, `patch-v56.py`. Test: `test/email-events-v56.mjs`. GHL has no "delivered" event.
- **Tests now really run in CI.** `schema/strict.mjs` needs `/tmp/claude-0/cols.txt`, and CI never created it, so every test crashed and was counted as a pass. `scripts/schema-cols.py` now builds it from `schema/*.sql`, and `test-all.sh` counts any non-zero exit as a failure. All 34 tests pass. The browser test was skipped locally and runs in CI.
- **Worker v55 (browser tasks)** is ready in 1 Deploy Now. It includes v40 to v54, and v54 has moved to Previous Versions.
- **v55: Command works Chrome on Ty's Mac.**
  - Command Link agent v2 is a Node + playwright-core@1.49.1 LaunchAgent. It runs a separate "Command Chrome" window with its own profile under ~/Library/Application Support/StudioCommandLink.
  - Each step:
    - The helper sends a screenshot, the numbered elements and the page text to `/api/v1/link/step`.
    - Claude (smart model) picks one `browser_action`.
    - The worker runs safety checks, then hands the action back.
  - **Safety:**
    - Pages are treated as untrusted data.
    - Passwords, codes and card or ID fields are never typed. Those, logins and CAPTCHAs go to Ty as "needs you", with a Continue button.
    - Clicks that send, submit, pay, book or delete, a bare Enter, and any action the model flags become a `browser_step` team_action. That sends an Approve card to Telegram and the Inbox, showing what was filled in on the page.
    - Limits: one task at a time, 40 actions, a 60-minute approval wait and a 20-minute "needs you" wait.
  - **Tools:**
    - `browser_task` and `browser_task_status` (stop / continue) are owner-only.
    - Settings has a Browser tasks card.
    - The UI and the app runtime use the routes `/browser`, `/browser/stop` and `/browser/continue`.
  - Test: `test/browser-v55.mjs`. It runs end to end: the real agent drives headless Chromium on a test site.
- **GitHub (live since 12 Nov 2026):**
  - Private repo: github.com/studioaicommand/studio-ai-command.
  - The **Test** workflow runs every test on every push, including the real-browser test of browser tasks.
  - To deploy: Actions › **Deploy Command** › Run workflow › type DEPLOY. It builds and tests, backs up the live worker, uploads the code only (bindings and secrets stay), checks the live APP etag (weak `W/` etags are handled) and health, and rolls back automatically.
  - The first deploy was a false alarm on the weak etag. It rolled back safely and the check is now fixed. The second run was green.
  - The secrets CLOUDFLARE_API_TOKEN (Edit Workers template, expires about Nov 2027) and CLOUDFLARE_ACCOUNT_ID are in the repo.
  - Workflow from now on: Claude pushes each version, and Ty clicks Deploy Command. No more pasting into Cloudflare.
- **v54 (Jarvis + Command Link)** is included in v55.
- **v54:**
  - The Cedar voice is listed as "Jarvis (Cedar)". Picking Jarvis style switches the Command voice to it.
  - **Command Link:** Settings › Brand & features. Ty pastes a one-time Terminal line (expires after 15 minutes).
    - It installs a LaunchAgent (`app.studioflowandsystems.link`) that checks `/api/v1/link/next` every 4 seconds with its own token.
    - It opens http/https pages in Chrome. It can't do anything else.
  - Command opens pages there with `show_on_screen` + `open_in_chrome`, from voice, chat or Telegram.
  - Queued pages expire after 2 minutes. The Mac counts as offline 90 seconds after its last check-in. Unlinking stops the helper.
  - Command chat now has `web_search` (max 3 per message) and handles pause_turn.
  - Code: `w/v54-*`, `w/patch-v54.py`. Test: `test/mac-link-v54.mjs`.
  - Not yet built: full Chrome control (click, type, fill) on Ty's Mac.
- v53 (Jarvis voice) is included in v54.
  - v52 (branded emails) is now in 4 Previous Versions › "v52 branded emails (included in v53)", along with its source, previews and deploy note.
  - v52 is part of the build (`w/patch-v52.py` wraps `patch-v52-email-src.py` + `email-brand-v52.js`). Rebuilding v52 reproduces the delivered file byte for byte.
- **v53: voice and personality, spoken briefings, Away mode** (studied from Luke Builds AI's "Azaris"/Jarvis-style assistant).
  - **Settings › Brand & features › Voice & personality:**
    - Pick one of 4 personalities: Jarvis style (calm, witty, British), Warm & friendly, High-energy coach, Calm executive.
    - Pick the Command voice and the default AI receptionist voice from 10 OpenAI voices. Cedar is recommended for Jarvis.
    - Turn on the morning briefing as a Telegram voice note.
    - Send yourself a test voice note.
  - **Where the personality applies:** Studio AI voice (realtime), Command chat and Telegram chat.
  - **Receptionist voices:** client and demo receptionists use the chosen voice, with optional per-client voices (`client_voices`).
  - **Spoken morning briefing:** a fast model turns the briefing into a script of 90–160 words. It's voiced with gpt-4o-mini-tts and sent with Telegram sendVoice (OGG/Opus).
  - **Away mode** (set a return time and a note):
    - Non-urgent Telegram messages are held in `away_digest`, and the morning voice note is skipped. Urgent messages still come through.
    - Command knows Ty is away and keeps client-facing and money actions in the approval queue.
    - After the return time (7am–9pm Brisbane), or when Ty taps "I'm back now", Command sends a welcome-back voice note. It covers booked calls vs the goal, jobs finished, approvals waiting and held messages, with a text fallback.
    - Today shows an Away banner.
  - The film's Jarvis voice can't be copied. This is a "Jarvis-style" persona on OpenAI voices. Voices on the 0495 phone line are set in GHL Voice AI.
  - Code: `w/v52-team.js`, `w/v52-ui.*`, `w/patch-v53.py`. Test: `test/voice-v52.mjs`.
- **v52: branded outreach emails.**
  - Every direct send now uses the dark SF OUTREACH design. It sits in `brandedEmail()`, and the old design is kept as `brandedEmailClassic`.
  - The env var `EMAIL_STYLE=classic` switches back.
- **Money plan:** the Claude Doc "Studio Flow: Fastest Path to Revenue" (https://claude.ai/artifact/QpzikGSAgiBDNMCYtyVU9m).
- **v51: Outreach design team**, in Growth › Website demos › Web Design Director.
  - 7 specialists: Creative Director, Brand Researcher, Conversion Strategist, Copy Chief, Mobile & Type QA, Local Proof Editor, Results Analyst.
  - Every concept goes through a critique panel on the fast model. It scores 5 areas out of 10 and makes up to 8 word-only fixes.
  - The team learns through peer lessons (max 20) and a weekly results retro (Monday 8am Brisbane).
- **v50:**
  - Full Company tier: 8 heads + 36 specialists = 44 agents.
  - Demo watcher.
  - No-show rebooker.
  - AI budget that grows with revenue.
  - Inbox filters hide when they're empty.
- **v49:**
  - Performance contracts.
  - Team Leader.
  - Today › Performance.
  - Core / Full Company plan switch.
  - Sharper lead gen.
- **v48.1 / v48:**
  - Designer type and spacing.
  - Streamlined Command.
  - 20-calls mission.
  - Scout.
  - Variety engine.
- **Website v18 (smooth scrolling):** live since 11 Nov.
- **Phone AI:** live on 0495 105 377.

## GHL sub-account upgrade (11 Nov 2026)
- **"SF: Front Desk + Sales Engine (v2)" folder:** 4 workflows, all in Draft. Ty publishes them.
  - **Missed-Call Text-Back:** texts back missed calls on 0495 105 377.
  - **No-Show Recovery:** overlaps with the v50 Command no-show rebooker, so run only one of them.
  - **Free Call -> Audit Follow-Up:** follows up after the free call with the $350 audit.
  - **Pipeline Auto-Stage + Values.**
- **Links:**
  - Free call: https://api.leadconnectorhq.com/widget/bookings/studioflowandsystemsfreebizcall
  - Audit: https://api.leadconnectorhq.com/widget/bookings/studio-flow-2-hour-business-audit
- **Open audit findings:**
  - 2 Google reviews averaging 3★, no review link set up and no review requests sent.
  - Outreach and client email share mail.studioflowandsystems.com.
  - 32+ tags have no category.
  - The free-call invite title is just {{contact.name}}.
  - The calendar "Follow-up" notification is off.
  - The SF OUTREACH | 01 button still says "15-minute call".

## Ty to do
1. Deploy worker v55 (it includes v54, v53 and v52). Then set up Command Link (Unlink and set up again if you linked on v54), log in to your tools in the Command Chrome window, and try a browser task.
2. Set up and test v53:
   - Settings › Brand & features › Voice & personality: choose Jarvis style + Cedar, then tap "Send me a voice test on Telegram".
   - Send yourself a test email from Command.
3. Publish the 4 GHL workflows, and choose GHL or Command for no-shows.
4. **Cash this week:**
   - Matty's receptionist (already paid $150).
   - Katia's demo.
   - School demos.
   - Past clients.
   - Referrals.
5. **Outreach:**
   - Buy the outreach domain, then warm it up in GHL.
   - Turn on Outreach today.
   - 40 cold calls a day.
6. Paste the 12 Web Design Director lessons.
7. GHL: add the Voice AI scopes and the post-call webhook.
8. Optional: add ANTHROPIC_ADMIN_KEY, then set the AI budget to about US$100.
9. Delete the SEAL_KEY text file from the Desktop.

## Next
- **One-click Command deploy** (started), "Deploy Command.command":
  - Backs up the live script.
  - Uploads the content only, so bindings and secrets are kept.
  - Health-checks the APP version, and rolls back if it fails.
- **Optimisations:**
  - Move data out of team_settings blobs.
  - Job queue.
  - App as static assets.
  - Workers AI cost router.
  - Telegram error alerts.
- **GHL:**
  - Review link and review requests.
  - Tag categories.
  - Invite titles.
  - "30-minute" wording.
- Stripe usage wallet.
- Concept video previews.
- Cloudflare for SaaS.

## Price book (AUD)
- **Receptionists:**
  - Chat: $497 pilot, then $297/mo.
  - Front Desk: $697 pilot, then $497/mo.
  - Phone AI: from about $697/mo.
- **Websites** (founding / normal, paid 50/50):
  - Launch: $3.5k / $4.9k.
  - Growth: $6.9k / $9.5k.
  - Signature: from $12k / $18k.
- **Care:** $149 / $249.
- **SEO:** from $690 / $990.
- **Audit:** $350.
- **Command:**
  - Core Team: $997–$1,497/mo.
  - Full Company: $2,497–$3,997+/mo.
  - Setup: $4.9k / $9.5k / $18k.
  - White-label: $7.5k.
- No prices in cold emails or demos.

## Infrastructure
- **Worker:** `studio-intelligence-core-cb9c` on https://studioflowandsystems.app.
  - Paste the file, check the last line is `};`, deploy, then Cmd+Shift+R.
- **Build:** `w/build-worker.py` (patches v21 to v55; run `bash scripts/test-all.sh`).
- **Tests:** 34 files, all passing (exclude local-backend.mjs). Use `--import /tmp/claude-0/noon.mjs` at night.
- **team_settings:** watch, coach, growth_goal, scout, voice_style, away_digest, mac_link, mac_link_queue, browser_task, outreach_daily, members, instance, fleet, support, wsd_*.
- **Website:** Pages project `studioflowandsystemswebsite`; source in `site-v14`.
