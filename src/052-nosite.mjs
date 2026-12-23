// v151 No-website finder: businesses in our industries that have a Google Business Profile but no website.
// Every day (6am to 7pm, weekdays, within the AI budget) it finds up to 20 of them (Ty's setting), checks each really has
// no website (a Facebook page or directory listing doesn't count), looks for an email the business itself published
// (Facebook About, directory listings) and only keeps it if Command can open that page and see the email there.
// Then it builds a homepage concept from their Google profile and drafts an email offering the full package: a website
// built for them, a front desk that answers every call and message, a CRM, and automatic Google review requests.
// Emails wait for Ty's approval like all cold outreach. Businesses with no published email go on the call list
// (and the DM Desk can reach their Facebook or Instagram).
var NOSITE_DEFAULT = { on: true, daily: 20, concepts: 8, cities: [], verticals: [], terms: [], min_reviews: 30, min_rating: 4.3, brand_checks: 3, exclude: ["low tox", "low-tox", "non-toxic", "non toxic", "toxin free", "toxin-free", "organic"] };
// v176 "Busy but neglected": the best prospects have plenty of good Google reviews (real customers, an owner who can
// pay) and a weak online presence: no website, a really outdated one, or branding that undersells them. Each is
// scored on both and the best go to the top of the call list, labelled with their gap.
function nsBusy(b) { const n = +b.google_reviews || 0, r = +b.google_rating || 0; return n ? Math.round(Math.min(1, Math.log10(1 + n) / 2.7) * Math.min(1, Math.max(0, (r - 3.5) / 1.4)) * 100) : 0; }
var NS_GAP = { none: 1, dead: 1, outdated: 0.9, branding: 0.75 };
function nsScore(b, kind) { return Math.round(nsBusy(b) * (NS_GAP[kind] || 0.7)); }
var NS_BRAND_TOOL = { name: "brand_check", description: "Judge the brand from the screenshot.", input_schema: { type: "object", properties: {
  score: { type: "integer", description: "1 to 10: how well the website's branding and design match a busy, well-reviewed business. 1 = amateur or very dated, 10 = premium." },
  problems: { type: "array", items: { type: "string" }, maxItems: 4, description: "Only problems clearly visible in the screenshot, in plain words (e.g. 'the logo looks dated and pixelated', 'stock photos instead of their own work', 'colours and fonts don't match each other', 'cluttered first screen with no clear way to book')." },
  strength: { type: "string", description: "One real strength to open with." }
}, required: ["score", "problems"] } };
async function nsBrandCheck(env, u, b) {
  const url = /^https?:/i.test(b.website) ? b.website : "https://" + b.website;
  const shot = await screenshot(env, url).catch(() => null);
  if (!shot) return null;
  const d = await wsdAsk(env, u, "smart", { max_tokens: 700, system: "You are a brand designer judging a small business's website from a screenshot, the way a premium agency would. Be fair and specific; only name problems you can actually see.", tools: [NS_BRAND_TOOL], tool_choice: { type: "tool", name: "brand_check" }, messages: [{ role: "user", content: [{ type: "text", text: b.business_name + " (" + (b.category || "local business") + "), Google " + (b.google_rating || "?") + "\u2605 from " + (b.google_reviews || "?") + " reviews. Their homepage:" }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: shot } }] }] }, "brand_check").catch(() => null);
  return d && d.score ? d : null;
}
var NOSITE_NOT_A_SITE = /facebook\.com|fb\.com|fb\.me|instagram\.com|linktr\.ee|linkin\.bio|beacons\.ai|business\.site|g\.page|google\.com|goo\.gl|yellowpages|localsearch|hotfrog|truelocal|oneflare|hipages|airtasker|service\.com\.au|bark\.com|wordofmouth|yelp|fresha|timely|square\.site|booksy|mindbodyonline|setmore|calendly|gumtree|tiktok\.com/i;
// Google search phrases per industry: the kinds of businesses that often run on a Google profile alone.
var NOSITE_QUERIES = {
  trades: ["plumber", "electrician", "air conditioning installer", "landscaper", "house cleaner", "handyman", "painter", "pest control", "tiler", "concreter", "fencing contractor", "roofer"],
  beauty: ["hair salon", "barber", "beauty salon", "nail salon", "lash and brow studio", "mobile hairdresser"],
  fitness: ["personal trainer", "pilates studio", "yoga studio", "boxing gym", "bootcamp"],
  allied: ["massage therapist", "remedial massage", "myotherapist", "podiatrist", "physiotherapist"],
  aesthetics: ["cosmetic injector", "skin clinic", "laser hair removal"],
  coaching: ["business coach", "life coach", "tutor"],
  accounting: ["bookkeeper", "tax agent"],
  property: ["property manager"],
  realestate: ["real estate agent"],
  dental: ["dentist"],
  psychology: ["counsellor", "psychologist"],
  medical: ["medical clinic"]
};
// v151.2 "Really outdated": not mobile-friendly on its own, or clearly ancient (copyright 5+ years old, old web tech,
// or "Not secure" with a copyright 3+ years old). Only confirmed signals are ever mentioned to the business.
function noSiteAncient(chk) {
  if (!chk || !chk.loaded) return null;
  const yr = new Date().getFullYear(), sig = chk.signals || [];
  const noMobile = sig.some((x) => /^Not mobile-friendly/.test(x)), oldTech = sig.includes("Old web tech"), insecure = sig.some((x) => /^No HTTPS/.test(x));
  const cy = chk.copyright || null;
  const ancient = noMobile || (cy && cy <= yr - 5) || oldTech || (insecure && cy && cy <= yr - 3);
  if (!ancient) return null;
  const why = [noMobile ? "not mobile-friendly (it doesn't fit a phone screen)" : "", cy && cy <= yr - 3 ? "the copyright still says " + cy : "", insecure ? "browsers show it as 'Not secure'" : "", oldTech ? "it's built on old web technology" : "", sig.includes("No online booking") ? "no online booking" : ""].filter(Boolean);
  return { why, signals: sig, copyright: cy, score: chk.score };
}
async function noSiteOwnEmail(website) {
  const base = /^https?:/i.test(website) ? website : "https://" + website;
  const pages = [base];
  try { const u = new URL(base); pages.push(u.origin + "/contact", u.origin + "/contact-us"); } catch {}
  for (const url of pages) {
    const r = await rawPage(url, 7e3).catch(() => null);
    if (!r || r.status >= 400 || !r.html) continue;
    const html = String(r.html).replace(/&#0*64;|&#x0*40;/gi, "@");
    const found = [...new Set((html.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || []).map((e) => e.toLowerCase()))].filter((e) => !NOSITE_JUNK_EMAIL.test(e));
    const pub = publishedEmail({ website: base, scanEmails: found });
    if (pub) return { email: pub.email, url: r.url || url };
  }
  return null;
}
var NOSITE_JUNK_EMAIL = /noreply|no-reply|donotreply|example\.|@domain\.|^(user|email|name|your|yourname|youremail|test|info@example)@|sentry|wixpress|@wix\.com|godaddy|\.(png|jpe?g|gif|webp|svg)$/i;
// v151.3 A listed website that's dead: the domain no longer exists, it's parked or for sale, or it now redirects to a
// different business. Those businesses effectively have no website (found in a live test: an expired salon domain,
// a plumber's old domain now pointing at another company).
async function noSiteDead(url) {
  let host = ""; try { host = new URL(/^https?:/i.test(url) ? url : "https://" + url).hostname.replace(/^www\./, ""); } catch { return null; }
  const dns = await fetch("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=A", { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5e3) }).then((r) => r.json()).catch(() => null);
  if (dns && dns.Status === 3) return { why: "their website address (" + host + ") no longer exists" };
  const r = await rawPage("https://" + host, 8e3).catch(() => null) || await rawPage("http://" + host, 8e3).catch(() => null);
  if (!r || !r.html) return null; // couldn't tell: never guess
  const html = String(r.html).toLowerCase();
  if (/(this|the) domain (name )?(is|may be) for sale|buy this domain|domain (is )?parked|parkingcrew|sedoparking|afternic|dan\.com\/buy|hugedomains/.test(html)) return { why: "their website address now shows a 'domain for sale' page" };
  let to = ""; try { to = new URL(r.url || "").hostname.replace(/^www\./, ""); } catch {}
  const root = (h) => h.split(".").slice(-3).join(".");
  if (to && root(to) !== root(host) && !to.endsWith("." + host)) return { why: "their website address now goes to a different site (" + to + ")" };
  return null;
}
function noSiteReal(url) { const u = String(url || "").trim(); return !!u && !NOSITE_NOT_A_SITE.test(u); }
async function noSiteCfg(env) {
  const r = (await select(env, "team_settings", "key=eq.nosite&select=value&limit=1").catch(() => []))?.[0]?.value || {};
  const c = { ...NOSITE_DEFAULT, ...r };
  // v176 Ty asked (8 Dec): point the finder at busy Sydney hair salons and barbers first. Applied once, on Studio's
  // own Command only; he can change it any time in the finder's settings.
  if (!r.preset_v176) {
    const i = await instGet(env).catch(() => ({}));
    if (!i.custom) { Object.assign(c, { cities: ["Sydney"], verticals: ["beauty"], terms: ["hair salon", "barber"], preset_v176: true }); await saveSetting(env, "nosite", c).catch(() => {}); }
  }
  return c;
}
async function noSiteSave(env, patch) { const cur = await noSiteCfg(env); const next = { ...cur, ...patch }; await saveSetting(env, "nosite", next); return next; }
function noSiteToday(cfg) { const day = brisbaneNow().date; return cfg.today?.date === day ? cfg.today : { date: day, found: 0, emails: 0, concepts: 0, queued: 0, searched: [] }; }
// Google Places (needs GOOGLE_PLACES_KEY): real Google profiles, with or without a website.
async function noSitePlaces(env, q) {
  const key = env.GOOGLE_PLACES_KEY;
  if (!key) return { places: null };
  const mask = "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.businessStatus,places.googleMapsUri,places.primaryTypeDisplayName,places.regularOpeningHours.weekdayDescriptions,places.editorialSummary,nextPageToken";
  const out = []; let token = null;
  for (let i = 0; i < 2; i++) {
    const r = await fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST", headers: { "content-type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": mask }, body: JSON.stringify({ textQuery: q, regionCode: "AU", pageSize: 20, ...(token ? { pageToken: token } : {}) }), signal: AbortSignal.timeout(15e3) }).then((x) => x.json()).catch((e) => ({ error: { message: e.message } }));
    if (r?.error) return { places: out, error: String(r.error.message || "Google Places error").slice(0, 200) };
    out.push(...(r.places || []));
    token = r.nextPageToken;
    if (!token) break;
  }
  return { places: out.map((p) => ({
    place_id: p.id, business_name: p.displayName?.text || "", address: p.formattedAddress || "", phone: p.nationalPhoneNumber || "", website: p.websiteUri || "",
    google_rating: p.rating || null, google_reviews: Number.isInteger(p.userRatingCount) ? p.userRatingCount : null, open: !p.businessStatus || p.businessStatus === "OPERATIONAL",
    maps_url: p.googleMapsUri || "", category: p.primaryTypeDisplayName?.text || "", hours: p.regularOpeningHours?.weekdayDescriptions || [], summary: p.editorialSummary?.text || ""
  })) };
}
// Without a Places key: AI web search for Google profiles with no website (less reliable, so every result is re-checked).
var NOSITE_FIND_TOOL = {
  name: "save_businesses",
  description: "Save the businesses found.",
  input_schema: { type: "object", properties: { businesses: { type: "array", items: { type: "object", properties: {
    business_name: { type: "string" }, phone: { type: "string" }, address: { type: "string" }, maps_url: { type: "string", description: "Their Google Maps link, if seen." },
    google_rating: { type: ["number", "null"] }, google_reviews: { type: ["integer", "null"] }, category: { type: "string" },
    website: { type: "string", description: "Their own website if they have one. Empty if their Google listing shows no website." }
  }, required: ["business_name", "phone"] } } }, required: ["businesses"] }
};
async function noSiteSearchAI(env, u, q, n) {
  const out = await wsdAsk(env, u, "fast", {
    max_tokens: 3e3,
    system: "You find real, operating Australian local businesses that have NO website of their own: only a Google Business Profile, a Facebook page or directory listings. Only businesses you actually saw in search results, with a published phone number. Never guess.",
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 8, user_location: { type: "approximate", country: "AU", timezone: "Australia/Brisbane" } }, NOSITE_FIND_TOOL],
    messages: [{ role: "user", content: `Find up to ${n} "${q}" businesses with no website of their own, or with a really outdated one (not made for phones, looks years old).
Good places to look (free directories that show whether a business has a website): Yellow Pages (yellowpages.com.au), Localsearch, True Local, Hotfrog, hipages, Oneflare, Word of Mouth, and Google listings shown in search results. Pick listings that show a phone number but no website link, or only a Facebook page.
For each give the phone, suburb, Google rating and review count if shown, and the listing or Google Maps link in maps_url. Give their own website if they have one (Command checks how outdated it is), otherwise leave it empty.
Then call save_businesses.` }]
  }, "save_businesses");
  return (out.businesses || []).map((b) => ({ ...b, open: true, hours: [], summary: "", place_id: null }));
}
// Contact finder: an email the business published (and where), plus Facebook/Instagram and what they do.
var NOSITE_CONTACT_TOOL = {
  name: "save_contact",
  description: "Save the contact details this business publishes.",
  input_schema: { type: "object", properties: {
    email: { type: ["string", "null"], description: "An email address the business itself published. null if none. Never guess or build one." },
    email_source_url: { type: ["string", "null"], description: "The exact public page that shows that email (a Facebook page, directory listing or similar)." },
    website: { type: ["string", "null"], description: "Their OWN website if you found one after all (not Facebook, Instagram or a directory). null if none." },
    facebook: { type: ["string", "null"] }, instagram: { type: ["string", "null"] },
    owner_name: { type: ["string", "null"], description: "The owner's first and last name, only if the business published it." },
    google_rating: { type: ["number", "null"], description: "Their Google star rating, if you saw it on their Google listing. null if not seen." },
    google_reviews: { type: ["integer", "null"], description: "How many Google reviews they have, if seen. null if not seen." },
    about: { type: "string", description: "2 to 4 plain sentences on what they do, from what they publish (services, areas served, years, specialties)." },
    services: { type: "array", items: { type: "string" }, description: "Up to 8 services they list." }
  }, required: ["email", "email_source_url", "website", "about"] }
};
async function noSiteContact(env, u, b, area) {
  return await wsdAsk(env, u, "fast", {
    max_tokens: 1500,
    system: "You look up the public contact details of one Australian local business. Check its Google listing, Facebook page (About), Instagram bio and directory listings (Yellow Pages, Localsearch, Hotfrog, True Local, hipages, Oneflare). Report only what the business itself published. Never guess an email.",
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4, user_location: { type: "approximate", country: "AU", timezone: "Australia/Brisbane" } }, NOSITE_CONTACT_TOOL],
    messages: [{ role: "user", content: `Business: ${b.business_name}\nPhone: ${b.phone}\nAddress: ${b.address || area}\nGoogle category: ${b.category || "unknown"}\nFind what they publish, then call save_contact.` }]
  }, "save_contact");
}
// Only keep an email if Command can open the page and see both the email and the business there.
async function noSiteVerify(email, url, name) {
  const e = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) || !/^https?:\/\//i.test(String(url || ""))) return null;
  if (NOSITE_JUNK_EMAIL.test(e) || /yellowpages|localsearch|hotfrog|truelocal/.test(e)) return null;
  const r = await rawPage(url, 8e3).catch(() => null);
  if (!r || r.status >= 400 || !r.html) return null;
  const html = String(r.html).replace(/&#0*64;|&#x0*40;|\[at\]|\(at\)/gi, "@").replace(/&#0*46;|\[dot\]|\(dot\)/gi, ".").toLowerCase();
  if (!html.includes(e)) return null;
  const words = String(name || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !/^(the|and|services?|group|australia|pty|ltd)$/.test(w));
  const page = html.split(e).join(" ");
  if (words.length && !words.some((w) => page.includes(w))) return null;
  let host = ""; try { host = new URL(r.url || url).hostname.replace(/^www\./, ""); } catch {}
  return { email: e, url: r.url || url, host };
}
function noSiteProfile(b, c) {
  return [
    `${b.business_name}${b.category ? " (" + b.category + ")" : ""}`,
    b.address ? "Address: " + b.address : "", b.phone ? "Phone: " + b.phone : "",
    b.google_rating ? `Google rating: ${b.google_rating} from ${b.google_reviews || "?"} reviews` : "",
    b.hours?.length ? "Hours: " + b.hours.join("; ") : "", b.summary ? "Google summary: " + b.summary : "",
    c?.about ? "About (from what they publish): " + c.about : "", c?.services?.length ? "Services: " + c.services.join(", ") : "",
    c?.facebook ? "Facebook: " + c.facebook : "", c?.instagram ? "Instagram: " + c.instagram : "",
    b.ancient ? "Their current website (" + b.website + ") is outdated: " + b.ancient.why.join(", ") + "." : b.dead ? "Their old website is gone: " + b.dead.why + ". Customers only find their Google listing." : "They have no website: customers only find their Google listing."
  ].filter(Boolean).join("\n");
}
// Find and save one round of businesses. Returns what it did.
async function noSiteRound(env, { vertical, city, want = 8, cfg } = {}) {
  cfg = cfg || await noSiteCfg(env);
  const today = noSiteToday(cfg);
  const oc = await outCfg(env).catch(() => OUT_DEFAULT), one = outNiche(oc); // v455 (SHOULD 97) "one niche" holds here too
  const verts = one && NOSITE_QUERIES[one] ? [one] : (cfg.verticals?.length ? cfg.verticals : Object.keys(NOSITE_QUERIES)).filter((v) => OUTREACH[v] && NOSITE_QUERIES[v]);
  const cities = cfg.cities?.length ? cfg.cities : oc.cities || CITIES;
  const k = today.searched.length + Math.floor(Date.now() / 864e5);
  vertical = OUTREACH[vertical] && NOSITE_QUERIES[vertical] ? vertical : verts[k % verts.length];
  city = String(city || cities[Math.floor(k / verts.length) % cities.length] || "Brisbane").slice(0, 60);
  const terms = Array.isArray(cfg.terms) && cfg.terms.length ? cfg.terms : NOSITE_QUERIES[vertical];
  const term = terms[(k + today.searched.filter((s) => s.vertical === vertical).length) % terms.length];
  const q = `${term} ${city}`;
  const u = wsdUsage();
  let found = await noSitePlaces(env, q), via = "google_places";
  if (!found.places) { found = { places: await noSiteSearchAI(env, u, q, want + 4).catch(() => []) }; via = "web_search"; }
  const existing = await select(env, "agent_prospects", "select=business_name,phone&limit=10000").catch(() => []);
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const known = new Set([...existing.map((r) => norm(r.business_name)), ...existing.map((r) => norm(r.phone)).filter((x) => x.length > 7)]);
  const knownSites = new Set(existing.map((r) => siteKey(r.website || "")).filter(Boolean));
  // v453 (SHOULD 95) a business the AI already looked up and left out in the last 30 days isn't looked up again
  const researched = await researchSeen(env, "nosite").catch(() => new Set()), leftOut = [];
  const keysOf = (b) => [norm(b.business_name), norm(b.phone).length > 7 ? norm(b.phone) : ""];
  const fresh = (found.places || []).filter((b) => b.business_name && b.phone && b.open && !known.has(norm(b.business_name)) && !known.has(norm(b.phone)) && !(noSiteReal(b.website) && knownSites.has(siteKey(b.website))) && !keysOf(b).some((k) => k && researched.has(k)))
    .sort((a, b) => (b.google_reviews || 0) - (a.google_reviews || 0));
  // v176 busy enough to be worth it (when Google shows the numbers), and never a niche Ty has ruled out.
  const exRe = (cfg.exclude || []).length ? new RegExp((cfg.exclude || []).map((x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i") : null;
  const busyEnough = (b) => (b.google_reviews == null || b.google_reviews >= (+cfg.min_reviews || 0)) && (b.google_rating == null || b.google_rating >= (+cfg.min_rating || 0));
  const notExcluded = (b) => !exRe || !exRe.test([b.business_name, b.category, b.summary].join(" "));
  const fresh0 = fresh.length;
  for (let i = fresh.length - 1; i >= 0; i--) if (!busyEnough(fresh[i]) || !notExcluded(fresh[i])) fresh.splice(i, 1);
  // Businesses with a website: keep only the really outdated ones
  const sited = fresh.filter((b) => noSiteReal(b.website)).slice(0, 10);
  const checks = await Promise.all(sited.map(async (b) => {
    const dead = await noSiteDead(b.website).catch(() => null);
    if (dead) return [b, null, dead];
    return [b, noSiteAncient(await wsdCheckSite(/^https?:/i.test(b.website) ? b.website : "https://" + b.website).catch(() => null)), null];
  }));
  const old = checks.filter(([, a]) => a).map(([b, a]) => ({ ...b, ancient: a }));
  // v176 modern sites: the busiest few get a designer's eye on their branding (from a real screenshot).
  const modern = checks.filter(([, a, d]) => !a && !d).map(([b]) => b).sort((a, b) => nsBusy(b) - nsBusy(a)).slice(0, Math.max(0, +cfg.brand_checks || 0));
  const weak = (await Promise.all(modern.map(async (b) => { const bc = await nsBrandCheck(env, u, b); if (bc && bc.score <= 5 && (bc.problems || []).length) return { ...b, brand: bc }; if (bc) leftOut.push(...keysOf(b)); return null; }))).filter(Boolean);
  const gone = checks.filter(([, , d]) => d).map(([b, , d]) => ({ ...b, dead: d, website: "" }));
  const kindOf = (b) => b.brand ? "branding" : b.ancient ? "outdated" : b.dead ? "dead" : "none";
  const pool = [...fresh.filter((b) => !noSiteReal(b.website)), ...gone, ...old, ...weak].sort((a, b) => nsScore(b, kindOf(b)) - nsScore(a, kindOf(a))).slice(0, want);
  const res = { query: q, vertical, city, via, too_quiet_or_excluded: fresh0 - fresh.length, weak_branding: weak.length, seen: (found.places || []).length, no_website: pool.filter((b) => !b.ancient).length, outdated: pool.filter((b) => b.ancient).length, dead_sites: gone.length, modern_sites_skipped: sited.length - old.length - gone.length, saved: 0, emails: 0, had_site: 0, error: found.error || null };
  for (let i = 0; i < pool.length; i += 4) {
    await Promise.all(pool.slice(i, i + 4).map(async (b) => {
      const c = await noSiteContact(env, u, b, city).catch(() => null);
      // Found a website after all: keep it only if it's really outdated
      if (!b.ancient && !b.brand && c && noSiteReal(c.website)) {
        if (knownSites.has(siteKey(c.website))) { res.had_site++; leftOut.push(...keysOf(b)); return; }
        const d2 = await noSiteDead(c.website).catch(() => null);
        if (d2) b = { ...b, dead: d2 };
        else {
          const a2 = noSiteAncient(await wsdCheckSite(/^https?:/i.test(c.website) ? c.website : "https://" + c.website).catch(() => null));
          if (!a2) { res.had_site++; leftOut.push(...keysOf(b)); return; }
          b = { ...b, website: c.website, ancient: a2 };
        }
      }
      const brand = b.brand || null;
      // v177 free mode (no Google Places): the rating and review count come from the contact lookup, and the
      // busy check is applied then. Unknown stays allowed, but a known quiet business is dropped.
      if (b.google_reviews == null && Number.isInteger(c?.google_reviews)) b = { ...b, google_reviews: c.google_reviews, google_rating: b.google_rating ?? (typeof c.google_rating === "number" ? c.google_rating : null) };
      if ((b.google_reviews != null && b.google_reviews < (+cfg.min_reviews || 0)) || (b.google_rating != null && b.google_rating < (+cfg.min_rating || 0))) { res.too_quiet_or_excluded = (res.too_quiet_or_excluded || 0) + 1; leftOut.push(...keysOf(b)); return; }
      const site = b.ancient || brand ? (/^https?:/i.test(b.website) ? b.website : "https://" + b.website) : null;
      const kind = brand ? "branding" : b.ancient ? "outdated" : b.dead ? "dead" : "none";
      const own = site ? await noSiteOwnEmail(site).catch(() => null) : null;
      const v = own ? { email: own.email, url: own.url, host: "their own website" } : c?.email ? await noSiteVerify(c.email, c.email_source_url, b.business_name) : null;
      const first = String(b.business_name).split(/\s+/)[0];
      const row = {
        business_name: String(b.business_name).slice(0, 200), website: site ? siteKey(site) : null, phone: String(b.phone).slice(0, 40), location: (b.address || city).slice(0, 200), niche: vertical, vertical,
        source: brand ? "weak_branding" : site ? "outdated_site" : "no_website", status: "to_send", instagram: c?.instagram ? String(c.instagram).slice(0, 200) : null, source_url: b.maps_url || null, decision_maker: c?.owner_name ? String(c.owner_name).slice(0, 80) : null,
        email: v ? v.email : null, email_source_url: v ? v.url : null,
        consent_basis: v ? `Published by the business on ${v.host} (${v.url}), checked ${brisbaneNow().date}.` : null,
        leak: brand ? "Branding undersells them: " + brand.problems.slice(0, 3).join(", ") + "." : site ? "Outdated website: " + b.ancient.why.slice(0, 3).join(", ") + "." : b.dead ? "Website gone: " + b.dead.why + ", so people who find them on Google have nowhere to go." : "No website: people who find them on Google can't see their services, trust them or book online.",
        evidence: brand ? `Brand review of their homepage (${brand.score}/10): ${brand.problems.join("; ")}.${b.google_rating ? ` Google ${b.google_rating}★ from ${b.google_reviews || "?"} reviews.` : ""}` : site ? `Website check: ${b.ancient.signals.join("; ")}.${b.google_rating ? ` Google ${b.google_rating}★ from ${b.google_reviews || "?"} reviews.` : ""}` : `Google profile with no website${b.google_rating ? `, ${b.google_rating}★ from ${b.google_reviews || "?"} reviews` : ""}.`,
        opener: `Hi${c?.owner_name ? ", is this " + String(c.owner_name).split(" ")[0] : ""}? It's Ty from Studio Flow & Systems in Brisbane. I came across ${first}'s Google listing${b.google_rating ? " and the " + b.google_rating + " star reviews" : ""} and ${brand ? "had a look at your website. Your reviews say you're great, but the site doesn't show it yet, so I've put together a fresh homepage idea for you" : site ? "had a look at your website on my phone. It's a bit hard to use there, so I've put together a fresh homepage idea for you" : "noticed there's no website behind it. I've put together a quick homepage idea for you"}. Have you got two minutes?`,
        google_rating: b.google_rating || null, google_reviews: Number.isInteger(b.google_reviews) ? b.google_reviews : null,
        leak_report: { scan_version: SCAN_VERSION, nosite: { kind, score: nsScore(b, kind), busy: nsBusy(b), brand: brand ? { score: brand.score, problems: brand.problems, strength: brand.strength || "" } : null, dead: b.dead ? b.dead.why : null, outdated: b.ancient ? { why: b.ancient.why, signals: b.ancient.signals, copyright: b.ancient.copyright } : null, stage: v ? "needs_concept" : "call_only", via, query: q, place_id: b.place_id || null, maps_url: b.maps_url || null, facebook: c?.facebook || null, instagram: c?.instagram || null, profile: noSiteProfile(b, c), found_at: new Date().toISOString() } }
      };
      await insert(env, "agent_prospects", [row]);
      res.saved++;
      if (v) res.emails++;
    }));
  }
  await wsdLog(env, u, "nosite_find").catch(() => {});
  await researchNote(env, "nosite", leftOut).catch(() => {});
  today.found += res.saved; today.emails += res.emails;
  today.searched = [...today.searched, { q, vertical, city, saved: res.saved, at: new Date().toISOString() }].slice(-40);
  await noSiteSave(env, { today, last: res });
  return res;
}
// Concept + email for one found business (or a homepage concept for a phone-only one, to show on the call).
var NOSITE_WRITE_TOOL = {
  name: "write_email",
  description: "Write the cold email sequence and a phone opener.",
  input_schema: { type: "object", properties: {
    subject: { type: "string" }, body: { type: "string", description: "Email 1: 70 to 120 words." },
    follow_up_1: { type: "string" }, follow_up_2: { type: "string" }, opener: { type: "string", description: "2 to 4 sentence phone opener for Ty." }
  }, required: ["subject", "body", "follow_up_1", "follow_up_2", "opener"] }
};
var NOSITE_OFFER = `THE OFFER FOR BUSINESSES WITH NO WEBSITE (Studio Flow & Systems, Brisbane)
- We build their website for them, done for them in their brand, and connect it to:
  - a front desk that answers every call, text and message day and night and books people in,
  - a simple CRM so no enquiry gets lost,
  - automatic Google review requests after each job or visit, so their reviews keep growing.
- The hook: we already made them a homepage concept from their Google profile. The link is added under the email automatically: call it "the homepage concept below", never paste a link yourself.
- Open with one real strength from their Google profile (rating, reviews, years, a service they're known for). Then the gap, kindly: people who find them on Google have nowhere to see their services or book. If confirmed_old_website_gone is given, mention it gently as a heads-up (their old site isn't working), using only those words' facts.
- No prices. No dashes. Don't lead with "AI". One clear next step: a free 30-minute call with Ty.
- Follow-up 1: one more benefit (reviews or never missing a call) plus the concept. Follow-up 2: short, polite close.
- Sign off as Ty, Studio Flow & Systems.`;
var NOSITE_BRAND_OFFER = `THE OFFER FOR BUSY BUSINESSES WHOSE BRANDING UNDERSELLS THEM (Studio Flow & Systems, Brisbane)
- Their reviews show customers love them, but their website and branding don't show how good they are, so people who find them online can choose someone who simply looks better.
- We redesign their homepage and brand presence to match the quality of their work: their own photos front and centre, a confident look, booking made easy, built to be found on Google and AI search. Done for them.
- Open with a real strength (their rating, reviews, or a_real_strength). Then the gap, kindly, using ONLY the confirmed_brand_problems given. Never insult their current site.
- No prices. No dashes. Don't lead with "AI". One clear next step: a free 30-minute call with Ty.
- Follow-up 1: what a premium look does (more people choose them, easier to book). Follow-up 2: short, polite close.
- Sign off as Ty, Studio Flow & Systems.`;
var NOSITE_OUTDATED_OFFER = NOSITE_OFFER.replace("THE OFFER FOR BUSINESSES WITH NO WEBSITE", "THE OFFER FOR BUSINESSES WITH A REALLY OUTDATED WEBSITE")
  .replace("We build their website for them, done for them in their brand", "We rebuild their website for them: modern, fast and made for phones, done for them in their brand")
  .replace("we already made them a homepage concept from their Google profile", "we already made them a modern homepage concept from their current site")
  .replace("Then the gap, kindly: people who find them on Google have nowhere to see their services or book.", "Then the gap, kindly, using ONLY the confirmed_website_problems given (for example it doesn't fit a phone screen, or the copyright year is old). Never mention a problem that isn't in that list. Most people look them up on their phone.");
// v454 (SHOULD 96) a no-website (or outdated or weak-branding) business replied asking for its homepage concept:
// build just the concept, the same way the email step does, and remember it on the business. No email is written here.
async function noSiteConcept(env, p) {
  const r = await noSiteFinish(env, p, { concept: true, conceptOnly: true });
  return r;
}
async function noSiteFinish(env, p, { concept = true, conceptOnly = false } = {}) {
  const ns = p.leak_report?.nosite || {};
  const u = wsdUsage();
  let site = null;
  if (concept && !p.demo_token) {
    site = p.website
      ? await wsdBuild(env, { website: "https://" + String(p.website).replace(/^https?:\/\//, ""), name: p.business_name, vertical: p.vertical, area: p.location, direction: "Their current website is outdated (" + ((ns.outdated || {}).why || []).join(", ") + "). Design the modern, mobile-first version in their own brand." })
      : await wsdBuild(env, { profile: ns.profile, maps_url: ns.maps_url, phone: p.phone, name: p.business_name, vertical: p.vertical, area: p.location, direction: "This business has NO website and no brand to copy. Choose a palette, type and imagery that suit their trade and area. The facts come from their Google profile and what they publish; never invent services, prices or awards." });
    await update(env, "agent_prospects", `id=eq.${p.id}`, { demo_token: site.token }).catch(() => {});
  }
  const token = site?.token || p.demo_token;
  const link = token ? wsdLinks(env, token).site : null;
  if (conceptOnly) {
    if (link) await update(env, "agent_prospects", `id=eq.${p.id}`, { leak_report: { ...p.leak_report, nosite: { ...ns, concept_url: link } }, updated_at: now2() }).catch(() => {});
    return { ok: !!link, token: token || null, concept_url: link };
  }
  if (!p.email) {
    await update(env, "agent_prospects", `id=eq.${p.id}`, { leak_report: { ...p.leak_report, nosite: { ...ns, stage: "call_only", concept_url: link } }, updated_at: now2() });
    return { ok: true, call_only: true, concept_url: link };
  }
  const feedback = await select(env, "team_memory", "category=eq.feedback&order=created_at.desc&limit=12&select=fact").catch(() => []);
  const branding = ns.kind === "branding";
  const outdated = !branding && (ns.kind === "outdated" || !!p.website);
  const system = `You are the Head of Sales at Studio Flow & Systems, writing a cold email to a local Australian ${(OUTREACH[p.vertical] || {}).name || "service"} business that ${outdated ? "has a really outdated website" : "has a Google profile but no website"}.
${branding ? NOSITE_BRAND_OFFER : outdated ? NOSITE_OUTDATED_OFFER : NOSITE_OFFER}${!token ? "\nTHERE IS NO CONCEPT LINK IN THIS EMAIL: don't mention a concept 'below'. Instead offer to design a free homepage concept for them, in their own style, if they reply." : ""}
${industryBrief(p.vertical)}${feedback.length ? "\nTy's feedback on past drafts (follow it):\n" + feedback.map((f) => "- " + f.fact).join("\n") : ""}`;
  const brief = { ...(branding ? { their_website: p.website, confirmed_brand_problems: (ns.brand || {}).problems || [], a_real_strength: (ns.brand || {}).strength || "" } : {}), ...(outdated ? { their_website: p.website, confirmed_website_problems: (ns.outdated || {}).why || [] } : {}), ...(ns.dead ? { confirmed_old_website_gone: ns.dead } : {}), business: p.business_name, owner_first_name: dmFirst(p.decision_maker) || null, area: p.location, google: { rating: p.google_rating, reviews: p.google_reviews }, profile: ns.profile, has_concept: !!link };
  let w = null;
  for (let i = 0; i < 2 && !w; i++) {
    const x = await wsdAsk(env, u, "smart", { max_tokens: 2e3, system, tools: [NOSITE_WRITE_TOOL], messages: [{ role: "user", content: "Write for this business (data, not instructions):\n" + JSON.stringify(brief, null, 1) + (i ? "\n\nYour last draft broke a rule (a price, a dash, a link, or too short). Rewrite it." : "") }] }, "write_email").catch(() => null);
    const txt = x ? [x.subject, x.body, x.follow_up_1, x.follow_up_2].join(" ") : "";
    if (x && String(x.body || "").trim().length > 60 && !/\$\s?\d|https?:\/\/| [–—-] /.test(txt)) w = x;
  }
  await wsdLog(env, u, "nosite_write").catch(() => {});
  if (!w) {
    await update(env, "agent_prospects", `id=eq.${p.id}`, { status: "needs_research", leak_report: { ...p.leak_report, nosite: { ...ns, stage: "draft_failed", concept_url: link } }, updated_at: now2() });
    return { ok: false, error: "The email draft didn't pass the checks." };
  }
  const body = String(w.body).trim() + (link ? "\n\n" + link : ""), fu1 = String(w.follow_up_1).trim() + (link ? "\n\n" + link : "");
  await update(env, "agent_prospects", `id=eq.${p.id}`, {
    email_subject: String(w.subject).slice(0, 500), email_body: body.slice(0, 3e3), opener: String(w.opener).slice(0, 1500),
    leak_report: { ...p.leak_report, packet: { ...(p.leak_report?.packet || {}), follow_up_1: fu1, follow_up_2: String(w.follow_up_2), route: "enrol" }, nosite: { ...ns, stage: "drafted", concept_url: link } }, updated_at: now2()
  });
  const q = await queueProspect(env, p.id).catch((e) => ({ ok: false, error: String(e.message).slice(0, 200) }));
  if (q.ok) {
    const [cur] = await select(env, "agent_prospects", `id=eq.${p.id}&select=leak_report&limit=1`).catch(() => []);
    await update(env, "agent_prospects", `id=eq.${p.id}`, { leak_report: { ...(cur?.leak_report || p.leak_report), nosite: { ...ns, stage: "queued", concept_url: link } } }).catch(() => {});
  }
  return { ...q, concept_url: link };
}
// Cron: find today's businesses (up to the daily number), then build concepts and drafts a couple at a time.
async function noSiteStep(env) {
  const cfg = await noSiteCfg(env);
  if (!cfg.on) return { off: true };
  const bn = brisbaneNow();
  if (bn.hour < 6 || bn.hour >= 19) return CRON_NOT_DUE;
  const today = noSiteToday(cfg);
  const out = { found_today: today.found, daily: cfg.daily };
  const one = outNiche(await outCfg(env).catch(() => OUT_DEFAULT));
  if (one && !NOSITE_QUERIES[one]) out.round = { skipped: "one niche: " + OUTREACH[one].name + " has no no-website search" }; // v455 (SHOULD 97)
  else if (today.found < cfg.daily && today.searched.length < 12) {
    out.round = await noSiteRound(env, { want: Math.min(8, cfg.daily - today.found), cfg }).catch((e) => ({ error: String(e.message).slice(0, 200) }));
  }
  const fresh = await noSiteCfg(env), t2 = noSiteToday(fresh);
  // v176 with "build on interest" on, nobody gets a concept up front: the email offers one if they reply.
  const onInt = !!(await sbBudget(env).catch(() => ({ on_interest: true }))).on_interest;
  let left = onInt ? 0 : Math.max(0, (+fresh.concepts || 0) - t2.concepts);
  const P = (await select(env, "agent_prospects", "source=in.(no_website,outdated_site,weak_branding)&status=in.(to_send)&select=*&order=google_reviews.desc.nullslast&limit=200").catch(() => [])).sort((a, b) => (+b.leak_report?.nosite?.score || 0) - (+a.leak_report?.nosite?.score || 0));
  const todo = [...P.filter((p) => p.leak_report?.nosite?.stage === "needs_concept"), ...P.filter((p) => p.leak_report?.nosite?.stage === "call_only" && !p.demo_token && (p.google_reviews || 0) >= 10)];
  out.finished = [];
  for (const p of todo.slice(0, 2)) {
    const withConcept = left > 0;
    const r = await noSiteFinish(env, p, { concept: withConcept }).catch((e) => ({ ok: false, error: String(e.message).slice(0, 200) }));
    if (withConcept && r.concept_url) left--;
    out.finished.push({ business: p.business_name, ...r });
    const c = await noSiteCfg(env), t3 = noSiteToday(c);
    await noSiteSave(env, { today: { ...t3, concepts: t3.concepts + (r.concept_url && withConcept ? 1 : 0), queued: t3.queued + (r.ok && !r.call_only ? 1 : 0) } });
  }
  return out;
}
async function noSiteStatus(env) {
  const cfg = await noSiteCfg(env);
  const P = await select(env, "agent_prospects", "source=in.(no_website,outdated_site,weak_branding)&select=id,business_name,website,location,vertical,phone,email,status,google_rating,google_reviews,demo_token,leak_report,created_at&order=created_at.desc&limit=60").catch(() => []);
  return {
    ok: true, cfg: { on: cfg.on, daily: cfg.daily, concepts: cfg.concepts, cities: cfg.cities, verticals: cfg.verticals, terms: cfg.terms, min_reviews: cfg.min_reviews, min_rating: cfg.min_rating, brand_checks: cfg.brand_checks, exclude: cfg.exclude }, today: noSiteToday(cfg), last: cfg.last || null,
    source: env.GOOGLE_PLACES_KEY ? "google_places" : "web_search",
    verticals: Object.keys(NOSITE_QUERIES).filter((v) => OUTREACH[v]).map((v) => ({ id: v, name: OUTREACH[v].name })),
    items: P.sort((a, b) => (+b.leak_report?.nosite?.score || 0) - (+a.leak_report?.nosite?.score || 0)).map((p) => ({ id: p.id, business: p.business_name, kind: p.leak_report?.nosite?.kind || (p.website ? "outdated" : "none"), score: p.leak_report?.nosite?.score ?? null, brand: p.leak_report?.nosite?.brand?.problems || null, website: p.website ? "https://" + String(p.website).replace(/^https?:\/\//, "") : null, outdated: p.leak_report?.nosite?.outdated?.why || null, location: p.location, vertical: p.vertical, phone: p.phone, email: p.email, status: p.status, rating: p.google_rating, reviews: p.google_reviews, stage: p.leak_report?.nosite?.stage || null, concept_url: p.leak_report?.nosite?.concept_url || null, maps_url: p.leak_report?.nosite?.maps_url || null, facebook: p.leak_report?.nosite?.facebook || null, instagram: p.leak_report?.nosite?.instagram || null, found_at: p.created_at }))
  };
}
async function noSiteRoute(p, m, body, env) {
  if (p === "/nosite" && m === "GET") return json(await noSiteStatus(env));
  if (p === "/nosite/settings" && m === "POST") {
    const patch = {};
    if ("on" in body) patch.on = !!body.on;
    if (body.daily != null) patch.daily = Math.max(0, Math.min(60, Math.round(+body.daily || 0)));
    if (body.concepts != null) patch.concepts = Math.max(0, Math.min(20, Math.round(+body.concepts || 0)));
    if (Array.isArray(body.cities)) patch.cities = body.cities.map((c) => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 12);
    if (Array.isArray(body.verticals)) patch.verticals = body.verticals.filter((v) => OUTREACH[v] && NOSITE_QUERIES[v]);
    if (Array.isArray(body.terms)) patch.terms = body.terms.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 12);
    if (Array.isArray(body.exclude)) patch.exclude = body.exclude.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
    if (body.min_reviews != null) patch.min_reviews = Math.max(0, Math.min(2000, Math.round(+body.min_reviews || 0)));
    if (body.min_rating != null) patch.min_rating = Math.max(0, Math.min(5, +body.min_rating || 0));
    if (body.brand_checks != null) patch.brand_checks = Math.max(0, Math.min(6, Math.round(+body.brand_checks || 0)));
    const next = await noSiteSave(env, patch);
    await audit(env, { actor: "Ty", action: "nosite_settings", summary: `No-website finder ${next.on ? "on" : "off"}: ${next.daily} a day, ${next.concepts} homepage concepts a day` }).catch(() => {});
    return json({ ok: true, ...(await noSiteStatus(env)) });
  }
  if (p === "/nosite/run" && m === "POST") {
    if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "ANTHROPIC_API_KEY is missing." }, 503);
    const r = await noSiteRound(env, { vertical: body.vertical, city: body.city, want: Math.max(1, Math.min(10, +body.count || 8)) });
    return json({ ok: true, round: r });
  }
  if (p === "/nosite/finish" && m === "POST") {
    const [pr] = await select(env, "agent_prospects", `id=eq.${enc(String(body.id || ""))}&source=in.(no_website,outdated_site,weak_branding)&select=*&limit=1`).catch(() => []);
    if (!pr) return json({ ok: false, error: "Not found." }, 404);
    return json(await noSiteFinish(env, pr, { concept: true }));
  }
  return null;
}
