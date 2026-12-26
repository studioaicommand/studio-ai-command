# Launch a client's Command in under an hour (internal SOP)

Each client gets their own sealed copy: their own database, keys, web address and brand. None of Studio's data, prices or offers are in it.

## Before the call (10 minutes)
- [ ] Deploy your own Command first if an update is waiting. The client gets the exact version you're running.
- [ ] Have these ready:
  - [ ] Business name, owner name, website and industry.
  - [ ] Two sentences on what they do, with their main prices.
  - [ ] Their booking link.
  - [ ] Their brand colour.
  - [ ] Their time zone (e.g. Australia/Perth for WA; leave empty for Australia/Sydney). Their morning brief goes at 7am their time.
  - [ ] The owner's email for urgent alerts (used only when Telegram can't reach them; sent through their own GHL).
- [ ] Have your Supabase and Cloudflare tokens open in Apple Passwords.
- [ ] Paying clients (Tom onwards): Supabase must be on Pro (daily backups, more than 2 databases). Katia's test is fine on Free.

## Make their copy (5 minutes)
- [ ] Double-click **New client Command.command** and answer the questions. The last one, optional extras (job queue, Cloudflare AI, browser), is **no** unless you agreed to cover them: they run on your Cloudflare account. What each one does and costs is in HOW TO SET UP A CLIENT.txt.
- [ ] Copy the **connect code** it prints, then open your Command › Clients › Client Commands › Connect.
- [ ] Check their card says **Up to date**, and Health shows the last hourly run (and, within 10 minutes, the voice call check: their second, 5-minute schedule).
- [ ] Move the private details from "Client setups" into Apple Passwords, then delete the file.
- [ ] Check the kit said "added to the hourly outside watch". If it printed "One more step", add the address to CLIENT_ORIGINS on GitHub as shown (2 minutes).

## Plan, trial and billing (3 minutes)
- [ ] On their card, tap **Plan and add-ons** and pick their plan: **Core**, **Growth** or **Multi-location**, plus any single add-ons you agreed. They only get what that plan includes, and they can't change it themselves.
- [ ] Tap **Start free trial** if you agreed one (usually 30 days).
- [ ] Tap **Set up monthly billing**: this makes their Stripe subscription at the monthly price you agreed. Payments, overdue and pause show on their card.
- [ ] AI limit: every client has a hard AI limit of US$100 a month built in. If they reach it, they can buy more AI themselves (A$99 per US$50 pack). Only change it if you agreed something different.

## Onboarding call with the owner (30 minutes, screen share)
- [ ] They open the sign-in link in Safari, set up Face ID, then Share › Add to Home Screen.
- [ ] **Get set up** opens. Walk through each step together:
  - [ ] Brand and colours, then "what you do" (check their prices are right).
  - [ ] Telegram: they create their own bot and paste its token. They then get the morning brief and approvals there.
  - [ ] GoHighLevel: their sub-account token and location ID (checked live, then stored sealed). In their sub-account: **Settings › Private Integrations › Create**, and tick every one of these before you copy the token (GoHighLevel's own names are in the code text; "view and edit" is two ticks):
    - [ ] **Contacts** (view and edit): `contacts.readonly`, `contacts.write`
    - [ ] **Conversations** (view and edit): `conversations.readonly`, `conversations.write`
    - [ ] **Conversation messages** (view and edit): `conversations/message.readonly`, `conversations/message.write`
    - [ ] **Calendars** (view and edit): `calendars.readonly`, `calendars.write`
    - [ ] **Calendar events** (view and edit): `calendars/events.readonly`, `calendars/events.write`
    - [ ] **Opportunities** (view and edit): `opportunities.readonly`, `opportunities.write`
    - [ ] **Custom fields** (view): `locations/customFields.readonly`
    - [ ] **Tags** (view): `locations/tags.readonly`
    - [ ] **Workflows** (view): `workflows.readonly`
    - [ ] **Products** (view and edit): `products.readonly`, `products.write`
    - [ ] **Product prices** (view and edit): `products/prices.readonly`, `products/prices.write`
    - [ ] **Invoices** (view): `invoices.readonly` (used on Growth and up; tick it anyway, so moving up needs no new key)
    - [ ] **Voice AI dashboard** (view): `voice-ai-dashboard.readonly` (used on Growth and up; tick it anyway, so moving up needs no new key)
  - [ ] Look at the GoHighLevel step again once it's connected: **This key is missing: ...** names anything not ticked (it shows on their card in Client Commands too). Edit the same key, tick it, save, then **Check again**. It can only test what the key can **view**, so make sure the edit ticks are on as well.
  - [ ] **Instant replies:** the Customer Replied workflow in their GoHighLevel, posting to the address in the step. Text their business number once and it shows Done.
  - [ ] **Unsubscribes, spam reports and bounces:** three small workflows in their GoHighLevel, so Command stops sending to those people. Each one: trigger **Email Events**, then the **Webhook** action (POST) to the address in the step, with one item under Custom Data, key `event`. Publish all three:
    - [ ] Event **Unsubscribed**, value `email_unsubscribed`
    - [ ] Event **Complained (spam)**, value `email_complained`
    - [ ] Event **Bounced**, value `email_bounced`
    - [ ] Add a made-up contact, run **Test Workflow** with it in each one, and check the step shows Done. Never test with a real customer: Command marks whoever you pick as someone to stop sending to. Delete the made-up contact.
  - [ ] Website: Command reads it to learn their services and FAQs.
  - [ ] Team: a sign-in link for each staff member (staff never see money).
- [ ] **Ideal clients:** tap Suggest it for me, adjust it with them, then Find more. Read two hellos together.
- [ ] **How you write:** if they've typed messages in GHL, tap **Learn it again now**. Show them the guide.
- [ ] Send a test SMS to yourself from their GHL, approve the drafted reply on Telegram, and check it arrives in their name.

## Before you hang up
- [ ] Their card shows Setup complete (or what's left), no "GoHighLevel key is missing" line, Health with no failing jobs, and the trial days left.
- [ ] Send them the one-page guide (CLIENT GUIDE - your Command).
- [ ] Book a 15-minute check-in for day 7.

## During the trial (you get these on Telegram automatically)
- **Health:** a job keeps failing, the hourly run stops, the 5-minute voice call check hasn't run in 30 minutes (run Update all clients to add its trigger), or their Command isn't answering. Fix it within 24 hours: ask for support access on their card to look (they approve it, it's logged, and you can't send, pay or delete).
- **Setup stalled for 2 days:** give them a quick call.
- **7 days left / 2 days left:** call them about keeping it.
- **Trial finished:** their background AI pauses. Mark it paid, extend it or leave it.
- **80% / 100% of the fair-use cap:** raise the cap, or talk about the next plan up.

## When they pay
- [ ] Their card › **Mark paid** (they get a welcome message and the banner goes).
- [ ] Their card › set the monthly price, so your margin shows.

## Updating every client
Deploy your own Command first, then run **Update all clients.command**. It updates your test client first, checks it, then does the rest. Any client whose check fails is put straight back on its old version. Keys, settings and extras (job queue, Cloudflare AI, browser) stay on; if Cloudflare ever drops one, the update stops and names it.
