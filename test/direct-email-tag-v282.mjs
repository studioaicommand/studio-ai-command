// v282 A Growth Pack (direct) email must not tag the contact "cold-outreach": in GHL that tag starts the campaign
// workflow, so the prospect got campaign Email 01 and the Growth Pack email on the same day (seen live 14 Dec).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const s = fs.readFileSync(path.join(ROOT, "src/031-team-actions.mjs"), "utf8");
const i = s.indexOf('case "outreach_email": {'), j = s.indexOf("\n    }\n", i), block = s.slice(i, j);
if (i < 0 || /addTags\([^)]*"cold-outreach"/.test(block) || !/addTags\([^)]*"direct-outreach"/.test(block)) { process.stderr.write("FAIL: direct Growth Pack emails still tag contacts cold-outreach (double send)\n"); process.exit(1); }
console.log("direct email tag: all passed");
