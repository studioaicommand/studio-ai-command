# Studio AI Command: Ty's runbook

For running client Commands day to day. Setting a new client up: `kit/LAUNCH A CLIENT IN AN HOUR (SOP).md`.
What "client-ready" means: `docs/CLIENT-READY.md`. What's left to build: the ranked list at the top of `build-status.md`.

## The 24-hour fix promise
Every client is told: "If something breaks, Studio Flow is alerted automatically and it's fixed within 24 hours. Your customers keep getting answered in the meantime." To keep it:
1. **You hear first.** When a client's background job fails 3 hourly runs in a row (an expired GoHighLevel key, a failed sync), the client gets a calm heads-up and your Studio console shows it under Client Commands (it checks each client's health). The client's own copy shows the details in Settings › Health.
2. **Same day:** open the client's card in your console › Health. The failing job and its last error are listed.
3. **Fix**, using the table below. Most fixes are a key or a connection the client re-does with you on a 5-minute call.
4. **Confirm**: the next hourly run clears the streak (Health shows it).
5. **Tell the client** in one line what happened and that it's fixed.

## Common problems
| What you see | What it means | Fix |
|---|---|---|
| "Inbox sweep: GHL ... 401" | Their GoHighLevel key expired or was deleted | They make a new Private Integration key (contacts, conversations, calendars, opportunities) and paste it in Get set up › GoHighLevel |
| No morning brief, no approval cards | Telegram bot token changed or they blocked the bot | Get set up › Telegram: paste the token again and tap the link. Approvals still work in the app's Inbox meanwhile |
| "AI is paused for the rest of the month" | They used their monthly AI allowance (hard limit: 125% of the fair-use cap, never above US$100 a month for now) | Raise their fair-use cap on their card in your console, or wait for the 1st |
| Health check fails, "db": false | Their Supabase database isn't answering | Check the Supabase project status; restore from the daily backup if needed |
| Website chat button missing | The code isn't on their site | Settings › Brand & features › Website receptionist › copy the line to their web person |
| Bookings missing from the brief | No active calendars in their GHL location, or the wrong one | Check their calendars in GHL; to force one, add GHL_CALENDAR_ID in their worker's settings in Cloudflare |

## Updating clients
1. Deploy your own Command first (GitHub › Actions › Deploy Command › type DEPLOY).
2. Double-click `kit/Update all clients.command`. Test Academy (`command-test-academy`) goes first, then you confirm the rest.
3. Each client is backed up first, health-checked after (new version live and its database answering) and put straight back if it fails. The rollout stops at the first failure.
4. Put any one client back later: `./"Update all clients.command" --rollback command-<name>`.
5. Clients always get the **client build** (v241): the same version as Studio's Command, without Studio's own data (prospect showcases, other clients' website demos, Studio's calendars and ideal-client notes). `scripts/client-build.mjs` makes it; Update all clients and the setup kit use it automatically. On the Mac, `client-build.mjs` must sit in the kit folder next to `update-clients.mjs`, otherwise the update stops without touching any client.

## Multi-location clients (v240)

Each location gets its own Command (run the kit once per site), so every site keeps its own data, inbox and numbers.
Then the owner connects them with location codes (v246): on each other site they open Money › All locations › "Copy
this location's code" (it starts SFL1; it's also in that site's "KEEP PRIVATE" file under "Location code"). On the
location they use most, they open Money › All locations › Connect another location and paste each code. Never give the
owner a connect code (SFC1): that is Studio's admin key for the site (it can change the AI limit, plan and billing).
A location code only reads that site's totals; the site refuses it for everything else, and SFC1 codes are refused here. They see
every site side by side: value and return this month, bookings, hours saved, what's waiting, channel ticks and
plain "needs attention" notes. It reads only each site's totals, never customers or messages. Disconnect is on the
same card. Bill each location as its own Command (or the Multi-location tier).

## Support access
Ask in your console › the client's card › Request support access. The owner approves on Telegram; it lasts 24 hours and is logged. Never send, pay or delete anything for them during it.

## A client leaving (30 days' notice)
1. **Their data.** They (or you, with support access) open Settings › Privacy & data › Download everything. It's one JSON file with every table (paged, no 20,000-row limit since v217) and their business settings and offers. Keys, logins and tokens are never in it. Send it to the owner and keep nothing else.
2. **Billing.** Clients › Client Commands › their card: cancel the Stripe subscription in Stripe (Command sees it within the hour and stops chasing). Don't let it pause them while they're leaving: tell them the end date.
3. **GoHighLevel.** Their sub-account is theirs. If they're moving it to another agency: GoHighLevel › Agency › Sub-accounts › their account › Transfer (they give you the receiving agency's ID). Remove their sub-account from Clients › Sub-account care first, so the nightly check stops.
4. **Their Command (worker).** If they want to keep running it themselves: export the worker from Cloudflare (Workers › command-<name> › Download), give them the private details file from "Client setups" so they can add their own Cloudflare and Supabase, and walk them through it on a call. Otherwise: Cloudflare › Workers › command-<name> › Delete, and delete their custom hostname if they had one.
5. **Their database.** Hand over: Supabase › the project › Settings › General › Transfer project to their own Supabase organisation. Or delete it after they've confirmed they have their export (Settings › General › Delete project). Never keep a copy.
6. **Your console.** Clients › Client Commands › Disconnect. Remove their web address from the CLIENT_ORIGINS repository variable so the health watch stops checking them. Delete their line from Apple Passwords.
7. Log it: a short note in their GoHighLevel contact (date left, what was handed over, what was deleted).
