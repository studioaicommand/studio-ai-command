// v296 Seen on Test Academy (16 Dec): a client's Settings named the client itself as its own provider ("Test Academy
// switches this on for you", "Test Academy support access"), said replies are written "as Test Academy Command", and
// listed Studio's own outreach rules (cold outreach emails, outreach campaign). On a client: "your support team",
// replies written as the business, and no outreach rules.
import path from "node:path"; import { fileURLToPath } from "node:url"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
try {
  const st = await S.call("/api/v1/team/settings");
  ok(st.ok && st.always_ask && !st.always_ask.outreach_email && !st.always_ask.campaign_enrol && st.always_ask.ghl_email, "A client's autopilot rules don't list Studio's outreach rules");
} finally { await S.close(); }
const W = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const walk = W.slice(W.indexOf("function instWalk(root)"), W.indexOf("function instWalk(root)") + 1600);
ok(/Studio Flow support access\/g, 'Support access'/.test(walk) && /Your support team \$1/.test(walk), "Provider wording becomes 'your support team' on a client, before the name swap");
ok(walk.indexOf("Your support team") < walk.indexOf("studioflowandsystems/gi"), "…and it runs before Studio Flow is swapped for the client's name");
ok(/the reply as\|replies as\|reply as\) Studio AI/.test(walk), "Replies are described as written by the business itself");
const studioW = (await import(path.join(ROOT, "worker.mjs") + "?s")).default; void studioW;
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("client wording: all passed");
