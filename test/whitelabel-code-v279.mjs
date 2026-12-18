// v279 (58a/58c) White-label code ratchet: Studio Flow's own sales modules are not in a client's build at all, and the
// Studio names and sales wording still left inside shared code can only go DOWN from here (58b splits the rest out).
// Lower a number here whenever 58b removes more; never raise one.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const fails = []; const count = (s) => C.split(s).length - 1;
const ZERO = ["zen-academy", "Tom Cronin", "moonmane", "studioflowandsystems.com.au", "Studio Flow's senior", "salon call list"];
for (const s of ZERO) if (count(s) > 0) fails.push("client build still contains \"" + s + "\" (" + count(s) + ")");
const MAX = { "Ty Brazel": 0, "Growth Pack": 0, "Leak Report": 0, "Lost Revenue": 0, "ty@": 0, "Moonmane": 0, "Karinya": 0, "Playball": 0, "LeakStop": 0, "Pure Life Force": 0, "sf-au-manual": 0, "Ty's Mac": 0 };
for (const [s, n] of Object.entries(MAX)) if (count(s) > n) fails.push("client build has more \"" + s + "\" than before (" + count(s) + " > " + n + ")");
for (const m of ["048-team-rankings", "052-nosite", "057-subcare", "060-studio-build", "064-outreach-fix", "071-lost-revenue", "065-command-showcases", "010-team-leak", "032-team-acquisition", "029-team-hunt", "023-team-website-demos", "022-team-website-demo-render", "026-team-demo", "030-team-campaign", "006b-studio-business", "043d-studio-release-notes", "044b-studio-site-assistant", "044c-studio-sales-test", "044a-studio-demo-desks", "043e-studio-hub-text", "015b-studio-email-brand", "037a-studio-site-public", "031a-studio-dm-text", "035a-studio-charter", "034a-studio-site-forms", "023a-studio-sales-text", "043f-studio-command-text", "034b-studio-mac-link", "038a-studio-app-screens", "059-mac", "014a-studio-telegram-packs", "061-bridge", "004a-studio-import-review", "045a-studio-identity"])
  if (!C.includes("// " + m + ": Studio Flow's own module, not part of a client's Command.")) fails.push("Studio module " + m + " is still inside the client build");
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel code: all passed (" + Object.values(MAX).reduce((a, b) => a + b, 0) + " Studio mentions left for 58b)");
