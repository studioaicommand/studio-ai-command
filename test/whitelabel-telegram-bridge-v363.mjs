// v363 (58b8b18) White-label: Studio's one-tap Telegram "approve every Growth Pack email" button and the Claude bridge for
// Studio builds never ship in a client's build.
// Before v363 every client's worker carried 014's "pa" button (approve every waiting Growth Pack email in one tap) and all
// of 061-bridge (Studio's build queue for prospects' homepages, delivery from Ty's Claude session, the API backup, the
// GitHub-signed lead import door and the "opened their Growth Pack" note to Ty). A client could read all of it in their
// own Cloudflare account, and a "pa" tap on a client's own Telegram went looking for Studio's pack emails.
// - The client build holds none of that code or wording; 014a and 061 are stubs there.
// - On a client copy a "pa" tap approves nothing and answers "Not part of this Command."; the bridge door answers 404.
// - Studio's own build keeps every word, and its "pa" tap still approves every pack email waiting.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("\u2713", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8"), S = fs.readFileSync(STUDIO, "utf8");
const MARKS = [
  "opened their Growth Pack, so their homepage concept is built",
  "Approved all Growth Pack emails (",
  "params->>source=eq.growth_pack",
  "\"lead-import.yml\" : \"studio-bridge.yml\"",
  "Published by the business at ",
  "Written and checked in a Claude session."
];

// 1. The client build carries none of it, Studio's build carries all of it
for (const m of MARKS) assert(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
assert(MARKS.every((m) => S.includes(m)), "Studio's own build still has all of it (" + MARKS.filter((m) => !S.includes(m)).join(" | ") + ")");
for (const mod of ["014a-studio-telegram-packs", "061-bridge"]) {
  assert(C.includes("// " + mod + ": Studio Flow's own module, not part of a client's Command."), mod + " is a stub in the client build");
  assert(!S.includes("// " + mod + ": Studio Flow's own module"), mod + " is real in Studio's own build");
}
assert(C.split("Growth Pack").length === 1, "The client build no longer says \"Growth Pack\" anywhere");

// 2. Both builds running, everything mocked
const HOSTS = ["syd", "studio"];
const pack = (i) => ({ id: "00000000-0000-4000-8000-00000000000" + i, status: "pending", type: "outreach_email", department: "head_of_sales", title: "Pack " + i, params: { source: "growth_pack", email: "a" + i + "@biz.test", subject: "Hi", body: "Hello there, a few things for your homepage." }, created_at: new Date().toISOString() });
const DBS = Object.fromEntries(HOSTS.map((h) => ["sb-" + h + ".test", { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [1, 2, 3].map(pack), team_audit: [] }]));
let seq = 0; const tgs = { syd: [], studio: [] };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "or", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|neq|gte)\.(.*)$/); if (!m) return true; const val = k.includes("->>") ? String((r[k.split("->>")[0]] || {})[k.split("->>")[1]] ?? "") : String(r[k] ?? ""); return m[1] === "eq" ? val === m[2] : m[1] === "neq" ? val !== m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
let who = "syd";
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: r.id || "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) { if (/contacts\/search|duplicate/.test(u)) return Response.json({ contacts: [] }); if (/contacts\/upsert|\/contacts\/$/.test(u)) return Response.json({ contact: { id: "ct" + (++seq) }, new: true }); return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], messageId: "m" + (++seq) }); }
  if (u.includes("api.telegram.org")) { tgs[who].push(String(body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "All quiet." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } });
  return Response.json({}); };
globalThis.caches = undefined;
const W_ = { syd: (await import(CLIENT + "?tgbridge-syd")).default, studio: (await import(STUDIO + "?tgbridge-studio")).default }, ENV = {}, QS = { syd: [], studio: [] };
for (const h of HOSTS) ENV[h] = { COMMAND_QUEUE: { send: async (b) => { QS[h].push(b); } }, COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const call = async (h, p, b, headers = {}) => { who = h; waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json", ...headers }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const DB = (h) => DBS["sb-" + h + ".test"];
assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess" })).s === 200, "Test Academy (client build) is set up");
const tapPack = async (h) => {
  who = h; const secret = crypto.createHash("sha256").update(ENV[h].STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
  waits.length = 0;
  await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify({ update_id: 4400 + (h === "syd" ? 1 : 2), callback_query: { id: "cb-" + h, data: "pa:1", from: { username: "ty" }, message: { message_id: 5, chat: { id: 7 }, text: "Today's emails" } } }) }), ENV[h], ctx);
  await Promise.all(waits);
  for (const b of QS[h].splice(0)) { waits.length = 0; await W_[h].queue({ messages: [{ body: b, ack() {}, retry() {} }] }, ENV[h], ctx); await Promise.all(waits); }
};

// 3. A client's "pa" tap approves nothing and says why
await tapPack("syd");
const sydPacks = DB("syd").team_actions.filter((a) => a.params?.source === "growth_pack");
assert(sydPacks.length === 3 && sydPacks.every((a) => a.status === "pending"), "A \"pa\" tap on Test Academy's Telegram approves none of the pack cards (" + sydPacks.map((a) => a.status).join(",") + ")");
assert(tgs.syd.some((t) => /Not part of this Command\./.test(t)), "...and Telegram answers \"Not part of this Command.\" (" + tgs.syd.slice(-2).join(" | ").slice(0, 200) + ")");
assert(!tgs.syd.some((t) => /Growth Pack/.test(t)), "...and nothing Test Academy's owner sees mentions a Growth Pack");
assert(!(DB("syd").team_audit || []).some((x) => /Growth Pack/.test(x.summary || "")), "...and no Growth Pack approval is written to Test Academy's audit log");

// 4. The bridge door answers 404 on a client copy and saves nothing
const br = await call("syd", "/api/v1/bridge/leads", { leads: [{ business_name: "Acme Plumbing", phone: "0400 000 000" }] }, { Authorization: "Bearer fake.oidc.token" });
assert(br.s === 404, "POST /api/v1/bridge/leads on Test Academy answers 404 (" + br.s + ")");
assert(!(DB("syd").agent_prospects || []).length, "...and no lead is saved on Test Academy");

// 5. Studio's own Command: the same tap still approves every pack email waiting
await tapPack("studio");
const stPacks = DB("studio").team_actions.filter((a) => a.params?.source === "growth_pack");
assert(stPacks.every((a) => a.status !== "pending"), "On Studio's own Command a \"pa\" tap still approves every pack email waiting (" + stPacks.map((a) => a.status).join(",") + ")");
assert((DB("studio").team_audit || []).some((x) => /Approved all Growth Pack emails \(/.test(x.summary || "")), "...and is written to Studio's audit log as before");
console.log("whitelabel-telegram-bridge-v363: all passed");
