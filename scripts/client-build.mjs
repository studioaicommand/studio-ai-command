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

// v279 (58a) The agency / sub-account split, like GoHighLevel: Studio's own sales machine (outreach, prospect hunts, demos,
// leak reports, rankings, the website builder, Studio's call lists) never ships to a client at all. build.py marks every
// module; each module named here is replaced by stubs that keep its top-level names (so shared code still links) but hold
// none of its code or text. Those routes already answer "not part of this Command" on a client copy (v278).
export const STUDIO_MODULES = ["021-team-site-demos", "074-salon-calls", "048-team-rankings", "049-outreach-chat", "052-nosite", "056-afterhours", "057-subcare", "060-studio-build", "064-outreach-fix", "070-stream2", "071-lost-revenue", "065-command-showcases", "077-cloud-browser", "010-team-leak", "032-team-acquisition", "029-team-hunt", "023-team-website-demos", "022-team-website-demo-render", "026-team-demo", "030-team-campaign", "006b-studio-business", "043d-studio-release-notes", "044b-studio-site-assistant", "044c-studio-sales-test", "044a-studio-demo-desks", "043e-studio-hub-text", "015b-studio-email-brand", "037a-studio-site-public", "031a-studio-dm-text", "035a-studio-charter", "034a-studio-site-forms", "023a-studio-sales-text", "043f-studio-command-text", "034b-studio-mac-link", "038a-studio-app-screens", "059-mac", "014a-studio-telegram-packs", "061-bridge", "004a-studio-import-review", "045a-studio-identity"];
// v366 (58b8b21) 045a Studio's own identity (the owner name of Studio's own Command, the pattern a custom copy swaps for
// its own owner and the pattern for a line pricing Studio's audit offer) left: on a client the name is "" and both
// patterns match nothing; instRewrite still swaps a lone "Ty" for the owner, and INST_STUDIO_OFFER keeps the generic offers.
// v364 (58b8b19) 004a Studio's own import review (the head of sales' IMPORT REVIEW playbook for Ty's sf-au-manual CSV lists
// and the "Review my imported lists" shift) left: 005 reads the playbook and 008 the shift only when the module holds them,
// so a client's sales playbook goes from the hunt straight to reply handling and the shift isn't in its list (hidden since v329).
// v363 (58b8b18) 014a Studio's one-tap Telegram "approve every pack email" button and 061 the Claude bridge for Studio builds
// (the build queue, delivery, the API backup, the lead import door and the "opened their pack" note) left: only Studio's
// campaign (030) and demo (026) feed them, /api/v1/bridge/ is on STUDIO_ONLY_RE and 044 answers 404 if the stub is reached,
// and 014's pa button answers "Not part of this Command." with nothing approved.
// v362 (58b8b17) 059 Studio's own desktop control of Ty's Mac ("use my Mac" jobs through Command Link, the computer-use
// loop and its rules, the blocked apps) left: Command Link is Studio-only (034b, v360), the Mac tools are never offered to
// a client (v359), /stopmac finds nothing running, and 031 fails a "Use your Mac" card with "Not part of this Command.".
// v361 (58b8b16) 038a Studio's own sales screens inside the Command app (the Website Demo Studio, the business workspace
// record, the call demo card and the Growth screen) left: 038 slots its values into APP.js, and on a client each is "",
// so a client's /app/app.js no longer carries them (those screens were already off a client's screen allow-list, v278).
// v360 (58b8b15) 034b Studio's own Command Link (the helper on Ty's Mac and its install scripts), browser tasks in Command
// Chrome, DM sending, the friends scan and the Outreach Autopilot left: every route to them is Studio-only (v183), and a
// client's DM Desk gets "Not part of this Command." from the stubs; linkGet, linkOnline and apRules stay in 034.
// v359 (58b8b14) 043f also holds the definitions of Studio's background-agent and Mac tools (STUDIO_AGENT_TOOLS:
// build_studio_website, upgrade_draft_demos, cancel_draft_upgrades, use_my_mac, mac_status, stop_my_mac).
// v358 (58b8b13) 043f also holds the definitions of Studio's own Command tools (STUDIO_COMMAND_TOOLS: growth_pack,
// outreach_plan, fix_demo_photos, browser_task(_status), clients_overview, update_client/update_offer, the offers page).
// v357 (58b8b12) 043f Studio's own rules inside Command's AI instructions (Ty Brazel's chief AI, Studio's GHL workflows,
// outreach, hunts, demo links, Studio's billing desk, the offers page, Ty's Mac) left: 043 uses CMD_TEXT_SHARED instead.
// v328 (58b1) 010 leak left once its shared helpers moved to 009b-shared-helpers.
// v331 (58b2) 032 acquisition (prospect reply watch, manual imports) left once the automatic-reply check moved to 031b-auto-reply.
// v332 (58b3) 029 hunt left once the outreach industry list, email tidy-up and do-not-contact check moved to 028b-outreach-shared.
// v333 (58b4) 023 website demos left once the quick AI ask (wsdAsk, wsdLog, wsdUsage, WSD_FAST/SMART) moved to 022b-quick-ask.
// v334 (58b5) 022 website demo renderer (Studio's booking link, showcase work, page motion code) left: only 023 (a stub on a
// client) builds pages with it, and Studio's demo tools in 034 read its style lists, which are empty on a client.
// v335 (58b6) 026 demo (prospect demo pages, demo chat and voice, pack pages, demo payments) left once reading a website
// into receptionist knowledge, the receptionist prompt, brand colours, screenshots and the offer moved to 025b-receptionist-shared.
// v336 (58b7) 030 campaign (Studio's cold email campaign, call lists, workday, demo follow-ups, Growth Pack re-approach,
// outreach plan and Studio's own public offers page with Studio's prices) left once norm and the email greeting helpers
// moved to 029b-text-helpers. The offers page is Studio only (instGet and /instance never switch offers_page on for a
// client), so its code isn't moved to a shared module: a client's own products are client-offers.
// v338 (58b8a) 006b Studio's own company brief (funnel, sending addresses, price list, product names) left: 007 falls back
// to a placeholder that 045's instSwapBrief swaps for the client's own brief.
// v339 (58b8b1) 043d Studio's own release notes (outreach, prices, senders, product names, DM Desk, Ty) left: 044's
// RELEASE_NOTES adds STUDIO_RELEASE_NOTES, which is [] on a client (a client copy never learned those notes anyway, v287).
// v340 (58b8b2) 044b Studio's own website receptionist (Studio AI on www.studioflowandsystems.com: its prompt, prices,
// booking and checkout links, the /api/v1/site/ route and its PublicTrialGuard side) left: /api/v1/site/, /api/v1/leak and
// /api/v1/onboard (the only callers outside it) already answer "not part of this Command" on a client copy (v278).
// v341 (58b8b3) 044c Studio's Sales Agent #01 controlled test (its prompt with Studio's name, the Leak Report price and Ty,
// POST /api/v1/sales/test and the Studio-branded /test page) left: /api/v1/sales/ is on STUDIO_ONLY_RE, /test redirects
// on a client copy (v287), and 045 answers 404 or redirects if a stub is ever reached.
// v342 (58b8b4) 044a Studio's public demo desks (Studio AI's public trial prompt, the four demo front desks, the
// /api/v1/public/ trial route, the trial side of PublicTrialGuard and the Studio-branded /experience page) left: 044 keeps
// the PublicTrialGuard class (its fetch answers "not part of this Command" without 044a), /api/v1/public/ is on
// STUDIO_ONLY_RE, and 044/045 send /experience to the client's own Command if the stub is ever reached.
// v343 (58b8b5) 043e Studio's own wording inside the hub (the private assistant's "Ty Brazel at Studio Flow & Systems",
// the inbox and social screens and lead check that know Studio's services, the "Reply in my words" check, the Arena's
// Studio-only sales chats and the Growth Pack re-approach job name) left: 044 uses its own wording for the business when
// STUDIO_HUB_TEXT is {}, ARENA_GOLDEN keeps the shared rows and studioHubJobs adds no job.
// v344 (58b8b6) 015b Studio's own email designs (the dark Studio Flow email with Ty Brazel's signature, Studio's logo,
// socials, booking call and address, and the classic signature card) left: 015's brandedEmail sends the client's own plain
// email whenever those stubs return no string.
// v347 (58b8b7) 037a Studio's own public page layer (SITE_PUBLIC: the booking pop-up with the Leak Report & Systems Audit
// $497 card and Studio's booking links; the page's Studio title and share text; the AI Front Desk demo wording; the frame
// rule for Studio's booking host) left: 040's siteFetch serves the page as it is when SITE_PUBLIC is "".
// v351 (58b8b10) 034a Studio's own website forms (the Leak Calculator engine with its Leak Snapshot page, Studio's phone
// and booking links, and the onboarding intake for paid Studio clients) left: their routes are on STUDIO_ONLY_RE and 045
// returns only a real Response from them, so a stub is never served.
// v354 (58b8b11) 023a Studio's own sales wording (what the cold emails sell and how the first one is written, the premium
// positioning, the manual-import tool's sf-au-manual wording, the Case Study Writer's client wins and the design team's
// Playball standard) left: 034 falls back to plain wording when STUDIO_SALES_TEXT is {}, and every other reader is Studio-only.
const NOPE = "Not part of this Command.";
// v334 (58b5) The top-level names of a module are looked for in its code only, never inside a string, a template, a
// comment or a regex: 022's page motion code is a template whose own lines start with "var R=" or "function split(",
// and those must not become real (and clashing) names in a client's build. Same length as the text, newlines kept.
const KW_BEFORE_REGEX = new Set(["return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "yield", "await", "instanceof"]);
export function codeMask(text) {
  const s = String(text), n = s.length, out = s.split("");
  const blank = (a, b) => { for (let k = a; k < b && k < n; k++) if (out[k] !== "\n") out[k] = " "; };
  let prev = "", word = "";
  const quoted = (i, q) => { let j = i + 1; while (j < n && s[j] !== q && s[j] !== "\n") j += s[j] === "\\" ? 2 : 1; blank(i + 1, j); return j + 1; };
  const regex = (i) => { let j = i + 1, cls = false; while (j < n && s[j] !== "\n") { const c = s[j]; if (c === "\\") { j += 2; continue; } if (c === "[") cls = true; else if (c === "]") cls = false; else if (c === "/" && !cls) break; j++; } blank(i + 1, j); j++; while (j < n && /[a-z]/i.test(s[j])) j++; return j; };
  const template = (i) => { let j = i + 1; while (j < n) { const c = s[j]; if (c === "\\") { j += 2; continue; } if (c === "`") break; if (c === "$" && s[j + 1] === "{") { j = code(j + 2, true); continue; } j++; } blank(i + 1, j); return j + 1; };
  function code(i, inBrace) {
    let depth = 0;
    while (i < n) {
      const c = s[i];
      if (c === "/" && s[i + 1] === "/") { const e = s.indexOf("\n", i); const j = e < 0 ? n : e; blank(i, j); i = j; continue; }
      if (c === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); const j = e < 0 ? n : e + 2; blank(i, j); i = j; continue; }
      if (c === "'" || c === '"') { i = quoted(i, c); prev = "a"; word = ""; continue; }
      if (c === "`") { i = template(i); prev = "a"; word = ""; continue; }
      if (c === "/") { if (!prev || "(,=:[!&|?{};+-*%<>~^".includes(prev) || KW_BEFORE_REGEX.has(word)) { i = regex(i); prev = "a"; word = ""; continue; } prev = c; word = ""; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (/[A-Za-z0-9_$]/.test(c)) { let j = i; while (j < n && /[A-Za-z0-9_$]/.test(s[j])) j++; word = s.slice(i, j); prev = "a"; i = j; continue; }
      if (c === "{") depth++;
      if (c === "}") { if (inBrace && depth === 0) return i + 1; depth--; }
      prev = c; word = ""; i++;
    }
    return i;
  }
  code(0, false);
  return out.join("");
}
export function stubModule(name, text) {
  const out = ["// " + name + ": Studio Flow's own module, not part of a client's Command."], seen = new Set(), raw = text;
  text = codeMask(raw);
  for (const m of text.matchAll(/^(async\s+)?function\s*(\*?)\s*([A-Za-z_$][\w$]*)\s*\(/gm)) {
    const n = m[3]; if (seen.has(n)) continue; seen.add(n);
    out.push(m[1] ? "async function " + n + "() { return { ok: false, error: " + JSON.stringify(NOPE) + " }; }" : "function " + n + "() { return \"\"; }");
  }
  for (const m of text.matchAll(/^(var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*/gm)) {
    const [whole, kw, n] = m; if (seen.has(n)) continue; seen.add(n);
    const at = m.index + whole.length, rhs = raw.slice(at, at + 40).split("\n")[0]; // the value is read from the real text
    let v = "{}";
    if (/^(async\s*)?(\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.test(rhs) || /^(async\s+)?function\b/.test(rhs)) v = /^async/.test(rhs) ? "async () => ({ ok: false, error: " + JSON.stringify(NOPE) + " })" : "() => \"\"";
    else if (/^\[/.test(rhs)) v = "[]";
    else if (/^["'`]/.test(rhs)) v = "\"\"";
    else if (/^new\s+Set\b/.test(rhs)) v = "new Set()";
    else if (/^new\s+Map\b/.test(rhs)) v = "new Map()";
    else if (/^\/[^/*]/.test(rhs)) v = "/(?!)/";
    else if (/^-?\d/.test(rhs)) v = rhs.match(/^-?[\d._e]+/)[0];
    else if (/^(true|false|null)\b/.test(rhs)) v = rhs.match(/^(true|false|null)/)[0];
    out.push(kw + " " + n + " = " + v + ";");
  }
  for (const m of text.matchAll(/^class\s+([A-Za-z_$][\w$]*)/gm)) if (!seen.has(m[1])) { seen.add(m[1]); out.push("class " + m[1] + " {}"); }
  return out.join("\n");
}
export function clientStrip(code) {
  let out = String(code), stripped = [];
  for (const name of STUDIO_MODULES) {
    const a = "/*@mod:" + name + "*/\n", b = "\n/*@end:" + name + "*/";
    const i = out.indexOf(a), j = out.indexOf(b, i);
    if (i < 0 || j < 0) continue;
    const body = out.slice(i + a.length, j);
    if (body.startsWith("// " + name + ": Studio Flow's own module")) continue; // already a client build
    out = out.slice(0, i + a.length) + stubModule(name, body) + out.slice(j);
    stripped.push(name);
  }
  for (const r of RULES) {
    const m = out.match(r.re);
    if (!m) continue; // not in this build at all (the forbidden check below still guards what matters)
    if (m[0] !== r.to) { out = out.replace(r.re, () => r.to); stripped.push(r.name); }
  }
  const left = CLIENT_FORBIDDEN.filter((s) => out.includes(s));
  if (left.length) throw new Error("Client build: Studio data is still inside (" + left.join(", ") + ").");
  if (!out.replace(/\/\*@end:[\w-]+\*\/\s*$/, "").trimEnd().endsWith("};")) throw new Error("Client build: the result looks incomplete.");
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
