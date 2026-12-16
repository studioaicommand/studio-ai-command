// v225 Lost-leads prospects land on their own Lost Revenue Report: real findings only, no tech words, no prices.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const L = new Function("PACK_BOOK", src.match(/var DM_NOT_NAME = [\s\S]*?\nfunction dmFirst\([\s\S]*?\n}/)[0] + "\n" + src.match(/function lrEsc[\s\S]*?\nfunction lrWebBox[\s\S]*?\n}\n/)[0] + ";return { lostPage, lrIsLost, lrFindings };")("https://book.example");
let n = 0; const t = (name, f) => { f(); n++; console.log("  ✓ " + name); };
const pd = { name: "Harbour <Physio>", p: { decision_maker: "Sarah Mitchell", leak_report: { pitch: "revenue_recovery", estimate: { missed_per_month: [6, 14], value_per: 120 }, live_test: { result: "no_reply", summary: "We rang at 6:10pm and it went to voicemail." }, checks: [
  { key: "booking", label: "Booking", status: "fail", confidence: "confirmed", finding: "There's no way to book online." },
  { key: "capture", label: "Chat", status: "fail", confidence: "confirmed", finding: "No AI chatbot on the site." },
  { key: "mobile", label: "Mobile", status: "warn", confidence: "unverified", finding: "Might be slow on phones." }], packet: { snapshot: { google_rating: 4.8, google_reviews: 212 } } } } };
t("Only lost-leads prospects get it", () => { assert.ok(L.lrIsLost(pd)); assert.ok(!L.lrIsLost({ p: { leak_report: { pitch: "growth_pack" } } })); });
t("Shows only confirmed findings, never ones with tech words", () => { const f = L.lrFindings(pd.p.leak_report).map((x) => x.t); assert.deepEqual(f, ["We rang at 6:10pm and it went to voicemail.", "There's no way to book online."]); });
t("Page is in their name, escaped, with the booking link and no prices or tech words", () => {
  const h = L.lostPage(pd); assert.ok(h.includes("Sarah, here") && h.includes("Harbour &lt;Physio&gt;") && !h.includes("<Physio>") && h.includes("https://book.example"));
  const text = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ");
  assert.ok(!/\b(AI|software|automation|automated|chatbot|bot|app)\b/i.test(text), "no tech words");
  assert.ok(!/\$\s?\d/.test(text), "no prices in the page text");
});
t("The pack route serves it for lost-leads prospects and never builds a homepage concept for them", () => { assert.ok(src.includes("lost ? lostPage(pd) : packPage(pd, { ty })") && src.includes("pd.canBuild && !lrIsLost(pd)")); });
const pd2 = (x) => ({ name: "Bay Dental", d: { token: "a".repeat(24) }, p: { website: "https://baydental.com.au/", leak_report: { pitch: "revenue_recovery" } }, ...x });
t("Mirrors the Growth Pack: they can ask for their homepage, then see it's coming, then open it", () => {
  const a = L.lostPage(pd2({ canBuild: true })); assert.ok(a.includes('action="/demo/' + "a".repeat(24) + '/pack/build"') && a.includes("Design my new homepage") && a.includes("baydental.com.au") && a.includes("/shot.jpg"));
  assert.ok(L.lostPage(pd2({ canBuild: true, requested: true })).includes("being designed"));
  assert.ok(L.lostPage(pd2({ site: "https://x.test/demo/bay" })).includes("See your new homepage"));
  assert.ok(src.includes('lrIsLost(pd) ? "Lost Revenue Report" : "Growth Pack"'));
});
console.log(n + " passed, 0 failed");
