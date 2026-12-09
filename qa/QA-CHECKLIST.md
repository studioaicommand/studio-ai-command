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
- [UNTESTED] Approvals queue: approve, edit, skip (Telegram and Inbox)
- [PASS 9 Dec] Drafted replies use the client's facts and speak as the client's assistant; customer emails are drafted and sent back threaded · test/academy-replies-v189.mjs, test/academy-email-v186.mjs
- [PASS 9 Dec] Nothing is sent to a client's customer without approval unless the client switched autopilot on; never overnight · test/academy-safety-v182.mjs
- [UNTESTED] Website receptionist answers with every one of the client's offers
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
- [UNTESTED] Telegram down: approvals still work in the Inbox
- [UNTESTED] Gmail token expired: clear "reconnect Gmail" message, no crash loop
- [UNTESTED] Bad data (missing fields, odd characters): no crash
- [UNTESTED] Limits hit: AI work pauses with a clear message, resumes next period
- [UNTESTED] Cron health: Ty is alerted when any client's scheduled jobs stop running
- [UNTESTED] Bad deploy to a client copy rolls back automatically

## Calendars
- [PASS 9 Dec] Client reads its own booking calendars, never Studio's · test/academy-calendars-v184.mjs
