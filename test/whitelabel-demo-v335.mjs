// v335 (BLOCKER 58b6) Studio's prospect demo module (026-team-demo: demo pages, demo chat and voice, Growth Pack pages,
// demo payments and the words "Studio Flow & Systems built it... book a call with Ty") is not inside a client's build at
// all. What a client's Command shares with it (reading a website into receptionist knowledge for Get set up > Website,
// the receptionist prompt and its industry playbooks, brand colours, screenshots, the offer, small helpers) lives in
// src/025b-receptionist-shared.mjs and stays real. On a client the receptionist prompt is always the live one.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };
const NAME = "026-team-demo", SHARED = "025b-receptionist-shared";

// 1. The demo module is a stub in the client build and its Studio words are gone; Studio keeps it whole.
const st = section(C, NAME);
ok(st && st.startsWith("// " + NAME + ": Studio Flow's own module, not part of a client's Command."), "The prospect demo module (026) is left out of the client build");
for (const s of ["this is a private demo the owner is trying out", "the AI Front Desk details and price are on this page", "Ty Brazel · Studio Flow &amp; Systems · Brisbane", "This demo has had a big day", "opened their Growth Pack, so I built their homepage concept", "Payment received: $"])
  ok(!C.includes(s), "The client build no longer contains \"" + s.slice(0, 50) + "\"");
const sS = section(S, NAME);
ok(sS && sS.includes("this is a private demo the owner is trying out") && /^async function buildDemo\(env, prospect/m.test(sS) && /^async function demoPublic\(request, env, url, ctx\)/m.test(sS), "Studio's own build keeps the whole demo module");

// 2. The shared module is real in both builds, and each of its names is defined exactly once in the client build.
const sh = section(C, SHARED), shS = section(S, SHARED);
ok(sh && shS && sh === shS, "The shared receptionist module ships whole in both builds");
const SRC = fs.readFileSync(path.join(ROOT, "src", SHARED + ".mjs"), "utf8"), names = new Set();
for (const m of SRC.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|^(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=/gm)) names.add(m[1] || m[2]);
for (const n of ["receptionistPrompt", "industryOf", "modeOf", "knowledgeText", "KNOWLEDGE_FIELDS", "offerOf", "usableColour", "screenshot", "looksBlocked", "esc6", "tokenOk", "learnSite", "learnOwnSite", "readSite"]) ok(names.has(n), n + " lives in the shared module");
let twice = 0; for (const n of names) { const k = (C.match(new RegExp("^(?:async function|function|var|let|const) " + n.replace(/\$/g, "\\$") + "\\b", "gm")) || []).length; if (k !== 1) { twice++; fails.push(n + " is defined " + k + " times in the client build (want 1)"); } }
ok(!twice && names.size >= 40, "Every one of the shared module's " + names.size + " names is defined exactly once in the client build");
const inst = section(C, "024-team-instance") || "";
ok(/learnOwnSite\(env, \{ website: next\.website/.test(inst) && !/buildDemo\(/.test(inst), "Get set up > Website learns the client's own site through the shared code, never the demo builder");

// 3. The receptionist prompt: live on a client (no demo words, whatever is asked); Studio's demo prompt keeps its words.
const run = (code, extra = "") => { const ctx = vm.createContext({ CALENDARS: [], console }); vm.runInContext(code + "\n" + extra + "\nthis.RP = receptionistPrompt; this.LOS = learnOwnSite;", ctx); return ctx; };
const kb = { clinic_name: "Test Academy", clinic_type: "dance school", services: [{ name: "Ballet" }], built: "1 Dec 2026" };
const cl = run(sh || "");
for (const ch of ["chat", "voice"]) {
  const p = cl.RP(kb, ch, { vertical: "other" });
  ok(!/Studio Flow|Ty\b|private demo|demo the owner/.test(p) && /You ARE the receptionist at Test Academy/.test(p) && /pass_to_team/.test(p), "On a client the " + ch + " prompt is the live receptionist's, even when not asked for live (" + p.slice(0, 70) + ")");
}
const dp = (sS || "").match(/^var DEMO_PROMPT = \{[\s\S]*?\n\};$/m);
ok(!!dp, "Studio's build has the demo prompt words");
const stc = run((shS || "") + "\n" + (dp ? dp[0] : ""));
const demoP = stc.RP(kb, "chat", { vertical: "other" }), demoV = stc.RP(kb, "voice", { vertical: "other" }), liveP = stc.RP(kb, "chat", { live: true });
ok(/this is a private demo the owner is trying out \(Studio Flow & Systems built it from the public website on 1 Dec 2026\)/.test(demoP) && /book a free 30-minute call with Ty/.test(demoP) && /thank them by name and confirm the team/.test(demoP), "Studio's demo chat prompt keeps its demo words");
ok(/Hi, thanks for calling Test Academy, this is the AI receptionist\. How can I help\?/.test(demoV), "Studio's demo voice prompt keeps its greeting");
ok(!/Studio Flow|private demo/.test(liveP) && liveP === cl.RP(kb, "chat", { live: true }), "A live prompt is the same on Studio's Command and a client's");

// 4. Real calls into the built client worker: demo pages, pack pages and demo chat are "not found", never a crash.
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const srv = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const req = (method, p, body) => new Promise((res, rej) => { const u = new URL(srv.origin + p); const r = http.request({ method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: body ? { "content-type": "application/json" } : {} }, (x) => { let b = ""; x.on("data", (d) => (b += d)); x.on("end", () => res({ s: x.statusCode, b })); }); r.on("error", rej); if (body) r.write(JSON.stringify(body)); r.end(); });
try {
  const T = "ab".repeat(20);
  for (const [m, p, body] of [["GET", "/demo/" + T], ["GET", "/demo/" + T + "/pack"], ["POST", "/demo/" + T + "/pack/build", {}], ["POST", "/api/v1/demo/" + T + "/chat", { messages: [{ role: "user", content: "hi" }] }], ["POST", "/api/v1/demo/" + T + "/voice", {}], ["GET", "/demo-assets/logo.png"]]) {
    const r = await req(m, p, body);
    ok(r.s === 404 && !/Studio|Ty Brazel|Growth Pack/.test(r.b), m + " " + p.replace(T, "<token>") + " is not found on a client's Command (" + r.s + " " + r.b.slice(0, 50) + ")");
  }
} finally { await srv.close(); }

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel demo module: all passed");
