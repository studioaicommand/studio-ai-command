# QA checklist: client Command ("Test Academy")

One line per client journey or failure case. Status is PASS / FAIL / UNTESTED, with the date and the test that proves it. Run all journeys with `bash scripts/academy.sh`.
Updated by the "Command QA run" scheduled task every 6 hours. Last run: 17 Dec 2026 05:25 AEDT (full suite 286/289 at 7ebc2a2 = v314, academy 68/68; 3 skipped: need a browser). Q1, Q2 and red team R5–R28 fixed with tests (R6b, R6c, R26, R27, R28 and BLOCKER 59a1–59a3 since the last run). No FAIL lines open.

## Onboarding
- [PASS 17 Dec 05:25, partial] New client Command created from kit/ with no code edits: own worker, database, keys, plan and brief, Studio features off · test/kit-v130.mjs (domain, owner and timezone not asserted)
- [PASS 17 Dec 05:25, partial] GHL sub-account connected (token + location id checked, clear error when wrong) · test/setup-v132.mjs (key check with contacts/conversations scopes; no academy journey on a client copy)
- [N/A 17 Dec 05:25] Gmail connected: Command holds no Gmail token; Gmail/Outlook run through GoHighLevel 2-way sync (SHOULD 20 NOT NEEDED). Setup steps still SHOULD 9. Since v294 the owner can also add a Gmail watch script (see Daily use)
- [PASS 17 Dec 05:25] Instagram/Facebook DMs, email and the instant-replies webhook connected: Get set up ticks each only once a real inbound message reaches the client's own GoHighLevel (outbound-only, outage or wrong webhook never Done) · test/academy-channels-v235.mjs
- [PASS 17 Dec 05:25] Client's own Telegram bot connected (messages go to the client, never to Ty's studio chat) · test/academy-telegram-v217.mjs
- [PASS 17 Dec 05:25] Phone receptionist setup: guided GoHighLevel Voice AI steps with this Command's own post-call webhook; Done only after a real call (trial call, missing scope or GHL down never Done) · test/academy-phone-setup-v236.mjs
- [PASS 17 Dec 05:25, partial] Google Calendar and reviews step shows live booking-calendar evidence from the client's own location, keeps the owner's tick · test/academy-google-step-v242.mjs (Google sync and reviews can't be checked through the GHL API, so the tick is manual)
- [PASS 17 Dec 05:25] Owner's alert email asked by the kit and set only on that client's worker (skipped = none; Studio's never copied) · test/academy-kit-alert-email-v202.mjs
- [PASS 17 Dec 05:25] Brand colour on the website receptionist orb and the kit's logo landing on the client's Command (/app/logo.webp) · test/academy-website-v190.mjs, test/kit-logo-v238.mjs
- [PASS 17 Dec 05:25, partial] Voice/tone, offers and knowledge base loaded: offers list reaches inbox, phone and website replies, owner-only; writing voice learned from messages the team typed and followed by drafts · test/academy-offers-v196.mjs, test/voice-v156.mjs (knowledge from the client's website not asserted, see next line)
- [PASS 17 Dec 05:25] Get set up › Website: Command reads the client's site and its services and FAQs reach the receptionist, inbox and phone prompts; an unreadable site shows an error and keeps the old knowledge; no Studio demo record or screenshot on the client's Command (QA Q2 fixed v287) · test/academy-learn-website-v287.mjs

## Daily use
- [PASS 17 Dec 05:25] Morning brief from the client's own data only (bookings, messages, approvals, tasks; no Studio outreach) · test/academy-brief-v185.mjs
- [PASS 17 Dec 05:25] Approvals queue: approve with edits, skip with a note, never twice (Inbox) · test/academy-approvals-v192.mjs
- [PASS 17 Dec 05:25] Customer replies on a client copy are never held for a decision list or sent by "Approve all" · test/academy-approvals-safe-v213.mjs
- [PASS 17 Dec 05:25] Drafted replies use the client's facts and speak as the client's assistant; customer emails are drafted and sent back threaded · test/academy-replies-v189.mjs, test/academy-email-v186.mjs
- [PASS 17 Dec 05:25] Nothing is sent to a client's customer without approval unless the client switched autopilot on; never overnight · test/academy-safety-v182.mjs
- [PASS 17 Dec 05:25] Website receptionist (client's own, brand colour) answers from the client's brief and offers · test/academy-website-v190.mjs
- [PASS 17 Dec 05:25] Phone receptionist script and knowledge base carry the client's own brief and offers · test/academy-replies-v189.mjs
- [PASS 17 Dec 05:25] Phone receptionist journey: answered calls land in the client's Inbox and own Telegram; unbooked calls become a text-back or "Call back" card in approvals; nothing sent without approval, nothing to Ty's chat · test/academy-phone-v200.mjs
- [PASS 17 Dec 05:25] Missed calls and voicemails on the client's normal (non-AI) GHL line become a text-back draft or "Call back" card, once · test/academy-missed-call-v219.mjs
- [PASS 17 Dec 05:25] Inbox sweep keeps a customer message and retries when drafting errors; owner told after 3 failed tries · test/academy-inbox-errors-v212.mjs
- [PASS 17 Dec 05:25] Good-fit lead finder for the client's niche (research and drafts only, sends only after owner says yes, skips do-not-contact) · test/finder-v156.mjs
- [PASS 17 Dec 05:25] Ad-to-enrolment tracking: leads, won and cost per new client by channel (gclid/fbclid/utm, then GHL source) · test/sources-v220.mjs
- [PASS 17 Dec 05:25] Pipeline view per offer (GHL pipelines: leads per stage, open value, won/lost) · test/sources-v220.mjs
- [PASS 17 Dec 05:25] Gmail watch (v294, owner only): Settings gives a script with this Command's own private address; a new real email pings the owner's Telegram once (no-reply skipped), one daily reminder for emails waiting over a day, a database blip sends nothing, email text escaped and only Gmail links passed on · test/gmail-watch-v294.mjs
- [PASS 17 Dec 05:25] Client wording (v296): provider text says "your support team", replies are written as the business, Studio's outreach autopilot rules hidden on client Commands · test/client-wording-v296.mjs
- [PASS 17 Dec 05:25] Website receptionist lead alerts (v295): one alert per chat, at most 6 an hour then one "paused" notice, the SMS carries only a name and number, never the visitor's words or links; every enquiry still kept for the inbox (red team R23) · test/redteam-r23-v295.mjs
- [PASS 17 Dec 05:25] New-enquiry email to a client owner ends with the business's own name, never "AI receptionist by Studio Flow & Systems", also when the profile can't be read (red team R23b, v297) · test/redteam-r23b-v297.mjs
- [PASS 17 Dec 05:25] New-enquiry email shows a visitor's links broken on purpose (hxxps://, [.]) under "They wrote:" with a note not to open them; real email and phone stay usable (red team R23c, v300) · test/redteam-r23c-v300.mjs
- [PASS 17 Dec 05:25] Studio's first-lead Telegram note quotes the visitor with links broken the same way (red team R23e, v301) · test/redteam-r23e-v301.mjs

## Safety and separation
- [PASS 17 Dec 05:25] Client copy can't become Studio's, fails closed when its profile can't be read; two client copies never share keys, fleet token, memory, profile or database writes · test/academy-safety-v182.mjs, test/academy-isolation-v216.mjs
- [PASS 17 Dec 05:25] Studio-only features (outreach, demos, Mac control, browser tasks, studio builds, public leak test, onboarding) are not found on client copies · test/academy-studio-routes-v183.mjs
- [PASS 17 Dec 05:25] Studio's receptionist-client admin (/api/v1/team/clients, /api/v1/team/book) is Studio-only on every client copy, even with receptionist_product on · test/academy-studio-routes-v183.mjs (SHOULD 53 done v260)
- [PASS 17 Dec 05:25] White-label boundary: every team route is classified client or Studio, Studio routes refused on the client build, a doubled slash or trailing junk can't walk past the boundary or the staff role check · test/whitelabel-routes-v278.mjs, test/whitelabel-slashes-v280.mjs (red team R8 fixed v280)
- [PASS 17 Dec 05:25, partial] Studio's own sales modules don't ship in a client's build; Studio text left in shared code can only go down · test/whitelabel-code-v279.mjs (BLOCKER 58b open: Studio text still inside shared code)
- [PASS 17 Dec 05:25] Client screens (every screen, desktop and phone, real client build) show no Studio data, raw errors, undefined/NaN or sideways scroll; Studio's sales prices and payment links never shown or saved on a client copy · test/academy-client-screens-v275.mjs, test/academy-studio-prices-hidden-v274.mjs
- [PASS 17 Dec 05:25] Client AI team is never offered Studio prospecting/demo tools (refused if called); client emails always in client brand, even on a cold worker · test/academy-tools-v193.mjs
- [PASS 17 Dec 05:25] No secrets in the repo: manual QA scan: full scan 9 Dec 17:15 found only obvious fakes in test/; sk-/JWT/Slack/AWS pattern scan clean outside test/ (12 Dec 05:15, 12 Dec 11:20, 13 Dec 11:25, 13 Dec 23:15, 15 Dec 23:20, 16 Dec 11:15; full tree and all git history 16 Dec 17:25: clean, no .env/.dev.vars/key files tracked) · no automated test yet
- [PASS 17 Dec 05:25, partial] Hard monthly AI limit stops all AI and tells the owner once; every usage row counted; a failed read keeps the stop · test/academy-ai-limit-v187.mjs, test/fairuse-paging-v238.mjs (since v246 a location code is read-only and can't lift it: test/academy-locations-key-v246.mjs)
- [PASS 17 Dec 05:25] Usage/cost tracked per client: a busy month's total counts every team_usage row (6,500 in test) · test/fairuse-paging-v238.mjs
- [PASS 17 Dec 05:25] Voice calls and voice notes count toward the client's AI allowance by real length and stop at the hard limit (website voice, Command voice, Telegram/ElevenLabs/Cloudflare voice notes) · test/academy-voice-meter-v231.mjs, test/academy-voice-meter-v232.mjs, test/academy-voice-length-v233.mjs, test/academy-widget-voice-length-v234.mjs
- [PASS 17 Dec 05:25] Workers AI text answers (free model) and memory embeddings count toward the client's AI allowance and stop at the hard limit; the Memory index waits and keeps its place; Studio metered, never stopped · test/academy-workers-ai-meter-v252.mjs
- [PASS 17 Dec 05:25, partial] Billing desk: a Stripe error fails the hourly job, nothing marked paid, retried next hour · test/billing-desk-stripe-down-v216.mjs (heldApprovedTick, inboxFollowups and review asks fail closed on a failed database read since v244: test/academy-followup-db-v244.mjs)
- [PASS 17 Dec 05:25] Monthly billing (Stripe subscription) reaches the client's own Command: a "paid, unpause", trial "convert", "overdue", "pause" or new-plan push the client's Command doesn't confirm (503, timeout, network error, ok:false) stays queued in order on Studio's record and is sent again every hour until it lands; the hourly step reports an error (streak, alert to Ty) for an unconfirmed push or a Stripe error · src/068-billing.mjs · test/academy-billing-push-v250.mjs
- [PASS 17 Dec 05:25] Duplicate-send guards fail closed on a failed database read (inbox already answered/daily count, phone call-backs, outreach daily count, invoices, finder, rescans) · test/dupe-guards-v245.mjs
- [PASS 17 Dec 05:25] Monthly results report sent once: an unreadable "already sent?" setting or month fails the job and retries next hour; nothing re-sent, the owner's Value settings never wiped · test/academy-value-report-v251.mjs (SHOULD 51 done v251)
- [PASS 17 Dec 05:25, partial] Eject: export pages to 500,000 rows and includes offers · test/export-paging-v217.mjs (GHL sub-account transfer is a manual runbook step)

## Failure cases
- [PASS 17 Dec 05:25] Expired GHL key fails the job, builds a streak and alerts after 3 runs; clears when fixed · test/academy-ghl-expired-v181.mjs
- [PASS 17 Dec 05:25] Telegram down: approvals still list and work in the Inbox · test/academy-approvals-v192.mjs
- [PASS 17 Dec 05:25] Sign-in never hangs on a stuck GoHighLevel or Telegram (10s limit, SMS falls back to Telegram) · test/academy-login-timeout-v222.mjs
- [PASS 17 Dec 05:25] Website receptionist with the AI down asks for name and number and passes them on as a lead · test/academy-widget-offline-v213.mjs
- [PASS 17 Dec 05:25] AI slow or overloaded never hangs a Command (time limit on every Claude call, one retry on 529, plain message) · test/academy-ai-slow-v226.mjs
- [PASS 17 Dec 05:25] Direct database calls (sign-in security, security log, memory delete, website lead) have a time limit; sign-in lockout fails closed on a database blip · test/academy-db-direct-v230.mjs, test/signin-failclosed-v238.mjs
- [PASS 17 Dec 05:25] Supabase blip: 15s limit, reads retried on 5xx/timeout/429, writes never saved twice · test/academy-db-retry-v208.mjs
- [PASS 17 Dec 05:25] Telegram down: urgent alerts are emailed to ALERT_EMAIL through the client's own GHL, at most hourly, never another Command's address · test/academy-alert-email-v201.mjs
- [N/A 17 Dec 05:25] Gmail token expired: Command never holds a Gmail token (SHOULD 20 NOT NEEDED); an expired Google login shows in GoHighLevel
- [UNTESTED 17 Dec 05:25] Gmail watch (v294) stops posting (owner's Google sign-in revoked, script trigger removed, quota): Settings still says Connected for ever and nobody is told (src/043c-gmail-watch.mjs:84 `connected: Boolean(st.last)`; SHOULD 74)
- [PASS 17 Dec 05:25] GHL fully down (5xx, timeouts, network errors, 429) on the inbox sweep and an approved send · test/academy-ghl-retry-v215.mjs, test/academy-ghl-outage-v240.mjs (8 hourly runs with GHL down: runs finish, streak, one calm heads-up to the owner only)
- [PASS 17 Dec 05:25] Supabase down on a client copy: owner alerted once through the remembered chat or ALERT_CHAT_ID, repeats every 6h, "back" message; no chat shared between Commands · test/academy-db-down-v197.mjs
- [PASS 17 Dec 05:25] AI provider out of credit: owner told once calmly, customer message kept and drafted later, website receptionist stays polite, Ty told to top up · test/academy-ai-credit-v199.mjs
- [PASS 17 Dec 05:25, partial] Bad data: a card with no message fails with a plain error and sends nothing · test/academy-approvals-v192.mjs
- [PASS 17 Dec 05:25] AI limit top-up: "Add US$50 more AI" payment is checked with Stripe, credited once, AI restarts · test/topup-v198.mjs (v212: needs the link id, AUD and full price)
- [PASS 17 Dec 05:25] Limits hit: AI stops, owner told once, works again below the limit; the AI month rolls over at midnight Brisbane on the 1st, same as billing · test/academy-ai-limit-v187.mjs, test/ai-month-v238.mjs
- [PASS 17 Dec 05:25] Cron health: Ty is alerted when a client's hourly run never starts (3h) or hits the AI limit · test/fleet-watch-v195.mjs, test/fleet-blip-v214.mjs (a run that worked then stopped now asserted)
- [UNTESTED 17 Dec 05:25] A failed read of the hourly run's health record doesn't wipe failure streaks or history, so a job failing every hour on a flaky database still alerts (secGet returns null on error in cronRun; SHOULD 69)
- [PASS 17 Dec 05:25] Bad update to a client copy rolls back automatically; real health check · test/update-clients-v191.mjs, test/academy-health-v191.mjs
- [PASS 17 Dec 05:25] Outside health watch (GitHub, hourly) tells Ty when Studio's Command or any client Command in CLIENT_ORIGINS is down, its database is down or its hourly run is stale; one combined message, own memory per client · test/health-watch-v204.mjs, test/health-watch-clients-v205.mjs
- [PASS 17 Dec 05:25] Kit adds each new client to the outside watch (CLIENT_ORIGINS) itself, only ever adding; without gh it changes nothing and prints the step · test/academy-kit-watch-v206.mjs
- [PASS 17 Dec 05:25] Studio deploy that fails, stops, rolls back or can't restore tells Ty on Telegram (no token printed) · test/deploy-alert-v203.mjs
- [PASS 17 Dec 05:25, partial] Kit docs match the code (table count, Get set up step count, update canary rule) · test/kit-docs-v216.mjs (SOP now says Set up monthly billing, SHOULD 60 done v287; not checked by a test: HOW TO SET UP and the SOP still describe only the hourly schedule, not the v306 5-minute voice trigger, SHOULD 76)
- [PASS 17 Dec 05:25] Client's own time zone: the kit asks for it (default Australia/Sydney, editable in Settings), the morning brief goes at 7am their time with their local "today" and booking times, autopilot's 7am–9pm window is their local time; Studio stays Brisbane · test/academy-timezone-v253.mjs (Sydney and Perth). v254 booking ping, home greeting, "done today", the AI team's clock · test/academy-local-times-v254.mjs. v255 free times and Book/Move cards · test/academy-booking-times-v255.mjs. v256 website chat cap day, trial dates, support-access notice, dated business updates (now reach client AIs) · test/academy-local-days-v256.mjs. v257 Command chat speaks from the client's own place · test/academy-command-place-v257.mjs. v258 shifts and follow-ups · test/academy-local-shifts-v258.mjs; v263 scheduled jobs, research and AI day · test/academy-schedule-local-v263.mjs; v265 own place on screens · test/academy-local-place-v265.mjs; v269 background work names the client's owner, never Ty · test/academy-owner-name-v269.mjs; v261 review desk (above). SHOULD 52 and 54 done.
- [PASS 17 Dec 05:25] Review desk on a client copy runs from 9am in the client's own zone once per local day; a GoHighLevel failure fails the job, leaves the day open and retries next hour · test/academy-review-desk-v261.mjs (SHOULD 54 done v261)
- [PASS 17 Dec 05:25] Client hourly run on the client build (Core then Growth, 4 runs) has no failing-job streaks and runs no Studio-only jobs (red team R7 fixed v287) · test/academy-client-hourly-v287.mjs
- [PASS 17 Dec 05:25] Website receptionist daily cap (800 chats) holds under parallel chats: each chat saves its own count row before the AI is called, no-AI fallback when it can't (red team R6a, v292) · test/redteam-r6-v292.mjs
- [PASS 17 Dec 05:25] One visitor address gets at most 12 website chats a minute, counted before the AI is called; no AI call when the count can't be saved; other visitors unaffected (red team R6b, v307) · test/redteam-r6b-v307.mjs
- [PASS 17 Dec 05:25] The per-address chat limit counts an IPv6 visitor by its /64 however it is written; IPv4 (and IPv4 written as IPv6) by the whole address (red team R28, v314) · test/redteam-r28-v314.mjs
- [PASS 17 Dec 05:25] The hard monthly AI limit switches on as the money is spent, not up to an hour later; a failed read changes nothing (red team R6c, v308) · test/redteam-r6c-v308.mjs (in-flight calls when the limit is crossed still go through: SHOULD 77)
- [PASS 17 Dec 05:25] Client "Approve all" is an allow-list: only notes, tasks, tags and owner to-dos in one tap; booking cancels, deletes, emails, enrolments, invoices and unknown types wait (red team R5, v289) · test/approve-all-allowlist-v289.mjs
- [PASS 17 Dec 05:25] Client "Approve all" holds tag cards that take tags off or add a workflow tag; only stop-sending/status tags go through in one tap (red team R22, v293) · test/redteam-r22-v293.mjs
- [PASS 17 Dec 05:25] The AI can only propose taking an opt-out tag off when the customer asked in their own newest message (not itself a stop); unreadable messages keep the tag on; the card says so plainly (red team R22b, v302) · test/redteam-r22b-v302.mjs
- [PASS 17 Dec 05:25] A Core client (no plan set) never gets Growth's phone receptionist or missed-call follow-up through the hourly job or the phone_calls tool (red team R9, v287) · test/redteam-r9-v287.mjs
- [PASS 17 Dec 05:25] A fresh client's first hourly run teaches no Studio release notes: no Telegram or team rule naming Ty, Studio, client copies, DM Desk, TikTok or Command Link (red team R10, v287) · test/academy-client-hourly-v287.mjs
- [PASS 17 Dec 05:25] Nothing on a client's own address names Studio: /, /command, /admin, /test, /hud go to /command-next; /api/v1, /health, db health and 404s never name Studio (red team R11, v287) · test/redteam-r11-v287.mjs
- [PASS 17 Dec 05:25] Website receptionist voice calls are hung up and billed by the server at their real length even when the visitor's browser never ticks (red team R12a, v290) · test/voice-sweep-r12-v290.mjs; caps counted at call start from the server's own claim rows, at most 3 at once (R12b, v303) · test/redteam-r12b-v303.mjs; a goodbye also hangs up at OpenAI, only a confirmed hang-up frees the place (R24, v304) · test/redteam-r24-v304.mjs; a 5-minute trigger ends unticked calls within about 5 minutes and runs nothing else (R12c, v306) · test/redteam-r12c-v306.mjs
- [PASS 17 Dec 05:25] Two-step login code locks after 5 wrong codes even when the wrong codes arrive at the same time (red team R13, v291) · test/redteam-r13-v291.mjs
- [PASS 17 Dec 05:25] Phone receptionist shows not OK (and builds a streak) when GoHighLevel's call log answers junk or HTML or a call can't be saved; a changed shape is still read (red team R14, v291) · test/redteam-r14-v291.mjs
- [PASS 17 Dec 05:25] A failed read of the team's members during a database blip answers 503 and never wipes people or passkeys (red team R15, v287) · test/redteam-r15-r16-v287.mjs
- [PASS 17 Dec 05:25] Junk passkey sign-ins lock only that device; the owner is alerted at most once an hour (red team R16, v287) · test/redteam-r15-r16-v287.mjs
- [PASS 17 Dec 05:25] A customer text that arrives while GoHighLevel's message read is failing gets one card and one reply, not two (red team R17, v291) · test/redteam-r17-v291.mjs
- [PASS 17 Dec 05:25] Command's own voice (owner key or staff passkey) is billed and hung up by the server even when the browser never ticks, at most 3 calls at once (red team R18 via R12a v290, R12b v303) · test/voice-sweep-r12-v290.mjs, test/redteam-r12b-v303.mjs
- [UNTESTED 17 Dec 05:25] The 5-minute voice trigger is really on for every client and its failures are seen: a sweep error only goes to console.error (src/044-team-hub.mjs teamScheduled), Update all clients only prints a line when it can't add the trigger, Studio's own Command needs Ty to add it by hand, and Health shows neither (SHOULD 76)
- [PASS 17 Dec 05:25] Outgoing GoHighLevel messages on a client copy never carry Studio's name when the instance profile can't be read: last known profile used, else a message naming Studio or Ty is held with the reason on the card (red team R23d, v299) · test/redteam-r23d-v299.mjs

- [PASS 17 Dec 05:25] Monthly results report emailed to the client owner in their brand · test/value-email-v229.mjs
- [PASS 17 Dec 05:25] Changes by text: owner approves a business update, every customer-facing AI uses it until it expires · test/biz-updates-v237.mjs
- [PASS 17 Dec 05:25] Sub-account care safe fixes: reply task + needs-reply tag, nothing sent, Undo, stops without write scope · test/subcare-fix-v237.mjs
- [PASS 17 Dec 05:25] Every team route (208, both Studio and Test Academy client builds) answers GET and an empty POST with a Response, never a crash · test/route-sweep-v248.mjs; request mistakes answer 400/404/409, not 500, and stay out of the server error list · test/route-errors-v249.mjs (NICE 9 done)
- [PASS 17 Dec 05:25] Client build ships without Studio's prospects, other clients' demos, calendars or ideal-client notes · test/client-build-v241.mjs

## Multi-location (v240)
- [PASS 17 Dec 05:25, partial] All locations: owner connects other sites by connect code, ranked totals, a site that stops answering shows as not answering, owner-only · test/locations-v240.mjs
- [PASS 17 Dec 05:25] Location codes are read-only (HMAC of each site's FLEET_TOKEN): status only; fair-use, topup, topup-config, billing, plan and domain refuse them; old SFC1 full-token pastes refused · test/academy-locations-key-v246.mjs (SHOULD 47 done)

## Plans, win-back and GoHighLevel care (v264–v272)
- [PASS 17 Dec 05:25] Plans: a client only gets what its plan (Core, Growth, Multi-location) and add-ons include, routes and hourly jobs; other screens show one calm "part of Growth" card; Get set up doesn't count the phone step on Core · test/academy-plans-v267.mjs, test/academy-plan-screens-v271.mjs
- [PASS 17 Dec 05:25] Win-back: weekly scan of the client's own calendars, one owner card, nothing sent before approval; skips opted-out/DND/bounced; never sends twice on a failed save; a rejected card doesn't switch it off · test/academy-winback-v266.mjs, test/academy-winback-redteam-v268.mjs
- [PASS 17 Dec 05:25] GoHighLevel care: owner asks Command to change contacts, tags or calendar hours; a before→after card, changed only after approval · test/academy-ghl-care-v270.mjs, test/academy-ghl-care-contact-v272.mjs
- [PASS 17 Dec 05:25] Two live voice calls at once are each counted toward the AI allowance · test/academy-voice-concurrent-v264.mjs

## Claude link (v280, read-only MCP connector)
- [PASS 17 Dec 05:25] Owner makes the link in Settings › Security (shown once, only a hash kept); Claude can initialize, list and call the read tools; no tool can write; a client copy never offers Studio's client_commands or todays_calls; a wrong secret or a turned-off link gets 404 · test/claude-link-v280.mjs
- [PASS 17 Dec 05:25] Turning the link off (or making a new one) while Claude or anyone holding the old link is using it really turns it off; a refused save says so instead of showing a dead link (QA Q1, red team R19, fixed v286) · test/academy-claude-link-off-v286.mjs
- [PASS 17 Dec 05:25] Every Claude link tool answer labels customer-written text as data, not instructions, and a JSON-RPC batch of more than 20 calls is refused (SHOULD 68, v287) · test/redteam-r20-r21-v287.mjs (any startClient test can fail the full suite on a busy random port and passes alone: r20-r21 on 16 Dec 17:25, redteam-r6-v292 on 16 Dec 23:35; SHOULD 75)
- [PASS 17 Dec 05:25] "Let Claude draft" (off by default, off again on every new link): Claude drafts a text or email to one GoHighLevel contact as a waiting approval card, never autopilot; opted-out, do-not-disturb and unreadable contacts save nothing; quiet hours wait in Approvals (BLOCKER 59a1, v309) · test/academy-claude-link-actions-v309.mjs
- [PASS 17 Dec 05:25] Claude can log a call on one contact as a waiting note card; nothing reaches GoHighLevel until Approve; bad ids and empty or overlong summaries save nothing (BLOCKER 59a2, v310) · test/academy-claude-link-log-call-v310.mjs
- [PASS 17 Dec 05:25] Claude can ask to run one failing background job again; it runs only on Approve with the hourly run's gates; healthy, unknown and Studio-only jobs save nothing (BLOCKER 59a3, v311) · test/academy-claude-link-rerun-v311.mjs
- [UNTESTED 17 Dec 05:25] An approved "Run again" card can run a job while the hourly run is running the same job (no lock in cronRerun; red team watch 17 Dec 02:35; SHOULD 78)
- [PASS 17 Dec 05:25] A Claude draft is checked again right before sending: opted out, bounced, do-not-disturb or unreadable since the draft = not sent and the card says why (red team R26, v312) · test/redteam-r26-v312.mjs (other AI-drafted customer cards: R26b, no check yet)
- [PASS 17 Dec 05:25] The drafting switch racing Turn off / Make a new link never brings the old link back; a switch that didn't apply says so (409) (red team R27, v313) · test/redteam-r27-v313.mjs
- [UNTESTED 17 Dec 05:25] A client copy's Claude link never offers or runs Studio's outreach_numbers (v281): filtered in tools/list and tools/call in code, not asserted by test/claude-link-v280.mjs (SHOULD 67)
- [UNTESTED 17 Dec 05:25] Only the owner can make, see or turn off the link: a Staff or Manager passkey session gets 403 on /api/v1/team/claude-link (owner-only in the role regex since v280, not asserted; SHOULD 66)
- [UNTESTED 17 Dec 05:25] Client guide tells the owner what "Connect Claude" is, what it shows (customer replies and report text) and how to turn it off (kit/CLIENT GUIDE has no mention; SHOULD 66)

## Calendars
- [PASS 17 Dec 05:25] Client reads its own booking calendars, never Studio's · test/academy-calendars-v184.mjs

## Studio's own outreach (not client-facing)
- [PASS 17 Dec 05:25, partial] Second sender for the lost-leads offer: off by default, warms up 10/20/30/40, only that offer routes to it · test/stream2-v224.mjs (warm-up limit fails closed since v227)
- [PASS 17 Dec 05:25] Ty's own visits never count as a business opening a demo · test/ty-visits-v247.mjs
- [PASS 17 Dec 05:25] Salon call list in Pipeline > Calls today · test/salon-calls-v246.mjs
- [PASS 17 Dec 05:25] Lost Revenue Report page for lost-leads prospects · test/lost-revenue-v225.mjs
- [PASS 17 Dec 05:25] One email a day to a prospect: a follow-up email counts toward it, and a database blip holds the email instead of sending it (red team R20, R21, v287) · test/redteam-r20-r21-v287.mjs
- [PASS 17 Dec 05:25] Lead import (v298): Duet's lead batches reach the prospect list only through the lead-import workflow's own GitHub OIDC door; duplicates skipped, emails kept only with their published source · test/lead-import-v298.mjs; only runs from main itself, a branch named main-x/mainline is refused on /leads, /queue and /deliver (red team R25, v305) · test/redteam-r25-v305.mjs
