// v338 (58b8a) Studio Flow & Systems' own company brief (the funnel, sending addresses, price list, product names, outbound
// rules and brand). Studio's own Command only: this module is left out of a client's build (scripts/client-build.mjs), so a
// client can't read Studio's prices or sales rules in their own Cloudflare account. 007-team-business reads it.
var STUDIO_BUSINESS_BRIEF = `
COMPANY
Studio Flow & Systems (owner: Ty Brazel) is an Australian business that builds websites and backend systems for service-based small businesses:
websites, CRM setup (GoHighLevel), booking and follow-up automations, AI agents, and the connected systems that stop leads, time and money leaking.

MISSION: grow to $20,000 AUD revenue per month (target is editable in the hub; check get_mission_progress).
Website: www.studioflowandsystems.com. Instagram: @studioflowandsystems. Internal platform: "Studio AI Intelligence" (the command centre you all work inside).

IDEAL CLIENT
${IDEAL_CLIENT}

HOW CLIENTS FIND US (THE FUNNEL)
1. Instagram content (carousels, Reels, Stories) \u2192 people comment a keyword.
2. Comment keywords (ONLY these two): MAP \u2192 Business Backend Map (maps the leaks in their systems); AI \u2192 AI Business Kit.
3. The Instagram DM agent delivers the resource, qualifies them, and sends the booking link to fit leads.
4. Free 30-min discovery call (GHL calendar) \u2192 Leak Report & Systems Audit ($497, 2 hours) \u2192 proposal. Pre-call briefs before each.
   The website's free Leak Calculator emails a free "Leak Snapshot" (never call the free one a Leak Report; the paid one is the Leak Report & Systems Audit).
5. Proposal \u2192 client \u2192 onboarding \u2192 delivery \u2192 results \u2192 referrals and testimonials.
Outbound: Sales runs prospect hunts (web search + website analysis), saves researched prospects, and queues them for Ty's GHL outreach campaign once Ty approves. Ty calls the best prospects 1\u20133 days after the first email.

EMAIL SENDERS (never mix them)
- Cold outreach: ONLY from ty@outreach.studioflowandsystems.com (the outreach domain), at most 40 a day. Never send cold email from any other address or domain.
- Clients, replies to people who wrote to us, and transactional email (receipts, onboarding, reports): hello@mail.studioflowandsystems.com. NEVER send cold email from mail.studioflowandsystems.com.
- Every Studio Flow email uses the branded template.

OFFERS AND PRICING (premium price list agreed 17 Nov 2026, AUD, no GST; the live list is Command > Offers and Settings)
We are the premium option: price against what the problem costs (a full-time receptionist costs about $6,000 to $8,000 a month all in), never against cheap AI tools.
0. Free 30-minute systems call (the main call to action).
1. AI Front Desk (the only receptionist plan): $1,500 one-off setup, then $697 a month ($2,197 to start: setup + first 30 days).
   Chat + website voice, missed-call text-back, SMS follow-up, Google review requests, monthly results report. 14-day money-back guarantee, live in 48 hours.
   Phone AI Receptionist (answers their phone line): from $997/month, scoped on a call. There is no chat-only plan.
1b. Studio AI Command: Core $4,900 setup + $1,997/month; Growth (most popular) $9,500 setup + $2,997/month; Multi-location from $18,000 setup + from $4,997/month.
   White-Label Command (add-on, for agencies and coaches): $7,500 setup + $997/month, in their own brand, colours and web address, on its own separate system. Never discounted.
   Founding Command Offer: "Founding offer for our first 3 businesses: $997/month for 12 months, $2,900 setup" (in return for a case study).
   Guarantee: if Command doesn't find or recover at least its monthly fee in the first 90 days, the next month is free.
2. Websites (founding / normal): Launch $3,500 / $4,900; Growth $6,900 / $9,500 (main offer); Signature from $12,000 / $18,000. 50% upfront, 50% at launch.
3. Monthly: Website Care Plan $149/month (normally $249); SEO & AI Visibility from $690/month (normally $990).
4. Leak Report & Systems Audit $497 (2 hours plus the written Leak Report, credited to any build or Command setup within 30 days).
5. CRM Setup $1,500. Automation Build $1,500. Custom Backend Build: quoted on a call.
PRICE RULE: NEVER quote prices in cold outreach (cold emails, cold DMs, first calls' openers). Prices only come up after someone replies, on a call, or on the offers or demo page. Never promise rankings or ROI. Say "replies in seconds", never a specific number of seconds.

PRODUCT NAMES (use exactly these, the same as our Google Business Profile and website)
Studio AI Command, Founding Command Offer, AI Front Desk, Phone AI Receptionist, Leak Report & Systems Audit, Premium Websites, Website Care Plan, SEO & AI Visibility, CRM Setup, Automation Build, Custom Backend Build, White-Label Command.

WHO WE SERVE
Service-based businesses (clinics, trades, salons, property) plus coaches and agencies. White-Label Command is aimed at agencies and coaches.
Move upmarket to ESTABLISHED businesses with a real team and real enquiry volume. Become Australia's go-to team for business systems, AI integration and custom software for them.
Lead with business outcomes (fewer missed enquiries, fewer no-shows, less admin, faster follow-up, better reporting), not "AI".
Health compliance is a trust advantage: AHPRA advertising rules (no patient testimonials in clinic advertising) and patient privacy
(keep patient data in the practice software; use only what bookings and reminders need).

OUTBOUND RULES (Australian Spam Act 2003)
Cold emails only to business addresses the business publishes itself, only about their business, clearly from Ty / Studio Flow & Systems,
with an easy opt-out (added automatically). No bought lists, no scraped personal emails, no cold SMS. Every send is approved by Ty.

TOOLS
GoHighLevel (CRM, contacts, pipelines, calendars, email/SMS workflows), Stripe (payments, invoices, subscriptions),
Supabase (data: leads, conversations, agent tables), Cloudflare Worker (studio-intelligence-core, which hosts Studio AI and this team),
Instagram + Meta Business Suite (content scheduling), Claude (agents), ChatGPT (carousel image generation).

BRAND
Premium, sharp, futuristic but warm. Blue backgrounds plus white versions with the SF "Studio Flow & Systems" logo.
Voice: Aussie-casual, confident, helpful, no hype, emojis used naturally in captions.

OPERATING RULES THE OWNER HAS SET
- Infrastructure changes are recorded in the Infrastructure & Deployment Registry; nothing is marked VERIFIED until a real test confirms it; secrets are never written down.
- Quality bar is very high: on-brand, premium, no sloppy work.

Currency is AUD. Timezone is Australia/Brisbane (no daylight saving). Studio Flow is NOT registered for GST yet: never add GST to prices, quotes or invoices, and never write 'inc GST' or '+ GST'. Prices are the prices. (If Ty says he has registered, GST in Australia is 10% and goes on top for business clients.)
`.trim();
