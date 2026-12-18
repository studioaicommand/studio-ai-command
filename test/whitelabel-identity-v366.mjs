// v366 (58b8b21) White-label: the last Studio names inside shared code, Studio's owner's full name and Studio's audit
// offer, no longer ship in a client's build.
// Before v366 every client's worker still named Studio's owner three times in 045-team-members (Studio's own owner_name and
// the swap of his name in a custom copy's prompts and outgoing messages) and Studio's audit offer twice (the offer-price
// scrub). A client could read them in their own Cloudflare account.
// - Those values now live in the Studio-only module 045a-studio-identity: real in Studio's build, a stub in a client's.
// - The client build names neither; the ratchet in whitelabel-code-v279 is at 0 for both.
// - Studio's own Command still has its owner's name, and a custom copy run from Studio's build still swaps it for its own
//   owner and still drops a line pricing the audit offer.
// - A client build still swaps a lone "Ty" and "Studio Flow & Systems" for its own, and still drops lines pricing Studio's
//   generic offers, the "Systems Audit" in either order included.
// - An owner name with "$&" in it is written as it is (the swap is a function, not a replacement pattern).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("\u2713", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8"), S = fs.readFileSync(STUDIO, "utf8");
const OWNER = "Ty " + "Brazel", OFFER = "Leak " + "Report"; // spelt apart so this file's own text never matters

// 1. The client build names neither; Studio's build keeps them in 045a
const n = (t, s) => t.split(s).length - 1;
assert(n(C, OWNER) === 0, "The client build never names Studio's owner in full (" + n(C, OWNER) + ")");
assert(n(C, OFFER) === 0, "The client build never names Studio's audit offer (" + n(C, OFFER) + ")");
const MOD = "045a-studio-identity";
assert(C.includes("// " + MOD + ": Studio Flow's own module, not part of a client's Command."), MOD + " is a stub in the client build");
assert(S.includes("/*@mod:" + MOD + "*/") && !S.includes("// " + MOD + ": Studio Flow's own module"), MOD + " is real in Studio's own build");
assert(S.includes('var STUDIO_OWNER_NAME = "' + OWNER + '";'), "Studio's build still holds its owner's name");

// 2. The same functions, taken out of each build and run on their own
const fn = (src, name) => { const a = src.indexOf("\nfunction " + name + "("); if (a < 0) return ""; const b = src.indexOf("\n}\n", a); return src.slice(a, b + 3); };
const line = (src, start) => { const a = src.indexOf("\n" + start); if (a < 0) return ""; return src.slice(a, src.indexOf("\n", a + 1) + 1); };
const mod = (src, m) => { const a = src.indexOf("/*@mod:" + m + "*/\n"), b = src.indexOf("\n/*@end:" + m + "*/"); return a < 0 || b < 0 ? "" : src.slice(a, b); };
const load = (src) => new Function(mod(src, MOD) + line(src, "var INST_STUDIO_OFFER =") + ["instPlace", "instRewrite", "instRewriteOut", "instScrubOffers"].map((x) => fn(src, x)).join("") +
  "\nreturn { name: typeof STUDIO_OWNER_NAME === 'string' ? STUDIO_OWNER_NAME : null, rw: instRewrite, out: instRewriteOut, scrub: instScrubOffers };")();
const st = load(S), cl = load(C);
const TESS = { custom: true, business_name: "Test Academy", product_name: "Test Academy Command", owner_name: "Tess Lane", owner_first: "Tess", location: "Sydney" };
const PRICES = [OFFER + " & Systems Audit: $497 one-off", "$497 gets you the full " + OFFER, "AI Front Desk from $990 a month", "$497 for the Systems Audit"];
const KEEP = "Term 1 classes are $25 each, book online.";
const text = PRICES.join("\n") + "\n" + KEEP;

assert(st.name === OWNER, "Studio's own build: its owner's name is there for its own Command");
assert(st.rw("Ask " + OWNER + " at Studio Flow & Systems", TESS) === "Ask Tess Lane at Test Academy", "...a custom copy's prompt swaps Studio's owner for its own (" + st.rw("Ask " + OWNER + " at Studio Flow & Systems", TESS) + ")");
assert(st.out("Thanks for your message.\nCheers,\n" + OWNER, TESS) === "Thanks for your message.\nCheers,\nTess Lane", "...and an outgoing message signed by him is signed by the owner");
assert(st.rw("Ask " + OWNER, { ...TESS, owner_name: "Jo $& Co" }) === "Ask Jo $& Co", "...an owner name with \"$&\" in it is written as it is (" + st.rw("Ask " + OWNER, { ...TESS, owner_name: "Jo $& Co" }) + ")");
assert(st.scrub(text) === KEEP, "...and every line pricing Studio's offers, the audit by name included, is dropped, the business's own price kept (" + JSON.stringify(st.scrub(text)) + ")");

assert(cl.name === "", "Client build: there is no Studio owner name (" + JSON.stringify(cl.name) + ")");
assert(cl.rw("Ask Ty at Studio Flow & Systems about Ty's plan", TESS) === "Ask Tess at Test Academy about Tess's plan", "...a lone Ty and Studio's name are still swapped for the client's own");
assert(cl.out("Cheers,\nTy", TESS) === "Cheers,\nTess", "...and an outgoing sign-off from Ty is signed by the owner");
const left = cl.scrub(text);
assert(left.split("\n").includes(KEEP) && !/AI Front Desk|Systems Audit/.test(left), "...lines pricing Studio's generic offers, the Systems Audit in either order, are still dropped (" + JSON.stringify(left) + ")");

// 3. Both builds running, everything mocked: Studio's Command still knows its owner, a client's knows no Studio name
globalThis.fetch = async (u) => { u = String(u?.url || u); if (u.includes("/rest/v1/")) return Response.json([]); return Response.json({}); };
globalThis.caches = undefined;
const W = { syd: (await import(CLIENT + "?identity-syd")).default, studio: (await import(STUDIO + "?identity-studio")).default };
const ENV = {};
for (const h of ["syd", "studio"]) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const inst = async (h) => { const r = await W[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + "/api/v1/team/instance", { headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY } }), ENV[h], { waitUntil() {} }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const si = await inst("studio"), ci = await inst("syd");
assert(si.s === 200 && si.j.computed?.custom === false && si.j.computed?.owner_name === OWNER && si.j.computed?.owner_first === "Ty", "Studio's own Command still has its owner (" + JSON.stringify(si.j.computed?.owner_name) + ")");
assert(ci.s === 200 && ci.j.computed?.custom === true && ci.j.computed?.owner_name === "" && !JSON.stringify(ci.j).includes("Brazel"), "A client's Command (client build) names no Studio owner (" + JSON.stringify(ci.j.computed?.owner_name) + ")");
console.log("whitelabel-identity-v366: all passed");
