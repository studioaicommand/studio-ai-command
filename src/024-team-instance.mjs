// src/team/instance.js (v43): brand, features and industry templates for a client's own copy of Command.
var INDUSTRY_TEMPLATES = {
  allied_health: { label: "Allied health clinic (physio, chiro, podiatry, psychology)", customers: "patients", services: "appointments and treatment plans", wins: ["Answer every enquiry and missed call within minutes, day and night, and get them booked", "Fill gaps in the diary: waitlists, cancellations and recall reminders for patients due back", "Turn happy patients into 5-star Google reviews", "Reactivate patients who haven't booked in 3+ months", "Keep the front desk's admin down: confirmations, forms and FAQs handled automatically"], compliance: ["AHPRA advertising rules: no testimonials in advertising, no claims of guaranteed outcomes, no clinical advice from the AI", "Health privacy: never repeat or store health details in messages; move them to the practice software", "Emergencies: tell people to call 000"], urgent: "a new patient enquiry, a cancellation that can be filled, an unhappy patient, a booking request after hours" },
  dental: { label: "Dental practice", customers: "patients", services: "check-ups, treatments and emergency appointments", wins: ["Answer every enquiry and dental emergency fast, and book them in", "Fill cancellations and recall patients overdue for a check-up and clean", "Grow 5-star Google reviews", "Follow up treatment plans that weren't booked", "Cut front-desk admin with automatic confirmations and FAQs"], compliance: ["AHPRA advertising rules: no testimonials in advertising, no guaranteed outcomes, no clinical advice from the AI", "Health privacy: no health details in messages", "Dental pain or trauma after hours: give the emergency option the practice offers, or 000 when it's life-threatening"], urgent: "a dental emergency, a new patient enquiry, a cancellation to fill, an unhappy patient" },
  aesthetics_beauty: { label: "Salon, beauty or aesthetics", customers: "clients", services: "appointments, packages and products", wins: ["Reply to every Instagram, Facebook and website enquiry within minutes and book them", "Fill empty chairs: last-minute openings, waitlists, rebooking reminders", "Turn regulars into 5-star reviews and referrals", "Win back clients who haven't rebooked in 8+ weeks", "Promote packages and products to the right clients"], compliance: ["Cosmetic injectables and medical aesthetics: follow AHPRA and TGA rules, no before/after promises", "Patch tests and contraindications: never give medical advice; the practitioner decides", "Respect unsubscribe and do-not-contact requests"], urgent: "a new booking enquiry, a same-day opening that can be filled, an unhappy client" },
  property_management: { label: "Property management / real estate", customers: "landlords, tenants and buyers", services: "rentals, sales, maintenance and inspections", wins: ["Answer every rental, sales and maintenance enquiry fast, day and night", "Triage maintenance: capture details and photos, flag urgent repairs straight away", "Book inspections and appraisals without phone tag", "Keep landlords updated and win new management listings", "Turn happy owners and tenants into reviews and referrals"], compliance: ["Follow the state's property and tenancy law (QLD: RTA and Property Occupations Act); never give legal advice", "Urgent repairs (gas, flooding, electrical, security) go to the property manager immediately", "No discrimination in tenant selection; privacy of tenant information"], urgent: "an urgent repair, a new management listing or appraisal request, an unhappy landlord, a hot buyer" },
  trades: { label: "Trades and home services", customers: "customers", services: "quotes, jobs and call-outs", wins: ["Answer every call, text and quote request fast, even on the tools", "Book quotes and jobs straight into the calendar", "Follow up every quote that hasn't been accepted", "Ask every happy customer for a 5-star review", "Turn one-off jobs into maintenance and repeat work"], compliance: ["Never quote a firm price without the owner's yes; give ranges only if the owner has set them", "Licensing and safety: urgent gas, electrical or water emergencies get the emergency number straight away", "Respect do-not-contact requests"], urgent: "an emergency job, a big quote request, a quote ready to accept, an unhappy customer" },
  childcare_education: { label: "Childcare, kindy or education", customers: "families", services: "enrolments, tours and programs", wins: ["Answer every family's enquiry fast and book a tour", "Keep the waitlist warm and fill vacancies the day they open", "Make enrolment simple: reminders for forms and documents", "Turn happy families into reviews and referrals", "Keep families informed with clear, warm updates"], compliance: ["Child safety and privacy first: never share or ask for a child's full name, health or custody details in messages", "Never promise a vacancy or a fee outcome; the director confirms", "Child Care Subsidy amounts depend on the family: point to the government estimator"], urgent: "a tour request, a vacancy that can be filled, a concerned parent" },
  fitness_wellness: { label: "Gym, fitness or wellness studio", customers: "members", services: "memberships, classes and sessions", wins: ["Answer every trial and membership enquiry fast and book a first session", "Follow up trials until they join", "Win back members who stopped coming", "Fill classes and sessions with reminders and waitlists", "Grow reviews and referrals from happy members"], compliance: ["No medical or injury advice; refer to a GP or physio", "Clear, honest membership terms; never pressure", "Respect do-not-contact requests"], urgent: "a trial booking, a membership enquiry, a member about to cancel" },
  professional_services: { label: "Professional services (accounting, legal, consulting)", customers: "clients", services: "consultations and engagements", wins: ["Answer every enquiry fast and book a consultation", "Qualify enquiries so the team spends time on the right work", "Chase documents and signatures automatically", "Follow up proposals that haven't been accepted", "Stay in touch with past clients for repeat and referral work"], compliance: ["Never give legal, tax or financial advice in messages; book a consultation", "Confidentiality: no client details in messages", "Follow the profession's advertising and conduct rules"], urgent: "a new enquiry with a deadline, a proposal ready to sign, an unhappy client" },
  hospitality: { label: "Cafe, restaurant or hospitality", customers: "guests", services: "bookings, functions and events", wins: ["Answer every booking and function enquiry fast", "Fill quiet nights with offers to regulars", "Turn happy guests into 5-star reviews", "Win more functions and events with quick, clear quotes", "Keep the team's admin light"], compliance: ["Allergies: never guarantee a dish is allergen-free; the kitchen confirms", "Responsible service of alcohol", "Respect do-not-contact requests"], urgent: "a large booking or function enquiry, a complaint, a review that needs a reply" },
  // v216 online courses, coaching and meditation schools (e.g. The Zen Academy)
  courses_coaching: { label: "Online course, coaching or meditation school", customers: "students", services: "courses, programs, retreats and memberships", wins: ["Answer every course and retreat enquiry fast, and book a free intro or discovery call", "Turn enquiries and free-content sign-ups into enrolments with a helpful follow-up sequence", "Welcome every new student and keep them progressing through their course", "Win back students who stopped and invite past students to the next program or retreat", "Fill live sessions, workshops and retreats with reminders and waitlists", "Grow reviews, testimonials and referrals from happy students"], compliance: ["Courses and meditation are not therapy or medical treatment: never diagnose or advise on health; refer anyone unwell to a GP or psychologist", "If someone sounds in distress or at risk, hand to the owner straight away and share Lifeline (13 11 14) or emergency services (000)", "Honest outcomes only: no guaranteed results", "Clear prices, payment plans and refund terms; never pressure", "Respect do-not-contact requests"], urgent: "a student in distress, an enrolment or payment question, a retreat booking, a refund request" },
  other: { label: "Other local business", customers: "customers", services: "enquiries and bookings", wins: ["Answer every enquiry fast, day and night", "Turn enquiries into bookings and sales", "Follow up everyone who didn't book", "Grow 5-star reviews", "Win back past customers"], compliance: ["Never invent prices, availability or guarantees", "Respect do-not-contact requests"], urgent: "a hot enquiry, an unhappy customer, a big opportunity" }
};
var INST_SHIFTS_ON = ["morning_briefing", "sales_am", "sales_pm", "weekly_reports", "marketing_review", "finance_check", "client_health", "content_plan", "brand_radar", "authority_content", "email_nurture", "systems_review", "ops_health"];
// v373 (SHOULD R31b) the prompt a scheduled shift runs with on a client copy. Brand radar, authority content and email
// marketing were written for Studio (its website, "our public Studio AI page", the free 30-min call, Ty's LinkedIn, "our
// GHL contacts"), so a client gets its own: its own website from the profile (or a plain "no website saved yet"), the
// owner's own voice and the client's own booking link. Every other shift keeps v276's name swaps. Studio is never rewritten.
function instShiftPrompt(shift, ic) {
  const sp = String(shift?.prompt || "");
  if (!ic || !ic.custom) return sp;
  const biz = ic.business_name || "the business", first = ic.owner_first || String(ic.owner_name || "").split(" ")[0] || "the owner";
  const t = INDUSTRY_TEMPLATES[ic.template] || INDUSTRY_TEMPLATES.other;
  const who = t.customers || "customers", place = typeof instPlace === "function" ? instPlace(ic) : (ic.location || "");
  const site = String(ic.website || "").trim(), book = String(ic.booking_link || "").trim();
  const cta = book ? "a call to action to book at " + book : "a call to action to get in touch with " + biz;
  const kind = ic.industry || t.label;
  if (shift.id === "brand_radar") {
    const audit = site
      ? "audit " + biz + "'s own website " + site + " with analyse_website (pages 6): speed, mobile, SEO basics, clarity of what " + biz + " offers, proof, and how easy it is to book"
      : "No website is saved for " + biz + " yet (Settings, business profile), so skip the website audit and say in the scorecard that one is needed";
    return "Run BRAND RADAR for " + biz + ": " + audit + ". Check Google visibility for 6\u20138 searches " + who + " in " + (place || "the area") + " would type to find a " + kind + " business, and who shows up above " + biz + ". Review how " + biz + "'s own social profiles present it. Save a scorecard deliverable with the 5 highest-impact fixes (effort vs impact), 3 website pages to create (keyword, intent, outline), and Google Business Profile actions. Propose owner tasks only for fixes " + first + " must do themselves.";
  }
  if (shift.id === "authority_content") {
    return "Create this week's AUTHORITY CONTENT for " + biz + ": one website article draft for a search " + who + " use, taken from the latest brand radar (title, meta description, outline, full draft, FAQ, " + cta + "), plus two LinkedIn posts written as " + first + " at " + biz + " and one Instagram carousel outline on the same theme. Use what " + who + " really ask about in recent enquiries (no names). Save it all as one deliverable for " + first + ".";
  }
  if (shift.id === "email_nurture") {
    return "Plan EMAIL MARKETING for " + biz + ": draft this week's newsletter for " + biz + "'s own contacts in GoHighLevel, its " + who + " and past enquiries (subject, preview text, body, " + cta + ") and, if not done yet, a 4-email follow-up sequence for new enquiries who haven't booked (day 0/2/5/9). Save it as a deliverable for " + first + " to load into GoHighLevel. Don't send anything.";
  }
  return sp.replace(/www\.studioflowandsystems\.com|studioflowandsystems\.com/g, site || "the business's own website").replace(/ and our public Studio AI page/g, "").replace(/the \$20k\/month mission/g, "this month's target").replace(/Studio AI Command \(our own software\)/g, "our business").replace(/\bin Brisbane\b/g, place ? "in " + place : "in the business's own time zone").replace(/\bTy's\b/g, first + "'s").replace(/\bTy\b/g, first);
}
// v510 (SHOULD 140) what each head's weekly report covers on a client copy. DEPARTMENTS' own weekly text was written for Studio
// (missed-call offer, outbound prospects, leak scans, Ty's edits), and a client's owner can now press Run weekly reports.
function instWeekly(id, ic) {
  const biz = (ic && ic.business_name) || "the business", first = (ic && (ic.owner_first || String(ic.owner_name || "").split(" ")[0])) || "the owner";
  const who = (INDUSTRY_TEMPLATES[ic && ic.template] || INDUSTRY_TEMPLATES.other).customers || "customers";
  const T = {
    head_of_marketing: "MARKETING REPORT for " + biz + ": new enquiries and where they came from, how many became bookings (this week vs last week), where the most enquiries are lost, what worked and what didn't in content and reviews, and the plan for next week.",
    head_of_sales: "SALES REPORT for " + biz + ": new enquiries, bookings made, kept and missed, sales won and lost with reasons, open quotes and deals by stage, the ones that have gone quiet and the plan for each, and the top follow-ups for next week.",
    head_of_finance: "FINANCE REPORT for " + biz + ": money in this week vs last week (gross, refunds, net), month to date vs last month, repeat income if there is any, open and overdue invoices with the plan for each, a 30-day cash outlook, a suggested amount to set aside for tax (and GST if the business is registered), and finance actions.",
    head_of_operations: "OPERATIONS REPORT for " + biz + ": bookings and jobs coming up next week, what is waiting on " + first + " (approvals, messages, conversations), what went wrong or ran late this week, the top job to automate with the hours it would save, and how much room there is for more " + who + ".",
    head_of_client_success: "CUSTOMER CARE REPORT for " + biz + ": how " + who + " are going (happy, watch, at risk) with reasons, check-ins due next week, who might leave and why, review and referral opportunities, new " + who + " being welcomed, and the drafted messages for next week.",
    head_of_content: "CONTENT REPORT for " + biz + ": what was planned and posted (if known), which topics and formats brought comments, messages and enquiries, lessons, and next week's content calendar (posts with topic, format, opening line, call to action and day). Save the calendar as a deliverable.",
    head_of_systems: "SYSTEMS REPORT for " + biz + ": reliability (runs that failed or stopped early, errors), quality (" + first + "'s edits and rejections), flow (how long approvals waited, anything stuck), and your top 3 proposed changes with the risk and how to test each."
  };
  return "Write the WEEKLY " + (T[id] || "REPORT for " + biz + ": what your department did this week, wins, misses, and the plan for next week.");
}
globalThis.__SF_INST_CHARTER = (p) => instCharter(p, INDUSTRY_TEMPLATES[p.template] || INDUSTRY_TEMPLATES.other, +p.mission_target || 0);
function instCharter(p, t, target) {
  const owner = p.owner_name || p.owner_first || "the owner", first = p.owner_first || String(owner).split(" ")[0];
  return `${p.product_name || p.business_name + " Command"} CHARTER (owner: ${owner}, ${p.business_name}${p.location ? ", " + p.location : ""})

MISSION
Help ${p.business_name} grow: every enquiry answered fast, more bookings, more repeat ${t.customers}, more 5-star reviews, and less admin for ${first}.${target ? " Revenue goal: $" + Math.round(target).toLocaleString("en-AU") + " a month." : ""} Every agent judges its work by one question: does this win ${p.business_name} more booked ${t.customers} or save ${first} time?

WHO WE SERVE
${p.business_name} is a ${p.industry || t.label} business${p.website ? " (" + p.website + ")" : ""}. Its ${t.customers} come for ${t.services}.${p.booking_link ? " Booking link: " + p.booking_link + "." : ""}

WHAT THE TEAM WORKS ON (in this order)
${t.wins.map((w, n) => n + 1 + ". " + w).join("\n")}

WHAT COMMAND MAY DO WITHOUT ASKING
- Research, reports, notes, tasks, tags, tidying CRM data.
- Draft replies, follow-ups, content and review requests for ${first}'s approval.

WHAT NEEDS ${first.toUpperCase()}'S YES (sent with Approve / Reject buttons)
- Any message to a ${t.customers.replace(/s$/, "")} or contact, unless ${first} has switched that channel to automatic in Settings.
- Anything involving money (invoices, refunds, prices, discounts, spending).
- Deleting anything, new team rules, settings or system changes.
URGENT (ping ${first} straight away): ${t.urgent}. Everything else goes in the morning briefing.

BRAND AND COMPLIANCE (never break these)
${t.compliance.map((c) => "- " + c).join("\n")}
- Never invent prices, availability, results, reviews or guarantees. If unsure, ask.
- Australian English. Warm, local, clear, never pushy.

HOW THE TEAM GETS BETTER
- Learn from evidence: replies, bookings, reviews, ${first}'s edits and rejections.
- Propose small experiments with a clear measure, keep what works, drop what doesn't.
- Keep ${first}'s day simple: one short task list from the Chief of Staff.
`;
}
async function instApplyTemplate(env, p, key, target) {
  const t = INDUSTRY_TEMPLATES[key] || INDUSTRY_TEMPLATES.other;
  await saveSetting(env, "charter", instCharter(p, t, target));
  await saveSetting(env, "shifts", DEFAULT_SHIFTS.map((s) => ({ id: s.id, enabled: INST_SHIFTS_ON.includes(s.id), hour: s.hour, days: s.days })));
  if (target > 0) await saveSetting(env, "mission", { target_monthly_aud: Math.round(target), label: "$" + Math.round(target).toLocaleString("en-AU") + " a month" });
  const facts = [`The business is ${p.business_name}${p.industry ? ", a " + p.industry : ""}${p.location ? " in " + p.location : ""}.`, `The owner is ${p.owner_name || p.owner_first}.`, p.website && `Website: ${p.website}`, p.booking_link && `Booking link: ${p.booking_link}`].filter(Boolean);
  await insert(env, "team_memory", facts.map((fact) => ({ category: "business", fact }))).catch(() => {});
  return { template: key, label: t.label, shifts_on: INST_SHIFTS_ON.length };
}
// v130 Studio's main Command lives at studioflowandsystems.app; every client copy has its own <name>.studioflowandsystems.app or domain.
function instStudioMain(env, request) {
  let h = ""; try { h = new URL(env.PUBLIC_ORIGIN || request?.url || "").hostname.toLowerCase(); } catch {}
  return h === "studioflowandsystems.app" || h === "www.studioflowandsystems.app";
}
async function instRoute(p, m, body, env, request) {
  const raw = await secGet(env, "instance").catch(() => null) || {};
  if (p === "/instance" && m === "GET") {
    const clientModules = Object.fromEntries(Object.entries(INST_MODULES).filter(([k]) => k !== "outreach" && k !== "offers_page"));
    const assets = await secGet(env, "instance_assets").catch(() => null) || {};
    const kb = await secGet(env, "instance_kb").catch(() => null);
    return json({ ok: true, profile: raw, studio_main: instStudioMain(env, request), computed: await instGet(env, true), plan: await planInfo(env).catch(() => null), modules: clientModules, templates: Object.fromEntries(Object.entries(INDUSTRY_TEMPLATES).map(([k, t]) => [k, t.label])), assets: Object.fromEntries(Object.entries(assets).map(([k, a]) => [k, { type: a.type, kb: Math.round((a.b64 || "").length * 0.75 / 1024) }])), knows_business: !!kb, knows: kb ? { services: (kb.services || []).length, faqs: (kb.faqs || []).length } : null });
  }
  if (p === "/instance" && m === "POST") {
    const next = { ...raw };
    for (const k of ["business_name", "product_name", "owner_name", "owner_first", "industry", "website", "booking_link", "location", "login_headline"]) if (body[k] != null) next[k] = String(body[k]).trim().slice(0, k === "website" || k === "booking_link" ? 300 : 120);
    if (body.brief != null) next.brief = String(body.brief).trim().slice(0, 3000);
    // v253 the client's own time zone (blank = Australia/Sydney)
    if (body.timezone != null) {
      const tz = String(body.timezone).trim();
      if (tz && !tzValid(tz)) return json({ ok: false, error: "\"" + tz.slice(0, 60) + "\" isn't a time zone I know. Use a name like Australia/Sydney, Australia/Perth or Pacific/Auckland." }, 400);
      if (tz) next.timezone = tz; else delete next.timezone;
    }
    if (body.colours) next.colours = { primary: /^#[0-9a-f]{6}$/i.test(body.colours.primary || "") ? body.colours.primary : raw.colours?.primary || null, accent: /^#[0-9a-f]{6}$/i.test(body.colours.accent || "") ? body.colours.accent : raw.colours?.accent || null , mode: body.colours.mode === "light" ? "light" : body.colours.mode === "dark" ? "dark" : raw.colours?.mode || "dark" };
    if (body.modules && typeof body.modules === "object") next.modules = Object.fromEntries(Object.keys(INST_MODULES).map((k) => [k, k === "outreach" || k === "offers_page" ? false : k === "finder" ? body.modules[k] !== false : body.modules[k] === true]));
    if (next.modules && !body.is_studio) { next.modules.outreach = false; next.modules.offers_page = false; } // v336 offers_page is Studio's own price page
    // v182 a client's copy can never turn itself into Studio's own Command (that would lift its limits and open Studio features)
    if (body.is_studio && !instStudioMain(env, request)) return json({ ok: false, error: "This is a client's Command, so it can't become Studio Flow's own Command." }, 403);
    if (body.is_studio != null) next.is_studio = !!body.is_studio;
    if (next.is_studio) next.modules = Object.fromEntries(Object.keys(INST_MODULES).map((k) => [k, true]));
    if (!next.is_studio && !next.business_name) return json({ ok: false, error: "Add the business name." }, 400);
    // v130 white-label clients are always separate: Studio's own Command can never be rebranded into a client's copy
    // (it would put the client inside Studio's data). New clients get their own copy from the Client setup kit.
    if (!next.is_studio && instStudioMain(env, request) && !(raw.business_name && !raw.is_studio)) return json({ ok: false, error: "This is your own Studio Command, so it can't become a client's copy. White-label clients get their own separate Command (own database, keys and web address): run Client setup kit > New client Command." }, 400);
    next.updated = new Date().toISOString();
    if (body.template && INDUSTRY_TEMPLATES[body.template]) next.template = body.template;
    await secPut(env, "instance", next);
    INST_CACHE = { at: 0, v: null }; INST_BRIEF_CACHE = { at: 0, v: "" };
    const out = { ok: true, profile: next };
    if (body.apply_template && next.template && !next.is_studio) out.applied = await instApplyTemplate(env, next, next.template, +body.mission_target || 0);
    if (body.learn_website && next.website && !next.is_studio) {
      try {
        const d = await learnOwnSite(env, { website: next.website, business_name: next.business_name, vertical: "other" }); // v335 shared (025b), never the demo builder
        if (!d || d.ok === false || !d.kb) throw new Error((d && d.error) || "Couldn't read the website."); // v287 a stub or empty result is an error, never "learned 0"
        await secPut(env, "instance_kb", { ...d.kb, built: new Date().toISOString() }); INST_BRIEF_CACHE = { at: 0, v: "" };
        out.learned = { services: (d.kb?.services || []).length, faqs: (d.kb?.faqs || []).length, quality: d.quality };
      } catch (e) { out.learn_error = String(e.message).slice(0, 160); }
    }
    return json(out);
  }
  if (p === "/instance/asset" && m === "POST") {
    const kind = ["logo", "mark", "icon"].includes(body.kind) ? body.kind : null, type = String(body.type || "");
    if (!kind) return json({ ok: false, error: "Choose logo, mark or icon." }, 400);
    if (!/^image\/(png|webp|jpeg)$/.test(type)) return json({ ok: false, error: "Use a PNG, WebP or JPEG image." }, 400);
    const b64 = String(body.b64 || "").replace(/^data:[^,]+,/, "");
    if (!/^[A-Za-z0-9+/=]+$/.test(b64) || b64.length > 560e3) return json({ ok: false, error: "That image is too big. Keep it under 400 KB." }, 400);
    const assets = await secGet(env, "instance_assets").catch(() => null) || {};
    assets[kind] = { type, b64 };
    await secPut(env, "instance_assets", assets);
    await secPut(env, "instance", { ...raw, assets_v: (raw.assets_v || 0) + 1 });
    INST_CACHE = { at: 0, v: null };
    return json({ ok: true });
  }
  return null;
}

// Rough monthly hosting per client copy (its own Supabase database); Cloudflare is shared.
var FLEET_HOSTING_AUD = 15;
