// v332 (BLOCKER 58b3) What Studio's prospect hunt (029-team-hunt) shares with code a client's Command also runs:
// the outreach industry list (OUTREACH, ALL_V, outreachOn), the strict email tidy-up, the hunt list reader and the
// do-not-contact check (suppressed). They live here so 029 itself can be left out of a client's build
// (scripts/client-build.mjs STUDIO_MODULES) while every caller still finds them real.
// v157 one strict email check for outreach: trims stray quotes, slashes and punctuation that scraping leaves behind
// (an address once arrived as "...@alhgroup.com.au\\") and only accepts a plain, deliverable-looking address.
var EMAIL_OK = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
// v178 also undoes %-encoding (Cloudflare-style obfuscation), "http://" prefixes and ligatures, and the stray trailing
// backslash some scraped emails carry (that one backslash was failing the published and mail-server checks).
function emailTidy(e) {
  let x = String(e || "");
  try { if (/%[0-9a-f]{2}/i.test(x)) x = decodeURIComponent(x.replace(/%(?![0-9a-f]{2})/gi, "%25")); } catch (_) {}
  try { x = x.normalize("NFKC"); } catch (_) {}
  x = x.trim().toLowerCase().replace(/^(mailto:|https?:\/\/)+/, "");
  for (let i = 0; i < 3; i++) x = x.replace(/^[\\"'<(\[\s]+/, "").replace(/[\\\/"'<>()\[\],;:.\s]+$/, "").replace(/^(mailto:|https?:\/\/)+/, "");
  return x;
}
var OUTREACH = {
  allied: { name: "Allied health", label: "allied health clinics (physiotherapy, chiropractic, osteopathy, podiatry, myotherapy, exercise physiology)", tag: "sf-health-allied", target: 40, weekly: 12, health: true, who: "patients", place: "clinic", fit: "3+ practitioners, 2+ locations or 50+ Google reviews", skip: "solo practitioners, franchise head offices, hospitals", angle: "patients who enquire after hours or reach voicemail book somewhere else; reception is buried in calls, rebookings and admin" },
  dental: { name: "Dental", label: "dental clinics", tag: "sf-health-dental", target: 20, weekly: 8, health: true, who: "patients", place: "clinic", fit: "3+ dentists or hygienists, 2+ locations or 50+ Google reviews", skip: "solo dentists, corporate dental chains' head offices, hospitals", angle: "new-patient enquiries and emergency calls missed while the front desk is busy; recalls and treatment plans that never get followed up" },
  aesthetics: { name: "Aesthetics", label: "aesthetics, cosmetic and skin clinics", tag: "sf-health-aesthetics", target: 15, weekly: 5, health: true, who: "clients", place: "clinic", fit: "2+ injectors or therapists, 2+ locations or 50+ Google reviews", skip: "solo home-based therapists, product-only shops", angle: "Instagram DMs and enquiries answered hours later, consult requests that go cold, rebooking left to chance" },
  psychology: { name: "Psychology", label: "psychology and counselling practices", tag: "sf-health-psychology", target: 10, weekly: 3, health: true, off: true, who: "clients", place: "practice", fit: "3+ psychologists or counsellors, 2+ locations", skip: "solo practitioners, hospitals, government services", angle: "intake enquiries waiting days for a reply, waitlists managed by hand, admin eating clinical time" },
  medical: { name: "Medical / GP", label: "GP and medical clinics", tag: "sf-health-medical", target: 10, weekly: 3, health: true, off: true, who: "patients", place: "clinic", fit: "4+ doctors, 2+ locations or 100+ Google reviews", skip: "hospitals, corporate head offices, solo GPs", angle: "phones ringing out at opening time, simple questions taking reception away from patients" },
  property: { name: "Property management", label: "property management agencies (residential rentals)", tag: "sf-property-management", target: 25, weekly: 5, who: "tenants, owners and landlords", place: "agency", fit: "300+ rentals under management, a dedicated property management team or 2+ offices", skip: "sales-only real estate agents, solo property managers, franchise head offices", angle: "maintenance requests, tenant questions and owner updates piling up; slow replies lose landlords to other agencies" },
  trades: { name: "Trades & services", label: "established trade and home-service businesses (plumbing, electrical, air conditioning, roofing, solar, pest control, cleaning, landscaping, building and renovation)", tag: "sf-trades-services", target: 30, weekly: 8, who: "customers", place: "business", fit: "5+ staff or vans, several service areas or 50+ Google reviews, a quote or booking form on the site", skip: "sole traders, lead-generation directories, franchise head offices", angle: "calls missed while the team is on the tools; quote requests never followed up; jobs lost to whoever answers first" },
  coaching: { name: "Coaches & consultants", label: "established coaches, consultants and training businesses (business coaches, health and performance coaches, consultancies, course and program businesses with a team)", tag: "sf-coaching-consulting", target: 20, weekly: 5, who: "clients", place: "business", fit: "a team or real volume: group programs, a discovery-call funnel, 30+ reviews or testimonials", skip: "brand-new solo coaches with no clients, MLM, influencers with no service", angle: "discovery-call leads going cold; DMs and enquiries answered hours later; onboarding and follow-up done by hand" },
  fitness: { name: "Fitness & gyms", label: "gyms, fitness studios, personal training, pilates and yoga studios", tag: "sf-fitness", target: 20, weekly: 5, off: true, social: true, who: "members and clients", place: "studio", fit: "a studio or gym with a team, class timetable or 50+ Google reviews", skip: "solo online trainers with no studio, franchise head offices", angle: "trial and class enquiries answered late, new members not followed up, no-shows never rebooked" },
  beauty: { name: "Beauty & hair", label: "hair salons, barbers, beauty, lash, brow and nail salons, day spas", tag: "sf-beauty-hair", target: 20, weekly: 5, off: true, social: true, who: "clients", place: "salon", fit: "2+ stylists or therapists, online booking or 50+ Google reviews", skip: "home-based solo operators with no booking system, product-only shops", angle: "Instagram DMs and calls missed while everyone is with a client, gaps in the book, clients who never rebook" },
  realestate: { name: "Real estate", label: "real estate agencies and sales agents", tag: "sf-real-estate", target: 20, weekly: 5, off: true, social: true, who: "buyers, sellers and landlords", place: "agency", fit: "an agency or team with active listings and 30+ reviews", skip: "national franchise head offices, property portals", angle: "buyer and appraisal enquiries answered late, open-home leads never followed up, sellers going to whoever calls back first" },
  accounting: { name: "Accountants & bookkeepers", label: "accounting, tax and bookkeeping firms", tag: "sf-accounting", target: 15, weekly: 4, off: true, social: true, who: "clients", place: "firm", fit: "2+ accountants or bookkeepers, small-business clients, 20+ reviews", skip: "big-four and national firms, solo tax agents with no website", angle: "new-client enquiries waiting days, document chasing by email, the busy season swamping the phones" },
  legal: { name: "Law firms", label: "law firms and lawyers (family, property, wills and estates, business, injury)", tag: "sf-legal", target: 15, weekly: 4, off: true, social: true, who: "clients", place: "firm", fit: "2+ lawyers, a website enquiry form or 20+ reviews", skip: "national firms, barristers' chambers, legal aid", angle: "new-matter enquiries going to voicemail, slow first replies, intake done by hand. Never give legal advice in any message" },
  hospitality: { name: "Hospitality", label: "restaurants, cafes, bars, function and event venues", tag: "sf-hospitality", target: 15, weekly: 4, off: true, social: true, who: "guests", place: "venue", fit: "an established venue with bookings or functions and 100+ Google reviews", skip: "chains run by a head office, food trucks with no bookings", angle: "booking and function enquiries missed during service, DMs answered days later, group bookings going elsewhere" },
  multi: { name: "Multi-location", label: "multi-location service businesses (3+ locations under one brand: clinic groups, gyms and studios, salons, vet clinics, childcare, owner-run service franchises)", tag: "sf-multi-location", target: 20, weekly: 5, who: "customers", place: "business", fit: "3+ locations under one brand and one website, owner or regional manager still reachable", skip: "national chains run by a corporate head office, franchise HQs", angle: "enquiries spread across locations with nobody owning the follow-up; every site answering differently; owners can't see what's leaking" },
};
var ALL_V = Object.keys(OUTREACH);
var OUTREACH_DEFAULT_ON = ALL_V.filter((v) => !OUTREACH[v].off);
function outreachOn(settings) {
  const on = settings?.outreach?.on;
  const list = Array.isArray(on) ? on.filter((v) => OUTREACH[v]) : OUTREACH_DEFAULT_ON;
  return list.length ? list : OUTREACH_DEFAULT_ON;
}
async function jobs(env) {
  return (await getSettings(env)).hunts || [];
}
async function suppressed(env, email) {
  const c = campaignConfig(await getSettings(env));
  const x = await findByEmail(env, email);
  if (!x) return null;
  const tags = (x.tags || []).map((t) => String(t).toLowerCase());
  const hit = [...c.suppression_tags, ...c.previous_campaign_tags, c.entry_tag].find((t) => tags.includes(t.toLowerCase()));
  if (hit) return hit;
  if (x.dnd || x.dndSettings?.Email?.status === "active") return "Email DND";
  return null;
}
