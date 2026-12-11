// v241 (NICE 3) Client build: the same Command, without Studio's own data inside it.
// Studio's worker carries data that only Studio's Command uses: prospect showcases (Command demos made for named
// prospects), other clients' website demos, Studio's booking calendars and Studio's ideal-client description. On a
// client's copy those routes already answer "not found", but the data still sat inside the code a client could
// download from their own Cloudflare account. clientStrip() empties exactly those values and nothing else, keeps the
// version stamp (so Client Commands still shows "Up to date"), and is safe to run twice.
// Used by build.py (writes worker-client.mjs), scripts/update-clients.mjs (every client update) and the setup kit.
import fs from "node:fs";

const RULES = [
  { name: "prospect showcases", re: /^var COMMAND_SHOWCASES = \{.*\};$/m, to: "var COMMAND_SHOWCASES = {};" },
  { name: "website demos", re: /^var SITE_DEMOS = \{.*\};$/m, to: "var SITE_DEMOS = {};" },
  { name: "salon call list", re: /^var SALON_CALLS = \[.*\];$/m, to: "var SALON_CALLS = [];" },
  { name: "Studio calendars", re: /^var CALENDARS = \[\n[\s\S]*?\n\];$/m, to: "var CALENDARS = [];" },
  { name: "Studio ideal client", re: /^var IDEAL_CLIENT = `[\s\S]*?`\.trim\(\);$/m, to: "var IDEAL_CLIENT = \"\";" },
];
// What must never be left in a client build (checked after stripping).
// (Studio's public booking links still appear inside Studio-only features such as outreach; they are public pages,
// those routes answer "not found" on a client copy, and inbox replies on a client use the client's own booking link.)
export const CLIENT_FORBIDDEN = ["zen-academy-command", "\"karinya\": {\"name\"", "{ id: \"HIEyBHL0FJ5rzvGOpLA5\""];

export function clientStrip(code) {
  let out = String(code), stripped = [];
  for (const r of RULES) {
    const m = out.match(r.re);
    if (!m) continue; // not in this build at all (the forbidden check below still guards what matters)
    if (m[0] !== r.to) { out = out.replace(r.re, () => r.to); stripped.push(r.name); }
  }
  const left = CLIENT_FORBIDDEN.filter((s) => out.includes(s));
  if (left.length) throw new Error("Client build: Studio data is still inside (" + left.join(", ") + ").");
  if (!out.trimEnd().endsWith("};")) throw new Error("Client build: the result looks incomplete.");
  return { code: out, stripped };
}

export function isClientBuild(code) { try { return clientStrip(code).stripped.length === 0; } catch { return false; } }

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) {
  const [inp, outp] = process.argv.slice(2);
  if (!inp || !outp) { console.error("Usage: node client-build.mjs <studio worker> <client worker>"); process.exit(2); }
  const { code, stripped } = clientStrip(fs.readFileSync(inp, "utf8"));
  fs.writeFileSync(outp, code);
  console.log("Client build written (" + (stripped.length ? "removed " + stripped.join(", ") : "already a client build") + ").");
}
