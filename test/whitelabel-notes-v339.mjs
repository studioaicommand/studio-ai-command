// v339 (58b8b1) Studio's own release notes (what Command's AI team is taught about Studio's outreach, prices, product names,
// sending addresses, DM Desk and Ty) are left out of a client's build: they live in 043d-studio-release-notes, which the
// client build replaces with an empty stub, so a client can't read them in their own Cloudflare account. Studio's own
// Command still has and teaches every note. Client build (worker-client.mjs), then Studio build; everything mocked.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
// text only Studio's own release notes have
const MARKS = ["Prices, product names, senders and Leak Snapshot (17 Nov 2026)", "Email senders: cold outreach ONLY from ty@outreach.studioflowandsystems.com",
  "Prices (AUD, no GST): AI Front Desk $1,500 setup", "title: \"Growth Pack outreach\"", "title: \"Daily plan of attack\"", "title: \"Ty's own voice in his own DMs\"",
  "Simpler team: Command, Sales, Clients and a quiet back office", "Browser tasks run in the cloud browser when the Mac is off", "title: \"Video Coach\""];

// 1. the client build carries none of them; Studio's build carries all of them; the client build still has the shared notes
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has all its release notes");
ok(C.includes("// 043d-studio-release-notes: Studio Flow's own module, not part of a client's Command."), "043d-studio-release-notes is a stub in the client build");
ok(C.includes("var STUDIO_RELEASE_NOTES = [];"), "On a client build Studio's notes are an empty list");
ok(C.includes("title: \"Only a person can say yes\"") && C.includes("title: \"Only this business's own tools and shifts\""), "The client build keeps the notes written for every Command");

const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const raw = (srv, method, p, body, headers = { authorization: "Bearer academy-key" }) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const STUDIO_TEXT = /\bTy\b|Brazel|Studio Flow|client copies|DM Desk|TikTok|Command Link|Growth Pack|Leak Report|Lost Revenue|prospect|ty@outreach/i;
const rulesOf = (srv) => (srv.DB.team_settings.find((x) => x.key === "team_rules")?.value?.rules || []).map((r) => String(r.rule || ""));
const doneOf = (srv) => srv.DB.team_settings.find((x) => x.key === "release_state")?.value?.done || [];

// 2. client copy: the announcer route isn't there (test/academy-client-hourly-v287.mjs checks the hourly run teaches no Studio rule)
try {
  const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
  const r = await raw(S, "POST", "/api/v1/team/release-announce", {});
  ok(r.s !== 200 || !r.j?.ok, "The release-announce route isn't part of a client's Command (" + r.s + ")");
  ok(rulesOf(S).every((t) => !STUDIO_TEXT.test(t)), "No team rule on the client copy is a Studio note");
  await S.close();
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); }

// 3. Studio's own Command: the announcer still teaches every note, Studio's own included
try {
  const T = await startClient(SPATH, 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  const rows = T.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { is_studio: true, modules: cur.modules } });
  await raw(T, "POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
  const r = await raw(T, "POST", "/api/v1/team/release-announce", {});
  ok(r.s === 200 && r.j?.ok, "Studio's own Command runs the Update announcer (" + r.s + " " + String(r.d).slice(0, 120) + ")");
  const done = doneOf(T), rules = rulesOf(T);
  ok([337, 329, 133, 118, 119, 106, 325].every((v) => done.includes(v)), "Studio's own Command has learned both its own notes and the shared ones (" + done.length + " versions)");
  ok(rules.some((t) => /cold outreach ONLY from ty@outreach/.test(t)) && rules.some((t) => /A confirm_code only works after the owner says yes/.test(t)), "Studio's team rules carry Studio's sender rule and the shared yes rule");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\n- ")); process.exit(1); }
console.log("\nwhitelabel notes v339: all passed");
