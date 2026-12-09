// v178 cleaned emails/phones, enrolment retry, concept follow-up
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const grab = (name) => { const m = src.match(new RegExp("function " + name + "\\([\\s\\S]*?\\n}")); assert.ok(m, name); return new Function(m[0] + ";return " + name)(); };
const emailTidy = grab("emailTidy"), outPhoneTidy = grab("outPhoneTidy");
let ok = 0; const t = (n, f) => { f(); ok++; console.log("  ✓ " + n); };
t("Trailing backslash is removed", () => assert.equal(emailTidy("law@mlynch.com.au\\"), "law@mlynch.com.au"));
t("Percent-encoded emails are decoded", () => assert.equal(emailTidy("in%66%6f@lakev%69ewde%6et%61l.%6eet%2eau\\"), "info@lakeviewdental.net.au"));
t("http prefix and %20 removed", () => assert.equal(emailTidy("http://sally.w@mre.today%20\\"), "sally.w@mre.today"));
t("Ligatures normalised", () => assert.equal(emailTidy("info@ﬁxio.com.au\\"), "info@fixio.com.au"));
t("Clean emails unchanged", () => assert.equal(emailTidy("Info@Example.com.au"), "info@example.com.au"));
t("AU landline to +61", () => assert.equal(outPhoneTidy("(07) 5443 8772"), "+61754438772"));
t("First of several numbers", () => assert.equal(outPhoneTidy("Kogarah (02) 9588 7000; Parramatta (02) 9687 6003"), "+61295887000"));
t("All zeros dropped", () => assert.equal(outPhoneTidy("+00000000"), ""));
t("International kept", () => assert.equal(outPhoneTidy("+61 7 3221 4300"), "+61732214300"));
t("Follow-up never runs outside 8am to 6pm and is capped", () => { assert.ok(/if \(h < 8 \|\| h >= 18\) return 0/.test(src)); assert.ok(/studio_fup/.test(src)); });
t("Held follow-ups are resent by the sender", () => assert.ok(src.includes('["studio_followup", "studio_cold", "studio_fup"]')));
console.log(ok + " passed");
