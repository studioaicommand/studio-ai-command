# QA checklist: client Command ("Test Academy")

One line per client journey or failure case. Status is PASS / FAIL / UNTESTED, with the date and the test that proves it. Run all journeys with `bash scripts/academy.sh`.
Updated by the "Command QA run" scheduled task every 6 hours. Never mark PASS without a test that runs in `bash scripts/test-all.sh`.

## Onboarding
- [UNTESTED] New client Command created from kit/ with no code edits (name, domain, owner, timezone)
- [UNTESTED] GHL sub-account connected (token + location id checked, clear error when wrong)
- [UNTESTED] Gmail connected (OAuth), and a clear alert when the token expires
- [UNTESTED] Instagram DMs connected
- [UNTESTED] Client's own Telegram bot connected (messages go to the client, never to Ty's studio chat)
- [UNTESTED] Phone number connected to the phone receptionist
- [UNTESTED] Brand colours and logo applied, receptionist orb tinted to the brand
- [UNTESTED] Voice/tone, offers and knowledge base loaded

## Daily use
- [PASS 9 Dec] Morning brief from the client's own data only (bookings, messages, approvals, tasks; no Studio outreach) · test/academy-brief-v185.mjs
- [PASS 9 Dec] Approvals queue: approve with edits, skip with a note, never twice (Inbox) · test/academy-approvals-v192.mjs
- [PASS 9 Dec] Drafted replies use the client's facts and speak as the client's assistant; customer emails are drafted and sent back threaded · test/academy-replies-v189.mjs, test/academy-email-v186.mjs
- [PASS 9 Dec] Nothing is sent to a client's customer without approval unless the client switched autopilot on; never overnight · test/academy-safety-v182.mjs
- [PASS 9 Dec] Website receptionist (client's own, brand colour) answers from the client's brief and offers · test/academy-website-v190.mjs
- [PASS 9 Dec] Phone receptionist script and knowledge base carry the client's own brief and offers · test/academy-replies-v189.mjs
- [UNTESTED] Good-fit lead finder for the client's niche
- [UNTESTED] Ad-to-enrolment tracking
- [UNTESTED] Pipeline view per offer

## Safety and separation
- [UNTESTED, partial] Client copy can't become Studio's and fails closed when its profile can't be read (test/academy-safety-v182.mjs); full cross-client API/receptionist test still to do
- [PASS 9 Dec] Studio-only features (outreach, demos, Mac control, browser tasks, studio builds, public leak test, onboarding) are not found on client copies · test/academy-studio-routes-v183.mjs
- [UNTESTED] No secrets in the repo
- [PASS 9 Dec] Hard monthly AI limit stops all AI and tells the owner once · test/academy-ai-limit-v187.mjs
- [UNTESTED] Usage/cost tracked per client; billing hook
- [UNTESTED] Eject: client data exported for their own GHL agency account

## Failure cases
- [PASS 9 Dec, partial] Expired GHL key fails the job, builds a streak and alerts after 3 runs; clears when fixed · test/academy-ghl-expired-v181.mjs (GHL fully down still untested)
- [PASS 9 Dec] Telegram down: approvals still list and work in the Inbox · test/academy-approvals-v192.mjs
- [UNTESTED] Gmail token expired: clear "reconnect Gmail" message, no crash loop
- [PASS 9 Dec, partial] Bad data: a card with no message fails with a plain error and sends nothing · test/academy-approvals-v192.mjs
- [UNTESTED] Limits hit: AI work pauses with a clear message, resumes next period
- [UNTESTED] Cron health: Ty is alerted when any client's scheduled jobs stop running
- [PASS 9 Dec] Bad update to a client copy rolls back automatically; real health check · test/update-clients-v191.mjs, test/academy-health-v191.mjs

## Calendars
- [PASS 9 Dec] Client reads its own booking calendars, never Studio's · test/academy-calendars-v184.mjs
