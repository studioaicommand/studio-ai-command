// v344 (58b8b6) Studio's own email designs are left out of a client's build: the dark Studio Flow email (Studio's logo,
// badges, "Book a free 30-min call", Ty Brazel's signature, Studio's socials and "Brisbane, Australia") and the classic
// signature card live in 015b-studio-email-brand, which the client build replaces with stubs. A client's email is always
// its own plain, branded one, even before its profile has loaded; Studio's own Command still sends both of its designs.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
const MARKS = [
  "DIGITAL INFRASTRUCTURE FOR BUSINESSES READY TO SCALE",
  "Founder | Studio Flow &amp; Systems",
  "Founder, Studio Flow &amp; Systems",
  "AI &amp; AUTOMATION // BUSINESS OPPORTUNITY",
  "A message from Ty at Studio Flow &amp; Systems.",
  "https://www.instagram.com/studioflowandsystems/",
  "Systems, automation &amp; AI for established service businesses",
  "6ab9f7f35597aeb9d7f2b52b.png",
  "Studio Flow &amp; Systems. All rights reserved.",
];
// 1. the client build carries none of Studio's email design, Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has both of its email designs (" + MARKS.filter((m) => !STU.includes(m)).join(" | ") + ")");
ok(C.includes("// 015b-studio-email-brand: Studio Flow's own module, not part of a client's Command."), "015b-studio-email-brand is a stub in the client build");

// 2. brandedEmail run from each build's own code (the 015 and 015b modules), with no client profile loaded
const modText = (src, name) => { const a = src.indexOf("/*@mod:" + name + "*/"), b = src.indexOf("/*@end:" + name + "*/"); return a < 0 || b < 0 ? "" : src.slice(a, b); };
const CAL = "var CALENDARS = [{ id: \"tfzrthnax3Ldpncejghq\", link: \"https://book.example/free-call\" }];\n";
const load = (src) => new Function(CAL + modText(src, "015-team-email-brand") + "\n" + modText(src, "015b-studio-email-brand") + "\nreturn brandedEmail;")();
const SAMPLE = { body: "Hi Mia,\n\nYour booking for Tuesday is confirmed.\n\nCheers,\nTy", origin: "https://cmd.example" };
const STUDIO_WORDS = /Ty Brazel|Studio Flow|studioflowandsystems|Brisbane|free 30-min call|DIGITAL INFRASTRUCTURE/i;
try {
  delete globalThis.__sfMeterEnv; delete globalThis.__SF_EMAIL_STYLE;
  const be = load(C);
  for (const [label, o] of [["an ordinary email", SAMPLE], ["a first email to a business", { ...SAMPLE, cold: true, kind: "intro", businessName: "Mia's Cafe" }], ["the classic look", { ...SAMPLE, style: "classic" }], ["a demo email", { ...SAMPLE, kind: "demo" }]]) {
    const h = be(o);
    ok(typeof h === "string" && h.includes("Your booking for Tuesday is confirmed.") && !STUDIO_WORDS.test(h), "On a client, " + label + " with no profile loaded is plain and never names Studio (" + (String(h).match(STUDIO_WORDS) || ["no Studio words"])[0] + ")");
  }
  globalThis.__SF_EMAIL_STYLE = "classic";
  const hc = be(SAMPLE);
  ok(typeof hc === "string" && hc.includes("Your booking for Tuesday is confirmed.") && !STUDIO_WORDS.test(hc), "A client set to the classic style still sends its own plain email");
  delete globalThis.__SF_EMAIL_STYLE;
} catch (e) { fails.push("client email part crashed: " + (e && e.stack || e)); }
try {
  const bs = load(STU);
  const h = bs({ ...SAMPLE, kind: "intro", cold: true, businessName: "Mia's Cafe" });
  ok(/Ty Brazel/.test(h) && /DIGITAL INFRASTRUCTURE FOR BUSINESSES READY TO SCALE/.test(h) && /A PERSONALISED INTRODUCTION/.test(h) && /Mia&#39;s Cafe|Mia's Cafe/.test(h), "Studio's own Command still sends its dark Studio Flow email with Ty's signature");
  const hc = bs({ ...SAMPLE, style: "classic" });
  ok(/<b>Ty Brazel<\/b>/.test(hc) && /https:\/\/book\.example\/free-call/.test(hc) && /https:\/\/cmd\.example\/app\/email-logo\.png/.test(hc), "Studio's classic signature card still works, with its booking call and logo");
  ok(!/\nTy\s*$/.test(h) && h.includes("Your booking for Tuesday is confirmed."), "Studio's email still trims the typed sign-off");
} catch (e) { fails.push("Studio email part crashed: " + (e && e.stack || e)); }

// 3. both builds load
for (const [name, p] of [["client", CPATH], ["Studio", SPATH]]) {
  try { const m = await import(p + "?v344=" + name); ok(typeof m.default?.fetch === "function", "The " + name + " build loads"); }
  catch (e) { fails.push(name + " build doesn't load: " + (e && e.message || e)); }
}

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\nFAIL: ")); process.exit(1); }
console.log("\nwhitelabel email v344: all passed");
