// v360 (58b8b15) White-label: Studio's own Command Link and browser tasks never ship in a client's build.
// Before v360 every client's worker carried, in 034-team-tools, the helper that runs on Ty's Mac (its Mac and Windows
// install scripts and its own code, "Studio Command Link agent (runs on Ty's Mac)"), the Command Chrome step planner and
// its system prompt ("working a Chrome window on Ty's Mac to get a job done for Ty (Studio Flow & Systems, Brisbane)"),
// sending Ty's approved DMs, the friends scan and the Outreach Autopilot. None of it could run on a client copy (the
// /mac-link, /browser, /api/v1/link/ and /link/install/ routes are Studio-only since BLOCKER 3), but a client could read
// it in their own Cloudflare account. It now lives in the Studio-only module 034b-studio-mac-link.
// - The client build holds none of that code or wording; 034b is a stub there.
// - What a client's DM Desk shares with it stays real: reading a saved setting (linkGet), whether a helper is online
//   (linkOnline) and the DM rules (apRules: no "haha", no claims about their posts or feed, no dashes).
// - A client's DM Desk still loads, and asking it to check replies through the Mac answers "Not part of this Command."
//   and starts nothing.
// - Studio's own build keeps every word, and its Command Link and DM Desk routes still answer as before.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8"), S = fs.readFileSync(STUDIO, "utf8");
const MARKS = [
  "Studio Command Link agent (runs on Ty's Mac)",
  "Installs Studio Command Link on this Windows PC",
  "working a Chrome window on Ty's Mac to get a job done for Ty",
  "Command Link isn't set up on Ty's Mac yet",
  "Opening in Chrome on Ty's Mac now.",
  "Send Ty's approved DMs one at a time",
  "Autopilot needs the new Command Link on your Mac",
  "Save the conversations waiting on Ty."
];

// 1. The client build carries none of it, Studio's build carries all of it
for (const m of MARKS) assert(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
assert(MARKS.every((m) => S.includes(m)), "Studio's own build still has all of it (" + MARKS.filter((m) => !S.includes(m)).join(" | ") + ")");
assert(C.includes("// 034b-studio-mac-link: Studio Flow's own module, not part of a client's Command."), "034b-studio-mac-link is a stub in the client build");

// 2. What a client's DM Desk shares stays real in the client build
assert(/^async function linkGet\(env, key\) \{ const r = await select\(env, "team_settings"/m.test(C), "linkGet is real in the client build");
assert(/^function linkOnline\(cfg\) \{ return !!\(cfg\?\.token_hash/m.test(C), "linkOnline is real in the client build");
assert(/^function apRules\(m, step\) \{\n[^]*?No “haha” or “lol”[^]*?It mentions their posts or your feed[^]*?No dashes or asterisks/m.test(C) && /^var AP_HAHA = \/\\b\(ha/m.test(C) && /^var AP_CLAIM = \/\(on my feed/m.test(C) && /^var AP_POSTS = \/\\byour/m.test(C), "The DM rules (apRules, AP_HAHA, AP_CLAIM, AP_POSTS) are real in the client build");

// 3. Both builds running, everything mocked
const HOSTS = ["syd", "studio"];
const DBS = Object.fromEntries(HOSTS.map((h) => ["sb-" + h + ".test", { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }]));
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "All quiet." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } });
  return Response.json({}); };
globalThis.caches = undefined;
const W_ = { syd: (await import(CLIENT + "?maclink-syd")).default, studio: (await import(STUDIO + "?maclink-studio")).default }, ENV = {};
for (const h of HOSTS) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const call = async (h, p, b) => { waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const browserRow = (h) => (DBS["sb-" + h + ".test"].team_settings || []).find((x) => x.key === "browser_task") || null;

assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: { social_outreach: true } })).s === 200, "Test Academy (client build) is set up with the DM Desk on");
const dq = await call("syd", "/api/v1/team/dm-queue");
assert(dq.s === 200 && dq.j.ok && dq.j.browser && dq.j.browser.online === false && dq.j.browser.task == null, "Test Academy's DM Desk loads (no Mac linked, no browser task)");
const rp = await call("syd", "/api/v1/team/dm-queue/replies", { platforms: ["facebook"] });
assert(rp.s === 400 && /Not part of this Command/.test(rp.j.error || "") && !/Command Link|your Mac/.test(rp.j.error || ""), "Asking Test Academy's DM Desk to check replies through the Mac answers \"Not part of this Command.\" (" + rp.j.error + ")");
assert(!browserRow("syd"), "...and starts no browser task on Test Academy");
const ml = await call("syd", "/api/v1/team/mac-link");
assert(ml.s === 404 && !JSON.stringify(ml.j).includes("Ty"), "Test Academy's Command Link settings stay Studio-only (404)");

// 4. Studio's own Command
const sml = await call("studio", "/api/v1/team/mac-link");
assert(sml.s === 200 && sml.j.ok && sml.j.linked === false, "Studio's own Command Link settings still answer (not linked here)");
const sdq = await call("studio", "/api/v1/team/dm-queue");
assert(sdq.s === 200 && sdq.j.ok && sdq.j.browser && sdq.j.browser.online === false, "Studio's own DM Desk still loads");
const srp = await call("studio", "/api/v1/team/dm-queue/replies", { platforms: ["facebook"] });
assert(srp.s === 400 && /Autopilot needs the new Command Link on your Mac/.test(srp.j.error || ""), "Studio's own Check replies still asks for the new Command Link on the Mac, word for word");
assert(!browserRow("studio"), "...and starts nothing while the Mac isn't linked");
console.log("whitelabel-mac-link-v360: all passed");
