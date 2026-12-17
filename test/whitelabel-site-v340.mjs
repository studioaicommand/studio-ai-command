// v340 (58b8b2) Studio's own website receptionist ("Studio AI" on www.studioflowandsystems.com: its prompt with Studio's
// prices, Leak Report and Ty, Studio's booking and checkout links, the /api/v1/site/ chat and voice route and its
// PublicTrialGuard side) is left out of a client's build: it lives in 044b-studio-site-assistant, which the client build
// replaces with stubs, so a client can't read it in their own Cloudflare account. Studio's own Command keeps it
// (test/site-backend.mjs drives the whole assistant on Studio's build). Client build, then Studio build; everything mocked.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
// text only Studio's website receptionist has
const MARKS = ["Studio AI · public website assistant (www.studioflowandsystems.com)", "You are Studio AI, the AI assistant on the Studio Flow & Systems website",
  "Leak Report & Systems Audit: A$497", "Studio AI is briefly unavailable. You can still book a call with Ty.", "label: 'Book a Systems Audit'",
  "message limit for this conversation. Book a call with Ty to keep going."];

// 1. the client build carries none of it; Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has its website receptionist");
ok(C.includes("// 044b-studio-site-assistant: Studio Flow's own module, not part of a client's Command."), "044b-studio-site-assistant is a stub in the client build");
ok(!/PublicTrialGuard\.prototype\.fetch = function/.test(C) && /PublicTrialGuard\.prototype\.fetch = function/.test(STU), "Only Studio's build hooks the website receptionist into PublicTrialGuard");

// 2. both builds still load and export the Durable Object class wrangler needs
for (const [name, p] of [["client", CPATH], ["Studio", SPATH]]) {
  try { const m = await import(p + "?v340=" + name); ok(typeof m.PublicTrialGuard === "function" && typeof m.default?.fetch === "function", "The " + name + " build loads and still exports PublicTrialGuard"); }
  catch (e) { fails.push(name + " build doesn't load: " + (e && e.message || e)); }
}

const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const raw = (srv, method, p, body, headers = {}) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const SITE = { origin: "https://www.studioflowandsystems.com" };

// 3. client copy: the site assistant, the leak calculator and the onboarding form (the only callers of the moved code) aren't there
try {
  const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
  for (const p of ["/api/v1/site/session", "/api/v1/site/chat", "/api/v1/leak", "/api/v1/onboard"]) {
    const r = await raw(S, "POST", p, {}, SITE);
    ok(r.s === 404 && !r.j?.ok, "On a client copy " + p + " isn't part of the Command (" + r.s + ")");
  }
  await S.close();
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); }

// 4. Studio's own Command: the site assistant still answers on its route (not the "not part of this Command" gate)
try {
  const T = await startClient(SPATH, 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  const rows = T.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { is_studio: true, modules: { ...(cur.modules || {}), site_assistant: true } } });
  const r = await raw(T, "OPTIONS", "/api/v1/site/session", null, SITE);
  ok(r.s === 204, "Studio's own Command still runs its website receptionist route (" + r.s + " " + String(r.d).slice(0, 80) + ")");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\n- ")); process.exit(1); }
console.log("\nwhitelabel site v340: all passed");
