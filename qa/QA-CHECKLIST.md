# QA checklist: client Command ("Test Academy")

One line per client journey or failure case. Status is PASS / FAIL / UNTESTED, with the date and the test that proves it.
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
- [UNTESTED] Morning brief arrives at the client's chosen time, from the client's own data only
- [UNTESTED] Approvals queue: approve, edit, skip (Telegram and Inbox)
- [UNTESTED] Drafted email / SMS / DM replies in the client's tone
- [UNTESTED] Nothing is sent to a client's customer without approval unless the client switched that on
- [UNTESTED] Website receptionist answers with every one of the client's offers
- [UNTESTED] Phone receptionist answers with every one of the client's offers
- [UNTESTED] Good-fit lead finder for the client's niche
- [UNTESTED] Ad-to-enrolment tracking
- [UNTESTED] Pipeline view per offer

## Safety and separation
- [UNTESTED] Client A can never read client B's or the studio's data (API, chat, receptionist, Telegram)
- [UNTESTED] Studio-only features (outreach, demos, Mac control, browser tasks) are off in client copies
- [UNTESTED] No secrets in the repo
- [UNTESTED] Fair-use limits per client stop runaway AI cost, with an alert
- [UNTESTED] Usage/cost tracked per client; billing hook
- [UNTESTED] Eject: client data exported for their own GHL agency account

## Failure cases
- [UNTESTED] GHL down: jobs retry or skip cleanly, Ty and the client are told, nothing double-sends
- [UNTESTED] Telegram down: approvals still work in the Inbox
- [UNTESTED] Gmail token expired: clear "reconnect Gmail" message, no crash loop
- [UNTESTED] Bad data (missing fields, odd characters): no crash
- [UNTESTED] Limits hit: AI work pauses with a clear message, resumes next period
- [UNTESTED] Cron health: Ty is alerted when any client's scheduled jobs stop running
- [UNTESTED] Bad deploy to a client copy rolls back automatically
