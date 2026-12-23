// v354 (58b8b11) Studio's own sales wording, moved here from 034-team-tools so it never ships in a client's build:
// what Studio's cold emails sell (the Growth Pack, lost revenue, the full front desk, Studio Command) and how the first
// email is written, Studio's premium positioning and 10x rule, the manual-import tool's wording (Ty's sf-au-manual tags),
// the Case Study Writer's client wins, and the design team's Playball standard. On a client copy these are empty stubs:
// 034 falls back to plain wording (STUDIO_SALES_TEXT is {}), and their only other readers (029 hunt, 023 demo studio,
// 064 outreach fix, the /outreach route) are Studio-only too. It sits before 023 so the design team's and the critique
// panel's prompts really start with THE STANDARD (before v354 they read WSD_STANDARD before 034 had set it: "undefined").
var STUDIO_SALES_TEXT = {
  manual_imports: "Contacts Ty imported into GHL himself (tags starting sf-au-manual-) that haven't been reviewed yet: name, business, email, phone, website, import tag. Research each one like a hunt prospect (leak_scan their website, verify the email is published by the business), then save_prospect with ghl_contact_id and propose_campaign_enrol the ones that pass.",
  case_study_writer: "Turns client wins (Pure Life Force, LeakStop, Lady in Red) into short, specific case studies with numbers we can verify."
};
// ── v59: the Playball standard for the design team. ──
var WSD_STANDARD = `THE STANDARD (our benchmark demo: Playball Sunny Coast, studioflowandsystems.app/demo/playball-sunny-coast). Match its QUALITY, never its look. Every design must have:
1. Real photos everywhere: the hero, every service card, the split, the gallery. No empty image boxes, no plain gradient blocks, no big blank gaps between sections. If their photos are thin, ask for gen_images.
2. A headline in the business's own voice that a local customer would say out loud ("Sunny Coast kids, let's play!"), not corporate filler.
3. A tool that does the job for the visitor, built for THIS business: a finder (book a class / appointment / service by age, type or suburb with "Only 3 left" and "Join waitlist"), or a quote builder with sliders (how many, how big, when, where), or both.
4. The ways to buy, as clear cards with photos ("Four ways to get moving": classes, camps, parties, centres).
5. A founder section with the real person (their own photo only, never an AI face) when the site names them.
6. Local proof: suburbs, real review lines, a local FAQ answering what people actually ask.
7. The AI receptionist moment and a final CTA that books a call.
8. Fast to scan on a phone: short lines, big tap targets, nothing cut off.
`;
var WSD_STANDARD_CRIT = `\nJudge against THE STANDARD: photos in every visual section (no empty boxes or gradient blocks), a visitor tool built for this business (finder or quote builder), the ways-to-buy as photo cards, a founder section if the site names one, local proof and FAQ, booking CTA. Name any gap plainly in the issues, and write a lesson when a gap repeats.\n`;
// v151 What the cold emails sell. "growth_pack": their homepage concept, leak report and front desk demo (as before).
// "command": Studio AI Command, the team that runs the front desk and follow-up, with the live demo clinic to click through.
var OUT_PITCHES = { growth_pack: "Their Growth Pack", revenue_recovery: "Lost leads and past customers (more money in)", mix: "Both: Growth Pack and lost leads, alternating", command: "Studio AI Command (with the live demo)", front_desk: "Full front desk (AI receptionist, reviews, past clients)" };
// v221 "mix" alternates each hunt between the Growth Pack and the lost-leads offer, so Ty can see which gets more replies.
function outResolvePitch(p) {
  if (p !== "mix") return p;
  const h = Math.floor(Date.now() / 36e5);
  return h % 2 ? "revenue_recovery" : "growth_pack";
}
// v228 How the first email is written (Ty, 10 Dec): "standard" (finding + link to what we made), "permission" (short,
// no link, asks if they'd like it: research says permission-first gets more replies for smaller deals), or "test"
// (alternates, so the scoreboard shows which gets more replies).
// v455 (SHOULD 97, lean restart on 5 Jan) "Short, ask first" is the default when no style was saved, and "test" is no
// longer 50/50: most emails stay short and ask first, and at most 1 in 5 (cfg.ab_pct, 0-20, default 20) use the
// standard style, spread evenly over the day's 2-hour slots, so the main style gets a fair run while the other is checked.
var OUT_STYLES = { test: "Test both, 80/20 (mostly short, ask first)", standard: "Standard (finding plus link)", permission: "Short, ask first (no link)" };
function outResolveStyle(s, cfg) {
  if (s === "standard" || s === "permission") return s;
  if (s !== "test") return "permission";
  const raw = cfg && cfg.ab_pct != null ? +cfg.ab_pct : 20;
  const pct = Math.max(0, Math.min(20, Number.isFinite(raw) ? Math.round(raw) : 20));
  return (Math.floor(Date.now() / 72e5) * 37) % 100 < pct ? "standard" : "permission";
}
function outStyleText(style) {
  if (style !== "permission") return "";
  return `

THIS EMAIL IS SHORT AND ASKS PERMISSION FIRST (overrides length and link guidance above)
- 60 to 110 words in the first email. Plain, warm, one idea. No link, and don't mention a link or "below".
- One confirmed finding from their research as the reason you're writing, then offer what you made: e.g. "I put together a short report on where enquiries might be slipping. Want me to send it over?"
- End with that one yes/no question. No call booking ask in the first email.
- Follow-up 1 can include what you made ("here it is in case it's useful") and the free 30-minute call. Follow-up 2: short, polite close.`;
}
function outCommandDemo(env) { return String(env.PUBLIC_ORIGIN || "https://studioflowandsystems.app").replace(/\/+$/, "") + "/command-demo"; }
function outPitchText(env, pitch) {
  if (pitch === "revenue_recovery") return `

THIS CAMPAIGN SELLS MONEY ALREADY SITTING IN THEIR BUSINESS (overrides the Growth Pack offer above)
- Never call it AI, software, an app, automation, a bot or a chatbot. Talk only about the outcome: more booked appointments and more revenue from people who already know them.
- The offer: Studio Flow sets up one central hub in their business that finds and brings back the money they're already losing: enquiries that never got an answer, missed calls with no call back, quotes and bookings nobody followed up, and past clients who haven't been back in 6 to 12 months. Everything lands in one place, every lost lead is followed up until they book, past clients get a personal "we'd love to see you again", and happy ones are asked for a review. It's set up for them, in their brand, on what they already use, and nothing goes to a customer without their OK.
- The owner's reality (Ty, 10 Dec): owners are stretched thin and worn out. Enquiries come in from the phone, email, Instagram, Facebook, the website and texts, with fifty tabs open, and things slip because they're busy doing the actual work, not because they don't care. Speak to that with empathy, as a common pattern, never as a judgement about them: one calm place that catches every enquiry and follows it up, so nothing falls through and they get their evenings back.
- The angle: use one confirmed finding from their research as the proof that enquiries are slipping (for example the after-hours test call that went to voicemail, no way to book online, a slow or missing reply). Then the bigger, softer point as a common pattern, never a claim about them: most established practices have hundreds of past clients and unanswered enquiries sitting in their system that would book again with the right nudge.
- One clear next step, no prices: a free 30-minute "lost revenue check" call where Ty shows them where money is slipping and what it's worth. Their report link is added under the email automatically: refer to it as "the short report below", never paste a link yourself.
- Subject lines about money and their business, never about technology (for example "the enquiries [Business] isn't getting back to" or "your past clients").
- Follow-up 1: the past-clients side (how a simple personal check-in brings people back, and that it all runs in one place). Follow-up 2: short, polite close.`;
  if (pitch === "front_desk") return `

THIS CAMPAIGN SELLS THE FULL FRONT DESK (overrides the Growth Pack offer above)
- The offer: a front desk that never misses anyone. An AI receptionist on their website and phone answers questions and books people in, day and night. Missed calls get a text back straight away. Every new enquiry is followed up until it books. Existing and past clients get personal check-ins and recall reminders so they come back. Happy clients are asked for a Google review automatically after their visit. It all sits in one simple CRM, set up in their brand. If their website is dated or hard to use on a phone, a new website comes with it.
- The angle: in a lot of practices the front desk is covered by an assistant (a dental assistant, nurse or practitioner) in between clients, so calls, website enquiries and messages wait or slip through while they're busy with someone. Put this as a common pattern or a question ("in a lot of practices..."), never as a fact about them unless their research confirms it.
- Use one confirmed finding from their research as the reason to write. Invite them to click through a live demo of a clinic running on it: refer to it as "the live demo below", never paste a link yourself.
- No prices. One clear next step: a free 30-minute call with Ty to see it set up for their business.
- Follow-up 1: the existing-clients side (bringing past clients back, more Google reviews) plus the demo. Follow-up 2: short, polite close.`;
  if (pitch !== "command") return "";
  return `

THIS CAMPAIGN SELLS STUDIO COMMAND (overrides the Growth Pack offer above)
- The offer: Command, a team that runs inside their business. It answers every call, message and enquiry day and night, books people in, follows up the ones who went quiet, asks happy customers for Google reviews, and shows the owner every morning what came in and what it's worth. The owner approves anything important.
- Use one confirmed finding from their research as the reason to write (a gap in how enquiries are handled, after-hours, Google position or reviews), then invite them to click through a live demo of a clinic running on it. The link is added under the email automatically: refer to it as "the live demo below", never paste a link yourself.
- Say it's set up for them in their brand and connected to what they already use. No prices. One clear next step: a free 30-minute call with Ty to see it set up for their business.
- Follow-up 1: one more real benefit for their kind of business plus the demo. Follow-up 2: short, polite close.`;
}
var OUT_PREMIUM = `PREMIUM POSITIONING (Studio Flow & Systems)
- We are the premium choice: senior, local, design-led, and we build the systems behind the website too. Never sound cheap, desperate or salesy. No discounts in cold emails, no prices.
- Lead with what we already made for THEM (their homepage concept, their AI receptionist, their leak report), then one clear, easy next step: a free 30-minute call with Ty.
- Every claim must come from their own research (scan, Google position, reviews). Specific beats clever.
- Compliment one real strength first (reviews, years in business, a great service). Owners buy from people who noticed them.`;
var OUT_TEN_X = `10X RULE: the concept must be at least ten times better than the business's current website: faster to understand, clearly premium, mobile-first, every section earns its place, one obvious way to book or enquire, real reviews up front, and motion that feels alive. If their site is already good, go further: richer motion, sharper copy, stronger proof. Never make a concept that looks like a template.`;
