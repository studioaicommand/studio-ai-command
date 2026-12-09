#!/usr/bin/env python3
"""Build demo-src/showcases/zen-academy-command/fixtures.json: Tom Cronin's Zen Academy as a sample client Command.
Starts from the Harbour Physio demo fixtures (same API shapes the real app reads) and rewrites the content."""
import json, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
src = json.loads((root / "demo-src/command-demo-fixtures.json").read_text())
T0 = src["t0"]
D = src["data"]

def iso(hours_ago):
    from datetime import datetime, timezone
    return datetime.fromtimestamp(T0 / 1000 - hours_ago * 3600, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")

# 1. Generic rewrite of every string (catches settings, charter, labels we don't hand-write below).
SUBS = [
    (r"Harbour Physio", "The Zen Academy"), (r"Harbour Command", "Zen Academy Command"), (r"Sam Carter", "Tom Cronin"),
    (r"harbourphysio\.example", "tomcronin.com"), (r"Noosa Heads QLD", "Sydney NSW"), (r"#1fb5a8", "#00aea4"),
    (r"physiotherapy clinic", "meditation school"), (r"allied_health", "fitness_wellness"),
    (r"\bSam's\b", "Tom's"), (r"\bSam\b", "Tom"), (r"\bpatients\b", "students"), (r"\bpatient\b", "student"),
    (r"\bPatients\b", "Students"), (r"\bPatient\b", "Student"), (r"\bclinic\b", "school"), (r"\bclinics\b", "schools"),
    (r"AHPRA advertising rules: no testimonials in advertising, no claims of guaranteed outcomes, no clinical advice from the AI",
     "No health or medical claims about meditation; share Tom's teaching, never promise outcomes"),
    (r"Health privacy: never repeat or store health details in messages; move them to the practice software",
     "Privacy: never repeat personal or health details students share; keep them in the CRM only"),
    (r"@studioflowandsystems", "@tomcronin"), (r"harbour-physio-demo", "zen-academy-demo"), (r"our practitioners", "Tom and the team"),
]
def rw(v):
    if isinstance(v, str):
        for a, b in SUBS: v = re.sub(a, b, v)
        return v
    if isinstance(v, list): return [rw(x) for x in v]
    if isinstance(v, dict): return {k: rw(x) for k, x in v.items()}
    return v
D = rw(D)

# 2. Hand-written content for everything Tom will actually look at.
brand = {"business_name": "The Zen Academy", "product_name": "Zen Academy Command", "owner_first": "Tom",
         "colours": {"primary": "#00aea4", "accent": None, "mode": "dark"}, "login_headline": "Your school, looked after."}
D["/api/v1/instance/brand"].update(brand)
for k in ("profile", "computed"):
    D["/api/v1/team/instance"][k].update({**brand, "owner_name": "Tom Cronin", "industry": "meditation school and teacher training",
                                         "website": "https://tomcronin.com", "location": "Sydney NSW", "template": "fitness_wellness"})

BRIEF = ("Good morning Tom.\n\nOvernight: 7 enquiries answered (3 on Instagram, 2 by email, 1 web chat, 1 phone call). "
         "2 booked a discovery call: Helen R. (Academy, just retired) and Marcus T. (Vedic weekend).\n\n"
         "Needs you:\n1. Call Helen R. back. She applied for the Academy last night and asked if it suits someone just retired.\n"
         "2. Approve the reply to a wellbeing lead at a Sydney firm (corporate program).\n"
         "3. Approve the 'Stillness has no age limit' email series to 412 people over 50.\n\n"
         "This week: 14 enrolments across all offers, 1 failed payment recovered ($499), retreat waitlist up 4. "
         "Revenue is $41,200 of the $60,000 target with 9 days left. The Academy intake closes Friday; I'd send the over-50s series today.")
D["/api/v1/team/summary"]["latest_briefing"]["preview"] = BRIEF[:600]

actions = [
    {"id": "p1", "type": "owner_task", "status": "pending", "department": "chief_of_staff",
     "title": "Call Helen R. back: Academy applicant, just retired",
     "params": {"details": "Applied for The Zen Academy at 9:12pm, watched The Portal masterclass twice. Asked whether the Academy suits someone just retired and whether she can join the January intake. Mobile: 0412 806 331."},
     "created_at": iso(1.2)},
    {"id": "p2", "type": "send_email", "status": "pending", "department": "head_of_sales",
     "title": "Reply to a wellbeing lead at a Sydney firm: corporate program",
     "params": {"to": "Head of People, Sydney firm", "subject": "Meditation for your team",
                "body": "Hi Rachel,\n\nThank you so much for reaching out. Our corporate program is designed for busy teams and runs on-site or online, from a single keynote to an 8-week program.\n\nI've attached an overview. Would you like to find 20 minutes next week to talk about what your people need?\n\nWarmly,\nTom"},
     "created_at": iso(0.6)},
    {"id": "p3", "type": "send_email", "status": "pending", "department": "head_of_marketing",
     "title": "'Stillness has no age limit': 3-email series to 412 people over 50",
     "params": {"to": "412 subscribers aged 50+", "subject": "Stillness has no age limit",
                "body": "Hi {first name},\n\nSo many people tell me they wish they'd started meditating years ago. The truth is, there's no better time than the season you're in now.\n\nOver the next week I'll share three short practices from The Portal that our students over 50 love most. The first one takes 7 minutes.\n\nWith love,\nTom"},
     "created_at": iso(2.6)},
    {"id": "p4", "type": "send_sms", "status": "pending", "department": "head_of_client_success",
     "title": "Nudge James K.: had his call Monday, hasn't enrolled",
     "params": {"to": "James K.", "body": "Hi James, it's Tom. Lovely speaking with you on Monday. No pressure at all, just checking whether any questions came up about the Academy? The January intake closes Friday."},
     "created_at": iso(3.1)},
]
D["/api/v1/team/actions?status=pending"]["actions"] = actions
D["/api/v1/team/summary"]["pending_approvals"] = 4

ch = D["/api/v1/team/ceo-home"]
ch.update({"greeting": "Good morning, Tom", "money": {"mtd": 41200, "target": 60000, "pct": 69, "days_left": 9},
           "calls": {"booked": 9, "goal": 10, "label": "discovery calls", "goal_set": True},
           "warm": {"total": 61, "label": "ANSWERED FOR YOU", "text": "Enquiries and messages handled in the last 7 days", "href": "#/records"},
           "done_today": 7, "waiting": {"total": 4}})
ch["team"]["leads"] = [{"id": "chief_of_staff", "team": "Command", "status": "needs_you", "note": "1 waiting for your OK"},
                       {"id": "head_of_sales", "team": "Front desk & sales", "status": "needs_you", "note": "1 waiting for your OK"},
                       {"id": "head_of_client_success", "team": "Students", "status": "needs_you", "note": "2 waiting for your OK"}]
ch["feed"] = [
    {"at": iso(0.4), "text": "Answered Mia on Instagram about the Vedic weekend dates and price"},
    {"at": iso(1.5), "text": "Booked Marcus T. a discovery call for the Vedic weekend (Thu 11am)"},
    {"at": iso(2.0), "text": "Recovered a failed $499 Academy payment (card updated by Lisa M.)"},
    {"at": iso(3.0), "text": "Sent the Bali retreat early-bird reminder to 34 people on the waitlist"},
    {"at": iso(3.6), "text": "Followed up 5 applicants who went quiet (3 replied)"},
    {"at": iso(5.0), "text": "Thanked 3 new Google reviewers by name"},
]
v = ch.get("value") or {}
v.update({"bookings": 9, "booking_value": 6750, "hours": 31.5, "time_value": 1197, "total": 7947, "cost": 497, "roi": 16.0, "after_hours": 64, "answered": 203, "per_booking": 750})
ch["value"] = v

D["/api/v1/team/mission"]["mission"].update({"target": 60000, "revenue_month_to_date": 41200, "percent_of_target": 69})
D["/api/v1/operator/overview"]["revenue"]["amounts_minor_units"] = {"AUD": 4120000}
D["/api/v1/operator/overview"]["ghl"].update({"new_opportunities_today": 7, "open_opportunities": 58})

calls = [
    ("Helen R.", "+61 412 806 331", 4.1, False, True, "Just retired, wants to start meditating properly. Asked if the Academy suits beginners over 60 and when the next intake starts. Flagged for Tom to call back; she's a strong fit."),
    ("Marcus T.", "+61 433 201 774", 2.8, True, False, "Asked about the Vedic meditation weekend. Booked a discovery call Thursday 11am and sent the weekend outline."),
    ("Unknown caller", "+61 2 9188 4410", 1.2, False, False, "Asked if Tom does keynotes for conferences. Took the event date and passed it to the corporate pipeline."),
    ("Anne W.", "+61 7 5447 2290", 1.6, True, False, "Moved her Academy onboarding call from Wednesday to Friday 2pm. Confirmation sent."),
    ("Josh R.", "+61 421 600 334", 3.0, True, False, "Burnt-out founder, heard Tom on a podcast. Booked a discovery call for the Academy, Monday 9am."),
    ("Lyn P.", "+61 2 9449 8812", 1.3, False, False, "Asked about the Bali retreat dates. Added her to the waitlist and sent the early-bird details."),
]
D["/api/v1/team/phone/calls?days=14"]["calls"] = [
    {"id": "c%d" % i, "at": iso(1 + i * 9), "who": w, "from": f, "minutes": m, "booked": b, "transferred": False, "urgent": u, "summary": s, "contact_id": None}
    for i, (w, f, m, b, u, s) in enumerate(calls)]
D["/api/v1/team/phone/calls?days=14"]["totals"] = {"calls": 6, "booked": 3, "urgent": 1, "minutes": 14.0}

D["/api/v1/team/memory"]["memory"] = [
    {"id": "m1", "category": "offer", "fact": "The Zen Academy: Tom's flagship year-long meditation and teacher-training program. Intakes in January and July; discovery call first.", "created_at": iso(400)},
    {"id": "m2", "category": "offer", "fact": "Other offers: Vedic meditation weekend, The Portal masterclass, Bali and local retreats, corporate keynotes and team programs, books (incl. Faster Deeper Calm).", "created_at": iso(400)},
    {"id": "m3", "category": "rule", "fact": "Never make medical or health claims about meditation. Anyone in crisis is gently pointed to Lifeline 13 11 14.", "created_at": iso(300)},
    {"id": "m4", "category": "fact", "fact": "Focus for 2027: people over 50 starting a calmer next chapter, plus soul-led founders and corporate wellbeing teams.", "created_at": iso(200)},
]

reports = D["/api/v1/team/reports?"]["reports"]
reports[0].update({"title": "Morning briefing", "body": BRIEF})
reports[1].update({"title": "Front desk: 7 enquiries answered overnight, 2 calls booked", "body": "Answered 7 enquiries between 6pm and 7am. Booked 2 discovery calls. One strong Academy applicant (Helen R.) flagged for a call back from Tom."})
reports[2].update({"title": "Payments: 1 failed Academy payment recovered", "body": "Lisa M.'s $499 instalment failed on Monday. She got a friendly card-update link and paid within the hour."})
reports[3].update({"title": "Weekly report: last week", "body": "Enquiries answered: 58 (avg reply 41 seconds). Discovery calls booked: 11. Enrolments: 14. Failed payments recovered: 2. Retreat waitlist: +4. Revenue: $13,950 for the week."})
for r in reports:
    D["/api/v1/team/reports/" + r["id"]] = {"ok": True, "report": dict(r)}

for key in ("/api/v1/team/value", "/api/v1/team/value?month=last"):
    val = D[key]
    val["settings"].update({"per_booking": 750, "booking_unit": "enrolment (average first payment)", "plan_aud": 497})
val = D["/api/v1/team/value"]
val.update({"bookings": 9, "booking_value": 6750, "hours_saved": 31.5, "time_value": 1197, "total_value": 7947, "answered": 203, "after_hours": 64, "roi": 16.0})
val["cost"].update({"plan_aud": 497, "total": 497})
val["lines"][0].update({"label": "Enrolments and calls booked by Command", "count": 9, "booking_value": 6750})
val["events"] = [
    {"at": iso(1.5), "kind": "booking", "text": "Booked Marcus T. a discovery call for the Vedic weekend", "value": 0},
    {"at": iso(2.0), "kind": "booking", "text": "Recovered Lisa M.'s failed $499 Academy payment", "value": 499},
    {"at": iso(20), "kind": "booking", "text": "Josh R. enrolled in the Academy after his discovery call", "value": 750},
    {"at": iso(0.4), "kind": "reply", "text": "Answered Mia on Instagram about the Vedic weekend", "value": 0},
    {"at": iso(3.6), "kind": "followup", "text": "Followed up 5 applicants who went quiet (3 replied)", "value": 0},
]

D["/api/v1/team/charter"]["charter"] = """Zen Academy Command CHARTER (owner: Tom Cronin, The Zen Academy, Sydney NSW)

MISSION
Help Tom inspire one billion people to meditate daily, one mind at a time. Every enquiry answered with warmth, more of the right students in the Academy, retreats and weekends full, and less admin for Tom. Every agent judges its work by one question: does this bring the right person closer to a daily practice, or give Tom more time to teach?

WHO WE SERVE
The Zen Academy (https://tomcronin.com): Tom's year-long meditation and teacher-training program, Vedic meditation weekends, The Portal masterclass, retreats, corporate programs and keynotes, and his books. Growing focus: people over 50 starting a calmer next chapter, soul-led founders, corporate wellbeing teams.

WHAT THE TEAM WORKS ON (in this order)
1. Answer every enquiry and missed call within minutes, day and night, and book discovery calls
2. Move Academy applicants through to enrolment before each intake closes
3. Fill weekends and retreats: waitlists, early-bird reminders, past students first
4. Recover failed payments kindly and quickly
5. Reach people over 50, founders and corporate teams with Tom's teaching, in his voice

WHAT COMMAND MAY DO WITHOUT ASKING
- Research, reports, notes, tasks, tags, tidying CRM data.
- Draft replies, follow-ups, emails and content for Tom's approval.

WHAT NEEDS TOM'S YES (sent with Approve / Reject buttons)
- Any message to a student or contact, unless Tom has switched that channel to automatic in Settings.
- Anything involving money (invoices, refunds, prices, discounts, ad spend).
- Deleting anything, new team rules, settings or system changes.
URGENT (ping Tom straight away): a strong Academy applicant, a corporate or keynote enquiry, an unhappy student.

BRAND (never break these)
- Tom's voice: warm, grounded, generous, never pushy.
- No medical or health claims about meditation. Anyone in crisis is gently pointed to Lifeline 13 11 14.
- Never invent prices, dates, results or testimonials. If unsure, ask.
"""

chat = {
    "brief": "Here's today, Tom.\n\nOvernight I answered 7 enquiries and booked 2 discovery calls: Helen R. (Academy, just retired) and Marcus T. (Vedic weekend).\n\nThree things need you:\n1. Call Helen R. back. She's a strong fit for the January intake.\n2. Approve my reply to the wellbeing lead at a Sydney firm.\n3. Approve the 'Stillness has no age limit' series to 412 people over 50. The intake closes Friday, so today is the day.\n\nYou're at $41,200 of $60,000 this month with 9 days left.",
    "approval": "4 things are waiting for your OK:\n\n1. Call Helen R. back (your task). Strong Academy applicant.\n2. Reply to the corporate wellbeing lead.\n3. The 3-email series for people over 50.\n4. A gentle nudge to James K., who had his call Monday but hasn't enrolled.\n\nTap Waiting for you to approve them. Nothing goes out without your yes.",
    "enquired": "This week 61 people got in touch: 27 on Instagram and Facebook, 14 by email, 9 on the phone, 6 through web chat and 5 by SMS. Every one got an answer, in 41 seconds on average.\n\n11 booked a discovery call. 5 of this week's enquiries were from people over 50, your new focus. The one to call today is Helen R.",
    "target": "You're at $41,200 of your $60,000 target, which is 69% with 9 days left. The Academy intake closing Friday is the big lever: 18 people are in the pipeline and 3 applied this week.\n\nThe over-50s email series plus a call to Helen should close most of the gap. Want me to send the series?",
    "winback": "Here's a message for past students who haven't been back in a while:\n\n\"Hi {first name}, it's Tom. I've been thinking about everyone who's sat with us over the years. If your practice has slipped, that's completely normal. Our next Vedic weekend is a beautiful way to come home to it, and past students get first places. Reply here and I'll hold one for you.\"\n\nI've queued it for 236 past students. It's waiting for your OK.",
    "overnight": "Overnight the team:\n\n- Answered 7 enquiries (3 Instagram, 2 email, 1 web chat, 1 phone call) and booked 2 discovery calls.\n- Recovered a failed $499 Academy payment.\n- Sent the Bali retreat early-bird reminder to 34 people on the waitlist.\n- Followed up 5 applicants who went quiet (3 replied).\n- Thanked 3 new Google reviewers by name.\n\nHelen R. is at the top of your list today.",
    "fallback": "In your real Command I'd answer that from your live GoHighLevel, inbox, Gmail, payments and student records. This preview uses sample data for The Zen Academy, so try one of the suggestions to see how it works.",
}

out = {"t0": T0, "data": D, "chat": chat, "owner": "Tom", "business": "The Zen Academy", "accent": "#00aea4", "initials": "ZA",
       "logo_svg": '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="100" viewBox="0 0 640 100"><text x="6" y="66" font-family="Montserrat,Arial,sans-serif" font-size="52" fill="#ffffff" letter-spacing="1"><tspan font-weight="800">TOM</tspan><tspan font-weight="300">CRONIN</tspan></text></svg>',
       "mark_svg": '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect x="4" y="4" width="92" height="92" rx="24" fill="#00aea4"/><text x="50" y="63" font-family="Montserrat,Arial,sans-serif" font-size="34" font-weight="800" fill="#04131a" text-anchor="middle">TC</text></svg>',
       "splash": "Opening your Command, Tom", "splash_kicker": "The Zen Academy",
       "banner": "Preview of your Command, Tom, with sample data. Nothing you click is sent.",
       "banner_small": "Sample data · nothing is sent"}
left = sorted(set(re.findall(r"[^\"]{0,40}(?:Harbour|physio|Physio|Noosa|Ellie|Raj Patel|footy)[^\"]{0,40}", json.dumps(out, ensure_ascii=False))))
(root / "demo-src/showcases/zen-academy-command/fixtures.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
print("left over:", len(left))
for x in left[:40]: print("  ", x)
