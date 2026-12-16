// v319 A decision maker saved as a role ("the owner or manager") is never used as a first name: no "Hi the," emails,
// no "Is the around for two minutes?" on Ty's call scripts, no "the, here's where..." on the Lost Revenue page.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const grab = (re, what) => { const m = src.match(re); assert.ok(m, "missing " + what); return m[0]; };
const helper = grab(/var DM_NOT_NAME = [\s\S]*?\nfunction dmFirst\([\s\S]*?\n}/, "dmFirst");
const gs = grab(/function outGateScript\([\s\S]*?\n}/, "outGateScript");
const F = new Function(helper + "\n" + gs + ";return { dmFirst, outGateScript }")();
let n = 0; const t = async (name, f) => { await f(); n++; console.log("  ✓ " + name); };

await t("Real names give the first name, titles skipped", async () => {
  assert.equal(F.dmFirst("Sarah Mitchell"), "Sarah");
  assert.equal(F.dmFirst("Tania Armstrong, General Manager"), "Tania");
  assert.equal(F.dmFirst("Danny (hairdresser named in reviews; Carene also there)"), "Danny");
  assert.equal(F.dmFirst("Georges (Georges Nefaa, registered owner)"), "Georges");
  assert.equal(F.dmFirst("Dr Jane Lee"), "Jane");
  assert.equal(F.dmFirst("jared"), "Jared");
  assert.equal(F.dmFirst("Zoë-Anne O'Neil"), "Zoë-Anne");
});
await t("Roles, blanks and junk give no name", async () => {
  for (const x of ["the owner or manager", "the owner (registered to Pui Man Lee since 2007)", "Owner", "Practice Manager", "owner/manager", "The Team", "", null, undefined, "  ", "N/A", "unknown", "(not found)", "Dr", "-", "a", "123"]) assert.equal(F.dmFirst(x), "", JSON.stringify(x));
});
await t("Call script with a role says the owner, never 'Is the around'", async () => {
  const g = F.outGateScript({ decision_maker: "the owner or manager", business_name: "GD Hair Studio" }, "No proper website.", false);
  const all = g.join("\n");
  assert.ok(!/\bthe:|Is the around|If the is busy|said the is/.test(all), all);
  assert.ok(/catch the owner/.test(all) && /said the owner is usually free/.test(all));
  const named = F.outGateScript({ decision_maker: "Sarah Mitchell" }, "", false).join("\n");
  assert.ok(/Is Sarah around for two minutes/.test(named) && /said Sarah is usually free/.test(named));
});
await t("No customer-facing greeting takes the first word of decision_maker any more", async () => {
  const bad = src.match(/decision_maker\)?\.split\([^)]*\)\[0\]/g) || [];
  assert.deepEqual(bad, [], "first-word greeting still present: " + bad.join(", "));
  // the email, page and contact paths all use dmFirst
  for (const needle of ["'Hi \" + (dmFirst(p.decision_maker) || \"there\")", "first = lrEsc(dmFirst(p.decision_maker))", "esc6(dmFirst(pd.p.decision_maker))", "firstName: dmFirst(p.decision_maker) || undefined", "owner_first_name: dmFirst(p.decision_maker) || null", "person_name: dmFirst(pr.decision_maker)"]) assert.ok(src.includes(needle), needle);
  assert.equal((src.match(/const first = dmFirst\(p\.decision_maker\);/g) || []).length, 2);
});
console.log(n + " passed, 0 failed");
