// v497 (SHOULD 122) GitHub's test run, and so a deploy, could stop on test/autopilot-v92.mjs "Ty gets a summary on Telegram"
// with nothing wrong in Command: the batch is saved as done a moment before its summary goes to Telegram, and the test looked
// for the summary the moment the batch was done. This runs that test here, with every Telegram call taking 400 ms and a
// stand-in for the Mac helper (no Chromium needed), and checks it passes, and that it still fails when no summary is sent.
import { spawnSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import { fileURLToPath } from "node:url";
let bad = 0; const ok = (c, m) => { console.log((c ? "✓ " : "FAIL: ") + m); if (!c) bad = 1; };
const root = fileURLToPath(new URL("..", import.meta.url));
const run = (file, worker = root + "worker.mjs") => { const r = spawnSync(process.execPath, ["--import", "./schema/strict.mjs", "--import", "./test/noon.mjs", "--import", "./test/lib/slow-telegram.mjs", "--import", "./test/lib/no-chromium-autopilot.mjs", file, worker], { cwd: root, encoding: "utf8", timeout: 120000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
const tell = (r) => (r.out.match(/^(FAIL|\w*Error).*$/m) || ["exit " + r.rc])[0];

let r = run("test/autopilot-v92.mjs");
ok(r.rc === 0 && !/^FAIL/m.test(r.out), "With Telegram slow, the Autopilot test passes from start to finish (" + tell(r) + ")");
ok(/✓ Ty gets a summary on Telegram/.test(r.out) && /✓ Someone Ty has chatted with is held/.test(r.out) && /✓ The approved reply is sent in the right thread/.test(r.out), "...the summary, the held reply and Check replies included");

// the wait hides nothing: a Command that never sends the summary is still caught, by the same check
const w = fs.readFileSync(root + "worker.mjs", "utf8"), line = /  if \(tell\) await notify\(env, \(status === "done" \? "[^"]*Browser task done/g;
ok((w.match(line) || []).length === 1, "The line that sends the summary is found in Command");
const dir = fs.mkdtempSync(os.tmpdir() + "/no-summary-"), copy = dir + "/worker.mjs";
try {
  fs.writeFileSync(copy, w.replace(line, (x) => x.replace("if (tell)", "if (false)")));
  r = run("test/autopilot-v92.mjs", copy);
  ok(r.rc === 1 && /^FAIL: Ty gets a summary on Telegram$/m.test(r.out), "When the summary is never sent, the test still fails on it (" + tell(r) + ")");
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
if (!bad) console.log("v497 autopilot summary OK"); process.exit(bad);
