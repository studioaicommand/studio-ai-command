# QA checklist: client Command ("Test Academy")

One line per client journey or failure case. Status is PASS / FAIL / UNTESTED, with the date and the test that proves it. Run all journeys with `bash scripts/academy.sh`.
Updated by the "Command QA run" scheduled task every 6 hours. Last run: 16 Dec 2026 11:15 AEDT (full suite 252/258 at 0a053dd, academy 63/65; 3 skipped: need a browser; 3 failing test-first tests on open items R7, R20/R21, Q2, SHOULD 68). Red team items R5, R6, R9–R18 are open with no failing test yet (FAIL lines below). Q1 fixed v286

## Onboarding
- [PASS 16 Dec 11:15, partial] New client Command created from kit/ with no code edits: own worker, database, keys, plan and brief, Studio features off · test/kit-v130.mjs (domain, owner and timezone not asserted)
- [PASS 16 Dec 11:15, partial] GHL sub-account connected (token + location id checked, clear error when wrong) · test/setup-v132.mjs (key check with contacts/conversations scopes; no academy journey on a client copy)
- [N/A 16 Dec 11:15] Gmail connected: Command holds no Gmail token; Gmail/Outlook run through GoHighLevel 2-way sync (SHOULD 20 NOT NEEDED). Setup steps still SHOULD 9
- [PASS 16 Dec 11:15] Instagram/Facebook DMs, email and the instant-replies webhook connected: Get set up ticks each only once a real inbound message reaches the client's own GoHighLevel (outbound-only, outage or wrong webhook never Done) · test/academy-channels-v235.mjs
- [PASS 16 Dec 11:15] Client's own Telegram bot connected (messages go to the client, never to Ty's studio chat) · test/academy-telegram-v217.mjs
- [PASS 16 Dec 11:15] Phone receptionist setup: guided GoHighLevel Voice AI steps with this Command's own post-call webhook; Done only after a real call (trial call, missing scope or GHL down never Done) · test/academy-phone-setup-v236.mjs
- [PASS 16 Dec 11:15, partial] Google Calendar and reviews step shows live booking-calendar evidence from the client's own location, keeps the owner's tick · test/academy-google-step-v242.mjs (Google sync and reviews can't be checked through the GHL API, so the tick is manual)
- [PASS 16 Dec 11:15] Owner's alert email asked by the kit and set only on that client's worker (skipped = none; Studio's never copied) · test/academy-kit-alert-email-v202.mjs
- [PASS 16 Dec 11:15] Brand colour on the website receptionist orb and the kit's logo landing on the client's Command (/app/logo.webp) · test/academy-website-v190.mjs, test/kit-logo-v238.mjs
- [PASS 16 Dec 11:15, partial] Voice/tone, offers and knowledge base loaded: offers list reaches inbox, phone and website replies, owner-only; writing voice learned from messages the team typed and followed by drafts · test/academy-offers-v196.mjs, test/voice-v156.mjs (knowledge from the client's website not asserted, see next line)
- [FAIL 16 Dec 11:15] Get set up › Website: Command reads the client's site and its services and FAQs reach the receptionist, inbox and phone prompts; an unreadable site shows an error and keeps the old knowledge (all PASS), but it also files a Studio demo record (agent_demos) on the client's Command (QA Q2) · test/academy-learn-website-v287.mjs

## Daily use
- [PASS 16 Dec 11:15] Morning brief from the client's own data only (bookings, messages, approvals, tasks; no Studio outreach) · test/academy-brief-v185.mjs
- [PASS 16 Dec 11:15] Approvals queue: approve with edits, skip with a note, never twice (Inbox) · test/academy-approvals-v192.mjs
- [PASS 16 Dec 11:15] Customer replies on a client copy are never held for a decision list or sent by "Approve all" · test/academy-approvals-safe-v213.mjs
- [PASS 16 Dec 11:15] Drafted replies use the client's facts and speak as the client's assistant; customer emails are drafted and sent back threaded · test/academy-replies-v189.mjs, test/academy-email-v186.mjs
- [PASS 16 Dec 11:15] Nothing is sent to a client's customer without approval unless the client switched autopilot on; never overnight · test/academy-safety-v182.mjs
- [PASS 16 Dec 11:15] Website receptionist (client's own, brand colour) answers from the client's brief and offers · test/academy-website-v190.mjs
- [PASS 16 Dec 11:15] Phone receptionist script and knowledge base carry the client's own brief and offers · test/academy-replies-v189.mjs
- [PASS 16 Dec 11:15] Phone receptionist journey: answered calls land in the client's Inbox and own Telegram; unbooked calls become a text-back or "Call back" card in approvals; nothing sent without approval, nothing to Ty's chat · test/academy-phone-v200.mjs
- [PASS 16 Dec 11:15] Missed calls and voicemails on the client's normal (non-AI) GHL line become a text-back draft or "Call back" card, once · test/academy-missed-call-v219.mjs
- [PASS 16 Dec 11:15] Inbox sweep keeps a customer message and retries when drafting errors; owner told after 3 failed tries · test/academy-inbox-errors-v212.mjs
- [PASS 16 Dec 11:15] Good-fit lead finder for the client's niche (research and drafts only, sends only after owner says yes, skips do-not-contact) · test/finder-v156.mjs
- [PASS 16 Dec 11:15] Ad-to-enrolment tracking: leads, won and cost per new client by channel (gclid/fbclid/utm, then GHL source) · test/sources-v220.mjs
- [PASS 16 Dec 11:15] Pipeline view per offer (GHL pipelines: leads per stage, open value, won/lost) · test/sources-v220.mjs

## Safety and separation
- [PASS 16 Dec 11:15] Client copy can't become Studio's, fails closed when its profile can't be read; two client copies never share keys, fleet token, memory, profile or database writes · test/academy-safety-v182.mjs, test/academy-isolation-v216.mjs
- [PASS 16 Dec 11:15] Studio-only features (outreach, demos, Mac control, browser tasks, studio builds, public leak test, onboarding) are not found on client copies · test/academy-studio-routes-v183.mjs
- [PASS 16 Dec 11:15] Studio's receptionist-client admin (/api/v1/team/clients, /api/v1/team/book) is Studio-only on every client copy, even with receptionist_product on · test/academy-studio-routes-v183.mjs (SHOULD 53 done v260)
- [PASS 16 Dec 11:15] White-label boundary: every team route is classified client or Studio, Studio routes refused on the client build, a doubled slash or trailing junk can't walk past the boundary or the staff role check · test/whitelabel-routes-v278.mjs, test/whitelabel-slashes-v280.mjs (red team R8 fixed v280)
- [PASS 16 Dec 11:15, partial] Studio's own sales modules don't ship in a client's build; Studio text left in shared code can only go down · test/whitelabel-code-v279.mjs (BLOCKER 58b open: Studio text still inside shared code)
- [PASS 16 Dec 11:15] Client screens (every screen, desktop and phone, real client build) show no Studio data, raw errors, undefined/NaN or sideways scroll; Studio's sales prices and payment links never shown or saved on a client copy · test/academy-client-screens-v275.mjs, test/academy-studio-prices-hidden-v274.mjs
- [PASS 16 Dec 11:15] Client AI team is never offered Studio prospecting/demo tools (refused if called); client emails always in client brand, even on a cold worker · test/academy-tools-v193.mjs
- [PASS 16 Dec 11:15] No secrets in the repo: manual QA scan: full scan 9 Dec 17:15 found only obvious fakes in test/; sk-/JWT/Slack/AWS pattern scan clean outside test/ (12 Dec 05:15, 12 Dec 11:20, 13 Dec 11:25, 13 Dec 23:15, 15 Dec 23:20, 16 Dec 11:15) · no automated test yet
- [PASS 16 Dec 11:15, partial] Hard monthly AI limit stops all AI and tells the owner once; every usage row counted; a failed read keeps the stop · test/academy-ai-limit-v187.mjs, test/fairuse-paging-v238.mjs (since v246 a location code is read-only and can't lift it: test/academy-locations-key-v246.mjs)
- [PASS 16 Dec 11:15] Usage/cost tracked per client: a busy month's total counts every team_usage row (6,500 in test) · test/fairuse-paging-v238.mjs
- [PASS 16 Dec 11:15] Voice calls and voice notes count toward the client's AI allowance by real length and stop at the hard limit (website voice, Command voice, Telegram/ElevenLabs/Cloudflare voice notes) · test/academy-voice-meter-v231.mjs, test/academy-voice-meter-v232.mjs, test/academy-voice-length-v233.mjs, test/academy-widget-voice-length-v234.mjs
- [PASS 16 Dec 11:15] Workers AI text answers (free model) and memory embeddings count toward the client's AI allowance and stop at the hard limit; the Memory index waits and keeps its place; Studio metered, never stopped · test/academy-workers-ai-meter-v252.mjs
- [PASS 16 Dec 11:15, partial] Billing desk: a Stripe error fails the hourly job, nothing marked paid, retried next hour · test/billing-desk-stripe-down-v216.mjs (heldApprovedTick, inboxFollowups and review asks fail closed on a failed database read since v244: test/academy-followup-db-v244.mjs)
- [PASS 16 Dec 11:15] Monthly billing (Stripe subscription) reaches the client's own Command: a "paid, unpause", trial "convert", "overdue", "pause" or new-plan push the client's Command doesn't confirm (503, timeout, network error, ok:false) stays queued in order on Studio's record and is sent again every hour until it lands; the hourly step reports an error (streak, alert to Ty) for an unconfirmed push or a Stripe error · src/068-billing.mjs · test/academy-billing-push-v250.mjs
- [PASS 16 Dec 11:15] Duplicate-send guards fail closed on a failed database read (inbox already answered/daily count, phone call-backs, outreach daily count, invoices, finder, rescans) · test/dupe-guards-v245.mjs
- [PASS 16 Dec 11:15] Monthly results report sent once: an unreadable "already sent?" setting or month fails the job and retries next hour; nothing re-sent, the owner's Value settings never wiped · test/academy-value-report-v251.mjs (SHOULD 51 done v251)
- [PASS 16 Dec 11:15, partial] Eject: export pages to 500,000 rows and includes offers · test/export-paging-v217.mjs (GHL sub-account transfer is a manual runbook step)

## Failure cases
- [PASS 16 Dec 11:15] Expired GHL key fails the job, builds a streak and alerts after 3 runs; clears when fixed · test/academy-ghl-expired-v181.mjs
- [PASS 16 Dec 11:15] Telegram down: approvals still list and work in the Inbox · test/academy-approvals-v192.mjs
- [PASS 16 Dec 11:15] Sign-in never hangs on a stuck GoHighLevel or Telegram (10s limit, SMS falls back to Telegram) · test/academy-login-timeout-v222.mjs
- [PASS 16 Dec 11:15] Website receptionist with the AI down asks for name and number and passes them on as a lead · test/academy-widget-offline-v213.mjs
- [PASS 16 Dec 11:15] AI slow or overloaded never hangs a Command (time limit on every Claude call, one retry on 529, plain message) · test/academy-ai-slow-v226.mjs
- [PASS 16 Dec 11:15] Direct database calls (sign-in security, security log, memory delete, website lead) have a time limit; sign-in lockout fails closed on a database blip · test/academy-db-direct-v230.mjs, test/signin-failclosed-v238.mjs
- [PASS 16 Dec 11:15] Supabase blip: 15s limit, reads retried on 5xx/timeout/429, writes never saved twice · test/academy-db-retry-v208.mjs
- [PASS 16 Dec 11:15] Telegram down: urgent alerts are emailed to ALERT_EMAIL through the client's own GHL, at most hourly, never another Command's address · test/academy-alert-email-v201.mjs
- [N/A 16 Dec 11:15] Gmail token expired: Command never holds a Gmail token (SHOULD 20 NOT NEEDED); an expired Google login shows in GoHighLevel
- [PASS 16 Dec 11:15] GHL fully down (5xx, timeouts, network errors, 429) on the inbox sweep and an approved send · test/academy-ghl-retry-v215.mjs, test/academy-ghl-outage-v240.mjs (8 hourly runs with GHL down: runs finish, streak, one calm heads-up to the owner only)
- [PASS 16 Dec 11:15] Supabase down on a client copy: owner alerted once through the remembered chat or ALERT_CHAT_ID, repeats every 6h, "back" message; no chat shared between Commands · test/academy-db-down-v197.mjs
- [PASS 16 Dec 11:15] AI provider out of credit: owner told once calmly, customer message kept and drafted later, website receptionist stays polite, Ty told to top up · test/academy-ai-credit-v199.mjs
- [PASS 16 Dec 11:15, partial] Bad data: a card with no message fails with a plain error and sends nothing · test/academy-approvals-v192.mjs
- [PASS 16 Dec 11:15] AI limit top-up: "Add US$50 more AI" payment is checked with Stripe, credited once, AI restarts · test/topup-v198.mjs (v212: needs the link id, AUD and full price)
- [PASS 16 Dec 11:15] Limits hit: AI stops, owner told once, works again below the limit; the AI month rolls over at midnight Brisbane on the 1st, same as billing · test/academy-ai-limit-v187.mjs, test/ai-month-v238.mjs
- [PASS 16 Dec 11:15] Cron health: Ty is alerted when a client's hourly run never starts (3h) or hits the AI limit · test/fleet-watch-v195.mjs, test/fleet-blip-v214.mjs (a run that worked then stopped now asserted)
- [UNTESTED 16 Dec 11:15] A failed read of the hourly run's health record doesn't wipe failure streaks or history, so a job failing every hour on a flaky database still alerts (secGet returns null on error in cronRun; SHOULD 69)
- [PASS 16 Dec 11:15] Bad update to a client copy rolls back automatically; real health check · test/update-clients-v191.mjs, test/academy-health-v191.mjs
- [PASS 16 Dec 11:15] Outside health watch (GitHub, hourly) tells Ty when Studio's Command or any client Command in CLIENT_ORIGINS is down, its database is down or its hourly run is stale; one combined message, own memory per client · test/health-watch-v204.mjs, test/health-watch-clients-v205.mjs
- [PASS 16 Dec 11:15] Kit adds each new client to the outside watch (CLIENT_ORIGINS) itself, only ever adding; without gh it changes nothing and prints the step · test/academy-kit-watch-v206.mjs
- [PASS 16 Dec 11:15] Studio deploy that fails, stops, rolls back or can't restore tells Ty on Telegram (no token printed) · test/deploy-alert-v203.mjs
- [PASS 16 Dec 11:15, partial] Kit docs match the code (table count, Get set up step count, update canary rule) · test/kit-docs-v216.mjs (not checked: the SOP still says to add a GHL payment link for a "Founding Command" trial and a $200 cap on $997; billing is Stripe "Set up monthly billing" since v209 and plans Core/Growth/Multi since v267; SHOULD 60)
- [PASS 16 Dec 11:15] Client's own time zone: the kit asks for it (default Australia/Sydney, editable in Settings), the morning brief goes at 7am their time with their local "today" and booking times, autopilot's 7am–9pm window is their local time; Studio stays Brisbane · test/academy-timezone-v253.mjs (Sydney and Perth). v254 booking ping, home greeting, "done today", the AI team's clock · test/academy-local-times-v254.mjs. v255 free times and Book/Move cards · test/academy-booking-times-v255.mjs. v256 website chat cap day, trial dates, support-access notice, dated business updates (now reach client AIs) · test/academy-local-days-v256.mjs. v257 Command chat speaks from the client's own place · test/academy-command-place-v257.mjs. v258 shifts and follow-ups · test/academy-local-shifts-v258.mjs; v263 scheduled jobs, research and AI day · test/academy-schedule-local-v263.mjs; v265 own place on screens · test/academy-local-place-v265.mjs; v269 background work names the client's owner, never Ty · test/academy-owner-name-v269.mjs; v261 review desk (above). SHOULD 52 and 54 done.
- [PASS 16 Dec 11:15] Review desk on a client copy runs from 9am in the client's own zone once per local day; a GoHighLevel failure fails the job, leaves the day open and retries next hour · test/academy-review-desk-v261.mjs (SHOULD 54 done v261)
- [FAIL 16 Dec 11:15] Client hourly run on the client build reports Studio-only jobs as broken: the v279 stubs return {ok:false} for Call sheet, Google rankings and Sub-account care, so every client gets streaks and a "background jobs need a fix" Telegram (red team R7; still in code at v280, src/044-team-hub.mjs:200,210,229; not deployed yet) · test/academy-client-hourly-v287.mjs (fails: Call sheet x4, Google rankings x4, Sub-account care x4)
- [FAIL 16 Dec 11:15, no test] Website receptionist daily cap (800 chats) and the hard AI limit hold under parallel chats (red team R6: 1,000 at once blew through both)
- [FAIL 16 Dec 11:15, no test] Client "Approve all" never bulk-approves booking cancels, contact deletes or cold emails (red team R5)
- [FAIL 16 Dec 11:15, no test] A Core client (no plan set) never gets Growth's phone receptionist or missed-call follow-up through the hourly job, call webhooks or the phone_calls tool (red team R9: phoneSync at src/044-team-hub.mjs:188 and :928, phoneFollowup and the phone_calls tool in src/034-team-tools.mjs have no plan check; the screen's 403 is tested, these paths aren't)
- [FAIL 16 Dec 11:15, no test] A fresh client's first hourly run teaches no Studio release notes: no Telegram or team rule naming Ty, Studio, client copies, DM Desk, TikTok or Command Link; staff told "Ask the owner" (red team R10, src/044-team-hub.mjs:1168 and :487)
- [FAIL 16 Dec 11:15, no test] Nothing on a client's own address names Studio: /, /api/v1, /api/v1/db/health, /command, /admin, /test, /hud (red team R11; test/academy-client-screens-v275.mjs only loads /command-next)
- [FAIL 16 Dec 11:15, no test] Website receptionist voice calls are capped (20 a day, monthly voice cap), closed by the server after the call limit and billed by length even when the visitor's browser never sends voice-tick or voice-end (red team R12: 80 anonymous calls, none recorded or hung up; SHOULD 63)
- [FAIL 16 Dec 11:15, no test] Two-step login code locks after 5 wrong codes even when the wrong codes arrive at the same time (red team R13: 40 parallel wrong codes, never locked; SHOULD 63)
- [FAIL 16 Dec 11:15, no test] Phone receptionist shows an error, not ok with 0 calls, when GoHighLevel's call log answers junk, an HTML page or a changed shape (red team R14; SHOULD 63)
- [FAIL 16 Dec 11:15, no test] A failed read of the team's members during a database blip never wipes people or passkeys (red team R15: one junk passkey sign-in or an invite during a 503 left members.users empty; SHOULD 65)
- [FAIL 16 Dec 11:15, no test] Junk passkey sign-ins from one stranger can't lock the whole team out or flood the owner's Telegram (red team R16: 10 junk POSTs lock everyone for 15 minutes, one shared counter; SHOULD 65)
- [FAIL 16 Dec 11:15, no test] A customer text that arrives while GoHighLevel's message read is failing gets one card and one reply, not two (red team R17: webhook card and sweep card both approved = 2 SMS; SHOULD 65)
- [FAIL 16 Dec 11:15, no test] Command's own voice (owner key or staff passkey) is billed and hung up by the server even when the browser never ticks; calls at once are capped (red team R18: 30 unticked calls billed US$9 of ~US$150; SHOULD 63/65)

- [PASS 16 Dec 11:15] Monthly results report emailed to the client owner in their brand · test/value-email-v229.mjs
- [PASS 16 Dec 11:15] Changes by text: owner approves a business update, every customer-facing AI uses it until it expires · test/biz-updates-v237.mjs
- [PASS 16 Dec 11:15] Sub-account care safe fixes: reply task + needs-reply tag, nothing sent, Undo, stops without write scope · test/subcare-fix-v237.mjs
- [PASS 16 Dec 11:15] Every team route (208, both Studio and Test Academy client builds) answers GET and an empty POST with a Response, never a crash · test/route-sweep-v248.mjs; request mistakes answer 400/404/409, not 500, and stay out of the server error list · test/route-errors-v249.mjs (NICE 9 done)
- [PASS 16 Dec 11:15] Client build ships without Studio's prospects, other clients' demos, calendars or ideal-client notes · test/client-build-v241.mjs

## Multi-location (v240)
- [PASS 16 Dec 11:15, partial] All locations: owner connects other sites by connect code, ranked totals, a site that stops answering shows as not answering, owner-only · test/locations-v240.mjs
- [PASS 16 Dec 11:15] Location codes are read-only (HMAC of each site's FLEET_TOKEN): status only; fair-use, topup, topup-config, billing, plan and domain refuse them; old SFC1 full-token pastes refused · test/academy-locations-key-v246.mjs (SHOULD 47 done)

## Plans, win-back and GoHighLevel care (v264–v272)
- [PASS 16 Dec 11:15] Plans: a client only gets what its plan (Core, Growth, Multi-location) and add-ons include, routes and hourly jobs; other screens show one calm "part of Growth" card; Get set up doesn't count the phone step on Core · test/academy-plans-v267.mjs, test/academy-plan-screens-v271.mjs
- [PASS 16 Dec 11:15] Win-back: weekly scan of the client's own calendars, one owner card, nothing sent before approval; skips opted-out/DND/bounced; never sends twice on a failed save; a rejected card doesn't switch it off · test/academy-winback-v266.mjs, test/academy-winback-redteam-v268.mjs
- [PASS 16 Dec 11:15] GoHighLevel care: owner asks Command to change contacts, tags or calendar hours; a before→after card, changed only after approval · test/academy-ghl-care-v270.mjs, test/academy-ghl-care-contact-v272.mjs
- [PASS 16 Dec 11:15] Two live voice calls at once are each counted toward the AI allowance · test/academy-voice-concurrent-v264.mjs

## Claude link (v280, read-only MCP connector)
- [PASS 16 Dec 11:15] Owner makes the link in Settings › Security (shown once, only a hash kept); Claude can initialize, list and call the read tools; no tool can write; a client copy never offers Studio's client_commands or todays_calls; a wrong secret or a turned-off link gets 404 · test/claude-link-v280.mjs
- [PASS 16 Dec 11:15] Turning the link off (or making a new one) while Claude or anyone holding the old link is using it really turns it off; a refused save says so instead of showing a dead link (QA Q1, red team R19, fixed v286) · test/academy-claude-link-off-v286.mjs
- [FAIL 16 Dec 11:15] Every Claude link tool answer labels customer-written text as data, not instructions, and a JSON-RPC batch of more than 20 calls is refused (SHOULD 68) · test/redteam-r20-r21-v287.mjs
- [UNTESTED 16 Dec 11:15] A client copy's Claude link never offers or runs Studio's outreach_numbers (v281): filtered in tools/list and tools/call in code, not asserted by test/claude-link-v280.mjs (SHOULD 67)
- [UNTESTED 16 Dec 11:15] Only the owner can make, see or turn off the link: a Staff or Manager passkey session gets 403 on /api/v1/team/claude-link (owner-only in the role regex since v280, not asserted; SHOULD 66)
- [UNTESTED 16 Dec 11:15] Client guide tells the owner what "Connect Claude" is, what it shows (customer replies and report text) and how to turn it off (kit/CLIENT GUIDE has no mention; SHOULD 66)

## Calendars
- [PASS 16 Dec 11:15] Client reads its own booking calendars, never Studio's · test/academy-calendars-v184.mjs

## Studio's own outreach (not client-facing)
- [PASS 16 Dec 11:15, partial] Second sender for the lost-leads offer: off by default, warms up 10/20/30/40, only that offer routes to it · test/stream2-v224.mjs (warm-up limit fails closed since v227)
- [PASS 16 Dec 11:15] Ty's own visits never count as a business opening a demo · test/ty-visits-v247.mjs
- [PASS 16 Dec 11:15] Salon call list in Pipeline > Calls today · test/salon-calls-v246.mjs
- [PASS 16 Dec 11:15] Lost Revenue Report page for lost-leads prospects · test/lost-revenue-v225.mjs
- [FAIL 16 Dec 11:15] One email a day to a prospect: a follow-up email counts toward it, and a database blip holds the email instead of sending it (red team R20, R21) · test/redteam-r20-r21-v287.mjs
