// v228 Permission-first email style: short, no link, asks if they'd like it. Tested against the standard style.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const S = new Function(src.match(/var OUT_STYLES = [^\n]*\n/)[0] + src.match(/function outResolveStyle\([\s\S]*?\n}/)[0] + "\n" + src.match(/function outStyleText\([\s\S]*?\n}/)[0] + ";return { OUT_STYLES, outResolveStyle, outStyleText };")();
let n = 0; const t = (name, f) => { f(); n++; console.log("  ✓ " + name); };
t("Test mode alternates between the two styles; a fixed choice sticks", () => { const real = Date.now, seen = new Set(); for (let h = 0; h < 8; h += 2) { Date.now = () => h * 36e5; seen.add(S.outResolveStyle("test")); } Date.now = real; assert.deepEqual([...seen].sort(), ["permission", "standard"]); assert.equal(S.outResolveStyle("permission"), "permission"); assert.equal(S.outResolveStyle(undefined) === "permission" || S.outResolveStyle(undefined) === "standard", true); });
t("The permission brief is short, has no link and asks a yes/no question", () => { const x = S.outStyleText("permission"); assert.ok(/60 to 110 words/.test(x) && /No link/.test(x) && /Want me to send it over\?/.test(x)); assert.equal(S.outStyleText("standard"), ""); });
t("Hunts carry the style, skip the link for permission emails and record it", () => { assert.ok(src.includes('job.style !== "permission" && !String(w.body || "").includes(plink)') && src.includes('style: job.style || "standard" }') && src.includes("${outStyleText(job.style)}")); });
t("Outreach shows the choice and which style gets replies", () => { assert.ok(src.includes('name="orStyle"') && src.includes("Which email style gets replies") && src.includes("if (OUT_STYLES[body.style]) next.style = body.style;")); });
console.log(n + " passed, 0 failed");
