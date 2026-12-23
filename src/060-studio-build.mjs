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
- Photos: use ONLY the photo URLs in the PHOTOS list, exactly as given, with descriptive alt text and loading="lazy" (not the hero). Use them generously and beautifully (a big hero photo, the space, the work, details): photos sell. Photos marked THEIR PHOTO are their real premises and work: you may say so ("inside our salon"). Photos marked CONCEPT are illustrations of the feel: never caption or describe them as their actual premises, team or work. If there are no photos, use CSS art, never stock or placeholder URLs.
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
async function sbStart(env, { website, name, industry, area, direction, lead_id, reuse_demo } = {}) {
  website = String(website || "").trim();
  if (!website && !name) throw reqErr("Give their website, or the business name and area.");
  const u = wsdUsage();
  const v = "other";
  const [demo, look, scan] = await Promise.all([
    reuse_demo && reuse_demo.kb ? Promise.resolve(reuse_demo) : buildDemo(env, website ? { website, business_name: name || website, vertical: v } : { profile: [name, industry, area].filter(Boolean).join(", "), business_name: name, vertical: v }, { force: true, usage: u.smart }),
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
async function sbAsk(env, body, cost) {
  let d;
  try { d = await callClaude(env, { ...body, model: SB_MODEL(env) }); if (cost) cost.aud += sbUsageAud(d.usage, "build"); }
  catch (e) { if (!/model|not_found|404/i.test(String(e.message))) throw e; d = await callClaude(env, { ...body, model: WSD_SMART(env) }); if (cost) cost.aud += sbUsageAud(d.usage, "smart"); }
  return d;
}
// Step 2: write the page, have it reviewed, apply the fixes, save it (a few minutes).
function sbBrief(draft) {
  return `BUSINESS: ${draft.name}${draft.industry ? " (" + draft.industry + ")" : ""}${draft.area ? ", " + draft.area : ""}
Their current site: ${draft.website || "none"}
${draft.direction ? "TY'S DIRECTION: " + draft.direction + "\n" : ""}
FACTS (the only facts you may use):
${sbFacts(draft.kb)}

THEIR LOOK: brand ${JSON.stringify(draft.look.brand || {}).slice(0, 600)}; colours ${JSON.stringify(draft.look.colours || []).slice(0, 300)}; fonts ${JSON.stringify(draft.look.fonts || []).slice(0, 200)}; logo ${JSON.stringify(draft.look.logos || []).slice(0, 400)}
PHOTOS (use only these, exact URLs): ${draft.photos ? JSON.stringify(draft.photos.map((x) => ({ url: x.url, kind: x.real ? "THEIR PHOTO" : "CONCEPT", shows: x.shows, role: x.role }))).slice(0, 5000) : JSON.stringify((draft.look.images || []).map((x) => ({ url: x.src || x, kind: "THEIR PHOTO (from their site)", shows: x.alt || "" }))).slice(0, 4000)}
REAL REVIEWS (word for word, or leave reviews out): ${JSON.stringify(draft.reviews).slice(0, 3000)}
WHAT'S HOLDING THEIR CURRENT SITE BACK (fix these in the design): ${JSON.stringify(draft.leaks || {}).slice(0, 2500)}`;
}
async function sbBuild(env, slug, { manual = false } = {}) {
  const draft = await secGet(env, "sbuild_draft:" + slug).catch(() => null);
  if (!draft) throw new Error("Start the build first (research step).");
  const ref = (SITE_DEMOS["playball-sunny-coast"] || {}).page || "";
  const brief = sbBrief(draft);
  const system = [{ type: "text", text: SB_RULES + "\n\nREFERENCE PAGE (match this standard of craft, not its look or content):\n" + ref, cache_control: { type: "ephemeral" } }];
  const cost = { aud: 0 };
  const d1 = await sbAsk(env, { max_tokens: 32000, system, messages: [{ role: "user", content: brief + "\n\nFirst decide the concept in two sentences inside an HTML comment at the top, then build the page." }] }, cost);
  let html = sbText(d1).trim().replace(/^```html?\s*/i, "").replace(/```\s*$/, "");
  if (!/^<!doctype html>/i.test(html) || !/<\/body>/i.test(html)) throw new Error("The page came back incomplete. Try the build again.");
  // The critic: a second, independent read with exact fixes.
  let review = null;
  try {
    const d2 = await sbAsk(env, { max_tokens: 8000, system: "You are a tough design and conversion critic reviewing a small-business homepage before a sales demo. Check: mobile layout at 375px, the main action above the fold, sticky phone bar, every fact against the FACTS list (remove anything invented: prices, names, quotes, numbers), images only from the given list, accessibility, and overall craft. Return exact find/replace fixes (copy 'find' exactly from the HTML). Only fix real problems.", tools: [SB_REVIEW_TOOL], tool_choice: { type: "tool", name: "fixes" }, messages: [{ role: "user", content: brief + "\n\nHTML:\n" + html.slice(0, 18e4) }] }, cost);
    review = (d2.content || []).find((x) => x.type === "tool_use")?.input || null;
  } catch (e) { review = { summary: "Review skipped: " + String(e.message).slice(0, 120), edits: [] }; }
  let applied = 0;
  for (const e of (review?.edits || [])) { if (e.find && html.split(e.find).length === 2) { html = html.replace(e.find, () => String(e.replace ?? "")); applied++; } }
  return sbSave(env, slug, draft, html, review ? { scores: review.scores || null, applied, summary: String(review.summary || "").slice(0, 600) } : null, cost.aud, { manual });
}
// Save a finished page (from the API build or from a Claude session) and list it.
async function sbSave(env, slug, draft, html, review, costAud, { manual = false, by = "api" } = {}) {
  html = String(html).replace(/<script[^>]+src=["'](?!https:\/\/fonts\.)[^"']*["'][^>]*><\/script>/gi, "");
  const total = Math.round(((+draft.cost_aud || 0) + (+costAud || 0)) * 100) / 100;
  if (!manual) await sbSpend(env, total).catch(() => {});
  const rec = { cost_aud: total, photos: (draft.photos || []).map((x) => ({ real: x.real, source: x.source || null })), name: draft.name, page: html, report: null, kb: { ...draft.kb, clinic_name: draft.kb.clinic_name || draft.name, suggested_questions: draft.kb.suggested_questions || ["What do you offer?", "How do I book?", "Where are you?", "What are your hours?"] }, extra: "", accent: (draft.look.brand && (draft.look.brand.primary || draft.look.brand.accent)) || (draft.look.colours || [])[0] || "#2F6FEB", website: draft.website, built_at: new Date().toISOString(), review, lead_id: draft.lead_id, built_by: by };
  await secPut(env, "sbuild:" + slug, rec);
  const idx = (await sbIndex(env)).filter((x) => x.slug !== slug);
  idx.unshift({ slug, name: draft.name, website: draft.website, status: "built", built_by: by, at: rec.built_at, lead_id: draft.lead_id, scores: rec.review?.scores || null, cost_aud: total, real_photos: (draft.photos || []).filter((x) => x.real).length, concept_photos: (draft.photos || []).filter((x) => !x.real).length, demo_token: draft.demo_token || null });
  await secPut(env, SB_INDEX, idx.slice(0, 80));
  await audit(env, { actor: "Studio AI Command", action: "studio_build", target_type: "demo", target_id: slug, summary: "Studio build: " + draft.name }).catch(() => {});
  const o = String(env.PUBLIC_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
  return { ok: true, slug, name: draft.name, url: o + "/demo/" + slug, preview: o + "/demo/" + slug + "?preview=1", review: rec.review, cost_aud: total, photos: { real: (draft.photos || []).filter((x) => x.real).length, concept: (draft.photos || []).filter((x) => !x.real).length } };
}
async function sbRoute(p, m, body, env) {
  if (p === "/studio-builds" && m === "GET") return json({ ok: true, items: await sbIndex(env) });
  if (p === "/studio-builds" && m === "POST") { if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "The AI isn't connected yet." }, 503); return json(await sbStart(env, body || {})); }
  if (p === "/studio-builds/upgrade-drafts" && m === "POST") return json(await sbUpgradeDrafts(env, { send: !!(body && body.send) }));
  if (p === "/studio-builds/upgrade-drafts/cancel" && m === "POST") return json(await sbCancelUpgrades(env));
  if (p === "/studio-builds/settings" && m === "GET") return json({ ok: true, ...(await sbBudget(env)) });
  if (p === "/studio-builds/settings" && m === "POST") { const c = await sbBudget(env); if (body.monthly_aud != null) c.monthly_aud = Math.max(0, Math.min(2000, Math.round(+body.monthly_aud || 0))); if (body.on_interest != null) c.on_interest = !!body.on_interest; if (["claude", "api"].includes(body.builder)) c.builder = body.builder; if (body.fallback_min != null) c.fallback_min = Math.max(20, Math.min(720, Math.round(+body.fallback_min || 90))); await secPut(env, "studio_build_budget", c); return json({ ok: true, ...c }); }
  const mm = p.match(/^\/studio-builds\/([a-z0-9-]{2,60})\/(photos|build|remove)$/);
  if (mm && m === "POST" && mm[2] === "photos") return json(await sbPhotos(env, mm[1]));
  if (mm && m === "POST" && mm[2] === "build") return json(await sbBuild(env, mm[1]));
  if (mm && m === "POST" && mm[2] === "remove") {
    await secPut(env, SB_INDEX, (await sbIndex(env)).filter((x) => x.slug !== mm[1]));
    await secPut(env, "sbuild:" + mm[1], { removed_at: new Date().toISOString() });
    return json({ ok: true });
  }
  return null;
}
// ── v165 Photos. Their own photos first (website, booking pages, directory listings, socials that allow it), checked by
// eye (a vision pass keeps only real photos of THIS business that look good). If there aren't enough, premium concept
// photos are made to an art direction that makes the business look expensive. All photos are stored with us, so they
// always load. Concept photos are never captioned as their real premises or team. ──
var SB_PAGES_TOOL = { name: "save_pages", description: "Save pages that show real photos of this exact business.", input_schema: { type: "object", properties: { pages: { type: "array", maxItems: 8, items: { type: "string", description: "Full https URL" } } }, required: ["pages"] } };
var SB_PICK_TOOL = { name: "pick_photos", description: "Judge each numbered photo and plan concept photos.", input_schema: { type: "object", properties: {
  photos: { type: "array", items: { type: "object", properties: { n: { type: "integer" }, keep: { type: "boolean", description: "true only if it's a real, good-looking photo of THIS business (its premises, work, team or products). False for logos, text graphics, screenshots, stock-looking images, blurry or dark photos, maps, other businesses." }, shows: { type: "string", description: "What it shows, for alt text." }, role: { type: "string", enum: ["hero", "feature", "gallery", "team", "detail"] }, quality: { type: "integer", description: "1 to 10, how premium it looks." } }, required: ["n", "keep"] } },
  concept_shots: { type: "array", maxItems: 6, items: { type: "string", description: "One photo to create: subject, setting, light, mood, colour, composition, matching the business and its brand colours. No people's faces in close-up, no text." } }
}, required: ["photos", "concept_shots"] } };
var SB_LUX = "Luxury editorial photograph, shot on a medium-format camera, soft directional natural light, refined warm colour grade, shallow depth of field, immaculate styling, high-end magazine quality, realistic, no text, no words, no logos, no watermarks.";
function sbImgUrls(html, base) {
  const out = new Set();
  const add = (u) => { try { const x = new URL(String(u).replace(/&amp;/g, "&"), base).href; if (/^https:\/\//.test(x) && !/\.(svg|gif)(\?|$)/i.test(x) && !/(logo|icon|sprite|favicon|avatar|emoji|pixel|badge)/i.test(x)) out.add(x); } catch {} };
  for (const m of String(html).matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*content=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of String(html).matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/gi)) add(m[1]);
  for (const m of String(html).matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of String(html).matchAll(/"image"\s*:\s*"(https:[^"]+)"/gi)) add(m[1]);
  return [...out];
}
async function sbStoreImg(env, u, referer) {
  const g = await wsdFetchImg(u, referer).catch(() => null) || await wsdFetchImg(u, "").catch(() => null);
  if (!g || g.buf.byteLength < 25e3 || g.buf.byteLength > 2.5e6) return null;
  const b = new Uint8Array(g.buf); let bin = ""; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8))).map((x) => x.toString(16).padStart(2, "0")).join("");
  await secPut(env, "wsdimg:" + id, { mime: g.type, b64: btoa(bin), model: "their photo", source: u, at: new Date().toISOString() });
  const ext = /png/.test(g.type) ? "png" : /jpe?g/.test(g.type) ? "jpg" : "webp";
  return { id, ext, source: u };
}
async function sbPhotos(env, slug) {
  const draft = await secGet(env, "sbuild_draft:" + slug).catch(() => null);
  if (!draft) throw new Error("Start the build first (research step).");
  const o = String(env.PUBLIC_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
  const cost = { aud: 0 };
  // 1. Where their photos live: their site, plus pages found on the web (booking sites, listings, socials).
  let pages = [];
  try {
    const d = await callClaude(env, { model: WSD_FAST(env), max_tokens: 1200, system: "Find web pages that show REAL photos of one exact local business (its premises, work, team): its website, Google Business profile, booking pages (Fresha, Timely, Square), shopping-centre store pages, directory listings, Facebook or Instagram. Only pages about THIS business at THIS location. Then call save_pages.", tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }, SB_PAGES_TOOL], messages: [{ role: "user", content: draft.name + ", " + [draft.industry, draft.area].filter(Boolean).join(", ") + (draft.website ? ". Website: " + draft.website : "") }] });
    cost.aud += sbUsageAud(d.usage, "fast");
    pages = ((d.content || []).find((x) => x.type === "tool_use" && x.name === "save_pages")?.input?.pages || []).filter((u) => /^https:\/\//.test(u)).slice(0, 6);
  } catch {}
  const cands = new Set((draft.look?.images || []).map((x) => x.src || x).filter((u) => /^https:\/\//.test(u)));
  await Promise.all(pages.map(async (pg) => {
    const r = await fetch(pg, { headers: { "User-Agent": WSD_UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(12e3) }).catch(() => null);
    if (r && r.ok && /html/.test(r.headers.get("content-type") || "")) for (const u of sbImgUrls(await r.text(), pg).slice(0, 12)) cands.add(u);
  }));
  // 2. Download and keep real-sized photos (stored with us so they always load).
  const stored = (await Promise.all([...cands].slice(0, 24).map((u) => sbStoreImg(env, u, draft.website ? draft.website : u).catch(() => null)))).filter(Boolean).slice(0, 12);
  // 3. Check them by eye, and plan concept photos for whatever's missing.
  let pick = { photos: [], concept_shots: [] };
  try {
    const content = [{ type: "text", text: "Business: " + draft.name + " (" + [draft.industry, draft.area].filter(Boolean).join(", ") + "). Brand colours: " + JSON.stringify(draft.look?.colours || []).slice(0, 200) + (draft.direction ? ". Ty's direction: " + draft.direction : "") + "\nJudge each photo below (numbered in order). Then list concept photos to create so the homepage has at least 5 great photos in total (hero, the space, the work, details), art-directed to make this business look premium and expensive. If there are no photos, plan 5." }];
    stored.forEach((s, i) => { content.push({ type: "text", text: "Photo " + (i + 1) + ":" }); content.push({ type: "image", source: { type: "url", url: o + "/demo/img/" + s.id + "." + s.ext } }); });
    const d = await callClaude(env, { model: WSD_SMART(env), max_tokens: 2500, system: "You are a photo editor for premium small-business websites. Be strict: keep only photos that are clearly of this business and look good on a high-end site.", tools: [SB_PICK_TOOL], tool_choice: { type: "tool", name: "pick_photos" }, messages: [{ role: "user", content }] });
    cost.aud += sbUsageAud(d.usage, "smart");
    pick = (d.content || []).find((x) => x.type === "tool_use")?.input || pick;
  } catch {}
  const real = (pick.photos || []).filter((p) => p.keep && stored[p.n - 1] && (+p.quality || 0) >= 6).sort((a, b) => (b.quality || 0) - (a.quality || 0)).slice(0, 8)
    .map((p) => ({ url: o + "/demo/img/" + stored[p.n - 1].id + "." + stored[p.n - 1].ext, shows: String(p.shows || "").slice(0, 160), role: p.role || "gallery", real: true, source: stored[p.n - 1].source }));
  // 4. Concept photos to fill the gaps, made to look expensive.
  const need = Math.max(0, 5 - real.length);
  const shots = (pick.concept_shots || []).slice(0, need);
  while (shots.length < need) shots.push(["The inside of the " + (draft.industry || "business") + ", styled beautifully, no people", "A close-up detail of the work being done, hands only", "A calm, elegant waiting area with soft light", "Premium products arranged on a marble surface", "The finished result, elegant and natural"][shots.length]);
  const made = (await Promise.all(shots.map(async (s, i) => {
    const g = await wsdGenImage(env, s + ". For " + draft.name + ", a " + (draft.industry || "local business") + " in " + (draft.area || "Australia") + ". " + SB_LUX).catch(() => null);
    if (!g) return null;
    cost.aud += +(env.IMAGE_COST_AUD || 0.25);
    return { url: o + "/demo/img/" + g.id + ".webp", shows: s.slice(0, 160), role: i === 0 && !real.some((r) => r.role === "hero") ? "hero" : "feature", real: false };
  }))).filter(Boolean);
  draft.photos = [...real, ...made];
  draft.cost_aud = (+draft.cost_aud || 0) + cost.aud;
  await secPut(env, "sbuild_draft:" + slug, draft);
  const idx = await sbIndex(env); const it = idx.find((x) => x.slug === slug); if (it && it.status === "researched") { it.status = "photos"; await secPut(env, SB_INDEX, idx); }
  return { ok: true, slug, real: real.length, concept: made.length, next: "build" };
}
// Cost of a call in AUD (Opus for the page, Sonnet and Haiku for the rest); rates can be overridden in settings.
function sbUsageAud(u, tier) {
  // v175 exact model prices (Opus 5.5 for the page, the design model and Haiku 5.5 for the rest).
  if (!u) return 0;
  const model = tier === "build" ? "claude-opus-5-5" : tier === "fast" ? "claude-haiku-5-5" : "claude-sonnet-5-5";
  return meterCost(model, u).usd * 1.55;
}

// ── v165 Budget: a monthly cap on automatic Studio builds (Ty's own builds from the form always run, and count). ──
async function sbBudget(env) {
  const c = { monthly_aud: 50, on_interest: true, builder: "claude", fallback_min: 90, spent: {}, ...((await secGet(env, "studio_build_budget").catch(() => null)) || {}) };
  const mo = brisbaneNow().date.slice(0, 7);
  return { ...c, month: mo, spent_this_month: Math.round((+c.spent[mo] || 0) * 100) / 100, left: Math.max(0, Math.round((c.monthly_aud - (+c.spent[mo] || 0)) * 100) / 100) };
}
async function sbSpend(env, aud) {
  const c = (await secGet(env, "studio_build_budget").catch(() => null)) || { monthly_aud: 50, on_interest: true, spent: {} };
  const mo = brisbaneNow().date.slice(0, 7);
  c.spent = { ...(c.spent || {}), [mo]: (+((c.spent || {})[mo]) || 0) + (+aud || 0) };
  await secPut(env, "studio_build_budget", c);
}
// v165 The follow-up once a concept is built for someone who showed interest: drafted in Ty's voice, waits for his OK.
// v167 Ty said: send these on their own. Sent from the outreach address only, never to anyone who opted out, between
// 7am and 9pm Brisbane (outside that, held and sent at 7am), at most 15 a day. Each one is logged as a done action.
var SB_FROM = "Ty Brazel <ty@outreach.studioflowandsystems.com>";
var sendEmailFrom = (env, contactId, subject, html, emailFrom) => req(env, "POST", "/conversations/messages", { type: "Email", contactId, subject, html, emailFrom }, "2021-04-15");
async function sbFollowup(env, { p, name, url }) {
  if (!p || !p.email || ["do_not_contact", "lost", "won"].includes(p.status)) return null;
  const c = await findByEmail(env, p.email).catch(() => null);
  if (!c || !c.id) return null;
  const first = dmFirst(p.decision_maker);
  const body = (first ? "Hi " + first + "," : "Hi there,") + "\n\nYour homepage concept is ready. I built it around " + name + ", with your own photos where I could find them:\n\n" + url + "\n\nIt's designed to do one job: make you easier to find on Google, Maps and AI search, and turn more of those visitors into bookings. More people finding you, fewer enquiries slipping away, more clients.\n\nIt's yours to look at, no obligation. If you'd like, I can walk you through it and what it would take to go live on a quick call. Just reply here.\n\nTy\nStudio Flow & Systems";
  const params = { contact_id: c.id, subject: "Your homepage concept is ready, " + name, body, source: "studio_followup", auto: true, prospect_id: p.id || null, email: p.email };
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_email", title: ("Send " + name + " their homepage concept").slice(0, 200), reason: name + " opened their Growth Pack, so their concept was built. Sent automatically (Ty's rule).", params, status: "pending" }]);
  if (!row) return null;
  return (await sbSendFollowup(env, row).catch(() => null)) || row;
}
async function sbSendFollowup(env, row) {
  const h = brisbaneNow().hour;
  if (h < 7 || h >= 21) return { ...row, status: "pending", held: true };
  const day = brisbaneNow().date, k = "sb_auto_sent";
  const st = (await secGet(env, k).catch(() => null)) || {};
  if (st.day === day && (st.n || 0) >= 15) return { ...row, status: "pending", held: true };
  const p = row.params || {};
  if (await prospectMailHold(env, { contactId: p.contact_id, prospectId: p.prospect_id, email: p.email })) return { ...row, status: "pending", held: true, mailed_today: true }; // v284 one email a day
  await sendEmailFrom(env, p.contact_id, p.subject, brandedEmail({ body: p.body, origin: env.STUDIO_PUBLIC_ORIGIN, cold: true }), SB_FROM);
  await secPut(env, k, { day, n: (st.day === day ? st.n || 0 : 0) + 1 });
  await prospectMailSent(env, { contactId: p.contact_id, prospectId: p.prospect_id, email: p.email });
  await update(env, "team_actions", "id=eq." + encodeURIComponent(row.id), { status: "done", result: { sent_at: new Date().toISOString(), auto: true, from: SB_FROM } }).catch(() => {});
  await audit(env, { actor: "Studio AI Command", action: "concept_email_auto", target_type: "prospect", target_id: p.prospect_id || "", summary: "Sent \u201Cyour concept is ready\u201D to " + (p.email || "") }).catch(() => {});
  return { ...row, status: "done" };
}
async function sbSendHeld(env) {
  const rows = await select(env, "team_actions", "status=eq.pending&type=eq.ghl_email&select=id,params,created_at&order=created_at.asc&limit=30").catch(() => []);
  let n = 0;
  for (const r of rows || []) {
    if (!r.params || !["studio_followup", "studio_cold", "studio_fup"].includes(r.params.source) || !r.params.auto) continue;
    if (Date.now() - Date.parse(r.created_at || 0) > 3 * 864e5) { await update(env, "team_actions", "id=eq." + encodeURIComponent(r.id), { status: "rejected", result: { reason: "Too old to send automatically." } }).catch(() => {}); continue; }
    const out = await sbSendFollowup(env, r).catch(() => null);
    if (out && out.status === "done") n++; else if (out && out.mailed_today) continue; else break;
  }
  return n;
}
// v165 Replies count as interest too. v454 (SHOULD 96): only a reply that ASKS for the homepage concept starts its
// build ("yes please send it", "can I see the concept?"); any other reply builds nothing. The ask is remembered on
// the business (leak_report.concept_ask), once, and acted on here for 3 days.
var CONCEPT_NO_RE = /\b(not interested|no thanks|no thank you|unsubscribe|remove (me|us)|take (me|us) off|stop (emailing|contacting|sending|messaging)|don'?t (email|contact|send|bother|need)|do not (email|contact|send)|no need|not (right )?now|not for us|not at the moment|we'?re (all )?(good|sorted|fine)|happy with (our|my|the) (current )?(site|website))\b/;
var CONCEPT_THING_RE = /\b(concepts?|mock ?-?ups?|homepage|home page|redesign|design|demo|new (website|site)|example|preview|sample)\b/;
var CONCEPT_WANT_RE = /\b(yes|yep|yeah|sure|ok|okay|please|keen|love to|happy to|would like|i'?d like|we'?d like|interested|go ahead|send|show|see|have a look|take a look|share)\b/;
function conceptAsked(text, subject = "") {
  const t = " " + String(text || "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ") + " ";
  if (!t.trim() || CONCEPT_NO_RE.test(t)) return false;
  if (CONCEPT_THING_RE.test(t) && CONCEPT_WANT_RE.test(t)) return true;
  // a short yes to the offer in the email ("Yes please", "Sure, send it through", "Go ahead")
  const sh = t.trim().replace(/[!.,:;?]+/g, " ").replace(/\s+/g, " ").trim();
  if (sh.length > 60) return false;
  return /^(send it|show me|please do|go for it|go ahead)\b/.test(sh) || (/^(yes|yep|yeah|sure|ok|okay)\b/.test(sh) && /\b(please|send|show|go ahead|do it|through|over|keen)\b/.test(sh));
}
async function conceptAskSave(env, id) {
  const [p] = await select(env, "agent_prospects", "id=eq." + encodeURIComponent(id) + "&select=id,business_name,demo_token,leak_report&limit=1");
  if (!p) return { skipped: "not found" };
  const lr = p.leak_report && typeof p.leak_report === "object" ? p.leak_report : {};
  if (lr.concept_ask) return { skipped: "already asked" };
  await update(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id), { leak_report: { ...lr, concept_ask: { at: new Date().toISOString() } }, updated_at: new Date().toISOString() });
  await audit(env, { actor: "Prospect", action: "concept_requested", target_type: "prospect", target_id: p.id, summary: (p.business_name || "A prospect") + " replied asking for their homepage concept" }).catch(() => {});
  return { asked: true };
}
async function conceptAskDone(env, p, extra = {}) {
  const lr = p.leak_report && typeof p.leak_report === "object" ? p.leak_report : {};
  await update(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id), { leak_report: { ...lr, concept_ask: { ...(lr.concept_ask || {}), done: new Date().toISOString(), ...extra } } }).catch(() => {});
}
async function sbInterestTick(env) {
  const bud = await sbBudget(env).catch(() => null);
  const sentHeld = await sbSendHeld(env).catch(() => 0);
  const backup = await brBackup(env).catch(() => 0);
  if (!bud) return sentHeld || backup ? { sent: sentHeld, backup } : CRON_NOT_DUE;
  const since = new Date(Date.now() - 3 * 864e5).toISOString();
  const P = await select(env, "agent_prospects", "status=eq.replied&updated_at=gte." + since + "&select=id,business_name,website,source,vertical,location,phone,email,demo_token,leak_report&limit=50").catch(() => []);
  let n = 0, built = 0;
  for (const p of P || []) {
    const ask = p.leak_report && p.leak_report.concept_ask;
    if (!ask || ask.done || Date.now() - Date.parse(ask.at || 0) > 3 * 864e5) continue;
    if (p.demo_token && tokenOk(p.demo_token)) {
      const st = await secGet(env, "packbuild:" + p.demo_token).catch(() => null);
      if (!(st && ["done", "requested", "building", "waiting_claude", "skipped_budget"].includes(st.status))) { await packConceptRequest(env, p.demo_token, "reply").catch(() => {}); n++; }
      await conceptAskDone(env, p, { via: "pack" });
      continue;
    }
    // a no-website, outdated or weak-branding business: nothing to build from but its Google profile or old site
    if (["no_website", "outdated_site", "weak_branding"].includes(p.source) && typeof noSiteConcept === "function") {
      if (built >= 1 || !(+bud.monthly_aud > 0)) continue; // a build takes minutes: one an hour; 0 turns automatic builds off
      built++;
      const r = await noSiteConcept(env, p).catch((e) => ({ ok: false, error: String(e.message).slice(0, 160) }));
      await conceptAskDone(env, p, r.ok ? { via: "nosite" } : { failed: String(r.error || "no concept").slice(0, 160) });
      await notify(env, r.ok ? "\u{1F525} <b>" + esc6(p.business_name || "A business") + " asked for their homepage concept</b>, so it's been built.\n" + esc6(r.concept_url) + "\nIt hasn't been sent to them yet." + (p.phone ? "\nOr call: " + esc6(p.phone) : "") : "\u26A0\uFE0F <b>" + esc6(p.business_name || "A business") + " asked for their homepage concept</b>, but it couldn't be built (" + esc6(String(r.error || "no concept").slice(0, 120)) + ")." + (p.phone ? "\nCall them: " + esc6(p.phone) : "")).catch(() => {});
      n++;
      continue;
    }
    await conceptAskDone(env, p, { failed: "nothing to build from" });
  }
  return n || sentHeld || backup ? { requested: n, sent: sentHeld, backup } : CRON_NOT_DUE;
}

// v169 Upgrade the unsent template drafts to Studio builds (Ty asked). One build every 7 minutes through the job queue.
async function sbUpgradeDrafts(env, { send = false } = {}) {
  const items = (await wsdIndex(env)).filter((x) => x.status === "draft" && x.token);
  const todo = [];
  for (const it of items) { const st = await secGet(env, "packbuild:" + it.token).catch(() => null); if (!(st && st.studio)) todo.push(it); }
  if (!todo.length) return { ok: true, queued: 0, note: "No template drafts left to upgrade." };
  if (!env.COMMAND_QUEUE || !env.COMMAND_QUEUE.send) return { ok: false, error: "The job queue isn't connected, so these can't run in the background." };
  let i = 0;
  for (const it of todo) {
    await secPut(env, "packbuild:" + it.token, { status: "requested", at: new Date().toISOString(), manual: true });
    await env.COMMAND_QUEUE.send({ kind: "pack_concept", token: it.token, manual: true, send: !!send }, { delaySeconds: Math.min(43200, i * (((await sbBudget(env).catch(() => ({}))).builder || "claude") === "claude" ? 90 : 420)) });
    i++;
  }
  await audit(env, { actor: "owner", action: "studio_upgrade_drafts", target_type: "demos", target_id: "drafts", summary: "Queued " + todo.length + " drafts for Studio builds" }).catch(() => {});
  const viaClaude = ((await sbBudget(env).catch(() => ({}))).builder || "claude") === "claude";
  return { ok: true, queued: todo.length, names: todo.map((x) => x.name), via: viaClaude ? "Claude (Ty's subscription)" : "Command (API)", note: viaClaude ? "Each is researched (about 1.5 minutes apart), then written by Claude in its hourly runs, 7am to 8pm, up to 6 an hour. Each link comes to Telegram. Nothing is sent to the businesses." : "One every 7 minutes; each link comes to Telegram as it's done." };
}

// v170 Cancel queued draft upgrades (anything not built yet goes back to "build when they open it").
async function sbCancelUpgrades(env) {
  const items = (await wsdIndex(env)).filter((x) => x.token);
  const cancelled = [];
  for (const it of items) {
    const st = await secGet(env, "packbuild:" + it.token).catch(() => null);
    if (st && st.manual && st.status === "requested") { await secPut(env, "packbuild:" + it.token, { status: "none", at: new Date().toISOString(), cancelled: true }); cancelled.push(it.name); }
  }
  return { ok: true, cancelled: cancelled.length, names: cancelled, note: "These will be built only if the business opens its Growth Pack." };
}

// v174 Ty said: once a draft is rebuilt, send the business a cold intro. Same safety as the concept email: outreach
// address only, never to anyone opted out or already contacted, 7am to 9pm (held to 7am), at most 15 a day.
async function sbColdIntro(env, it, r) {
  const p = it.p;
  if (!p || !p.email) return { skipped: "no email address on file" };
  const [fresh] = p.id ? await select(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id) + "&select=status,email&limit=1").catch(() => []) : [];
  const status = (fresh && fresh.status) || p.status || "";
  if (["do_not_contact", "won", "lost", "replied", "sent", "enrolled", "skipped"].includes(status)) return { skipped: "already contacted or opted out (" + status + ")" };
  let c = await findByEmail(env, p.email).catch(() => null);
  if (!c || !c.id) { const id = await upsertContact(env, { email: p.email, firstName: dmFirst(p.decision_maker) || undefined, companyName: it.name, tags: ["outreach-prospect", "studio-build"], source: "Studio outreach (Studio build)" }).catch(() => null); c = id ? { id } : null; }
  if (!c || !c.id) return { skipped: "couldn't add them to GoHighLevel" };
  const o = String(env.PUBLIC_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
  const first = dmFirst(p.decision_maker);
  const body = (first ? "Hi " + first + "," : "Hi there,") + "\n\nI'm Ty from Studio Flow & Systems. I put together a homepage concept for " + it.name + ", built around one thing: making you easier to find on Google, Maps and AI search, and turning more of those visitors into bookings.\n\n" + o + "/demo/" + it.token + "/pack\n\n" + (p.finding ? "When I looked at how people find and reach you, one thing stood out: " + p.finding.replace(/\.?$/, ".") + "\n\n" : "") + "In there you'll find the concept, a short visibility report, and a front desk that answers your enquiries day and night, trained on your own website. It's yours to look at, no cost and no obligation.\n\nIf it's useful, I'm happy to walk you through it on a quick call. Just reply here.\n\nTy\nStudio Flow & Systems";
  const params = { contact_id: c.id, subject: "A new homepage for " + it.name, body, source: "studio_cold", auto: true, prospect_id: p.id || null, email: p.email };
  const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "ghl_email", title: ("Cold intro: " + it.name).slice(0, 200), reason: "Ty asked for the rebuilt drafts to go out cold.", params, status: "pending" }]);
  if (!row) return { error: "couldn't save the email" };
  const out = await sbSendFollowup(env, row);
  if (p.id && out && (out.status === "done" || out.held)) await update(env, "agent_prospects", "id=eq." + encodeURIComponent(p.id), { status: "sent", enrolled_at: new Date().toISOString() }).catch(() => {});
  return out;
}
