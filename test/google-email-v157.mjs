// v157: Gmail / Outlook and Google Calendar / reviews connect through the client's own GoHighLevel (no Google security
// review needed), shown with each service's real logo, served from Command's own address.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [] }; const fetched = [];
let seq = 0;
globalThis.caches = { default: { store: new Map(), async match(k) { return this.store.get(k.url)?.clone(); }, async put(k, r) { this.store.set(k.url, r); } } };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = new URLSearchParams(decodeURIComponent(qs)); const key = (q.get("key") || "").replace(/^eq\./, "");
    if (m === "GET") return Response.json(key ? t.filter((r) => r.key === key) : t);
    if (m === "POST") { for (const r of [].concat(body)) { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push({ id: ++seq, ...r }); } return Response.json([].concat(body)); } return Response.json([]); }
  if (u.startsWith("https://www.google.com/s2/favicons")) { fetched.push(u); return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } }); }
  return Response.json({}); };
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: "https://c.test" };
const ctx = { waitUntil() {} };
let r = await w.fetch(new Request("https://c.test/app/brand/gmail.png"), env, ctx);
assert(r.status === 200 && r.headers.get("content-type") === "image/png" && /domain=mail\.google\.com/.test(fetched[0]), "The Gmail logo comes from Gmail's own site icon, served from Command's address");
r = await w.fetch(new Request("https://c.test/app/brand/gmail.png"), env, ctx);
assert(fetched.length === 1, "Logos are cached");
r = await w.fetch(new Request("https://c.test/app/brand/evil.png"), env, ctx);
assert(r.status === 404, "Only the known services' logos");
r = await w.fetch(new Request("https://c.test/api/v1/team/setup-guide?fresh=0", { headers: { Authorization: "Bearer k" } }), env, ctx);
let j = await r.json();
const em = j.steps.find((s) => s.id === "email"), gg = j.steps.find((s) => s.id === "google");
assert(j.total === 15 && em && gg && !em.done && em.logos.join() === "gmail,outlook" && gg.logos.join() === "gcal,gbp", "Get set up has Gmail or Outlook, and Google Calendar and reviews, with their logos");
assert(/My Profile › Email \(2-way sync\)/.test(em.how) && /Calendar connections/.test(gg.how) && /Google Business Profile/.test(gg.how), "Each step says exactly where to click in GoHighLevel");
r = await w.fetch(new Request("https://c.test/api/v1/team/setup-guide/tick", { method: "POST", headers: { Authorization: "Bearer k", "Content-Type": "application/json" }, body: JSON.stringify({ id: "email" }) }), env, ctx);
j = await r.json();
assert(j.steps.find((s) => s.id === "email").done, "The owner ticks it once it's linked");
const app = await (await w.fetch(new Request("https://c.test/app/app.js"), env, ctx)).text();
assert(/\/app\/brand\//.test(app) && /Open GoHighLevel/.test(app) && /Email \\xB7 Gmail or Outlook|Email · Gmail or Outlook/.test(app), "The app shows the logos next to each Connect button and in Systems");
new Function(app);
console.log("v157 Google and email connections: all passed");
process.exit(0);
