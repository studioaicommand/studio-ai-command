// v348 (58b8b8) Studio's own DM Desk wording is left out of a client's build: the playbook written as Ty Brazel (who we
// message, Studio's first message, the Growth Pack and video offers), the DM Writer, Reviewer and Reply Coach openings
// that name Studio Flow & Systems, the Video Coach prompt (Studio's demos and the free 30-minute call) and the Growth Pack
// lines on the video card and in the reply draft. They live in 031a-studio-dm-text, which the client build replaces with
// stubs. A client's DM Desk always uses its own playbook, even before its profile is loaded (it used to fall back to
// Studio's), and Studio's own Command keeps every word.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
const MARKS = [
  "WHO YOU WRITE AS: Ty Brazel, founder of Studio Flow & Systems",
  "I'm Ty, I run Studio Flow & Systems.",
  "permission to send their Growth Pack (pack_url)",
  "You are the DM Writer in Studio Flow & Systems' marketing team.",
  "You are the DM Reviewer in Studio Flow & Systems' marketing team.",
  "Draft Ty's answer to a reply to his DM.",
  "You are Ty's Video Coach at Studio Flow & Systems (Brisbane).",
  "using the AI Front Desk demo at studioflowandsystems.app",
  "Add their Growth Pack link: ",
  "(no Growth Pack built for them yet: offer to put one together)",
];
// 1. the client build carries none of it, Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has all of its DM Desk wording (" + MARKS.filter((m) => !STU.includes(m)).join(" | ") + ")");
ok(C.includes("// 031a-studio-dm-text: Studio Flow's own module, not part of a client's Command."), "031a-studio-dm-text is a stub in the client build");
const OWN = ["You are the DM Writer in the business's marketing team.", "You are the DM Reviewer in the business's marketing team.",
  "Draft the owner's answer to a reply to their DM.", "You are the owner's Video Coach."];
for (const m of OWN) ok(C.includes(m), "The client build has its own wording: \"" + m + "\"");

// 2. both builds load
for (const [name, p] of [["client", CPATH], ["Studio", SPATH]]) {
  try { const m = await import(p + "?v348=" + name); ok(typeof m.default?.fetch === "function", "The " + name + " build loads"); }
  catch (e) { fails.push(name + " build doesn't load: " + (e && e.message || e)); }
}

// 3. dmPlaybook() read out of each build's own code: a client's never falls back to Studio's
const evalVar = (src, name) => {
  const at = src.indexOf("\nvar " + name + " = "); if (at < 0) return undefined;
  let i = src.indexOf("=", at) + 1, depth = 0, q = null;
  for (; i < src.length; i++) { const c = src[i]; if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") q = c; else if ("[{(".includes(c)) depth++; else if ("]})".includes(c)) depth--; else if (c === ";" && depth === 0) break; }
  return src.slice(src.indexOf("=", at) + 1, i);
};
const playbookFn = (src) => {
  const a = src.indexOf("\nfunction dmPlaybook() {"), b = src.indexOf("\n}\n", a);
  const pb = evalVar(src, "STUDIO_DM_PLAYBOOK"), txt = evalVar(src, "STUDIO_DM_TEXT");
  return new Function("INST_CACHE", "var STUDIO_DM_PLAYBOOK = " + pb + ";\nvar STUDIO_DM_TEXT = " + txt + ";\n" + src.slice(a, b + 2) + "\nreturn dmPlaybook();");
};
try {
  const cold = { at: 0, v: null }, client = { at: Date.now(), v: { custom: true, owner_first: "Tess", owner_name: "Tess Lane", business_name: "Test Academy", industry: "dance school", location: "Cooroy" } };
  const sCold = playbookFn(STU)(cold), cCold = playbookFn(C)(cold), cOwn = playbookFn(C)(client), sOwn = playbookFn(STU)(client);
  ok(/WHO YOU WRITE AS: Ty Brazel, founder of Studio Flow & Systems/.test(sCold), "Studio's own Command still writes DMs with Studio's playbook");
  ok(!/Ty Brazel|Studio Flow|\bTy\b|Growth Pack/.test(cCold) && /WHO YOU WRITE AS: the owner, who runs this business/.test(cCold),
    "A client's Command with its profile not loaded yet gets plain owner wording, never Studio's playbook");
  ok(/WHO YOU WRITE AS: Tess Lane, who runs Test Academy \(dance school\) in Cooroy/.test(cOwn) && !/Studio Flow|\bTy\b/.test(cOwn), "A client's Command writes as the client once its profile is loaded");
  ok(sOwn === cOwn, "Both builds write the same client playbook");
  ok(JSON.stringify(new Function("return " + evalVar(C, "STUDIO_DM_TEXT"))()) === "{}", "STUDIO_DM_TEXT is empty on a client build");
} catch (e) { fails.push("playbook part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\nFAIL: ")); process.exit(1); }
console.log("\nwhitelabel DM text v348: all passed");
