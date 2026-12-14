// v283 The "homepage" Telegram alert says WHY it's being built (pressed the button / opened the pack / warm), so Ty
// knows if they actually asked; and an open within 10 minutes of the email going out (Ty or a mail scanner) never
// starts a build.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const W = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8"); const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
ok(/packConceptRequest\(env, token, "pressed"\)/.test(W) && /packConceptRequest\(env, token, "opened"\)/.test(W), "Builds record whether they pressed the button or only opened the pack");
ok(/they pressed the button/.test(W) && /They didn't ask for it themselves/.test(W) && !/wants their homepage\.<\/b>/.test(W), "The alert says whether they asked");
ok(/!packJustSent\(pd\) \? packConceptRequest/.test(W), "Opens in the first 10 minutes don't start a build");
const fn = new Function(W.match(/function packJustSent\(pd\) \{[\s\S]*?\n\}/)[0] + "; return packJustSent;")();
ok(fn({ p: { enrolled_at: new Date(Date.now() - 60e3).toISOString() } }) === true, "1 minute after sending counts as just sent");
ok(fn({ p: { enrolled_at: new Date(Date.now() - 3 * 36e5).toISOString(), leak_report: {} } }) === false, "3 hours later is a real open");
ok(fn({ p: { leak_report: { pack_reengage: { at: new Date(Date.now() - 120e3).toISOString() } } } }) === true, "Growth Pack re-approach send counts too");
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("pack build why: all passed");
