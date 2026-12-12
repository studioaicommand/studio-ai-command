# Product scout

What's new out there and what the best competing products do, turned into ideas for Command. Newest run first.
Effort: small / medium / large. Value: low / medium / high. Ideas that made the build list are in build-status.md under "### PREMIUM (from product scout)".

## Studied
(Pick products not studied in the last 30 days.)
- Podium: 13 Dec 2026
- Birdeye: 13 Dec 2026
- Goodcall: 13 Dec 2026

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
