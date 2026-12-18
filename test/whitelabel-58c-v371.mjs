// v371 (BLOCKER 58c) White-label finish line: a client's build (worker-client.mjs) names none of Studio Flow's own people,
// clients, offers or lists. The last two were the surname in 044's release-note filter (studioish287) and Studio's
// "sf-au-manual" import list in the Harbour Physio demo's sample shift list (047). The release-note filter must still
// keep a note naming Studio's owner (even by surname alone) away from a client copy running the full build.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const W = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
const fails = []; const assert = (ok, msg) => { if (!ok) fails.push(msg); };
const NONE = ["Ty Brazel", "Brazel", "ty@", "Growth Pack", "Leak Report", "Lost Revenue Report", "Moonmane", "Karinya", "Playball",
  "LeakStop", "Pure Life Force", "sf-au-manual", "studioflowandsystems.com.au"];
for (const s of NONE) { const n = C.split(s).length - 1; assert(n === 0, "client build still contains \"" + s + "\" (" + n + ")"); }
// The demo's sample shift is still there, just without Studio's list name.
assert(C.includes("Review my imported lists"), "the Harbour Physio demo still shows its sample import shift");
// The release-note filter, taken from the full build, run as Studio's own build and as a client build.
const line = W.split("\n").find((l) => l.includes("const studioish287 = "));
assert(!!line, "044's release-note filter (studioish287) is still in the full build");
if (line) {
  const make = (owner) => new Function("STUDIO_OWNER_NAME", line.trim() + "\nreturn studioish287;")(owner);
  const studio = make("Ty Brazel"), client = make("");
  const surname = { v: 999, title: "Notes", rules: [{ rule: "Ask Brazel before changing prices." }] };
  const shared = { v: 998, title: "Bookings", rules: [{ rule: "Offer the next free time from the owner's calendar." }] };
  const named = { v: 997, title: "Ask Ty first", rules: [{ rule: "x" }] };
  assert(studio(surname) === true, "a note naming Studio's owner by surname alone is still kept from a client copy");
  assert(studio(named) === true && client(named) === true, "a note naming Ty is still kept from a client copy");
  assert(studio(shared) === false && client(shared) === false, "a shared note still reaches a client copy");
  assert(client(surname) === false, "on a client build (no owner name) the filter only uses its fixed words");
}
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("whitelabel 58c: all passed (client build names none of Studio's people, clients, offers or lists)");
