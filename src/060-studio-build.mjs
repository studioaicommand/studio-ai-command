// v164 Studio builds: the Web Design Director builds a full, hand-made website the way Claude does in chat (like the
// Playball, Karinya and Russell Island pages), instead of filling a template. Research (their site, look, reviews,
// leaks) → a design brief → the whole page written by the top model with the Playball page as the quality bar → a
// critic's review with exact fixes applied → saved as a "Studio build" with the real AI receptionist on it.
// Served at /demo/<slug> exactly like the hand-built ones, and listed with them under "Studio builds".
var SB_INDEX = "studio_builds";
var SB_MODEL = (env) => env.STUDIO_BUILD_MODEL || "claude-opus-5-5";
function sbSlug(name) { return String(name || "site").toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 48) || "site"; }
async function sbIndex(env) { const v = await secGet(env, SB_INDEX).catch(() => null); return Array.isArray(v) ? v : []; }
async function sbGet(env, slug) {
  if (!/^[a-z0-9-]{2,60}$/.test(String(slug || ""))) return null;
  const v = await secGet(env, "sbuild:" + slug).catch(() => null);
  return v && v.page ? v : null;
}
// One lookup for every hand-made page: the fixed ones in the code first, then Studio builds.
async function siteDemoFind(env, slug) {
  if (Object.prototype.hasOwnProperty.call(SITE_DEMOS, slug || "")) return SITE_DEMOS[slug];
  return sbGet(env, slug);
}
var SB_RULES = `You are Studio Flow's senior web designer and front-end developer. You build one complete, beautiful, fast, mobile-first homepage as a single HTML file, to the standard of the reference page you're given (an award-level small-business site), never a template.

QUALITY BAR
- It must look hand-designed for THIS business: a real concept, a confident type pairing (Google Fonts), a palette taken from their brand, generous spacing, strong hierarchy, tasteful motion (CSS only, respects prefers-reduced-motion).
- Mobile first. Test every section in your head at 375px wide: no sideways scroll, tap targets at least 44px, readable 16px+ body text, sticky bottom bar with Call and the main booking action on phones.
- A clear main action above the fold (book, enquire, call), repeated through the page.
- Real content only: their services, prices, hours, area, phone and story from the facts given. Never invent prices, awards, staff names, review quotes, years or numbers. If a fact isn't given, write around it.
- Reviews: only the real ones given, word for word, with the reviewer name as given. If none are given, leave reviews out.
- Images: only the real image URLs given (their own site), used with descriptive alt text and loading="lazy" (not the hero). If none suit, use CSS art (gradients, shapes, patterns), never stock or placeholder URLs.
- Accessible: semantic landmarks, one h1, labelled form fields, visible focus, colour contrast AA.
- SEO and AI search: a proper <title> and meta description, Open Graph tags, and LocalBusiness JSON-LD with only the real facts.
- Self-contained: one file, inline CSS and a little inline JS at most, no frameworks, no external JS. Fonts from fonts.googleapis.com only.
- Do NOT add a chat widget or AI button: the real AI receptionist is added automatically. You may mention "Ask our assistant (bottom right) any time".
- Booking forms don't need to submit anywhere; send them to the phone or the business's own booking link if given.
- End with a simple footer: business name, area, phone, and "Website concept by Studio Flow & Systems".
OUTPUT: only the HTML, starting with <!doctype html>. No commentary.`;
var SB_REVIEW_TOOL = {
  name: "fixes",
  description: "Exact fixes to the HTML.",
  input_schema: { type: "object", properties: {
    scores: { type: "object", properties: { design: { type: "integer" }, mobile: { type: "integer" }, content_truth: { type: "integer" }, conversion: { type: "integer" } } },
    edits: { type: "array", maxItems: 25, items: { type: "object", properties: { find: { type: "string", description: "Exact text copied from the HTML, unique, under 400 characters." }, replace: { type: "string" }, why: { type: "string" } }, required: ["find", "replace"] } },
    summary: { type: "string" }
  }, required: ["edits"] }
};
function sbText(d) { return (d.content || []).filter((x) => x.type === "text").map((x) => x.text).join(""); }
function sbFacts(kb) { return Object.entries(kb || {}).filter(([k, v]) => v && !["suggested_questions"].includes(k)).map(([k, v]) => k + ": " + (typeof v === "string" ? v : JSON.stringify(v))).join("\n").slice(0, 12e3); }
// Step 1: research and brief (about a minute). Saves a draft the build step picks up.
async function sbStart(env, { website, name, industry, area, direction, lead_id } = {}) {
  website = String(website || "").trim();
  if (!website && !name) throw new Error("Give their website, or the business name and area.");
  const u = wsdUsage();
  const v = "other";
  const [demo, look, scan] = await Promise.all([
    buildDemo(env, website ? { website, business_name: name || website, vertical: v } : { profile: [name, industry, area].filter(Boolean).join(", "), business_name: name, vertical: v }, { force: true, usage: u.smart }),
    website ? wsdLook(env, website) : Promise.resolve(wsdNoLook(name, "", "")),
    website ? leakScan({ url: website, vertical: v, env }).then(({ rep, leak }) => leakForAgent(rep, leak)).catch(() => null) : Promise.resolve(null)
  ]);
  const biz = shortName(demo.kb?.clinic_name || name || look.title || website);
  const reviews = await wsdReviews(env, u, biz, look.url, area || demo.kb?.locations?.[0]?.address || "").catch(() => ({ items: [] }));
  let slug = sbSlug(biz); const idx = await sbIndex(env);
  for (let i = 2; Object.prototype.hasOwnProperty.call(SITE_DEMOS, slug) || idx.some((x) => x.slug === slug && x.website !== look.url); i++) slug = sbSlug(biz) + "-" + i;
  const draft = { slug, name: biz, website: look.url || website, industry: industry || demo.kb?.clinic_type || "", area: area || "", direction: String(direction || "").slice(0, 1500), kb: demo.kb || {}, look: { title: look.title, brand: look.brand, logos: look.logos, icon: look.icon, images: (look.images || []).slice(0, 24), colours: look.colours, fonts: look.fonts }, reviews: { rating: reviews.rating || null, count: reviews.count || null, source: reviews.source || null, items: (reviews.items || []).slice(0, 6) }, leaks: scan, lead_id: lead_id || null, demo_token: demo.token, started_at: new Date().toISOString(), cost_aud: await wsdLog(env, u, "studio_build_research") };
  await secPut(env, "sbuild_draft:" + slug, draft);
  const i2 = idx.filter((x) => x.slug !== slug); i2.unshift({ slug, name: biz, website: draft.website, status: "researched", at: draft.started_at, lead_id: draft.lead_id }); await secPut(env, SB_INDEX, i2.slice(0, 80));
  return { ok: true, slug, name: biz, next: "build" };
}
async function sbAsk(env, body) {
  try { return await callClaude(env, { ...body, model: SB_MODEL(env) }); }
  catch (e) { if (/model|not_found|404/i.test(String(e.message))) return callClaude(env, { ...body, model: WSD_SMART(env) }); throw e; }
}
// Step 2: write the page, have it reviewed, apply the fixes, save it (a few minutes).
async function sbBuild(env, slug) {
  const draft = await secGet(env, "sbuild_draft:" + slug).catch(() => null);
  if (!draft) throw new Error("Start the build first (research step).");
  const ref = SITE_DEMOS["playball-sunny-coast"].page;
  const brief = `BUSINESS: ${draft.name}${draft.industry ? " (" + draft.industry + ")" : ""}${draft.area ? ", " + draft.area : ""}
Their current site: ${draft.website || "none"}
${draft.direction ? "TY'S DIRECTION: " + draft.direction + "\n" : ""}
FACTS (the only facts you may use):
${sbFacts(draft.kb)}

THEIR LOOK: brand ${JSON.stringify(draft.look.brand || {}).slice(0, 600)}; colours ${JSON.stringify(draft.look.colours || []).slice(0, 300)}; fonts ${JSON.stringify(draft.look.fonts || []).slice(0, 200)}; logo ${JSON.stringify(draft.look.logos || []).slice(0, 400)}
REAL IMAGES FROM THEIR SITE (use only these): ${JSON.stringify(draft.look.images || []).slice(0, 4000)}
REAL REVIEWS (word for word, or leave reviews out): ${JSON.stringify(draft.reviews).slice(0, 3000)}
WHAT'S HOLDING THEIR CURRENT SITE BACK (fix these in the design): ${JSON.stringify(draft.leaks || {}).slice(0, 2500)}`;
  const system = [{ type: "text", text: SB_RULES + "\n\nREFERENCE PAGE (match this standard of craft, not its look or content):\n" + ref, cache_control: { type: "ephemeral" } }];
  const d1 = await sbAsk(env, { max_tokens: 32000, system, messages: [{ role: "user", content: brief + "\n\nFirst decide the concept in two sentences inside an HTML comment at the top, then build the page." }] });
  let html = sbText(d1).trim().replace(/^```html?\s*/i, "").replace(/```\s*$/, "");
  if (!/^<!doctype html>/i.test(html) || !/<\/body>/i.test(html)) throw new Error("The page came back incomplete. Try the build again.");
  // The critic: a second, independent read with exact fixes.
  let review = null;
  try {
    const d2 = await sbAsk(env, { max_tokens: 8000, system: "You are a tough design and conversion critic reviewing a small-business homepage before a sales demo. Check: mobile layout at 375px, the main action above the fold, sticky phone bar, every fact against the FACTS list (remove anything invented: prices, names, quotes, numbers), images only from the given list, accessibility, and overall craft. Return exact find/replace fixes (copy 'find' exactly from the HTML). Only fix real problems.", tools: [SB_REVIEW_TOOL], tool_choice: { type: "tool", name: "fixes" }, messages: [{ role: "user", content: brief + "\n\nHTML:\n" + html.slice(0, 18e4) }] });
    review = (d2.content || []).find((x) => x.type === "tool_use")?.input || null;
  } catch (e) { review = { summary: "Review skipped: " + String(e.message).slice(0, 120), edits: [] }; }
  let applied = 0;
  for (const e of (review?.edits || [])) { if (e.find && html.split(e.find).length === 2) { html = html.replace(e.find, () => String(e.replace ?? "")); applied++; } }
  html = html.replace(/<script[^>]+src=["'](?!https:\/\/fonts\.)[^"']*["'][^>]*><\/script>/gi, "");
  const rec = { name: draft.name, page: html, report: null, kb: { ...draft.kb, clinic_name: draft.kb.clinic_name || draft.name, suggested_questions: draft.kb.suggested_questions || ["What do you offer?", "How do I book?", "Where are you?", "What are your hours?"] }, extra: "", accent: (draft.look.brand && (draft.look.brand.primary || draft.look.brand.accent)) || (draft.look.colours || [])[0] || "#2F6FEB", website: draft.website, built_at: new Date().toISOString(), review: review ? { scores: review.scores || null, applied, summary: String(review.summary || "").slice(0, 600) } : null, lead_id: draft.lead_id };
  await secPut(env, "sbuild:" + slug, rec);
  const idx = (await sbIndex(env)).filter((x) => x.slug !== slug);
  idx.unshift({ slug, name: draft.name, website: draft.website, status: "built", at: rec.built_at, lead_id: draft.lead_id, scores: rec.review?.scores || null });
  await secPut(env, SB_INDEX, idx.slice(0, 80));
  await audit(env, { actor: "Studio AI Command", action: "studio_build", target_type: "demo", target_id: slug, summary: "Studio build: " + draft.name }).catch(() => {});
  const o = String(env.PUBLIC_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
  return { ok: true, slug, name: draft.name, url: o + "/demo/" + slug, preview: o + "/demo/" + slug + "?preview=1", review: rec.review };
}
async function sbRoute(p, m, body, env) {
  if (p === "/studio-builds" && m === "GET") return json({ ok: true, items: await sbIndex(env) });
  if (p === "/studio-builds" && m === "POST") { if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "The AI isn't connected yet." }, 503); return json(await sbStart(env, body || {})); }
  const mm = p.match(/^\/studio-builds\/([a-z0-9-]{2,60})\/(build|remove)$/);
  if (mm && m === "POST" && mm[2] === "build") return json(await sbBuild(env, mm[1]));
  if (mm && m === "POST" && mm[2] === "remove") {
    await secPut(env, SB_INDEX, (await sbIndex(env)).filter((x) => x.slug !== mm[1]));
    await secPut(env, "sbuild:" + mm[1], { removed_at: new Date().toISOString() });
    return json({ ok: true });
  }
  return null;
}
