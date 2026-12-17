// v351 (58b8b10) Studio's own website forms are left out of a client's build: the Leak Calculator engine (the maths
// behind www.studioflowandsystems.com's free calculator, the hosted Leak Snapshot page with Studio's phone number, address
// and the "Leak Report & Systems Audit" booking link, the "Leak Snapshot" email and Ty's Telegram ping) and the onboarding
// intake that paid Studio clients fill in. Both lived in the shared 034-team-tools and now live in 034a-studio-site-forms,
// which the client build replaces with an empty stub. Their routes (/api/v1/leak, /leak/<token>, /api/v1/onboard) still
// answer "not part of this Command" on a client copy and do nothing; Studio's own Command keeps both (test/leak-v63.mjs).
// Client build (worker-client.mjs, fake client "Test Academy"), then Studio build; everything mocked.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
// lines only Studio's website forms have
const MARKS = ["Want these leaks plugged?", "Leak Calculator lead", "0495 105 377", "Thanks for running the Leak Calculator", "This calculator only runs on the Studio Flow website", "ONBOARDING INTAKE (", "Onboarding intake in", "This form only runs on the Studio Flow website", "missed_book: 0.3"];

// 1. the client build carries none of the forms; Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has both website forms");
ok(C.includes("// 034a-studio-site-forms: Studio Flow's own module, not part of a client's Command."), "034a-studio-site-forms is a stub in the client build");

const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const raw = (srv, method, p, body, headers = {}) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const outside = [];
hooks.before = async (u) => {
  if (u.includes("leadconnectorhq.com") || u.includes("api.telegram.org") || u.includes("challenges.cloudflare.com")) { outside.push(u); }
  if (u.includes("challenges.cloudflare.com")) return Response.json({ success: true, hostname: "www.studioflowandsystems.com", action: "studio_site" });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  return null;
};
const SITE = { origin: "https://www.studioflowandsystems.com" };
const inputs = { job_value: 250, missed_calls_week: 10, enquiries_week: 20, reply_speed: "day", no_shows_month: 6, quotes_unfollowed_month: 8, unpaid_month: 3000 };
const lead = { inputs, name: "Sarah King", email: "sarah@clinic.com.au", business: "Smile Co", consent: true, turnstile: "x" };
const intake = { name: "Sarah King", email: "sarah@clinic.com.au", business: "Smile Co", services: "Teeth cleaning and check-ups", consent: true, turnstile: "x" };

// 2. client copy: the calculator, a report page and the intake answer "not part of this Command" and reach nobody
try {
  const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
  outside.length = 0;
  for (const [m, p, b] of [["POST", "/api/v1/leak", { preview: true, inputs }], ["POST", "/api/v1/leak", lead], ["GET", "/leak/" + "a".repeat(24), null], ["POST", "/api/v1/onboard", intake]]) {
    const r = await raw(S, m, p, b, SITE);
    ok(r.s === 404 && !r.j?.ok && !/Leak|Studio Flow/.test(r.t), "On a client copy " + m + " " + p + " isn't part of the Command (" + r.s + ")");
  }
  ok(!outside.length, "Nothing reaches GoHighLevel, Telegram or the security check from those forms on a client copy (" + outside.length + ")");
  await S.close();
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); }

// 3. Studio's own Command: the calculator still does its maths on the server
try {
  const T = await startClient(SPATH, 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  const rows = T.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { ...cur, is_studio: true } });
  const r = await raw(T, "POST", "/api/v1/leak", { preview: true, inputs }, SITE);
  ok(r.s === 200 && r.j?.ok && r.j.calc?.monthly === 6645, "Studio's own Command still works out a Leak Calculator preview (" + r.s + " " + String(r.t).slice(0, 80) + ")");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\n- ")); process.exit(1); }
console.log("\nwhitelabel site forms v351: all passed");
