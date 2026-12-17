// v328 (BLOCKER 58b1) Studio's leak report module (010) is not inside a client's build at all, while the helpers that
// client features share with it (esc, cap, money, the value of a new customer by trade, the business words, the trade
// scale and a site's key) are still real in the client build, and Studio's own build keeps the whole leak report.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };

const leakC = section(C, "010-team-leak");
ok(leakC !== null, "The client build still has the leak report module marked (so a stub can sit there)");
ok(leakC && leakC.startsWith("// 010-team-leak: Studio Flow's own module, not part of a client's Command."), "The leak report module (010) is left out of the client build");
for (const s of ["scoreLeaks(rep", "LOSS.booking", "function reportV2(p, origin, L)", "function updatingHtml(p, origin)", "Revenue Leak Review \\xB7 ${p.business_name}"]) ok(!C.includes(s), "The client build no longer contains \"" + s + "\"");
// The stubs keep every name so shared code still links.
for (const n of ["leakScan", "leakForAgent", "reportHtml", "scoreLeaks"]) ok(new RegExp("(function " + n + "\\(|var " + n + " =)").test(leakC || ""), "The client build still defines " + n + " (as a stub)");

// The shared helpers are real in the client build, outside the leak module.
const sharedC = section(C, "009b-shared-helpers");
ok(sharedC && /var esc = \(s\) => String\(s \?\? ""\)\.replace/.test(sharedC), "esc is real in the client build");
ok(sharedC && /var money = \(n\) => "\$" \+ Math\.round\(n\)/.test(sharedC), "money is real in the client build");
ok(sharedC && /var cap = \(s\) => s\.charAt\(0\)/.test(sharedC), "cap is real in the client build");
ok(sharedC && /var VALUE = \{\n\s+allied: \{ value: 95/.test(sharedC), "The value of a new customer by trade is real in the client build");
ok(sharedC && /var BIZ_WORDS = \{/.test(sharedC) && /var SCALE = \{ property: 0\.25/.test(sharedC) && /var siteKey = \(u\) =>/.test(sharedC), "Business words, trade scale and site key are real in the client build");
// Each is defined once, so nothing later quietly replaces it with a stub.
for (const n of ["esc", "cap", "money", "VALUE", "BIZ_WORDS", "SCALE", "siteKey"]) ok((C.match(new RegExp("^var " + n + " = ", "gm")) || []).length === 1, n + " is defined exactly once in the client build");

// Run the helpers from the client build itself.
if (sharedC) {
  const f = new Function(sharedC + "\nreturn { esc, cap, money, VALUE, BIZ_WORDS, SCALE, siteKey };");
  const h = f();
  ok(h.esc("<a href=\"x\">&'") === "&lt;a href=&quot;x&quot;&gt;&amp;&#39;", "esc escapes HTML in the client build");
  ok(h.money(1234.4) === "$1,234", "money formats dollars in the client build");
  ok(h.cap("growth") === "Growth", "cap works in the client build");
  ok(h.VALUE.dental.value === 250 && h.VALUE.other.who === "customers", "VALUE has every trade in the client build");
  ok(h.siteKey("http://www.example.com/a") === "https://example.com" && h.siteKey("") === null, "siteKey works in the client build");
}

// Studio's own build keeps the whole leak report.
const leakS = section(S, "010-team-leak");
ok(leakS && leakS.includes("Revenue Leak Review") && /function scoreLeaks\(rep/.test(leakS) && /async function leakScan\(/.test(leakS), "Studio's own build keeps the leak report");
ok(!/^var (VALUE|esc|money) = /m.test(leakS || ""), "The leak report module no longer defines the shared helpers itself");

// The leak_scan tool answers with an error, not a crash, if its scan gives nothing back (as on a client copy).
const tools = fs.readFileSync(path.join(ROOT, "src", "034-team-tools.mjs"), "utf8");
const lc = tools.slice(tools.indexOf("case \"leak_scan\": {"), tools.indexOf("case \"add_businesses_to_outreach\""));
ok(/if \(!rep\) return \{ error:/.test(lc), "leak_scan returns an error when the scan gives nothing back");

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel leak module: all passed");
