// v347 (58b8b7) Studio's own public page layer is left out of a client's build: SITE_PUBLIC (the booking pop-up with the
// free 30-min call and the "Leak Report & Systems Audit · $497" card on Studio's own booking links), the page's Studio
// title and share text ("book a free 30-minute call with Ty"), the AI Front Desk demo wording and the frame rule for
// Studio's booking host live in 037a-studio-site-public, which the client build replaces with stubs. A client's page is
// served as it is, with nothing of Studio's added; Studio's own /experience page is upgraded exactly as before.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
const MARKS = [
  "Studio AI public upgrade",
  "Leak Report & Audit",
  "your leaks, fixed in order",
  "Try the AI Front Desk | Studio Flow &amp; Systems",
  "Then book a free 30-minute call with Ty",
  "<h2>1. PICK YOUR INDUSTRY</h2>",
  "<b>Get this for my business</b><small>Free 30-minute call with Ty</small>",
];
// 1. the client build carries none of Studio's public page layer, Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has its public page layer (" + MARKS.filter((m) => !STU.includes(m)).join(" | ") + ")");
ok(C.includes("// 037a-studio-site-public: Studio Flow's own module, not part of a client's Command."), "037a-studio-site-public is a stub in the client build");
ok(C.includes("var SITE_COMMAND = '"), "The client build still has the shared command page layer (SITE_COMMAND)");

// 2. siteFetch run from each build's own code (037, 037a and 040), with the upgraded page switched on
const modText = (src, name) => { const a = src.indexOf("/*@mod:" + name + "*/"), b = src.indexOf("/*@end:" + name + "*/"); return a < 0 || b < 0 ? "" : src.slice(a, b); };
const load = (src, site) => new Function("getSettings", "appShell", "DEMO_DESKS",
  modText(src, "037-team-site-public") + "\n" + modText(src, "037a-studio-site-public") + "\n" + modText(src, "040-team-site") + "\nreturn siteFetch;")(
  async () => ({ site }), () => new Response("APP SHELL", { status: 200 }), { clinic: { name: "Harbourside Physio" } });
const BASE = "<html><head><title>Studio AI Intelligence</title></head><body><h1>STUDIO AI <b>INTELLIGENCE</b></h1><b>Talk with Ty</b><small>Explore your next step</small><p>hello page</p></body></html>";
const CSP = "default-src 'self'; frame-src 'self'";
const pages = { public: () => new Response(BASE, { status: 200, headers: { "content-type": "text/html", "Content-Security-Policy": CSP } }), command: () => new Response("<html><body>CLASSIC</body></html>", { status: 200 }) };
const STUDIO_WORDS = /Ty\b|Studio Flow|studioflowandsystems|Leak Report|\$497|sfBook|free 30-minute call/i;
try {
  const sf = load(C, { public_v2: true, command_v2: true, command_classic: true });
  for (const p of ["/experience", "/experience-next"]) {
    const r = await sf(new Request("https://cmd.example" + p), {}, pages);
    const h = await r.text();
    ok(r.status === 200 && h === BASE, "On a client, " + p + " (upgraded page on) is served exactly as it is, with nothing added");
    ok(!STUDIO_WORDS.test(h.replace(BASE, "")) && r.headers.get("Content-Security-Policy") === CSP, "On a client, " + p + " adds no Studio booking pop-up, words or frame rule");
  }
  const rc = await sf(new Request("https://cmd.example/command-classic"), {}, pages);
  const hc = await rc.text();
  ok(rc.status === 200 && hc.includes("CLASSIC") && hc.includes("Studio AI command upgrade"), "On a client, the classic command page still gets the shared command layer");
} catch (e) { fails.push("client page part crashed: " + (e && e.stack || e)); }
try {
  const sf = load(STU, { public_v2: true });
  const r = await sf(new Request("https://cmd.example/experience"), {}, pages);
  const h = await r.text();
  ok(h.includes("Studio AI public upgrade") && h.includes("Leak Report & Systems Audit") && h.includes("hello page"), "Studio's own /experience still gets its booking pop-up with both booking cards");
  ok(h.includes("Try the AI Front Desk | Studio Flow &amp; Systems") && h.includes("<b>Get this for my business</b>") && h.includes("AI FRONT <b>DESK</b>") && h.includes('property="og:title"') && h.includes("https://cmd.example/experience"), "Studio's own page still gets the AI Front Desk wording and its share text");
  ok((r.headers.get("Content-Security-Policy") || "").includes("frame-src 'self' https://links.studioflowandsystems.com"), "Studio's own page still lets its booking pages open in the pop-up");
  const off = load(STU, {});
  const r2 = await off(new Request("https://cmd.example/experience"), {}, pages);
  ok((await r2.text()) === BASE, "Studio's page with the upgrade switched off is served as it is");
} catch (e) { fails.push("Studio page part crashed: " + (e && e.stack || e)); }

// 3. both builds load
for (const [name, p] of [["client", CPATH], ["Studio", SPATH]]) {
  try { const m = await import(p + "?v347=" + name); ok(typeof m.default?.fetch === "function", "The " + name + " build loads"); }
  catch (e) { fails.push(name + " build doesn't load: " + (e && e.message || e)); }
}

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\nFAIL: ")); process.exit(1); }
console.log("\nwhitelabel site public v347: all passed");
