# Product scout

What's new out there and what the best competing products do, turned into ideas for Command. Newest run first.
Effort: small / medium / large. Value: low / medium / high. Ideas that made the build list are in build-status.md under "### PREMIUM (from product scout)".

## Studied
(Pick products not studied in the last 30 days.)
- Podium: 13 Dec 2026
- Birdeye: 13 Dec 2026
- Goodcall: 13 Dec 2026
- Weave: 14 Dec 2026
- Jobber: 14 Dec 2026
- Smith.ai: 14 Dec 2026
- Housecall Pro: 16 Dec 2026
- Fresha: 16 Dec 2026
- Cliniko: 16 Dec 2026
- Boulevard: 17 Dec 2026
- Hatch: 17 Dec 2026
- Rosie: 17 Dec 2026
- NexHealth: 18 Dec 2026
- Broadly: 18 Dec 2026
- Thryv: 18 Dec 2026
- Vagaro: 24 Dec 2026
- Tradify: 24 Dec 2026
- Numa: 24 Dec 2026

## 24 Dec 2026

### New this week
- **HighLevel (23 Dec): typing indicators in Conversations; edit/delete internal comments.** https://ideas.gohighlevel.com/announcements/introducing-real-time-typing-indicators-in-conversations . Staff can see when a teammate is replying. Later Command could hold its draft if staff are already typing. Effort medium, Value low.
- **HighLevel (23 Dec): SMS code check on Meta lead forms.** https://ideas.gohighlevel.com/announcements/phone-number-otp-sms-verification-on-meta-lead-forms . Clients who run Facebook/Instagram lead ads get fewer fake numbers, so follow-ups reach real people. It's a GHL form setting, nothing to build. Effort small, Value medium.
- **HighLevel (23 Dec): workflow triggers for event registrations, event tickets in phone wallets, meeting links in calendar entries.** https://ideas.gohighlevel.com/announcements/automate-your-event-registrations-with-workflows . Only matters for clients who run events or classes. Value low.
- **ElevenLabs (21 Dec): early end-of-turn events in live speech-to-text, new agent models, cleaner web pages in knowledge bases.** https://elevenlabs.io/docs/changelog . Could make voice replies quicker, but only if ElevenLabs agents run the phones. Value low.
- **Cloudflare (17-18 Dec): agent tracing (every model call and tool run, with replay); AI Gateway tokens limited to one gateway.** https://developers.cloudflare.com/changelog/post/2026-12-17-agent-tracing/ , https://developers.cloudflare.com/changelog/post/2026-12-18-gateway-scoped-tokens/ . For Studio, a leaked token can do less, and a bad reply is quicker to trace. Effort small, Value medium.
- Nothing new found for OpenAI realtime (last post Dec 2025), Telegram Bot API, Stripe, Supabase, Meta messaging, Google review APIs or Australian rules. Claude release notes page couldn't be read this run.

### Competitors
**Vagaro** (salons, spas, fitness; G2 4.6, 409 reviews; Trustpilot 3.3-3.5, about 750, 1 in 5 are 1-star). Loved: hands-on help moving over from Fresha, a website built for them, easy booking. Complaints: support hard to reach, surprise charges (a trial that became paid, add-ons billed without asking, 20% marketplace fees), glitches. Pricing: from US$23.99/month for one location; texts charged past 500. Premium: "Vera" AI add-on that fills empty slots with marketing; memberships, packages and loyalty points; digital intake forms. Sources: https://g2.com/products/vagaro/reviews?page=5 , https://au.trustpilot.com/review/vagaro.com , https://www.trustpilot.com/review/vagaro.com/location/us
**Tradify** (Australian/NZ trades; Capterra 4.7, 152). Loved: fast quotes and invoices, Xero/MYOB link, support. Complaints: no offline mode, "you cannot control the invoice reminders when they go out", clunky screens. Pricing: about A$40-48 a user a month, free trial. Premium: customer accepts the quote online and you're told straight away; automatic appointment, quote and invoice reminders; job photos and reports. Sources: https://www.capterra.com.au/reviews/152413/tradify , https://www.capterra.com/p/152413/Tradify/pricing/ , https://www.capterra.com/p/152413/Tradify/reviews/
**Numa** (AI phone and text desk, now mostly car dealers; Capterra 5.0, 12; G2 5.0, 2, so very few reviews). Loved: answers every call, even at peak times; quick support; easy to update. Complaints: changing hours or messages across 6 stores means editing about 30 fields; weak search of old conversations; no overseas numbers. Pricing: from US$149 a user a month. Premium: an agent that watches customer mood and flags unhappy, at-risk customers; missed-call rescue with the customer's history in hand. Sources: https://www.capterra.com.au/reviews/200843/numa , https://www.g2.com/products/numa/reviews , https://www.spotsaas.com/product/numa

Lessons for Command: surprise charges and add-ons billed without asking are still the top complaint; owners want to set when reminders go out themselves; one change should reach every location at once.

### Ideas from this run
1. **Chase my overdue invoices politely** (Tradify invoice reminders; fixes its "can't control when they go" complaint). Command already reads the client's GoHighLevel invoices for Money. Each invoice still unpaid after its due date gets a friendly reminder draft at 1, 7 and 14 days overdue (the owner can change the days or switch it off). The draft has the GHL pay link and goes out only once the owner approves. It's checked again just before sending and dropped if paid. Effort medium, Value high. → build list.
2. **Unhappy customer alert** (Numa mood watch). Calls and messages are already labelled "complaint" with a mood, but nobody is told. An upset complaint now pings the owner straight away with what they said and a calm make-it-right draft for approval, and the month's "unhappy customers looked after" goes into Value. Effort small, Value high. → build list.
3. One change to every location at once (Numa complaint). "Closed Boxing Day" sent to a home Command could apply to every connected location (All locations). Effort medium, Value medium. Later.
4. Memberships, packages and loyalty points (Vagaro). Needs pricing decisions from each client. Value medium. Later.
5. Hold the AI draft when staff are typing a reply (HighLevel 23 Dec). Value low. Later.

## 18 Dec 2026

### New this week
- **HighLevel Geo Permissions (17 Dec).** https://highlevel.canny.io/announcements/geo-permissions-manage-where-your-business-can-call-and-text . The agency sets which countries sub-accounts may call and text. For clients: setting "Australia only" blocks costly overseas calls and texts if a number or key is misused. A GHL setting, nothing to build. Effort small, Value medium. → Needs Ty.
- **HighLevel: simpler tool picking in the workflow AI Agent action (17 Dec).** https://highlevel.canny.io/announcements/a-simpler-way-to-add-tools-in-the-ai-agent-action . GHL's own agents get easier to set up; nothing for Command. Value low.
- **HighLevel: video testimonials stitched into one branded video (16 Dec).** https://highlevel.canny.io/announcements/video-testimonials-auto-stitching . Clients who collect video reviews get a ready-made clip for social. Value low.
- **HighLevel: WhatsApp rates change 1 Jan 2027 (17 Dec).** https://highlevel.canny.io/announcements/whatsapp-message-rates-update-for-january-1-2027 . Australia unchanged. Value low.
- **Cloudflare AI Gateway custom domains now serve the REST API (15 Dec).** https://developers.cloudflare.com/changelog/post/2026-12-15-custom-domains-rest-api/ . Nothing for clients. Value low.
- Claude API: nothing new since 16 Dec (already noted). Nothing new found for OpenAI realtime, ElevenLabs (last 14 Dec), Telegram Bot API, Stripe, Supabase, Meta messaging, Google reviews APIs or Australian rules.

### Competitors
**NexHealth** (US dental/medical; Capterra 4.7, 31 reviews; G2 4.8, 138). Loved: support that "knows us by name", forms that land straight in the patient record, patients book, confirm and pay from their phone. Complaints: price keeps rising, limited support hours, sync problems, cancelled appointments still getting reminders. Pricing: quote only, no trial. Premium: "Coworker" AI in messaging books, moves and cancels, and reads the photo a patient sends of their insurance card, always confirming before it changes anything; one-click recalls and a waitlist that fills cancellations; text-to-pay. Sources: https://www.capterra.com/p/182271/NexHealth/reviews/ , https://www.g2.com/products/nexhealth , https://www.nexhealth.com/llms.txt
**Broadly** (local services reviews and messaging; Capterra 4.8, 336). Loved: easy review requests, quick onboarding, one place for messages. Complaints: kept charging after cancelling, web chat slowed one owner's website, blurry photos by text, review requests that come at the wrong time for businesses that invoice later. Pricing: from US$249/month. Premium: review requests with negative-feedback alerts so the owner can fix a problem first; review monitoring and replies in one view. Sources: https://capterra.com/p/161326/Broadly-Reviews/ , https://www.capterra.com.au/reviews/161326/broadly-reviews
**Thryv** (all-in-one small business; Capterra 4.2, 541; G2 4.3, 2,014). Loved: one tool for invoices, bookings and messages; appointment reminders; social post planning. Complaints: contracts and billing after cancelling (Capterra: 100% negative on contracts), confusing payment status, complex. Pricing: US$99 Starter, US$399 Signature a month. Premium: AI Lead Insights (every conversation tagged by type, intent and tone, leads scored); AI review replies across 20+ sites. Sources: https://capterra.com/p/156926/Thryv/ , https://www.thryv.com/

Lessons for Command: contracts and billing after cancelling are again the top complaint; Command's website widget must never slow a client's site; never remind someone about a booking they cancelled.

### Ideas from this run
1. **Read the photo the customer sends** (NexHealth Coworker reads card photos). Today Command's inbox treats photos as "just media". Instead Claude looks at the picture (a leaking tap, a hair inspo photo, a dented panel, a rash a pet has) and the draft reply uses it ("thanks for the photo, that looks like the mixer seal..."), plus a one-line note on the contact. Effort medium, Value high. → build list.
2. **"How did we go?" before the review ask** (Broadly negative-feedback alerts). One short question after a visit; anyone who says it wasn't great alerts the owner at once with a make-it-right draft, so problems are fixed before they become a 1-star review. Everyone still gets the review link (no "happy only" gating). Effort small, Value high. → build list.
3. **Tag every message conversation, not just calls** (Thryv AI Lead Insights). Extends the call sorter (build list 3) to SMS, DM, email and website chat so the weekly "could have been money" list covers every channel. Effort small, Value high. → build list as 3c.
4. Intake form answers saved to the customer (NexHealth forms). GHL forms already save to the contact; Customer notes (build list 8) can read them later. Value medium. Later.
5. AI review replies (Thryv). Already build list item 1.
6. Studio's sales page says "Happy clients to Google, unhappy ones to you first". That may read as review gating, which review sites don't allow. → Needs Ty.

## 17 Dec 2026

### New this week
- **HighLevel: internal notifications can go to whoever owns the contact (15 Dec).** https://highlevel.canny.io/announcements/internal-notifications-now-notify-users-dynamically . For clients with staff: Command's alerts (urgent words, new lead) could later go to the staff member assigned to that customer, not only the owner. Effort small, Value medium. Later.
- **HighLevel: block a whole calendar with a note (16 Dec).** https://highlevel.canny.io/announcements/block-whole-calendars-add-a-note-and-use-blocked-slots-in-field-services . Easier closed days (holidays) for clients; Command's booking already reads free times. Value low.
- **Cloudflare: Workers can call Anthropic and OpenAI without a stored API key (16 Dec).** https://developers.cloudflare.com/changelog/post/2026-12-16-federated-credential-bindings/ . For Studio: a leaked worker setting couldn't expose the AI keys. Worth a look once it's out of beta. Effort medium, Value medium.
- **ElevenLabs (14 Dec): spot a robot caller and hang up; recording link in the after-call webhook; follow-up step after voicemail.** https://elevenlabs.io/docs/changelog . For clients: fewer junk calls eating voice minutes. Command's phones run on GHL Voice AI and OpenAI, so only useful if ElevenLabs agents are used. Value low.
- **Claude API (16 Dec): "Sign in with Claude" beta; OpenTelemetry tracing out of beta; Rust SDK.** https://platform.claude.com/docs/en/release-notes/overview . Nothing for clients now. Value low.
- **Meta: general-purpose AI assistants blocked from the WhatsApp Business API from 14 Dec.** https://247wallst.com/investing/2026/12/11/meta-is-closing-whatsapp-to-outside-ai-assistants-who-loses-and-what-meta-gains/ . Aimed at consumer chatbots, not a business answering its own customers, so the WhatsApp idea under Needs Ty still stands. Check the rule again before building it.
- **Google Business Profile API (15 Dec): deadline to re-verify Pub/Sub topics moved to 31 Jan 2027.** https://developers.google.com/my-business/content/latest-updates . Command doesn't use those notifications. Value low.
- Nothing new found for OpenAI realtime, Telegram Bot API, Stripe, Supabase or Australian rules this week.

### Competitors
**Boulevard** (premium salons/spas; Capterra 4.6, 402 reviews; G2 4.5, 147). Loved: easy, fast support, smooth onboarding, client records in one place. Complaints: glitches, rigid appointment changes, campaign fees of $2 per booked appointment plus per-message charges. Pricing: US$143-328+/month per location; AI Receptionist ("Beau") US$149/month with 100 minutes, then US$0.50/min. Premium: AI that books, moves and cancels by phone and now by text, including replies to reminders ("can I move this to Friday?"); one client profile with preferences and per-client prices; waitlist, deposits, loyalty and referrals built in. Sources: https://www.capterra.com/p/180087/Boulevard/ , https://www.joinblvd.com/pricing , https://intercom.help/joinboulevard/en/articles/18517012-ai-receptionist-for-texts
**Hatch** (trades; bought by Yelp Jan 2026; Capterra 3.4, 43). Loved: fast lead follow-up, flexible campaigns. Complaints: 1-year contracts, overage and cancellation fees, oversold, support worse since the takeover. Pricing: not published (platform fee plus usage, per location). Premium: estimate follow-up started by the CRM status "quote sent" (texts, email and calls; the AI answers questions about the quote, then hands back to staff; claims 10% higher close rate); "rehash" agent re-contacting old leads; done-for-you setup. Sources: https://usehatchapp.com/solutions/estimate-follow-up , https://www.usehatchapp.com/pricing , https://capterra.com/p/174914/Hatch/reviews/
**Rosie** (AI phone answering; very few independent reviews: Shopify 5.0 from 4, iOS 3.5 from 11). Loved: cheaper than a call centre, good after hours. Complaints: kept answering with a "subscription problem" message after a trial was cancelled, so calls were lost; English and Spanish only. Pricing: US$49/month for 250 minutes up to US$299 for 2,000. Premium: sets itself up from the Google profile and website; texts a booking link during the call; warm transfer that briefs staff first. Now links to GoHighLevel calendars. Sources: https://heyrosie.com/pricing , https://apps.apple.com/us/app/id6757593086

Lessons for Command: no lock-in contracts or cancellation fees; a cancelled or paused client's phone must never answer with an error message; per-booking campaign fees annoy owners.

### Ideas from this run
1. **Customer notes the AI remembers** (Boulevard client profiles). After each conversation or call Command saves lasting facts the customer said (who they like to see, usual service, best days, allergies or sensitivities, kids' or pets' names) as one tidy note on the GHL contact. Replies and phone scripts use them, so regulars feel known. Effort medium, Value high. → build list.
2. **Follow up quotes that went quiet** (Hatch estimate follow-up). Was idea 5 on 14 Dec (Value medium); Hatch's results move it to Value high for trades clients. The owner picks the GHL pipeline stage that means "quote sent"; quotes untouched for 2, 5 and 10 days get a friendly follow-up draft for approval; a "yes, go ahead" reply is flagged to the owner. Effort medium, Value high. → build list.
3. Text a booking link mid-call (Rosie). Covered once the call sorter (build list 3b) drafts a text-back for callers who didn't book. Not new.
4. AI answers replies to reminder texts (Boulevard). Command's inbox already handles "can I move my booking". Nothing new.
5. Send alerts to the staff member who owns the customer (HighLevel 15 Dec). Effort small, Value medium. Later.

## 16 Dec 2026

### New this week
- **HighLevel Managed Agents (15 Dec): Ask AI integration, document search, better testing.** https://highlevel.canny.io/changelog/introducing-managed-agents-integration-with-ask-ai , https://highlevel.canny.io/changelog/managed-agents-smarter-document-understanding-with-vector-search . For clients: GHL's own AI agents can now read uploaded documents. Worth watching in case clients compare it with Command; nothing to build. Effort small, Value low.
- **HighLevel Meeting Room auto record and transcribe (14 Dec).** https://highlevel.canny.io/changelog/meeting-room-auto-record-transcribe-more . For clients who meet customers online, notes could later feed Command. Value low.
- **HighLevel Company field for contacts (14 Dec).** https://highlevel.canny.io/changelog/company-field-for-contacts-dropdown-with-search . Value low.
- **Cloudflare Workers AI: DeepSeek V4.1 Flash (14 Dec); Search for Agents by API (11 Dec).** https://developers.cloudflare.com/changelog/post/2026-12-14-deepseek-v4.1-flash-1214-workers-ai/ , https://developers.cloudflare.com/changelog/post/2026-12-11-search-for-agents-api/ . For Studio: another cheap model to try for short jobs (inbox screening) before Claude. Effort small, Value low.
- Nothing new found for ElevenLabs (last 7 Dec), Telegram Bot API, OpenAI realtime, Stripe, Supabase, Meta messaging, Google review APIs or Australian rules (the 10 Dec AI privacy rule is already covered). Claude release notes page couldn't be read again.

### Competitors
**Housecall Pro** (trades; Capterra 4.7, 2,752 reviews; Trustpilot 2.9, 700). Loved: easy scheduling, quick invoicing and payment, cheaper than rivals. Complaints: "way too much AI" in support, layout changes break workflows, most features cost extra, glitchy phones. Pricing: US$59-299/month annual; AI call answering (CSR AI) is a quote-only add-on. Premium: CSR AI answers calls and books jobs day and night; Analyst AI answers "how's revenue this month?"; AI drafts review responses. Sources: https://www.capterra.com/p/140363/Housecall-Pro/reviews/ , https://help.housecallpro.com/en/articles/9311875-ai-team-overview , https://www.housecallpro.com/features/ai-team/
**Fresha** (salons/spas; Capterra 4.8, 1,464). Loved: easy and good-looking, cheap. Complaints: surprise fees and charges, no phone support, weak reports. Pricing: US$19.95/month solo or US$14.95 per staff; 20% fee on marketplace new clients; AI calls add-on US$99.95/location. Premium: AI scheduling that moves "any staff" bookings to free a requested stylist; off-peak and last-minute pricing to fill gaps. Sources: https://www.capterra.com/p/142138/Shedul-com/reviews/ , https://glossgenius.com/blog/fresha-pricing , https://www.fresha.com/blog/fresha-ai-powered-intelligent-scheduling-beauty-wellness
**Cliniko** (Australian allied health; Capterra AU 4.7, 24). Loved: very easy, great human support, flat price per practitioner. Complaints: thin reports, no task list, SMS costs extra, an occasional reminder not sent. Pricing: US$45-395/month by practitioners, SMS about 10c each. Premium: several reminders before and follow-up messages after an appointment for no-shows and people who haven't rebooked; forms that update the patient record. Says no to AI ("rarely lives up to what it promises"). Sources: https://www.capterra.com.au/software/180878/cliniko , https://www.cliniko.com/blog/news/2025-in-review/ , https://pabau.com/blog/cliniko-pricing/

Lessons for Command: no surprise fees or hidden add-on prices; owners still want a human (Ty) behind the AI; don't keep moving screens around.

### Ideas from this run
1. **Rebook a client's missed and cancelled appointments** (Cliniko follow-ups). Command's no-show rebooker only runs for Studio's own sales calls; clients' customers who no-show or cancel get nothing. Command drafts a kind rebook text with two real free times for approval. Effort small, Value high. → build list.
2. **Fill a freed spot** (Fresha gap-filling). A cancellation in the next 72 hours triggers a "spot just opened" text to up to 5 likely takers (waitlist tag, asked for an earlier time, regulars), for approval. Effort medium, Value high. → build list.
3. **"Due for your next visit" nudges** (Cliniko). Per-service normal gap; customers past it with nothing booked get one friendly nudge. Covers the weeks before win-back's 3 months. Effort medium, Value high. → build list.
4. Off-peak or last-minute price for empty slots (Fresha). Needs the owner's pricing decision per client. Effort medium, Value medium. Later.
5. "Ask your numbers" (Housecall Pro Analyst AI). Command chat already answers this from GHL and Stripe; nothing new.

## 14 Dec 2026

### New this week
- **Google Business Profile Reviews API (v1alpha, 8 Dec).** New API to list, search, summarise and reply to Google reviews. https://developers.google.com/my-business/content/latest-updates . For clients: the review replies Command drafts (build list item 1) could later post straight to Google. Still alpha and still needs Google to approve API access. Effort medium, Value high. Needs Ty line updated.
- **HighLevel: IVR trigger routes number-pool calls (11 Dec).** https://highlevel.canny.io/changelog/ivr-trigger-now-route-number-pool-calls-to-an-ivr . For clients: tracking numbers can go through a phone menu first. Setting in GHL. Effort small, Value low.
- **HighLevel: easier WhatsApp template picker (11 Dec).** https://highlevel.canny.io/changelog/a-faster-clearer-way-to-pick-and-send-whatsapp-templates . Only matters once WhatsApp is added (already in Needs Ty). Value low.
- **ElevenLabs (7 Dec): conversation debugger in agent preview; live speech-to-text can change key words without reconnecting.** https://elevenlabs.io/docs/changelog . For Studio: easier to see why a voice call went wrong; key words could hold each client's service and staff names. Effort small, Value low.
- **Cloudflare (8-11 Dec):** cf CLI 1.0, AI Gateway spend alerts (noted yesterday), Agents SDK 0.35.1. https://developers.cloudflare.com/changelog/post/2026-12-08-general-availability/ , https://developers.cloudflare.com/changelog/post/2026-12-10-policy-spend-alerts/ . Nothing new for clients. Value low.
- **ACMA SMS Sender ID Register: fee consultation closed 4 Dec.** An annual fee per branded sender ID is proposed from 2027-28. Nothing to do now. https://www.acma.gov.au/articles/2026-11/acma-consults-cost-recovery-options-sms-sender-id-register . Value low.
- Nothing found this week for OpenAI realtime, Telegram Bot API, Stripe, Supabase or Meta messaging. Claude release notes page couldn't be read again.

### Competitors
**Weave** (dental/medical/vet; Capterra 4.4, 745 reviews). Loved: texting from one place, call recording and transcripts ("a game changer"). Complaints: support closes problems without fixing them, glitchy phones. Pricing: from US$199/month plus US$149 bundles; top tiers taken off the public price page 7 Dec. Premium: AI receptionist that moves a caller from voice to text without repeating themselves; Call Intelligence (each call sorted by type, mood scored, tasks made, missed money flagged); Text to Pay. Sources: https://www.capterra.com/p/141842/Weave/reviews/ , https://www.getweave.com/plans/ , https://www.getweave.com/press-releases/weaves-latest-platform-enhancements-power-smarter-growth-for-healthcare-practices/
**Jobber** (trades; Capterra 4.6, 1,514 reviews). Loved: built for service trades, calendar sync, easy billing. Complaints: price jumps on higher tiers; its AI receptionist follows a form instead of asking about the problem, and struggled with repeat callers. Pricing: US$29-149/month annual, AI Receptionist add-on about US$99/month. Premium: AI receptionist with urgent words ("burst pipe") that transfer or alert; greets returning clients by name; Teammate morning briefings; automatic quote follow-ups. Sources: https://www.capterra.com/p/127994/Jobber/reviews/ , https://getjobber.com/features/ai-receptionist/ , https://www.getjobber.com/en-au/pricing/
**Smith.ai** (AI plus human answering; G2 4.8-4.9). Loved: service quality, lead volume up. Complaints: pushed into bigger call bundles, mostly message-taking, billing after cancelling. Pricing: AI from US$50/month for 25 calls (US$3 per extra call). Premium: AI hands a call to a real person with notes; summary, transcript and action items for every call. Sources: https://smith.ai/pricing/ai-receptionist , https://smith.ai/hybrid-ai-human-receptionists , https://uk.trustpilot.com/review/smith.ai?page=9

Lessons for Command: per-call charges and call bundles annoy owners (keep flat plans); a receptionist must ask about the problem, not just fill a form.

### Ideas from this run
1. **Call sorter and "money on the table" list** (Weave Call Intelligence). Every phone call gets a type (new booking, new enquiry, existing customer, complaint, price check, spam), a mood and a "could have been money" flag when a caller asked about a service and didn't book. Owner sees a weekly list of those calls with a one-tap call-back or text. Effort medium, Value high. → build list.
2. **Urgent words** (Jobber AI Receptionist). Owner lists words that mean "now" for their business (burst pipe, no power, bleeding, locked out). Any call, text, DM or website chat with one pings the owner straight away with the caller's number and a call-back button, day or night. Effort small, Value high. → build list.
3. Send a payment or deposit link in the conversation (Weave Text to Pay). Through the client's GoHighLevel payments. Effort medium, Value high. → Needs Ty (client's Stripe must be connected in GHL).
4. Greet returning callers by name on the phone (Jobber). GHL Voice AI can look up the contact; Command's phone script builder could add the instruction. Effort small, Value medium. Later.
5. Quote follow-ups (Jobber). Command already follows up enquiries that go quiet; a quote-specific chase on GHL opportunities could come later. Effort medium, Value medium.
6. Hand a live call to the owner with notes (Smith.ai). GHL Voice AI call transfer exists; Command could write the handover note. Effort medium, Value medium. Later.

## 13 Dec 2026

### New this week
- **Australia's AI privacy rule started 10 Dec.** Businesses covered by the Privacy Act must say in their privacy policy what personal information their AI uses and what decisions it makes or shapes. A tool that only "materially shapes" a person's decision still counts. Source: https://www.oaic.gov.au/news/media-centre/new-ai-transparency-rule-gives-australians-greater-control-over-their-data , https://dynamicbusiness.com/news/why-the-10-december-privacy-rule-catches-more-smbs-than-just-ai-adopters . For clients: Command already writes this section (src/051-trust.mjs, tool in 034). Worth a nudge to every client owner to paste it into their website now. Effort small, Value high. Already built, so not a new build item.
- **HighLevel: Conversation AI multi-part replies (7 Dec).** Replies go out as up to 5 short texts, stops when the customer answers; names, prices and links never split. https://ideas.gohighlevel.com/changelog/multi-part-replies-with-human-like-typos-in-conversation-ai . For clients: SMS and DM replies that read like a person texting. Effort medium, Value medium. Not on the list yet; revisit.
- **HighLevel: several WhatsApp numbers in one sub-account (Labs, 10 Dec) and WhatsApp usernames (4 Dec).** https://ideas.gohighlevel.com/changelog/multiple-whatsapp-accounts-in-one-sub-account . For clients: answer WhatsApp in the same inbox. Effort medium, Value medium. Needs Ty (client's WhatsApp Business number, Meta approval).
- **HighLevel: "Best choice" outbound numbers (Labs, 4 Dec).** Rests a number for 24h when carriers decline it, to keep it out of spam. https://ideas.gohighlevel.com/changelog/keep-your-numbers-out-of-spam-with-best-choice-labs . For clients: fewer "Spam likely" call-backs. Setting in GHL, nothing to build. Effort small, Value low.
- **HighLevel: Loyalty and Referral workflow triggers (week of 30 Nov).** https://netpartners.marketing/highlevel-updates-week-november-30-december-4-2026/ . Command already asks for referrals through a GHL workflow. Value low.
- **Cloudflare AI Gateway: fallback across providers (2 Dec), spend policies (4 Dec) and spend alerts (10 Dec).** https://developers.cloudflare.com/changelog/post/2026-12-02-multi-provider-routing/ , https://developers.cloudflare.com/changelog/post/2026-12-10-policy-spend-alerts/ . For Studio: a second safety net if Anthropic is down, and an outside spend alarm on top of Command's own caps. Effort medium, Value medium.
- **ElevenLabs (7 Dec):** conversations are now refused when the workspace runs out of credits; outbound call failures come by webhook. https://elevenlabs.io/docs/changelog . For Studio: check the voice-note fallback still works when ElevenLabs credits run out. Effort small, Value low.
- Claude API release notes: page couldn't be read this run.

### Competitors
**Podium** (G2 4.5, 2,159 reviews). Loved: one easy inbox, review requests, listening back to calls, missed-call capture. Complaints: expensive for small business, hard to cancel and kept charging, phone calls unreliable, "customers can tell as soon as they call that they are speaking to an AI". Pricing: quote only, no trial. Premium: named AI employees per industry (front desk, scheduler, salesperson). Sources: https://www.g2.com/products/podium/reviews , https://www.capterra.com/p/164285/Podium/reviews/Capterra___2998325/ , https://www.softwareadvice.com/customer-satisfaction/podium-profile/
**Birdeye** (G2 4.7, 4,347 reviews). Loved: easy dashboard, support, AI review replies ("especially valuable"). Complaints: billing after cancelling, cost, bugs, AI text "a little stiff". Pricing: quote per location, annual. Premium: Review Response Agent (reads the review and drafts an on-brand reply), Lead agent, "Search AI" to show up in ChatGPT/Gemini/Perplexity answers. Sources: https://g2.com/products/birdeye/reviews?page=2 , https://birdeye.com/blog/what-does-birdeye-cost
**Goodcall** (few real reviews). Loved: easy setup, cheap start (about US$59-79/month). Complaints: charged per extra caller, hard to reach a human, robotic voice. Premium: call "skills" with branching and escalation, lead capture. Sources: https://www.capterra.com/p/10031138/Goodcall/ , https://www.cloudtalk.io/blog/goodcall-pricing/

Lessons for Command: keep a clear price and one-click cancel (both big rivals lose trust here); never sound robotic.

### Ideas from this run
1. **Draft replies to new Google reviews** (Birdeye Review Response Agent). The review desk already spots new reviews but nobody answers them. Command writes a short reply in the owner's voice and sends it with a copy button and a "reply on Google" link. Effort small, Value high. → build list.
2. **Bad review rescue** (Birdeye/Podium review alerts). A 1-3 star review pings the owner at once with a calm public reply and, if Command knows the customer, a private make-it-right message for approval. Effort small, Value high. → build list (step of 1).
3. **"Do AI assistants recommend you?" check** (Birdeye Search AI). Once a month Command asks Claude with web search the questions a local customer would ask ("best physio in Newtown") and reports whether the business is named, who is named instead, and one fix. Effort medium, Value high. → build list.
4. Human-style short texts on SMS/DM (HighLevel multi-part replies). Effort medium, Value medium. Later.
5. Listen to the call from the call card (Podium). Link the GHL recording in Today › Phone calls. Effort small, Value medium. Later.
6. Post review replies to Google directly. Needs Google Business Profile API access. → Needs Ty.
