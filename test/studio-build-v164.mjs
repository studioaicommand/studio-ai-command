// v164 Studio builds: the Web Design Director writes a whole hand-made page (like the Playball demo), a critic fixes it,
// and it's served at /demo/<slug> with the real receptionist, listed under "Studio builds".
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }], team_actions: [], team_audit: [], team_usage: [], agent_demos: [] };
const builds = [], reviews = [], picks = [], gens = [];
const JPG = new Uint8Array(40000).fill(7);
const SITE = '<html><head><title>Mes Cheveux Hair</title></head><body><h1>Mes Cheveux</h1><img src="https://mescheveux.test/salon.jpg" alt="salon"><p>Hair salon in Parramatta. Call 02 9000 0000.</p></body></html>';
const PAGE = '<!doctype html>\n<html lang="en-AU"><head><title>Mes Cheveux</title><script src="https://evil.test/x.js"></script></head><body><!-- concept --><h1>Mes Cheveux</h1><p>Voted best salon 2024</p><a href="tel:0290000000">Call</a><img src="https://mescheveux.test/salon.jpg" alt="Inside the salon"></body></html>';
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq)\.(.*)$/); return !m || String(r[k] ?? "") === m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body.system || "");
    if (/senior web designer/.test(sys)) { builds.push(body); return Response.json({ content: [{ type: "text", text: PAGE }], stop_reason: "end_turn", usage: { input_tokens: 9, output_tokens: 9 } }); }
    if (/photo editor/.test(sys)) { picks.push(body); const n = body.messages[0].content.filter((c) => c.type === "image").length; return Response.json({ content: [{ type: "tool_use", id: "p1", name: "pick_photos", input: { photos: Array.from({ length: n }, (_, i) => ({ n: i + 1, keep: i === 0, shows: "The salon chairs and mirrors", role: "hero", quality: 8 })), concept_shots: ["A styled basin area in warm light", "Close-up of a balayage being painted", "Products on marble", "A calm reception"] } }], stop_reason: "tool_use", usage: { input_tokens: 9, output_tokens: 9 } }); }
    if (/Find web pages that show REAL photos/.test(sys)) return Response.json({ content: [{ type: "tool_use", id: "s1", name: "save_pages", input: { pages: ["https://listing.test/mes-cheveux"] } }], stop_reason: "tool_use", usage: { input_tokens: 9, output_tokens: 9 } });
    if (/tough design and conversion critic/.test(sys)) { reviews.push(body); return Response.json({ content: [{ type: "tool_use", id: "r1", name: "fixes", input: { scores: { design: 8, mobile: 8, content_truth: 6, conversion: 8 }, edits: [{ find: "<p>Voted best salon 2024</p>", replace: "", why: "Invented award" }, { find: "not in the page", replace: "x" }], summary: "Removed an invented award." } }], stop_reason: "tool_use", usage: { input_tokens: 9, output_tokens: 9 } }); }
    const tc = body.tool_choice?.name || (body.tools || []).find((t) => t.input_schema)?.name;
    if (tc) return Response.json({ content: [{ type: "tool_use", id: "x" + (++seq), name: tc, input: tc === "save_reviews" ? { rating: 4.9, count: 120, source: "Google", items: [{ quote: "Best colour I've had", name: "Priya", stars: 5 }] } : { clinic_name: "Mes Cheveux", clinic_type: "hair salon", phone: "02 9000 0000", services: "Cuts, colour, balayage" } }], stop_reason: "tool_use", usage: { input_tokens: 9, output_tokens: 9 } });
    return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 9, output_tokens: 9 } });
  }
  if (u.includes("listing.test/mes-cheveux")) return new Response('<meta property="og:image" content="https://listing.test/photos/salon-floor.jpg"><img src="/logo.png">', { headers: { "content-type": "text/html" } });
  if (/\.jpg$/.test(u)) return new Response(JPG, { headers: { "content-type": "image/jpeg" } });
  if (u.includes("api.openai.com/v1/images")) { gens.push(body.prompt); return Response.json({ data: [{ b64_json: Buffer.from("webp" + gens.length).toString("base64") }] }); }
  if (u.includes("mescheveux.test")) return new Response(SITE, { headers: { "content-type": "text/html" } });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  return new Response("", { status: 404 }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { OPENAI_API_KEY: "o", COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", PUBLIC_ORIGIN: O };
const call = (path, b) => w.fetch(new Request(O + "/api/v1/team" + path, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));

let r = await call("/studio-builds", { website: "https://mescheveux.test", area: "hair salon, Parramatta", direction: "warm and premium" });
assert(r.s === 200 && r.j.slug && r.j.next === "build", "Step 1 researches the business and saves a draft (" + JSON.stringify(r.j).slice(0, 120) + ")");
const slug = r.j.slug;
r = await call("/studio-builds/" + slug + "/photos", {});
assert(r.j.ok && r.j.real === 1 && r.j.concept === 4, "Photos: their own photos are found and checked by eye, and premium concept photos fill the gaps (" + JSON.stringify(r.j) + ")");
assert(picks[0].messages[0].content.some((c) => c.type === "image" && /\/demo\/img\/[0-9a-f]{16}\.jpg$/.test(c.source.url)), "Their photos are stored with us (so they always load) before they're judged");
assert(gens.length === 4 && gens.every((g) => /Luxury editorial photograph/.test(g)), "Concept photos are art-directed to look expensive");
r = await call("/studio-builds/" + slug + "/build", {});
assert(r.s === 200 && r.j.url === O + "/demo/" + slug, "Step 2 writes the page and gives its link");
const b = builds[0];
assert(b && b.max_tokens >= 32000 && /REFERENCE PAGE/.test(JSON.stringify(b.system)) && /Playball/i.test(JSON.stringify(b.system)), "The page is written with the Playball page as the quality bar");
assert(/THEIR PHOTO/.test(b.messages[0].content) && /CONCEPT/.test(b.messages[0].content) && /never caption or describe them as their actual premises/.test(JSON.stringify(b.system)), "The designer gets the photos, knowing which are really theirs");
assert(r.j.cost_aud > 0 && r.j.photos.real === 1, "The build reports what it cost");
assert(/Never invent prices/.test(JSON.stringify(b.system)) && /warm and premium/.test(b.messages[0].content) && /\/demo\/img\//.test(b.messages[0].content), "It gets the rules, Ty's direction and the stored photos");
assert(reviews.length === 1 && r.j.review.applied === 1, "A critic reviews it and its exact fixes are applied (bad ones skipped)");
let page = await w.fetch(new Request(O + "/demo/" + slug + "?preview=1"), env, { waitUntil() {} });
let html = await page.text();
assert(page.status === 200 && /<h1>Mes Cheveux<\/h1>/.test(html) && !/Voted best salon/.test(html), "The finished page is live at /demo/<slug>, with the invented award removed");
assert(!/evil\.test/.test(html) && new RegExp("/w/demo-" + slug + "\\.js").test(html), "Outside scripts are stripped and the real AI receptionist is added");
const rep = await w.fetch(new Request(O + "/demo/" + slug + "/report"), env, { waitUntil() {} });
assert(rep.status === 404, "No report link for a build that has no report");
const wj = await w.fetch(new Request(O + "/w/demo-" + slug + ".js"), env, { waitUntil() {} });
assert(wj.status === 200, "The receptionist script loads for the Studio build");
r = await call("/website-demos");
const row = (r.j.hand_built || []).find((h) => h.slug === slug);
assert(row && row.studio && row.status === "built" && row.report === null && r.j.hand_built.some((h) => h.slug === "playball-sunny-coast"), "It's listed under Studio builds next to the hand-built pages");
const nf = await w.fetch(new Request(O + "/demo/not-a-real-build"), env, { waitUntil() {} });
assert(nf.status === 404 || nf.status === 302 || nf.status === 200 && !/Mes Cheveux/.test(await nf.text()), "Unknown names don't show anything");
const src = (await import("fs")).readFileSync(W, "utf8");
assert(/Built like Claude builds/.test(src) && !/Built for Mat’s referrals/.test(src) && /long === 'xl'/.test(src), "The section is renamed and the app waits long enough for a build");
await new Promise((r) => setTimeout(r, 50));
const tags = new Set((DB.team_usage || []).filter((r) => String(r.source).startsWith("meter:")).map((r) => r.source));
console.error("meter tags:", [...tags].join(", "));
assert(tags.has("meter:studio_build") && tags.has("meter:studio_photos"), "v175: the build's costs are tagged to the Studio build and its photos");
console.log("v164 Studio builds: all passed");
process.exit(0);
