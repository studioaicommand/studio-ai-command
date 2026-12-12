// v262 Names the outer worker code uses (after the team block closes in src/044, and src/045) must be in the team
// block's export list. A `typeof x === "function"` guard around a hidden name makes a feature quietly do nothing
// (that is how business updates once never reached the brief), and a plain call to one crashes. This test reads
// the built worker and the client build, lists every such name, and fails on any. It also proves it would catch
// the v256 mistake by hiding bizBriefBlock in a copy.
import fs from "node:fs";
function hiddenNames(text) {
  const L = text.split("\n");
  const exp = L.findIndex((l) => l.startsWith("return { meterInstall, meterSettle, TEAM_CRON"));
  const hi = L.findIndex((l) => l.includes("} = (() => {")); const head = L[hi]; const inner = head.slice(head.indexOf("{") + 1, head.lastIndexOf("} = (() => {"));
  const visible = new Set(inner.split(",").map((x) => x.trim().split(":").pop().trim()).filter(Boolean));
  const team = new Set();
  for (const l of L.slice(hi + 1, exp)) { const m = l.match(/^(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)|^(?:var|const|let)\s+([A-Za-z_$][\w$]*)/); if (m) team.add(m[1] || m[2]); }
  // JS lines of the outer code (multi-line template literals such as CSS, HTML and shader text are skipped)
  const js = []; let tpl = false;
  L.slice(exp + 2).forEach((l, i) => { const ticks = (l.replace(/\\`/g, "").match(/`/g) || []).length; if (!tpl) js.push([exp + 3 + i, l]); if (ticks % 2) tpl = !tpl; });
  const ID = "[A-Za-z_$][\\w$]*", local = new Set();
  for (const [, l] of js) {
    for (const m of l.matchAll(new RegExp("(?:const|let|var|function\\*?|class)\\s+(" + ID + ")", "g"))) local.add(m[1]);
    for (const m of l.matchAll(/(?:const|let|var)\s*[{[]([^}\]=]*)[}\]]\s*=/g)) m[1].split(",").forEach((x) => local.add(x.trim().split(":").pop().replace(/=.*/, "").replace("...", "").trim()));
    for (const m of l.matchAll(/\(([^()]*)\)\s*(?:=>|\{)/g)) m[1].split(",").forEach((x) => local.add(x.trim().replace(/=.*/, "").replace("...", "").replace(/[{}[\]]/g, "").trim()));
    for (const m of l.matchAll(new RegExp("(" + ID + ")\\s*=>", "g"))) local.add(m[1]);
  }
  const bad = new Map();
  const chk = (n, line, how) => { if (team.has(n) && !visible.has(n) && !local.has(n)) { if (!bad.has(n)) bad.set(n, []); bad.get(n).push(how + " line " + line); } };
  for (const [line, l] of js) {
    const code = l.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/, "");
    for (const m of code.matchAll(new RegExp("typeof\\s+(" + ID + ")\\s*[!=]==?\\s*\"\"", "g"))) chk(m[1], line, "typeof");
    for (const m of code.matchAll(new RegExp("(?<![\\w$.])(" + ID + ")\\s*\\(", "g"))) chk(m[1], line, "call");
  }
  return [...bad].map(([n, w]) => n + " (" + w.slice(0, 3).join(", ") + ")");
}
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const C = new URL("../worker-client.mjs", import.meta.url).pathname;
const w = fs.readFileSync(W, "utf8");
let h = hiddenNames(w);
assert(h.length === 0, "Studio's worker: every team-block name the outer code uses is exported" + (h.length ? ": " + h.join("; ") : ""));
if (fs.existsSync(C)) { h = hiddenNames(fs.readFileSync(C, "utf8")); assert(h.length === 0, "Client build: same check" + (h.length ? ": " + h.join("; ") : "")); }
const broken = w.split("\n").map((l, i) => (l.includes("} = (() => {") || l.startsWith("return { meterInstall")) ? l.replace("bizBriefBlock, ", "") : l).join("\n");
h = hiddenNames(broken);
assert(h.length === 1 && /^bizBriefBlock .*typeof/.test(h[0]), "The check catches the v256 mistake (bizBriefBlock used by the outer code but not exported)");
console.log("team-exports-v262 OK");
