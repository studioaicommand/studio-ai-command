// v180 Command showcases: /demo/zen-academy-command serves the real Command app branded for Tom, with sample data, from Studio's own Command,
// pings Ty on Telegram when it's opened (not on Ty's own views or bots), and client copies never serve it.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 42 } }], team_actions: [] }; let seq = 0; const tg = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { let m; if ((m = v.match(/^eq\.(.*)$/))) return String(r[k] ?? "") === m[1]; if (v === "is.true") return r[k] === true; if ((m = v.match(/^gte\.(.*)$/))) return String(r[k] || "") >= m[1]; return true; });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = JSON.parse(init.body); } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body || []).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.telegram.org")) tg.push(body);
  return Response.json({ ok: true, result: {} }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: O, TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1" };
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const get = (p, h = {}, e = env) => w.fetch(new Request((e.PUBLIC_ORIGIN) + p, { headers: { "user-agent": "Mozilla/5.0 Safari", ...h } }), e, ctx);
let r = await get("/demo/zen-academy-command");
const html = await r.text(); await Promise.all(waits.splice(0));
const views1 = ((DB.team_settings.find((x) => x.key === "site_demos") || {}).value || {})["zen-academy-command:page"]?.views;
assert(r.status === 200 && /text\/html/.test(r.headers.get("content-type")), "Tom's showcase is served from our own domain");
assert(html.includes('/demo/zen-academy-command/demo.js?v=') && html.indexOf("/demo/zen-academy-command/demo.js") < html.indexOf("/app/app.js") && html.includes("/app/orb.js"), "It's the real Command app, with Tom's sample data loaded before the app");
assert(/<title>Zen Academy Command/.test(html), "The tab is titled as Tom's Command");
r = await get("/demo/zen-academy-command/demo.js");
const js = await r.text();
assert(r.status === 200 && /javascript/.test(r.headers.get("content-type")) && js.includes("window.SF_DEMO_FIX"), "Tom's sample data is served as a script (allowed by the app's security policy)");
const fix = JSON.parse(js.slice(js.indexOf("=") + 1, js.indexOf(";\n")));
const b = fix.data["/api/v1/instance/brand"];
assert(b.business_name === "The Zen Academy" && b.owner_first === "Tom" && b.colours.primary === "#00aea4", "Branded as The Zen Academy, for Tom, in his teal");
assert(fix.owner === "Tom" && /Tom/.test(fix.banner) && fix.logo_svg.includes("CRONIN"), "Tom's greeting, banner and wordmark");
assert(fix.data["/api/v1/team/actions?status=pending"].actions.length === 4 && Object.keys(fix.chat).length >= 7, "Approvals and chat answers are filled in");
assert(!/Harbour|Physio|Mark Davies|Ellie/.test(JSON.stringify(fix.data) + JSON.stringify(fix.chat)), "Nothing from the sample clinic leaks into Tom's preview");
assert(js.includes("F.owner") && js.includes("Nothing you click is sent"), "The demo runtime blocks sending");
assert(/noindex/.test(r.headers.get("x-robots-tag") || ""), "It's kept out of search engines");
assert(views1 === 1, "The view is counted (the data script doesn't count as a view)");
assert(tg.some((m) => /just opened/.test(m?.text || "")), "Ty gets a Telegram ping when Tom opens it");
r = await get("/demo/zen-academy-command", { "user-agent": "facebookexternalhit/1.1" }); await r.text(); await Promise.all(waits.splice(0));
assert(((DB.team_settings.find((x) => x.key === "site_demos") || {}).value || {})["zen-academy-command:page"].views === 1, "Link previews (bots) don't count as a view");
await Promise.all(waits.splice(0));
r = await get("/demo/zen-academy-command/chat");
assert(r.status === 404, "Nothing else lives under the showcase path");
r = await w.fetch(new Request(O + "/demo/zen-academy-command", { method: "POST" }), env, ctx);
assert(r.status === 404, "Only GET is allowed");
const O2 = "https://baydental.studioflowandsystems.app", env2 = { ...env, PUBLIC_ORIGIN: O2 };
await w.fetch(new Request(O2 + "/api/v1/team/instance", { method: "POST", headers: { Authorization: "Bearer k", "content-type": "application/json" }, body: JSON.stringify({ business_name: "Bay Dental" }) }), env2, ctx);
r = await get("/demo/zen-academy-command", {}, env2);
assert(r.status === 404, "A client's own Command never serves another prospect's showcase");
console.log("PASS showcase-v180");
