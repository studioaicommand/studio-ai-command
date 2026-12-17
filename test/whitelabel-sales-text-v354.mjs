// v354 (58b8b11) Studio's own sales wording is left out of a client's build: what Studio's cold emails sell (the Growth
// Pack, lost revenue, the full front desk, Studio Command) and how the first email is written, Studio's premium
// positioning and 10x rule, the manual-import tool's wording (Ty's sf-au-manual tags), the Case Study Writer's client
// wins (Pure Life Force, LeakStop, Lady in Red), Ty's outreach sending address and the design team's Playball standard.
// They lived in the shared 034-team-tools and now live in 023a-studio-sales-text, which the client build replaces with an
// empty stub; a client's Command uses plain wording instead. Studio's own build keeps all of it, and now the design team's
// and critique panel's prompts really start with THE STANDARD (before v354 they were built before 034 set it: "undefined").
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };
const NAME = "023a-studio-sales-text";
const MARKS = ["THIS CAMPAIGN SELLS STUDIO COMMAND", "THIS CAMPAIGN SELLS THE FULL FRONT DESK", "THIS CAMPAIGN SELLS MONEY ALREADY SITTING", "growth_pack: \"Their Growth Pack\"", "PREMIUM POSITIONING (Studio Flow & Systems)", "10X RULE:", "THIS EMAIL IS SHORT AND ASKS PERMISSION FIRST", "Contacts Ty imported into GHL himself", "Pure Life Force, LeakStop, Lady in Red", "ty@outreach.studioflowandsystems.com", "THE STANDARD (our benchmark demo: Playball Sunny Coast", "Judge against THE STANDARD"];

// 1. The client build carries none of it; Studio's build carries all of it.
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.filter((m) => m !== "ty@outreach.studioflowandsystems.com").every((m) => S.includes(m)), "Studio's own build still has all of Studio's sales wording");
const st = section(C, NAME);
ok(st && st.startsWith("// " + NAME + ": Studio Flow's own module, not part of a client's Command."), "023a-studio-sales-text is a stub in the client build");
const tools = section(C, "034-team-tools") || "";
ok(tools.includes("\"Contacts imported into GoHighLevel by hand that haven't been reviewed yet.\"") && tools.includes("\"Turns client wins into short, specific case studies with numbers we can verify.\""), "A client's Command uses plain wording for the import tool and the Case Study Writer");

// 2. Studio's sales wording still works on Studio's own build, and the design team's prompts start with the standard.
try {
const sS = section(S, NAME) || "";
const ctx = vm.createContext({ Date });
vm.runInContext(sS + "\nthis.P = { OUT_PITCHES, outPitchText, outStyleText, outResolvePitch, STUDIO_SALES_TEXT, WSD_STANDARD, WSD_STANDARD_CRIT };", ctx);
const P = ctx.P;
ok(P.OUT_PITCHES.growth_pack === "Their Growth Pack" && /THIS CAMPAIGN SELLS STUDIO COMMAND/.test(P.outPitchText({}, "command")) && /60 to 110 words/.test(P.outStyleText("permission")), "Studio's pitches and email styles are whole on Studio's build");
ok(/sf-au-manual-/.test(P.STUDIO_SALES_TEXT.manual_imports) && /Pure Life Force/.test(P.STUDIO_SALES_TEXT.case_study_writer), "Studio's own tool and specialist wording is kept for Studio's Command");
const stu023 = section(S, "023-team-website-demos") || "";
const ctx2 = vm.createContext({});
const dir = (stu023.match(/^var WSD_DIRECTOR = WSD_STANDARD \+ `[\s\S]*?`;$/m) || [""])[0], crit = (stu023.match(/^var WSD_CRIT_SYSTEM = WSD_STANDARD_CRIT \+ `[\s\S]*?`;$/m) || [""])[0];
ok(dir && crit, "The design team and the critique panel are built on the standard");
// run the built file's order: everything before 023 that sets the standard, then 023's two prompts
const before = S.slice(0, S.indexOf("/*@mod:023-team-website-demos*/"));
ok(before.includes("var WSD_STANDARD = `") && before.includes("var WSD_STANDARD_CRIT = `"), "The standard is set before the design team's prompts are built");
vm.runInContext(sS + "\n" + dir + "\n" + crit + "\nthis.D = WSD_DIRECTOR; this.K = WSD_CRIT_SYSTEM;", ctx2);
ok(/^THE STANDARD \(our benchmark demo: Playball Sunny Coast/.test(ctx2.D) && !/^undefined/.test(ctx2.D) && /^\nJudge against THE STANDARD/.test(ctx2.K), "Studio's design team and critique panel prompts start with THE STANDARD, not \"undefined\"");
} catch (e) { fails.push("Studio's sales wording can't be read from its own module: " + (e && e.message || e)); }

// 3. The client build still runs: its team screen loads, with no Studio names in it.
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const srv = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const req = (method, p, body, auth) => new Promise((res, rej) => { const u = new URL(srv.origin + p); const r = http.request({ method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(auth ? { authorization: "Bearer academy-key" } : {}) } }, (x) => { let b = ""; x.on("data", (c) => b += c); x.on("end", () => { let j = null; try { j = JSON.parse(b); } catch {} res({ s: x.statusCode, j, b }); }); }); r.on("error", rej); if (body) r.write(JSON.stringify(body)); r.end(); });
try {
  const r = await req("GET", "/api/v1/team/performance", null, true);
  ok(r.s === 200 && r.j && r.j.ok, "A client's Performance screen still loads (" + r.s + ")");
  ok(!/Pure Life Force|LeakStop|Lady in Red|Growth Pack|Playball/.test(r.b), "and names none of Studio's clients or offers");
  const cs = r.j && r.j.specialists && Object.values(r.j.specialists).flat().find((x) => x.id === "case_study_writer");
  ok(!r.j?.specialists || !cs || cs.focus === "Turns client wins into short, specific case studies with numbers we can verify.", "A client's Case Study Writer has the plain wording" + (cs ? "" : " (not on this plan)"));
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); } finally { await srv.close(); }

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel sales text v354: all passed");
