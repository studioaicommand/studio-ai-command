// v183 Test Academy: Studio-only features answer "not found" on a client's copy (team API and public endpoints),
// but still work on Studio's own Command.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [] }, "sb-studio.test": { team_settings: [] } };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?c")).default, studio = (await import(W + "?s")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r.status; };
assert((await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess", modules: {} })) === 200, "Test Academy is set up");
const team = ["outreach", "outreach-chat", "outreach-scoreboard", "outreach-repair", "nosite", "studio-builds", "afterhours", "mac-link", "browser", "owner-find", "growth-pack", "leak-scan", "scout", "subcare", "website-demos", "clients", "book"]; // v260: Studio's receptionist-client admin, even if a client turns "Sell AI receptionists" on
for (const r of team) assert((await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/" + r)) === 404, "Client copy: /api/v1/team/" + r + " is not found");
for (const p of ["/api/v1/onboard", "/api/v1/leak", "/api/v1/link/next", "/api/v1/bridge/queue", "/link/install/x"]) assert((await go(client, envC, "https://academy.test", "", p)) === 404, "Client copy: public " + p + " is not found");
// v260 (SHOULD 53) a client switching "Sell AI receptionists" on still never gets Studio's Clients screen or client book
assert((await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess", modules: { receptionist_product: true } })) === 200, "Test Academy tries to switch on Sell AI receptionists");
for (const r of ["clients", "book"]) assert((await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/" + r)) === 404, "Client copy with receptionist_product on: /api/v1/team/" + r + " is still not found");
for (const r of ["clients", "book"]) assert((await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/team/" + r)) !== 404, "Studio's own Command still has /api/v1/team/" + r);
assert((await go(studio, envS, "https://studioflowandsystems.app", "studio-key", "/api/v1/team/outreach-scoreboard")) !== 404, "Studio's own Command still has its outreach scoreboard");
assert((await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/inbox-sweep")) !== 404, "Client features (inbox) still work on the client copy");
console.log("academy studio routes: all passed");
