// v334 (BLOCKER 58b5) Studio's website demo renderer (022-team-website-demo-render: the page builder for prospect demo
// homepages, Studio's booking link, Studio's showcase work and the page motion code) is not inside a client's build at
// all. Its motion code is a template whose own lines start with "var R=" or "function split(": the stub generator now
// reads names from code only (never from a string, template, comment or regex), so none of those become real names.
// A demo image asked of a client's Command answers "not found" (no crash); Studio's own build keeps the whole renderer.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const S = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const SRC = fs.readFileSync(path.join(ROOT, "src/022-team-website-demo-render.mjs"), "utf8");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const section = (code, name) => { const a = "/*@mod:" + name + "*/\n", i = code.indexOf(a), j = code.indexOf("\n/*@end:" + name + "*/", i); return i < 0 || j < 0 ? null : code.slice(i + a.length, j); };
const NAME = "022-team-website-demo-render";

// 1. The stub generator finds a module's own names and nothing hidden inside text.
const cb = await import(path.join(ROOT, "scripts/client-build.mjs"));
ok(typeof cb.stubModule === "function", "The client build exposes its stub generator to tests");
if (typeof cb.stubModule === "function") {
  const sample = [
    "var REAL_A = 1;",
    "var PAGE = `(function(){",
    "var R=matchMedia('x').matches;",
    "function split(el){return el}",
    "var inner = ${JSON.stringify({ a: `deep`, b: \"}\" })};",
    "function mix(a,b){return a}",
    "})();`;",
    "var esc = (s) => String(s).replace(/[&<>\"']/g, (c) => c);",
    "function realB(x) { return x / 2; }",
    "/* a note:",
    "function fromComment() {}",
    "*/",
    "var STR = \"function fromString() {}\";",
    "async function realC() { return `",
    "var notReal = 1;",
    "`; }",
    "const realD = new Map();",
  ].join("\n");
  const stub = cb.stubModule("999-sample", sample);
  const got = [...stub.matchAll(/^(?:async function|function|var|let|const|class) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]).sort().join(",");
  ok(got === "PAGE,REAL_A,STR,esc,realB,realC,realD", "Only real top-level names are stubbed (" + got + ")");
  ok(/^var PAGE = "";$/m.test(stub) && /^var REAL_A = 1;$/m.test(stub) && /^var esc = \(\) => "";$/m.test(stub) && /^const realD = new Map\(\);$/m.test(stub) && /^async function realC\(\)/m.test(stub), "Each stub keeps its kind (text, number, function, Map, async)");
}

// 2. The renderer is a stub in the client build, its words and motion code are gone, and none of the template's lines
// became a name of its own.
const st = section(C, NAME);
ok(st !== null, "The client build still has the renderer marked (so a stub can sit there)");
ok(st && st.startsWith("// " + NAME + ": Studio Flow's own module, not part of a client's Command."), "The website demo renderer (022) is left out of the client build");
for (const s of ["#1 in Google AI search for low-tox hair", "Every Studio Flow site", "gsap", "ScrollTrigger", "prefers-reduced-motion: reduce)').matches,M=matchMedia"])
  ok(!C.includes(s), "The client build no longer contains \"" + s + "\"");
for (const n of ["R", "hd", "cur", "g", "pr", "t0", "hk", "skies", "cr", "split", "mix"])
  ok(!new RegExp("^(?:async function|function|var|let|const) " + n.replace("$", "\\$") + "\\b", "m").test(st || ""), "The motion code's own \"" + n + "\" is not a name in the client build");
const real = new Set();
for (const m of SRC.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|^(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=/gm)) real.add(m[1] || m[2]);
for (const n of ["R", "hd", "cur", "g", "pr", "t0", "hk", "skies", "cr", "split", "mix"]) real.delete(n); // inside the motion template
for (const n of real) { const k = (C.match(new RegExp("^(?:async function|function|var|let|const) " + n.replace(/\$/g, "\\$") + "\\b", "gm")) || []).length; if (k !== 1) fails.push(n + " is defined " + k + " times in the client build (want 1)"); }
ok(real.size >= 30, "Every one of the renderer's " + real.size + " names is defined exactly once in the client build");
ok(/^var WSD_WORK = \[\];$/m.test(st || "") && /^var WSD_STYLES = \{\};$/m.test(st || "") && /^var WSD_BOOK = "";$/m.test(st || "") && /^function wsdRender\(\) \{ return ""; \}$/m.test(st || ""), "Showcase work, styles, booking link and the page builder are empty in the client build");

// 3. Studio's own build keeps the whole renderer.
const sS = section(S, NAME);
ok(sS && sS.includes("#1 in Google AI search for low-tox hair") && /^function wsdRender\(spec, opt\)/m.test(sS) && sS.includes("ScrollTrigger"), "Studio's own build keeps the website demo renderer");

// 4. Real calls into the built client worker: demo images are "not found", never a crash.
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const srv = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const get = (p) => new Promise((res, rej) => { const u = new URL(srv.origin + p); http.get({ hostname: u.hostname, port: u.port, path: u.pathname }, (x) => { let b = ""; x.on("data", (d) => (b += d)); x.on("end", () => res({ s: x.statusCode, b })); }).on("error", rej); });
try {
  // Even asking for outreach (which a client copy always keeps off) and the receptionist product, demo paths stay closed.
  const on = await srv.call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess", modules: { receptionist_product: true, outreach: true } });
  ok(on && on.ok !== false && on.profile?.modules?.outreach !== true, "Test Academy saves its modules and outreach stays off on a client copy (" + JSON.stringify(on?.profile?.modules || on).slice(0, 80) + ")");
  for (const p of ["/demo/img/work/katia.jpg", "/demo/img/work/moonmane.jpg", "/demo/img/p/abcdef0123456789/abcdef12", "/demo/abcdef0123456789/site"]) {
    const r = await get(p);
    ok(r.s === 404 && !/Studio|Ty Brazel|Moonmane|Katia/.test(r.b), "GET " + p + " is not found on a client's Command (" + r.s + " " + r.b.slice(0, 60) + ")");
  }
} finally { await srv.close(); }

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel demo renderer: all passed");
