// v216 Online course, coaching and meditation school template (Test Academy, The Zen Academy)
import { strict as assert } from "node:assert"; import fs from "node:fs";
const src = fs.readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const T = new Function(src.match(/var INDUSTRY_TEMPLATES = \{[\s\S]*?\n\};/)[0] + ";return INDUSTRY_TEMPLATES")();
const t = T.courses_coaching;
assert.ok(t && t.customers === "students" && t.wins.length >= 5);
assert.ok(t.compliance.some((c) => /not therapy/.test(c)) && t.compliance.some((c) => /13 11 14/.test(c)) && t.compliance.some((c) => /no guaranteed results/.test(c)));
const charter = new Function("INDUSTRY_TEMPLATES", src.match(/function instCharter\([\s\S]*?\n}/)[0] + ";return instCharter")(T)({ business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess" }, t, 0);
assert.ok(/students/.test(charter) && /Lifeline/.test(charter) && /a student in distress/.test(charter));
assert.ok(/TEMPLATE="courses_coaching"/.test(fs.readFileSync(new URL("../kit/New client Command.command", import.meta.url), "utf8")), "Test Academy uses it");
assert.ok(/courses_coaching: "other"/.test(src), "value ledger knows it");
console.log("  ✓ Courses and coaching template: students, therapy and distress rules, used by Test Academy\n1 passed, 0 failed");
