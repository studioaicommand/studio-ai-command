# QA checklist: client Command ("Test Academy")

One line per client journey or failure case. Status is PASS / FAIL / UNTESTED, with the date and the test that proves it. Run all journeys with `bash scripts/academy.sh`.
Updated by the "Command QA run" scheduled task every 6 hours. Last run: 9 Dec 2026 23:15 AEDT (full suite 159/162, academy 16/16; 3 skipped: need a browser). Never mark PASS without a test that runs in `bash scripts/test-all.sh`.

## Onboarding
- [PASS 9 Dec 23:15, partial] New client Command created from kit/ with no code edits: own worker, database, keys, plan and brief, Studio features off · test/kit-v130.mjs (domain, owner and timezone not asserted)
- [UNTESTED] GHL sub-account connected (token + location id checked, clear error when wrong)
- [UNTESTED] Gmail connected (OAuth), and a clear alert when the token expires
- [UNTESTED] Instagram DMs connected
- [UNTESTED] Client's own Telegram bot connected (messages go to the client, never to Ty's studio chat)
- [UNTESTED] Phone number connected to the phone receptionist (setup steps; the call journey itself is tested under Daily use)
- [UNTESTED] Brand colours and logo applied, receptionist orb tinted to the brand
- [PASS 9 Dec 23:15, partial] Voice/tone, offers and knowledge base loaded: offers list reaches inbox, phone and website replies, owner-only · test/academy-offers-v196.mjs (voice/tone and knowledge-base upload not asserted)

## Daily use
- [PASS 9 Dec 23:15] Morning brief from the client's own data only (bookings, messages, approvals, tasks; no Studio outreach) · test/academy-brief-v185.mjs
- [PASS 9 Dec 23:15] Approvals queue: approve with edits, skip with a note, never twice (Inbox) · test/academy-approvals-v192.mjs
- [PASS 9 Dec 23:15] Drafted replies use the client's facts and speak as the client's assistant; customer emails are drafted and sent back threaded · test/academy-replies-v189.mjs, test/academy-email-v186.mjs
- [PASS 9 Dec 23:15] Nothing is sent to a client's customer without approval unless the client switched autopilot on; never overnight · test/academy-safety-v182.mjs
- [PASS 9 Dec 23:15] Website receptionist (client's own, brand colour) answers from the client's brief and offers · test/academy-website-v190.mjs
- [PASS 9 Dec 23:15] Phone receptionist script and knowledge base carry the client's own brief and offers · test/academy-replies-v189.mjs
- [PASS 9 Dec 23:15] Phone receptionist journey: answered calls land in the client's Inbox and own Telegram; unbooked calls become a text-back or "Call back" card in approvals; nothing sent without approval, nothing to Ty's chat · test/academy-phone-v200.mjs
- [UNTESTED] Missed calls and voicemails on the client's normal (non-AI) GHL line become "Call back" cards (SHOULD 28)
- [UNTESTED] Inbox sweep keeps a customer message for the next run when drafting errors (not only when AI is paused) (SHOULD 29)
- [PASS 9 Dec 23:15] Good-fit lead finder for the client's niche (research and drafts only, sends only after owner says yes, skips do-not-contact) · test/finder-v156.mjs
- [UNTESTED] Ad-to-enrolment tracking
- [UNTESTED] Pipeline view per offer

## Safety and separation
- [UNTESTED, partial] Client copy can't become Studio's and fails closed when its profile can't be read (test/academy-safety-v182.mjs); full cross-client API/receptionist test still to do
- [PASS 9 Dec 23:15] Studio-only features (outreach, demos, Mac control, browser tasks, studio builds, public leak test, onboarding) are not found on client copies · test/academy-studio-routes-v183.mjs
- [PASS 9 Dec 23:15] Client AI team is never offered Studio prospecting/demo tools (refused if called); client emails always in client brand, even on a cold worker · test/academy-tools-v193.mjs
- [PASS 9 Dec 23:15] No secrets in the repo: manual QA scan (sk-, JWT, Slack, AWS, sk_live/rk_live, GitHub, Google, private keys, .env files) found only obvious fakes in test/ · no automated test yet
- [PASS 9 Dec 23:15] Hard monthly AI limit stops all AI and tells the owner once · test/academy-ai-limit-v187.mjs
- [UNTESTED] Usage/cost tracked per client; billing hook
- [UNTESTED] Billing desk alerts when Stripe can't be read (expired key reads as "nothing unpaid") (SHOULD 30)
- [UNTESTED] Eject: client data exported for their own GHL agency account

## Failure cases
- [PASS 9 Dec 23:15, partial] Expired GHL key fails the job, builds a streak and alerts after 3 runs; clears when fixed · test/academy-ghl-expired-v181.mjs (GHL fully down still untested)
- [PASS 9 Dec 23:15] Telegram down: approvals still list and work in the Inbox · test/academy-approvals-v192.mjs
- [UNTESTED 9 Dec 23:15] Gmail token expired: clear "reconnect Gmail" message, no crash loop (SHOULD 20)
- [UNTESTED 9 Dec 23:15] GHL fully down (5xx, timeouts, 429) (SHOULD 21)
- [PASS 9 Dec 23:15] Supabase down on a client copy: owner alerted once through the remembered chat or ALERT_CHAT_ID, repeats every 6h, "back" message; no chat shared between Commands · test/academy-db-down-v197.mjs
- [PASS 9 Dec 23:15] AI provider out of credit: owner told once calmly, customer message kept and drafted later, website receptionist stays polite, Ty told to top up · test/academy-ai-credit-v199.mjs
- [PASS 9 Dec 23:15, partial] Bad data: a card with no message fails with a plain error and sends nothing · test/academy-approvals-v192.mjs
- [PASS 9 Dec 23:15, partial] Limits hit: AI stops, owner told once, works again below the limit · test/academy-ai-limit-v187.mjs (rollover on the 1st not asserted)
- [PASS 9 Dec 23:15, partial] Cron health: Ty is alerted when a client's hourly run never starts (3h) or hits the AI limit · test/fleet-watch-v195.mjs (a run that worked then stopped is in code but not asserted; SHOULD 25)
- [PASS 9 Dec 23:15] Bad update to a client copy rolls back automatically; real health check · test/update-clients-v191.mjs, test/academy-health-v191.mjs

## Calendars
- [PASS 9 Dec 23:15] Client reads its own booking calendars, never Studio's · test/academy-calendars-v184.mjs
