// v331 (BLOCKER 58b2) Studio's prospect reply watch and manual import module (032-team-acquisition) is not inside a
// client's build at all, while the automatic-reply check the client inbox shares with it is still real there, and
// Studio's own build keeps the whole module.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };

const acqC = section(C, "032-team-acquisition");
ok(acqC !== null, "The client build still has the acquisition module marked (so a stub can sit there)");
ok(acqC && acqC.startsWith("// 032-team-acquisition: Studio Flow's own module, not part of a client's Command."), "The acquisition module (032) is left out of the client build");
for (const s of ["sf-au-manual-2026-11", "Reply watch] ${fresh.length}", "prospect${fresh.length > 1", "Sales has drafted responses"]) ok(!C.includes(s), "The client build no longer contains \"" + s + "\"");
// The stubs keep every name so shared code still links.
for (const n of ["manualImports", "findReplies", "checkReplies"]) ok(new RegExp("async function " + n + "\\(").test(acqC || ""), "The client build still defines " + n + " (as a stub)");

// The automatic-reply check is real in the client build, outside the acquisition module, and defined once.
const autoC = section(C, "031b-auto-reply");
ok(autoC && /var AUTO_REPLY_RES = \[/.test(autoC) && /function isAutoReply\(text, subject = ""\)/.test(autoC), "The automatic-reply check is real in the client build");
for (const n of ["AUTO_REPLY_RES"]) ok((C.match(new RegExp("^var " + n + " = ", "gm")) || []).length === 1, n + " is defined exactly once in the client build");
ok((C.match(/^function isAutoReply\(/gm) || []).length === 1, "isAutoReply is defined exactly once in the client build");
ok(/isAutoReply\(text, inbound\.subject/.test(C), "The client inbox still checks for automatic replies");
if (autoC) {
  const isAutoReply = new Function(autoC + "\nreturn isAutoReply;")();
  ok(isAutoReply("I am out of the office until Monday and will reply when I'm back.", "Automatic reply: Enquiry") === true, "An out-of-office is spotted in the client build");
  ok(isAutoReply("Thanks for your message. We have received your enquiry and will be in touch shortly.", "") === true, "A 'we got your message' is spotted in the client build");
  ok(isAutoReply("Hi, can you book me in for Thursday at 3? Thanks, Mia", "Re: booking") === false, "A real customer message is not treated as automatic in the client build");
}

// Studio's own build keeps the whole module, and its reply watch still uses the shared check.
const acqS = section(S, "032-team-acquisition");
ok(acqS && /async function manualImports\(env, settings, limit = 25\)/.test(acqS) && /async function checkReplies\(env, runAgent2/.test(acqS) && acqS.includes("isAutoReply(r.text"), "Studio's own build keeps the reply watch and manual imports");
ok(!/^var AUTO_REPLY_RES = /m.test(acqS || ""), "The acquisition module no longer defines the automatic-reply check itself");
ok(section(S, "031b-auto-reply") !== null, "Studio's own build has the shared automatic-reply module");

// The find_replies tool answers with an error, not a crash, if it gets no list back (as from a stub).
const tools = fs.readFileSync(path.join(ROOT, "src", "034-team-tools.mjs"), "utf8");
const fr = tools.slice(tools.indexOf("case \"find_replies\": {"), tools.indexOf("case \"acquisition_costs\""));
ok(/if \(!Array\.isArray\(r\)\) return \{ error:/.test(fr), "find_replies returns an error when it gets no list back");

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel acquisition module: all passed");
