// v364 (58b8b19) White-label: Studio's own import review (Ty's sf-au-manual CSV lists in GoHighLevel) never ships in a
// client's build.
// Before v364 every client's worker carried the head of sales' IMPORT REVIEW playbook ("Ty's own CSV lists in GHL, tagged
// sf-au-manual-*") in 005 and the "Review my imported lists (sf-au-manual)" shift in 008's default shift list. The shift was
// hidden on a client copy (v329), but a client could still read both in their own Cloudflare account, and the client's own
// sales head was taught to review Ty's import lists.
// - The client build holds none of that wording; 004a-studio-import-review is a stub there and the shift isn't listed.
// - The client's sales playbook goes straight from the prospect hunt to reply handling.
// - Studio's own build keeps every word, and Studio's shift list still has import_review on weekdays at 11.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("\u2713", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8"), S = fs.readFileSync(STUDIO, "utf8");
const MARKS = [
  "IMPORT REVIEW (Ty's own CSV lists in GHL",
  "prompt: \"Run IMPORT REVIEW (see your playbook)",
  "Review my imported lists (sf-au-manual)\",\n",
  "tagged sf-au-manual-*"
];

// 1. The client build carries none of it, Studio's build carries all of it
for (const m of MARKS) assert(!C.includes(m), "The client build doesn't contain " + JSON.stringify(m));
assert(MARKS.every((m) => S.includes(m)), "Studio's own build still has all of it (missing: " + MARKS.filter((m) => !S.includes(m)).join(" | ") + ")");
const MOD = "004a-studio-import-review";
assert(C.includes("// " + MOD + ": Studio Flow's own module, not part of a client's Command."), MOD + " is a stub in the client build");
assert(!S.includes("// " + MOD + ": Studio Flow's own module"), MOD + " is real in Studio's own build");
assert(C.includes("score, patterns seen.") && C.includes("REPLY HANDLING (prospects"), "The client's sales playbook still has the hunt and reply handling around where the import review was");
const left = C.split("sf-au-manual").length - 1;
assert(left <= 1, "The client build mentions sf-au-manual at most once, in the Harbour Physio demo fixture (" + left + ")");

// 2. Both builds running, everything mocked: the client's shift list has no import review, Studio's still does
globalThis.fetch = async (u) => { u = String(u?.url || u); if (u.includes("/rest/v1/")) return Response.json([]); return Response.json({}); };
globalThis.caches = undefined;
const W = { syd: (await import(CLIENT + "?importrev-syd")).default, studio: (await import(STUDIO + "?importrev-studio")).default };
const ENV = {};
for (const h of ["syd", "studio"]) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const shifts = async (h) => {
  const r = await W[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + "/api/v1/team/settings", { headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY } }), ENV[h], { waitUntil() {} });
  const j = await r.json().catch(() => ({}));
  return { s: r.status, list: (j.settings || j).shifts || [] };
};
const cs = await shifts("syd"), ss = await shifts("studio");
assert(cs.s === 200 && cs.list.length > 0, "Test Academy (client build) answers its settings with a shift list (" + cs.s + ", " + cs.list.length + ")");
assert(!cs.list.some((x) => x.id === "import_review"), "...and the import review shift isn't in it (" + cs.list.map((x) => x.id).join(",") + ")");
assert(!JSON.stringify(cs.list).includes("sf-au-manual"), "...and nothing in it names Ty's sf-au-manual lists");
const ir = ss.list.find((x) => x.id === "import_review");
assert(ss.s === 200 && ir && ir.enabled === true && ir.hour === 11 && JSON.stringify(ir.days) === "[1,2,3,4,5]" && ir.department === "head_of_sales", "Studio's own Command still has the import review shift on weekdays at 11 (" + JSON.stringify(ir || null).slice(0, 160) + ")");
const ids = ss.list.map((x) => x.id);
assert(ids.indexOf("import_review") === ids.indexOf("prospect_hunt_eve") + 1 && ids.indexOf("brand_radar") === ids.indexOf("import_review") + 1, "...in the same place in Studio's shift list as before");
console.log("whitelabel-import-review-v364: all passed");
