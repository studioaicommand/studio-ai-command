// v343 (58b8b5) Studio's own wording inside the hub is left out of a client's build: the private assistant's introduction
// ("the private business assistant for Ty Brazel at Studio Flow & Systems"), the inbox screens and social lead check that
// know Studio's services and talk about Ty, the "Reply in my words" check, the Arena's Studio-only sales chats and the
// Growth Pack re-approach job name. They live in 043e-studio-hub-text, which the client build replaces with stubs; the
// client's Command uses wording about its own business instead. Studio's own Command keeps every word, its Arena keeps the
// same cases in the same order, and its hourly run still has the re-approach job.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
const MARKS = [
  "the private business assistant for Ty Brazel at Studio Flow & Systems",
  "You screen the inbox of Studio Flow & Systems",
  "You screen the inbox of a Brisbane web design and automation studio",
  "Say whether Ty needs to see this.",
  "asking about Studio Flow & Systems' services",
  "only Ty can answer",
  "You screen social messages for Ty, who runs Studio Flow & Systems",
  "Ty runs Studio Flow & Systems. On a draft reply",
  "[\"Growth Pack re-approach\"",
  "I'd love to chat about one for my salon",
  "How much does the AI receptionist cost?",
  "I maybe old but I'm still on it",
  "Can your thing answer my phone?",
  "would this help me book more discovery calls?",
  "I run an AI lead-gen agency",
];
// 1. the client build carries none of it, Studio's build carries all of it, and the client gets its own wording
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has all of its wording (" + MARKS.filter((m) => !STU.includes(m)).join(" | ") + ")");
ok(C.includes("// 043e-studio-hub-text: Studio Flow's own module, not part of a client's Command."), "043e-studio-hub-text is a stub in the client build");
const OWN = ["Say whether the owner needs to see this.", "You screen social messages for the owner of the business named above", "You screen the email inbox of the business named above",
  "You screen the email inbox of a small business", "The owner of this business got a draft reply to a customer", "the private business assistant for the owner of "];
for (const m of OWN) ok(C.includes(m), "The client build has its own wording: \"" + m + "\"");

// 2. both builds load
const mods = {};
for (const [name, p] of [["client", CPATH], ["Studio", SPATH]]) {
  try { const m = await import(p + "?v343=" + name); mods[name] = m; ok(typeof m.default?.fetch === "function", "The " + name + " build loads"); }
  catch (e) { fails.push(name + " build doesn't load: " + (e && e.message || e)); }
}

// 3. the Arena's golden list and the lead check, read out of each build's own code
const evalVar = (src, name, deps = "") => {
  const at = src.indexOf("\nvar " + name + " = "); if (at < 0) return undefined;
  let i = src.indexOf("=", at) + 1, depth = 0, q = null;
  for (; i < src.length; i++) { const c = src[i]; if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") q = c; else if ("[{(".includes(c)) depth++; else if ("]})".includes(c)) depth--; else if (c === ";" && depth === 0) break; }
  return new Function(deps + "return (" + src.slice(src.indexOf("=", at) + 1, i) + ");")();
};
const arenaOf = (src) => {
  const studio = evalVar(src, "STUDIO_ARENA_GOLDEN") || [];
  const shared = evalVar(src, "ARENA_GOLDEN");
  for (const g of studio) { const { at, ...row } = g; shared.splice(at, 0, row); }
  return shared;
};
try {
  const sa = arenaOf(STU), ca = arenaOf(C);
  ok(sa.map((g) => g.id).join() === "g-book,g-price,g-complaint,g-bot,g-friend,g-clinic,g-unsub,g-tradie,g-coach,g-spam", "Studio's Arena has the same 10 cases in the same order (" + sa.map((g) => g.id).join() + ")");
  ok(ca.map((g) => g.id).join() === "g-complaint,g-bot,g-clinic,g-unsub" && !ca.some((g) => g.studio_only), "A client's Arena has only the shared cases (" + ca.map((g) => g.id).join() + ")");
  ok(/for \(const g of STUDIO_ARENA_GOLDEN\) \{ const \{ at, \.\.\.row \} = g; ARENA_GOLDEN\.splice\(at, 0, row\); \}/.test(C), "The client build puts Studio's cases back the same way (none to put back)");
  const lcS = evalVar(STU, "STUDIO_HUB_TEXT").leadCheckTool, lcC = evalVar(C, "LEADCHK_TOOL_SHARED");
  ok(lcS && /Ty/.test(lcS.description) && lcS.name === "lead_check", "Studio's lead check still asks whether Ty needs to see it");
  ok(lcC && lcC.name === "lead_check" && JSON.stringify(Object.keys(lcC.input_schema.properties)) === JSON.stringify(["lead", "needs_ty", "why"]) && !/\bTy\b|Studio Flow/.test(JSON.stringify(lcC)),
    "A client's lead check has the same fields and never names Ty or Studio Flow");
  ok(JSON.stringify(evalVar(C, "STUDIO_HUB_TEXT")) === "{}", "STUDIO_HUB_TEXT is empty on a client build");
} catch (e) { fails.push("arena/lead check part crashed: " + (e && e.stack || e)); }

// 4. the hourly job list: Studio's own still runs the re-approach job, a client's never names it
ok(/function studioHubJobs\(e, out, ai\) \{\n  return \[\["Growth Pack re-approach", out\(ai\(\(\) => packReengage\(e\)\)\), \{ ms: 300000 \}\]\];/.test(STU), "Studio's own hourly run still has the Growth Pack re-approach job");
ok(/\.\.\.\(inst\.custom \? \[\] : studioHubJobs\(e, out, ai\) \|\| \[\]\)/.test(C) && /function studioHubJobs\(\) \{ return ""; \}/.test(C), "A client's hourly run adds no Studio job");

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\nFAIL: ")); process.exit(1); }
console.log("\nwhitelabel hub text v343: all passed");
