# Leads for Command

Drop lead batches in `leads/inbox/` as JSON. The **Lead import** workflow sends each file to Command within the hour
(or straight away when pushed to main) and moves it to `leads/imported/` once saved. Duplicates are skipped.

```json
{"batch": "salons-inner-west-2026-12-17", "leads": [
  {"business_name": "Glow Hair Studio", "phone": "0412 345 678", "website": "glowhair.com.au",
   "email": "hello@glowhair.com.au", "email_source_url": "https://glowhair.com.au/contact",
   "location": "Newtown NSW", "niche": "salon", "decision_maker": "Sam",
   "leak": "No online booking", "evidence": "Booking is phone-only on their site", "source_url": "https://..."}
]}
```

Rules: each lead needs a name and a phone or website. An email is only kept when `email_source_url` is the page
where the business published it; otherwise the lead is call-only. At most 100 leads per file.
