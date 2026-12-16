// v278 White-label boundary (the GoHighLevel agency / sub-account split): every team route in src/ must be classified
// as a client route or a Studio route, so a new route can never reach a client's Command by default; and the built
// client worker refuses every Studio route while still answering client ones.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const segs = new Set();
for (const f of fs.readdirSync(path.join(ROOT, "src")).filter((x) => x.endsWith(".mjs"))) {
  if (/^0(38|47|65)-/.test(f)) continue; // the app and demo data, not route handlers
  const s = fs.readFileSync(path.join(ROOT, "src", f), "utf8");
  for (const m of s.matchAll(/\bp\s*===?\s*['"]\/([a-z0-9-]+)/g)) segs.add(m[1]);
  for (const m of s.matchAll(/p\.startsWith\(['"]\/([a-z0-9-]+)/g)) segs.add(m[1]);
  for (const m of s.matchAll(/seg\[0\]\s*===?\s*['"]([a-z0-9-]+)['"]/g)) segs.add(m[1]);
}
const src = fs.readFileSync(path.join(ROOT, "src/045-team-members.mjs"), "utf8");
const list = (n) => new Set(JSON.parse(src.match(new RegExp("var " + n + " = new Set\\((\\[[^\\]]*\\])\\)"))[1]));
const C = list("CLIENT_TEAM_ROUTES"), S = list("STUDIO_TEAM_ROUTES");
const NOT_TEAM = new Set(["api", "admin", "deliver", "queue", "leads" /* v298 bridge door, Studio-only like deliver/queue */, "run", "link", "w", "demo", "leak", "leak-report", "demo-assets", "app", "command", "command-next", "command-classic", "experience-next"]);
const unknown = [...segs].filter((r) => !C.has(r) && !S.has(r) && !NOT_TEAM.has(r));
ok(!unknown.length, "Every team route is classified as client or Studio" + (unknown.length ? " (unclassified: " + unknown.join(", ") + ")" : ""));
ok(![...C].some((r) => S.has(r)), "No route is on both lists");
const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const Sv = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
try {
  for (const r of ["snapshot", "money", "arena", "rankings", "outreach", "fleet", "release-announce", "analyse", "scan", "topup-config", "hunt", "a-route-nobody-classified"]) {
    const j = await Sv.call("/api/v1/team/" + r); ok(j && j.ok === false && /isn.t part of this Command/i.test(j.error || ""), "Client copy refuses /" + r);
  }
  for (const r of ["settings", "instance", "value", "summary"]) { const j = await Sv.call("/api/v1/team/" + r); ok(j && j.ok !== false, "Client copy still answers /" + r); }
} finally { await Sv.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel routes: all passed");
