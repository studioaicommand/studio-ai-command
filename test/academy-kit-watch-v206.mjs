// v206 (SHOULD 2f) Test Academy: the kit adds the new client's web address to the CLIENT_ORIGINS repository variable
// that the hourly GitHub "Health watch" (v205) reads, so Ty hears if a new client is down from day one.
// Runs the real kit against fake Supabase/Cloudflare servers and a fake GitHub CLI ("gh") that keeps the variable in a
// file. Nothing touches real GitHub.
// 1. An existing list keeps every address and gets the new client added once (the watch script reads it back).
// 2. No CLIENT_ORIGINS yet: it's created with just the new client.
// 3. Already listed (with a trailing slash, different case): nothing is changed.
// 4. gh not signed in, or the list can't be read: the variable is never touched (no wiping the list), the kit still
//    finishes, and it prints and saves the exact manual step.
// 5. gh not installed: same manual step, kit still finishes.
// 6. A test run (Cloudflare address changed) never calls the real "gh" on this machine unless GH_BIN is given.
// 7. Nothing secret goes to gh: only the web address.
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
import { parseOrigins } from "../scripts/watch-health.mjs";
let pass = 0, fail = 0; const assert = (c, m) => { if (c) { pass++; console.log("✓ " + m); } else { fail++; console.log("FAIL: " + m); } };
const LIVE = 'var APP = { "v": "abcdef1234" };\n' + "x".repeat(600000) + "\nexport default {};";
const srv = http.createServer(async (q, r) => {
  let b = ""; for await (const c of q) b += c;
  const p = new URL(q.url, "http://x").pathname, J = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (p === "/sb/v1/organizations") return J([{ slug: "org" }]);
  if (p === "/sb/v1/projects" && q.method === "POST") return J({ id: "ref1" });
  if (p === "/sb/v1/projects") return J([]);
  if (p === "/sb/v1/projects/ref1") return J({ status: "ACTIVE_HEALTHY" });
  if (p === "/sb/v1/projects/ref1/database/query") return J([]);
  if (p === "/sb/v1/projects/ref1/api-keys") return J([{ name: "service_role", api_key: "fake-svc" }]);
  if (p === "/cf/accounts") return J({ success: true, result: [{ id: "acc" }] });
  if (p === "/cf/accounts/acc/workers/scripts/studio-intelligence-core-cb9c/content/v2") { r.writeHead(200); return r.end(LIVE); }
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+(\/schedules)?$/.test(p)) return J({ success: true });
  if (p === "/cf/zones") return J({ success: true, result: [{ id: "z" }] });
  if (p === "/cf/accounts/acc/workers/domains") return J({ success: true, result: {} });
  if (p === "/client/health") return J({ ok: true });
  if (p === "/client/api/v1/setup") return J({ ok: true, invites: [{ name: "Owner", role: "owner", link: "https://example.test/command-next#invite=t" }] });
  J({ error: "unknown " + p }, 404);
});
await new Promise((ok) => srv.listen(0, ok));
const base = "http://127.0.0.1:" + srv.address().port;

// Fake GitHub CLI: state in $GHS/value (absent = no variable), every call logged to $GHS/log.
const work = fs.mkdtempSync(path.join(os.tmpdir(), "ghfake-"));
const FAKE = path.join(work, "gh");
fs.writeFileSync(FAKE, `#!/bin/bash
printf '%s\\n' "$*" >> "$GHS/log"
case "$1 $2" in
  "auth status") [ -f "$GHS/noauth" ] && { echo "not logged in" >&2; exit 1; }; exit 0 ;;
  "variable list") [ -f "$GHS/nolist" ] && { echo "HTTP 403" >&2; exit 1; }; [ -f "$GHS/value" ] && echo CLIENT_ORIGINS; echo OTHER_VAR; exit 0 ;;
  "variable get") [ -f "$GHS/value" ] || { echo "not found" >&2; exit 1; }; cat "$GHS/value"; echo; exit 0 ;;
  "variable set") shift 2; while [ $# -gt 0 ]; do [ "$1" = "--body" ] && { printf '%s' "$2" > "$GHS/value"; exit 0; }; shift; done; exit 1 ;;
esac
exit 2
`); fs.chmodSync(FAKE, 0o755);
// A "real" gh earlier on PATH that must never be called by a test run without GH_BIN.
const trapDir = path.join(work, "trap"); fs.mkdirSync(trapDir);
fs.writeFileSync(path.join(trapDir, "gh"), `#!/bin/bash\necho "$*" >> "$GHS/real-gh-called"\nexit 0\n`); fs.chmodSync(path.join(trapDir, "gh"), 0o755);

const runKit = async (answers, { state = {}, env = {} } = {}) => {
  const ghs = fs.mkdtempSync(path.join(work, "s-"));
  if (state.value !== undefined) fs.writeFileSync(path.join(ghs, "value"), state.value);
  if (state.noauth) fs.writeFileSync(path.join(ghs, "noauth"), "");
  if (state.nolist) fs.writeFileSync(path.join(ghs, "nolist"), "");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-")), kit = path.join(root, "Client setup kit");
  fs.mkdirSync(kit); for (const f of ["New client Command.command", "install.sql"]) fs.copyFileSync(path.join("kit", f), path.join(kit, f));
  const run = await new Promise((ok) => { const c = spawn("bash", [path.join(kit, "New client Command.command")], { env: { ...process.env, PATH: trapDir + ":" + process.env.PATH, GHS: ghs, SB_API: base + "/sb", CF_API: base + "/cf", CLIENT_URL_BASE: base + "/client", POLL_SECONDS: "0", NO_OPEN: "1", ...env } }); let so = "", se = ""; c.stdout.on("data", (d) => so += d); c.stderr.on("data", (d) => se += d); const t = setTimeout(() => c.kill(), 60000); c.on("close", (code) => { clearTimeout(t); ok({ status: code, out: so + se }); }); c.stdin.end(answers.join("\n") + "\n"); });
  const dir = path.join(root, "Client setups"); const saved = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n") : "";
  fs.rmSync(root, { recursive: true, force: true });
  const rd = (f) => { try { return fs.readFileSync(path.join(ghs, f), "utf8"); } catch { return null; } };
  return { ...run, saved, value: rd("value"), log: rd("log") || "", realGh: rd("real-gh-called") };
};
const academy = ["", "fake-sbtok-777", "fake-cftok-888", "fake-anth-999", "", "", "", ""];
const harbour = ["Harbour Physio", "", "Sam Lee", "", "allied_health", "physiotherapy clinic", "", "", "Noosa QLD", "", "", "", "", "", "core", "Physio clinic.", "",
  "fake-sbtok-777", "fake-cftok-888", "fake-anth-999", "", "", "", ""];
const TA = "https://test-academy.studioflowandsystems.app", HP = "https://harbour-physio.studioflowandsystems.app";

// 1. Existing list: kept, new client added once, and the watch script reads every address.
const r1 = await runKit(academy, { state: { value: "https://zen.studioflowandsystems.app, https://other.example.com" }, env: { TEST_ACADEMY: "1", GH_BIN: FAKE } });
assert(r1.status === 0, "Test Academy kit finishes (exit " + r1.status + ")" + (r1.status ? "\n" + r1.out.slice(-600) : ""));
assert(r1.value === "https://zen.studioflowandsystems.app, https://other.example.com," + TA, "CLIENT_ORIGINS keeps the existing clients and adds Test Academy (now: " + r1.value + ")");
const parsed = parseOrigins(r1.value).origins;
assert(parsed.length === 3 && parsed.includes(TA) && parsed.includes("https://zen.studioflowandsystems.app"), "The hourly Health watch reads all three addresses from the new list");
assert(/-R studioaicommand\/studio-ai-command/.test(r1.log) && (r1.log.match(/^variable set/gm) || []).length === 1, "One change, to Studio's repo only");
assert(new RegExp("added to the hourly outside watch").test(r1.out) && /Outside watch:\s+added/.test(r1.saved), "The kit says it's watched and the private details record it");
assert(!/One more step so you hear/.test(r1.out), "No manual step is printed when it worked");

// 2. No variable yet: created with just this client.
const r2 = await runKit(harbour, { env: { GH_BIN: FAKE } });
assert(r2.status === 0 && r2.value === HP, "No CLIENT_ORIGINS yet: it's created with just the new client (" + r2.value + ")");

// 3. Already listed (trailing slash, other case): unchanged.
const before3 = "https://Test-Academy.studioflowandsystems.app/\nhttps://zen.studioflowandsystems.app";
const r3 = await runKit(academy, { state: { value: before3 }, env: { TEST_ACADEMY: "1", GH_BIN: FAKE } });
assert(r3.status === 0 && r3.value === before3 && !/^variable set/m.test(r3.log), "Already on the list: nothing is changed");
assert(/already on the hourly outside watch/.test(r3.out), "The kit says it's already watched");

// 4. Not signed in / list unreadable: never touched, kit finishes, exact step printed and saved.
for (const [label, st] of [["gh not signed in", { noauth: true }], ["the list can't be read", { nolist: true }]]) {
  const r = await runKit(academy, { state: { value: "https://zen.studioflowandsystems.app", ...st }, env: { TEST_ACADEMY: "1", GH_BIN: FAKE } });
  assert(r.status === 0, label + ": the kit still finishes (exit " + r.status + ")");
  assert(r.value === "https://zen.studioflowandsystems.app" && !/^variable set/m.test(r.log), label + ": the existing list is never touched");
  assert(/One more step so you hear if Test Academy's Command goes down/.test(r.out) && r.out.includes("add a comma and then:  " + TA), label + ": the exact manual step is printed with the address");
  assert(/Outside watch:\s+NOT YET: add https:\/\/test-academy\.studioflowandsystems\.app to CLIENT_ORIGINS/.test(r.saved), label + ": the private details say it still needs adding");
}

// 5. gh not installed.
const r5 = await runKit(harbour, { env: { GH_BIN: path.join(work, "no-such-gh") } });
assert(r5.status === 0 && r5.out.includes("add a comma and then:  " + HP) && r5.value === null, "gh not installed: kit finishes and prints the manual step");

// 6. A test run without GH_BIN never calls the gh on this machine.
const r6 = await runKit(academy, { state: { value: "https://zen.studioflowandsystems.app" }, env: { TEST_ACADEMY: "1" } });
assert(r6.status === 0 && r6.realGh === null && r6.log === "" && r6.value === "https://zen.studioflowandsystems.app", "A test run (Cloudflare address changed) never calls the real gh");

// 7. No secret reaches gh.
const allLogs = [r1, r2, r3, r5].map((r) => r.log).join("\n");
assert(allLogs && !/fake-(sbtok|cftok|anth)|fake-svc|SEAL|SFC1\./.test(allLogs), "Only the web address goes to GitHub, never a key or the connect code");

srv.close(); fs.rmSync(work, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);
