// v410 (PREMIUM 1a) Draft replies to new Google reviews. Test Academy (a real client build, worker-client.mjs) gets two
// new Google reviews from Places: each gets one short reply draft written for Test Academy in Tess's voice, saved with
// the review, sent to Tess's Telegram with a Copy button and a "Reply on Google" link, and shown on her Overview. An
// old review (two months back) gets none, a draft that names Studio is thrown away, AI over its limit still reports the
// review with no draft, nothing is posted anywhere and no approval is made, and a second check drafts nothing again.
// The AI cost is metered as replies. Studio's own Command writes as Studio Flow & Systems and shows them on Today.
// Everything mocked in memory.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };

const DAY = 864e5;
const ago = (d) => new Date(Date.now() - d * DAY).toISOString();
const seed = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 77 } }, { key: "inbox", value: { review_link: "https://g.page/r/test-academy/review" } }], team_actions: [], team_usage: [] });
const DBS = { "sb-acad.test": seed(), "sb-studio.test": seed() };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String((kk.includes("->>") ? (r[kk.split("->>")[0]] || {})[kk.split("->>")[1]] : r[kk]) ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const REV = { acad: [], studio: [] };
const tgs = [], ais = [], posted = []; let aiDown = false;
const ctx = { waits: [], waitUntil(p) { this.waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  const who = JSON.stringify(init.headers || {}).includes("gk-studio") || u.includes("loc-studio") || JSON.stringify(body || {}).includes("loc-studio") ? "studio" : "acad";
  if (u.includes("places.googleapis.com")) {
    if (m === "POST" && !u.includes(":searchText")) posted.push(u);
    if (u.includes(":searchText")) return Response.json({ places: [{ id: who === "acad" ? "PLACE_ACAD" : "PLACE_STUDIO", displayName: { text: who === "acad" ? "Test Academy" : "Studio Flow & Systems" } }] });
    return Response.json({ rating: 4.6, userRatingCount: 21, reviews: REV[who] }); }
  if (u.includes("leadconnectorhq.com")) {
    if (u.includes("/contacts/search")) return Response.json({ contacts: [], total: 0 });
    if (m !== "GET") posted.push(u);
    return Response.json({ contacts: [], conversations: [], messages: [] }); }
  if (u.includes("mybusiness") || u.includes("businessprofile")) { posted.push(u); return Response.json({}); }
  if (u.includes("api.telegram.org")) { tgs.push({ who: u.includes("tg-studio") ? "studio" : "acad", text: body?.text || "", kb: body?.reply_markup?.inline_keyboard || null }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    const sys = typeof body.system === "string" ? body.system : JSON.stringify(body.system || ""); const msg = JSON.stringify(body.messages || []);
    if (!/Google review/.test(msg)) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    ais.push({ sys, msg, who: /Test Academy/.test(sys) ? "acad" : "studio" });
    if (aiDown) return new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "Your credit balance is too low to access the Anthropic API" } }), { status: 400 });
    const reply = /Mia Lane/.test(msg) ? "Thanks so much Mia, we're so glad the beginner course helped you find your feet!" : /Jo Park/.test(msg) ? "Sorry the wait was long, Jo. Please get in touch with us directly so we can make it right." : /Sam Webb/.test(msg) ? "Thanks Sam, from all of us at Studio Flow & Systems!" : /Ana Diaz/.test(msg) ? "Thanks heaps Ana, glad it went well!" : "Thanks for the kind words!";
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply }) }], stop_reason: "end_turn", usage: { input_tokens: 300, output_tokens: 40 } }); }
  return Response.json({}); };
globalThis.caches = undefined;

const acad = (await import(WC + "?rev410")).default, studio = (await import(W + "?rev410s")).default;
const bse = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "ghl" };
const envA = { ...bse, STUDIO_TEST_KEY: "acad-key", SETUP_TOKEN: "setup-acad", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", PUBLIC_ORIGIN: "https://test-academy.test", TELEGRAM_BOT_TOKEN: "tg-acad", GHL_LOCATION_ID: "loc-acad", GOOGLE_PLACES_KEY: "gk-acad" };
const envS = { ...bse, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", PUBLIC_ORIGIN: "https://studioflowandsystems.app", TELEGRAM_BOT_TOKEN: "tg-studio", GHL_LOCATION_ID: "loc-studio", GOOGLE_PLACES_KEY: "gk-studio" };
const call = async (w, env, p, b) => { ctx.waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); while (ctx.waits.length) await ctx.waits.shift(); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; let j = {}; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const desk = (h) => (DBS[h].team_settings.find((x) => x.key === "review_desk") || {}).value || {};

let r = await call(acad, envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");

// 1. Two new reviews (one happy, one unhappy) and one from two months ago
REV.acad = [
  { authorAttribution: { displayName: "Mia Lane" }, rating: 5, text: { text: "The beginner course helped me find my feet. Lovely teachers." }, publishTime: ago(1), googleMapsUri: "https://www.google.com/maps/reviews/data=!4m8!14m7!1m6!2m5!1sMIA" },
  { authorAttribution: { displayName: "Jo Park" }, rating: 2, text: { text: "The wait was long." }, publishTime: ago(2) },
  { authorAttribution: { displayName: "Old Timer" }, rating: 5, text: { text: "Great place." }, publishTime: ago(60) }
];
tgs.length = 0;
r = await call(acad, envA, "/reviews/check", {});
assert(r.s === 200 && r.j.ok && r.j.watching, "The review check runs on Test Academy and sees its Google listing");
const rep = desk("sb-acad.test").replies || {};
const reps = Object.values(rep);
const mia = reps.find((x) => x.author === "Mia Lane"), jo = reps.find((x) => x.author === "Jo Park");
assert(reps.length === 2 && mia && jo, "Each new review gets one reply draft, saved with the review (" + reps.length + " drafts)");
assert(!reps.some((x) => x.author === "Old Timer") && ais.filter((a) => /Old Timer/.test(a.msg)).length === 0, "A review from two months ago gets no draft and no AI call");
assert(ais.filter((a) => a.who === "acad").length === 2, "Exactly one AI call per new review (" + ais.length + ")");
assert(/Mia/.test(mia.reply) && /Jo/.test(jo.reply) && mia.reply.length < 300 && jo.reply.length < 300, "The drafts thank each person by first name and are short");
const sysA = ais.filter((a) => a.who === "acad").map((a) => a.sys).join("\n");
assert(/Test Academy/.test(sysA) && /Tess/.test(sysA), "The draft is written for Test Academy, as Tess (the owner)");
assert(!/Studio Flow|Studio AI|\bTy\b/.test(sysA), "No Studio words or Ty in what the AI is told on a client copy");
assert(/Never invent/.test(sysA) && /only if the review itself mentions it/.test(sysA), "The AI is told to mention the service only if the review does, and invent nothing");
assert(/1 to 3 stars or a complaint/.test(sysA), "An unhappy review gets a calm, kind reply that invites them to get in touch");

// 2. Telegram: one card per draft with Copy and Reply on Google; the review summary still goes out
const tA = tgs.filter((t) => t.who === "acad");
assert(tA.some((t) => /New Google review/.test(t.text) && /Mia Lane/.test(t.text) && /Jo Park/.test(t.text)), "Tess still hears about the new reviews");
const cMia = tA.find((t) => /Reply ready for Mia Lane/.test(t.text)), cJo = tA.find((t) => /Reply ready for Jo Park/.test(t.text));
assert(cMia && cJo, "Each draft comes to Tess's Telegram as its own card");
const btn = (c, txt) => (c && c.kb || []).flat().find((b) => b.text === txt);
assert(btn(cMia, "📋 Copy reply") && btn(cMia, "📋 Copy reply").copy_text.text === mia.reply, "Mia's card has a Copy button that copies exactly the draft");
assert(btn(cMia, "Reply on Google") && btn(cMia, "Reply on Google").url === "https://www.google.com/maps/reviews/data=!4m8!14m7!1m6!2m5!1sMIA", "Mia's card links to her review on Google");
assert(btn(cJo, "Reply on Google") && btn(cJo, "Reply on Google").url === "https://search.google.com/local/reviews?placeid=PLACE_ACAD", "Jo's review has no direct link, so the card opens the business's reviews on Google");
assert(cMia.text.includes(mia.reply) && /Nothing is posted/.test(cMia.text), "The card shows the draft and says nothing is posted");
assert(!tA.some((t) => /Studio Flow|\bTy\b/.test(t.text)), "No Studio words or Ty in Tess's Telegram");

// 3. Nothing is posted, no approvals, metered as replies
assert(!posted.length, "Nothing is posted to Google or GoHighLevel (" + posted.join(", ") + ")");
assert(!(DBS["sb-acad.test"].team_actions || []).length, "No approval card or message is queued for a review reply");
const use = (DBS["sb-acad.test"].team_usage || []).filter((x) => x.source === "meter:replies");
assert(use.length >= 2 && use.every((x) => x.cost_usd > 0), "The AI cost of each draft is metered as replies on Test Academy (" + use.length + " rows)");

// 4. GET /reviews returns the drafts for the screen
r = await call(acad, envA, "/reviews");
assert(r.s === 200 && Array.isArray(r.j.replies) && r.j.replies.length === 2 && r.j.replies.every((x) => x.reply && x.author && x.link), "The reviews list returns both drafts with their review and link");
const shown = r.j.replies || [];

// 5. A second check: nothing new, nothing drafted again
const nAi = ais.length, nTg = tgs.length;
r = await call(acad, envA, "/reviews/check", {});
assert(ais.length === nAi && !tgs.slice(nTg).some((t) => /Reply ready/.test(t.text)), "Checking again drafts nothing again and sends no second card");

// 6. A draft that names Studio is thrown away on a client copy
REV.acad = [{ authorAttribution: { displayName: "Sam Webb" }, rating: 5, text: { text: "Fab." }, publishTime: ago(0.5) }, ...REV.acad];
r = await call(acad, envA, "/reviews/check", {});
assert(r.j.ok && !Object.values(desk("sb-acad.test").replies || {}).some((x) => x.author === "Sam Webb") && !tgs.some((t) => /Reply ready for Sam Webb/.test(t.text)), "A draft that names Studio Flow & Systems is never saved or sent on a client copy");

// 7. AI over its limit: the review is still reported, with no draft, and the check doesn't fail
aiDown = true;
REV.acad = [{ authorAttribution: { displayName: "Lee Cho" }, rating: 4, text: { text: "Good." }, publishTime: ago(0.2) }, ...REV.acad];
const t7 = tgs.length;
r = await call(acad, envA, "/reviews/check", {});
assert(r.s === 200 && r.j.ok, "With the AI out of credit the review check still finishes");
assert(tgs.slice(t7).some((t) => /New Google review/.test(t.text) && /Lee Cho/.test(t.text)) && !tgs.slice(t7).some((t) => /Reply ready/.test(t.text)), "...Tess still hears about Lee's review, just without a draft");
aiDown = false;

// 8. The screen: Overview on a client copy shows the drafts with Copy and Reply on Google
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), envA, ctx)).text();
const a = js.indexOf("// v410 review replies start"), b = js.indexOf("// v410 review replies end");
assert(a > 0 && b > a, "A client's app ships the review replies card");
if (a > 0 && b > a) {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
  const mk = () => { const kids = []; const e = { dataset: {}, style: {}, className: "", innerHTML: "", isConnected: true, children: kids, querySelector: () => null, querySelectorAll: () => [], prepend: (x) => kids.unshift(x), after: () => {} }; return e; };
  const doc = { createElement: () => mk() };
  const run = async (view, { inst = { custom: true }, embed = false, pfo = false, replies = shown } = {}) => {
    const calls = { base: 0 }, VIEWS = { today: async () => { calls.base++; }, home: async () => { calls.base++; } };
    const f = new Function("VIEWS", "INST", "still", "pfoCheck", "team", "esc", "toast", "document", "navigator", js.slice(a, b) + "\nreturn VIEWS;")(VIEWS, inst, () => true, async () => pfo, async (p) => (p === "/reviews" ? { replies } : {}), esc, () => {}, doc, { clipboard: { writeText: async () => {} } });
    const el = mk(); if (embed) el.dataset.embed = "1";
    await f[view](el);
    return { calls, box: el.children[0] || null };
  };
  let o = await run("home");
  assert(o.calls.base === 1 && o.box && /NEW GOOGLE REVIEWS/.test(o.box.innerHTML), "Tess's Overview shows the new reviews card");
  assert(o.box && o.box.innerHTML.includes(esc(mia.reply)) && o.box.innerHTML.includes(esc(jo.reply)) && /Copy reply/.test(o.box.innerHTML) && /Reply on Google/.test(o.box.innerHTML), "...with each draft, a Copy reply button and a Reply on Google link");
  assert(o.box && !/Studio Flow|\bTy\b/.test(o.box.innerHTML) && /Nothing is posted/.test(o.box.innerHTML), "...no Studio words, and it says nothing is posted");
  o = await run("home", { pfo: true }); assert(o.calls.base === 1 && !o.box, "A portfolio Command's home draws no reviews card");
  o = await run("home", { embed: true }); assert(o.calls.base === 1 && !o.box, "An embedded view draws no reviews card");
  o = await run("home", { inst: { custom: false } }); assert(o.calls.base === 1 && !o.box, "Studio's own Overview is unchanged (Studio sees them on Today)");
  o = await run("today", { inst: { custom: false } }); assert(o.box && /Reply on Google/.test(o.box.innerHTML), "Studio's own Today shows the reviews card");
  o = await run("home", { replies: [] }); assert(!o.box, "No drafts: no card");
}

// 9. Studio's own Command writes as Studio Flow & Systems
REV.studio = [{ authorAttribution: { displayName: "Ana Diaz" }, rating: 5, text: { text: "Ty built our site, so good." }, publishTime: ago(1) }];
r = await call(studio, envS, "/reviews/check", {});
const sysS = ais.filter((x) => x.who === "studio").map((x) => x.sys).join("\n");
assert(r.j.ok && /Studio Flow & Systems/.test(sysS) && /as Ty/.test(sysS) && Object.values(desk("sb-studio.test").replies || {}).some((x) => x.author === "Ana Diaz"), "Studio's own Command drafts its reply as Studio Flow & Systems, in Ty's voice");
assert(tgs.some((t) => t.who === "studio" && /Reply ready for Ana Diaz/.test(t.text)), "Ty gets the card on Studio's own Telegram");

console.log(n + " passed, " + bad + " failed");
if (bad) process.exit(1);
console.log("review-replies-1a-v410 OK");
