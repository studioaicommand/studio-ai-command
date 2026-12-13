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
