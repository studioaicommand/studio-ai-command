# What "client-ready" means for Studio AI Command

A new client can be set up in **under 1 hour from kit/, with no manual code edits**, and their Command **runs safely without Ty watching**. Every point below needs a passing test in `bash scripts/test-all.sh` (most as a "Test Academy" journey) before it counts as done.

## 1. Onboarding (from kit/, under an hour)
- One command creates the client Command from a filled-in client file: name, domain, owner, timezone, plan.
- Connections, each checked on the spot with a clear pass/fail: their GHL sub-account, Gmail, Instagram DMs, their own Telegram bot, a phone number.
- Brand colours and logo applied everywhere, including the website receptionist orb tinted to their brand.
- Voice and tone, offers and knowledge base loaded from the client file.
- Nothing of Ty's studio leaks in: no studio name, domains, Telegram chat, GHL location, prospects, demos or outreach.

## 2. Daily use
- Morning brief at the client's chosen time, from their data only.
- Approvals queue in Telegram and the Inbox: approve, edit, skip.
- Drafted email, SMS and DM replies in their tone.
- **Nothing is sent to their customers without approval** unless the client switches that on for a message type.
- Good-fit lead finder for their niche, ad-to-enrolment tracking, pipeline view per offer.
- Website AI receptionist and phone receptionist that know every one of their offers.

## 3. Money and limits
- Fair-use limits per client (AI spend, messages, calls) that pause work with a clear message instead of running up cost.
- Usage and cost tracked per client, and a billing hook Ty can charge from.

## 4. Safety
- Strict data separation: one client can never see another client's or the studio's data, on any route.
- Secrets never in the repo; each client's keys live only in their own worker's secrets.
- Studio-only features (outreach, demos, Mac control, browser tasks) are off in client copies.

## 5. Running without Ty watching
- Errors in GHL, Telegram, Gmail, Supabase or the AI are caught, retried or skipped, and never double-send.
- Cron health per client, with an alert to Ty when a client's jobs stop or keep failing.
- Deploys to client copies are backed up, health-checked and rolled back automatically if bad.
- A health/status view across all clients.

## 6. Leaving
- Eject path: on 30 days' notice, the client's data (contacts, conversations, knowledge base, settings, history) exports in a format their own GHL agency account can take, and their Command can be handed over or shut down cleanly.
