// v221 The "money already in your business" offer: lost leads and past customers, never sold as AI software.
import { strict as assert } from "node:assert";
const src = (await import("node:fs")).readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const P = new Function(src.match(/var OUT_PITCHES = \{[^\n]*\};/)[0] + "\n" + src.match(/function outResolvePitch\([\s\S]*?\n}/)[0] + "\n" + src.match(/function outPitchText\([\s\S]*?\n}\nvar OUT_PREMIUM/)[0].replace(/\nvar OUT_PREMIUM$/, "") + ";return { OUT_PITCHES, outResolvePitch, outPitchText };")();
let n = 0; const t = (name, f) => { f(); n++; console.log("  ✓ " + name); };
t("The offer exists and can alternate with the Growth Pack", () => { assert.ok(P.OUT_PITCHES.revenue_recovery && P.OUT_PITCHES.mix); const seen = new Set(); const real = Date.now; for (let h = 0; h < 4; h++) { Date.now = () => h * 36e5; seen.add(P.outResolvePitch("mix")); } Date.now = real; assert.deepEqual([...seen].sort(), ["growth_pack", "revenue_recovery"]); assert.equal(P.outResolvePitch("command"), "command"); });
t("The email brief sells money back in, and bans AI and software words", () => { const x = P.outPitchText({}, "revenue_recovery"); assert.ok(/Never call it AI, software/.test(x) && /past clients/.test(x) && /lost revenue check/.test(x) && /No prices|no prices/.test(x)); });
t("Each prospect records which offer its email used, and replies are counted by offer", () => { assert.ok(src.includes('pitch: job.pitch || "growth_pack"')); assert.ok(src.includes("pitch:leak_report->>pitch")); assert.ok(src.includes("Which offer gets replies")); });
t("Studio's live outreach switches to alternating once, never on a client copy", () => { const f = src.match(/async function outPitch221\([\s\S]*?\n}/)[0]; assert.ok(/custom\) return CRON_NOT_DUE/.test(f) && /pitch: "mix"/.test(f) && /out_pitch_v221/.test(f)); });
console.log(n + " passed, 0 failed");
