// v362 (58b8b17) White-label: Studio's own desktop control of Ty's Mac never ships in a client's build.
// Before v362 every client's worker carried 059-mac: "use my Mac" jobs through Command Link (the helper on Ty's Mac),
// the computer-use loop and its rules ("You are using Ty's Mac on his behalf..."), the blocked apps list and the
// approval card wording. None of it could run on a client copy (Command Link is Studio-only since v360, and the Mac tools
// are never offered to a client since v359), but a client could read it in their own Cloudflare account. 059-mac is now
// on the Studio-only list.
// - The client build holds none of that code or wording; 059-mac is a stub there.
// - On a client copy a "Use your Mac" card can't do anything: approving one answers "Not part of this Command." and
//   is not marked done.
// - Studio's own build keeps every word, and approving a Mac job card there still behaves as before.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("\u2713", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8"), S = fs.readFileSync(STUDIO, "utf8");
const MARKS = [
  "You are using Ty's Mac on his behalf, through screenshots, clicks and typing.",
  "Desktop control works on a Mac only for now.",
  "Command will control your Mac's screen, mouse and keyboard to do this.",
  "The Mac helper will start it within a few seconds if it's running.",
  "\"Keychain Access\", \"Passwords\", \"1Password\""
];

// 1. The client build carries none of it, Studio's build carries all of it
for (const m of MARKS) assert(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
assert(MARKS.every((m) => S.includes(m)), "Studio's own build still has all of it (" + MARKS.filter((m) => !S.includes(m)).join(" | ") + ")");
assert(C.includes("// 059-mac: Studio Flow's own module, not part of a client's Command."), "059-mac is a stub in the client build");
assert(!S.includes("// 059-mac: Studio Flow's own module"), "059-mac is real in Studio's own build");

// 2. Both builds running, everything mocked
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
const W_ = { syd: (await import(CLIENT + "?macdesk-syd")).default, studio: (await import(STUDIO + "?macdesk-studio")).default }, ENV = {};
for (const h of HOSTS) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const call = async (h, p, b) => { waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const DB = (h) => DBS["sb-" + h + ".test"];
assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess" })).s === 200, "Test Academy (client build) is set up");
for (const h of HOSTS) (DB(h).team_actions = DB(h).team_actions || []).push({ id: "mac1", department: "chief_of_staff", type: "mac_task", title: "Use your Mac: tidy the Desktop", status: "pending", params: { job_id: "macdeadbeef" }, created_at: new Date().toISOString() });
const ca = await call("syd", "/api/v1/team/actions/mac1/approve", {});
assert(ca.s === 400 && ca.j.ok === false && /Not part of this Command/.test(ca.j.error || "") && !/Mac/.test(ca.j.error || ""), "Approving a \"Use your Mac\" card on Test Academy answers \"Not part of this Command.\" (" + ca.s + " " + (ca.j.error || "") + ")");
assert(DB("syd").team_actions.find((a) => a.id === "mac1").status !== "done", "...and the card is not marked done");
assert(!(DB("syd").team_settings || []).some((x) => x.key === "mac_desktop"), "...and no Mac job record is written on Test Academy");

// 3. Studio's own Command still behaves as before: an unknown job can't be approved, word for word
const sa = await call("studio", "/api/v1/team/actions/mac1/approve", {});
assert(sa.s === 400 && /That Mac job is no longer waiting/.test(sa.j.error || ""), "Studio's own Command still answers \"That Mac job is no longer waiting.\" (" + (sa.j.error || "") + ")");
assert(DB("studio").team_actions.find((a) => a.id === "mac1").status !== "done", "...and the card is not marked done there either");
console.log("whitelabel-mac-desktop-v362: all passed");
