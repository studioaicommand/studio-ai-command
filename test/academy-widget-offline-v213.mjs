// v213 Website receptionist when the AI is down: the visitor is asked for their details and they reach the team.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const f = new Function(src.match(/function widgetFallback\([\s\S]*?\n}/)[0] + ";return widgetFallback")();
let ok = 0; const t = (n, fn) => { fn(); ok++; console.log("  ✓ " + n); };
t("No details yet: asks for a name and number, no lead", () => { const r = f([{ role: "user", content: "Do you have a beginners course in January?" }]); assert.equal(r.lead, null); assert.ok(/name and phone number/.test(r.reply)); });
t("Phone given: passed to the team as a lead with their question", () => {
  const r = f([{ role: "user", content: "Do you have a beginners course in January?" }, { role: "assistant", content: "Sorry..." }, { role: "user", content: "I'm Sam Lee, 0412 345 678" }]);
  assert.equal(r.lead.phone, "0412345678"); assert.equal(r.lead.name, "Sam Lee"); assert.ok(/beginners course/.test(r.lead.reason)); assert.ok(/Thank you, Sam/.test(r.reply));
});
t("Email only works too", () => { const r = f([{ role: "user", content: "pricing? sam@example.com" }]); assert.equal(r.lead.email, "sam@example.com"); assert.equal(r.lead.name, "Website visitor"); });
t("Wired in where the AI call fails", () => assert.ok(/catch \(e\) \{[\s\S]{0,300}out = widgetFallback\(msgs\);/.test(src)));
console.log(ok + " passed, 0 failed");
