// v241 (NICE 3) Client build: Studio's own data (prospect showcases, other clients' demos, Studio calendars, ideal-client
// notes) is taken out of every client copy, the client copy still works, and Studio's site assistant is Studio-only.
import fs from "node:fs";
import { clientStrip, isClientBuild } from "../scripts/client-build.mjs";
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
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
const client = (await import(WC + "?c")).default, studio = (await import(W + "?s")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r.status; };
const full = fs.readFileSync(W, "utf8"), cb = fs.readFileSync(WC, "utf8");
const r1 = clientStrip(full);
assert(["prospect showcases", "website demos", "salon call list", "Studio calendars", "Studio ideal client"].every((x) => r1.stripped.includes(x) || r1.stripped.some((y) => /^0\d\d-/.test(y))) && r1.stripped.length >= 5, "Studio's build has its Studio-only values and modules to take out (" + r1.stripped.join(", ") + ")");
assert(r1.code === cb, "worker-client.mjs is exactly the client build of worker.mjs");
assert(clientStrip(cb).stripped.length === 0 && isClientBuild(cb) && !isClientBuild(full), "Running it twice changes nothing");
const ver = (s) => (s.match(/var APP = \{ "v": "([0-9a-f]+)"/) || [])[1];
assert(ver(cb) && ver(cb) === ver(full), "Same version stamp, so Client Commands still shows Up to date");
for (const s of ["zen-academy-command", "Tom Cronin", "Karinya Montessori", "ESTABLISHED service businesses", "links.studioflowandsystems.com/widget/booking/HIEyBHL0FJ5rzvGOpLA5"]) assert(!cb.includes(s), "Client build has no \"" + s + "\"");
assert(cb.length < full.length - 200000, "Client build is smaller (" + Math.round((full.length - cb.length) / 1024) + " KB of Studio data removed)");
let threw = ""; try { clientStrip(full.replace("/*@mod:045-team-members*/\n", "/*@mod:045-team-members*/\nvar X_SHOWCASES = {\"zen-academy-command\": 1};\n")); } catch (e) { threw = e.message; }
assert(/Studio data is still inside/.test(threw), "If showcase data moves somewhere unexpected, the client build refuses instead of shipping it");
assert((await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess", modules: {} })) === 200, "Client build: Test Academy sets up");
assert((await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/inbox-sweep")) !== 404, "Client build: client features still work");
assert((await go(client, envC, "https://academy.test", "", "/api/v1/instance/health")) === 200, "Client build: health answers");
for (const p of ["/demo/zen-academy-command", "/demo/karinya", "/api/v1/site/chat", "/api/v1/public/chat", "/api/v1/public/trial"]) assert((await go(client, envC, "https://academy.test", "", p, p.includes("api") ? {} : undefined)) === 404, "Client build: " + p + " is not found");
assert((await go(studio, envS, "https://studioflowandsystems.app", "", "/api/v1/site/chat", {})) !== 404, "Studio's own website assistant still answers on Studio's Command");
const up = fs.readFileSync(new URL("../scripts/update-clients.mjs", import.meta.url), "utf8"), kit = fs.readFileSync(new URL("../kit/New client Command.command", import.meta.url), "utf8");
assert(/clientStrip\(o\.code \?\? fs\.readFileSync/.test(up), "Update all clients always sends the client build");
assert(kit.includes('node "$CB" "$WORKER" "$TMP/client.mjs"') && kit.includes("^var COMMAND_SHOWCASES = {\"") , "The setup kit converts Studio's copy or stops");
console.log("client build: all passed");
