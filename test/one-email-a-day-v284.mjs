// v284 One email a day to a prospect across every outreach stream. Seen live 14 Dec: campaign Email 01 and the Growth
// Pack re-approach both reached the same business the same morning.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const W = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8"); const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const src = W.match(/async function prospectMailHold\(env[\s\S]*?\n\}\n/)[0];
let rows = [];
const hold = new Function("select", "update", src + "; return prospectMailHold;")(async () => rows, async () => []);
const iso = (h) => new Date(Date.now() - h * 36e5).toISOString();
rows = [{ business_name: "Nurture Law", status: "sent", enrolled_at: iso(1), leak_report: {} }];
ok(/already got an email/.test(await hold({}, { email: "a@b.au" })), "Enrolled in the campaign an hour ago: the Growth Pack email waits");
rows = [{ business_name: "X", status: "sent", enrolled_at: iso(48), leak_report: { last_mail_at: iso(3) } }];
ok(/already got an email/.test(await hold({}, { contactId: "c1" })), "A concept email 3 hours ago holds the next one");
rows = [{ business_name: "X", status: "sent", enrolled_at: iso(48), leak_report: { last_mail_at: iso(26) } }];
ok((await hold({}, { contactId: "c1" })) === "", "Yesterday's email doesn't hold today's");
rows = [{ business_name: "X", status: "replied", enrolled_at: iso(1), leak_report: {} }];
ok((await hold({}, { contactId: "c1" })) === "", "Someone who replied can always be answered");
rows = [];
ok((await hold({}, { contactId: "c1" })) === "", "Customers and clients (not prospects) are never held");
const A = fs.readFileSync(path.join(ROOT, "src/031-team-actions.mjs"), "utf8"), S = fs.readFileSync(path.join(ROOT, "src/060-studio-build.mjs"), "utf8");
ok((A.match(/prospectMailHold\(/g) || []).length >= 4 && /prospectMailSent\(/.test(A), "Card emails, follow-ups, direct emails and campaign enrolments all check it");
ok(/prospectMailHold\(/.test(S) && /prospectMailSent\(/.test(S) && /mailed_today\) continue/.test(S), "Automatic concept emails wait a day instead of failing, and don't block the queue");
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("one email a day: all passed");
