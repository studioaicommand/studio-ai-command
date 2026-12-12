// v246 (SHOULD 47): All locations uses a read-only location code (SFL1), never Studio's admin key (FLEET_TOKEN).
// Two real client Commands (Test Academy and its second campus, Test Academy Byron) run from the built worker with mocked Supabase/Telegram.
// The location key reads status totals only; every other fleet action is refused (404) and changes nothing.
import { setPlan } from "./lib/plan.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
let n = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } n++; console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [] }, "sb-byron.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const tg = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
let academy, byron, envN, envC;
const ctx = { waitUntil() {} };
const hits = [];
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (host === "byron.test") { hits.push(m + " " + u.replace(/^https:\/\/byron\.test/, "")); return byron.fetch(new Request(u, init), envC, ctx); }
  if (host === "academy.test") return academy.fetch(new Request(u, init), envN, ctx);
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
academy = (await import(W + "?academy")).default;
byron = (await import(W + "?byron")).default;
const FT_N = "ab".repeat(24), FT_C = "cd".repeat(24); // fake test fleet keys
envN = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: FT_N, SEAL_KEY: "n".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "byron-key", FLEET_TOKEN: FT_C, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-byron.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://byron.test" };
const call = (w, env, origin, key) => async (path, b, method) => { const r = await w.fetch(new Request(origin + path, { method: method || (b ? "POST" : "GET"), headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const N = call(academy, envN, "https://academy.test", "academy-key"), C = call(byron, envC, "https://byron.test", "byron-key");
await N("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "courses_coaching", apply_template: true, modules: {} });
await C("/api/v1/team/instance", { business_name: "Test Academy Byron", owner_name: "Tess Tester", template: "courses_coaching", apply_template: true, modules: {} });
await setPlan(academy, envN, "https://academy.test", "multi"); await setPlan(byron, envC, "https://byron.test", "multi");

// 0. Found in v246: /locations (v240) and /biz-updates (v237) answered with a plain object, which Cloudflare refuses,
// so the All locations card and Settings › What's changed failed live. Every team route now answers with a Response.
for (const p of ["/api/v1/team/locations", "/api/v1/team/biz-updates"]) {
  const r = await byron.fetch(new Request("https://byron.test" + p, { headers: { Authorization: "Bearer byron-key" } }), envC, ctx);
  assert(r instanceof Response && r.status === 200 && (await r.json()).ok === true, "GET " + p + " answers with a real Response (it failed live before v246)");
}

// 1. The owner copies Byron's location code from Byron's own Command
let x = await C("/api/v1/team/locations/code");
assert(x.j.ok && /^SFL1\./.test(x.j.code), "Byron's owner gets this location's code (SFL1) from Money › All locations");
const dec = JSON.parse(Buffer.from(x.j.code.slice(5), "base64url").toString());
assert(dec.h === "https://byron.test" && dec.b === "Test Academy Byron" && /^[a-f0-9]{64}$/.test(dec.k), "The code names the site and carries a 64-character read-only key");
assert(!x.j.code.includes(FT_C) && !JSON.stringify(dec).includes(FT_C) && dec.k !== FT_C, "The location code never contains Studio's admin key (FLEET_TOKEN)");
const LK = dec.k, codeC = x.j.code;

// 2. The kit prints the same code (openssl HMAC in the kit matches the worker's key)
const kit = readFileSync(new URL("../kit/New client Command.command", import.meta.url), "utf8");
const kline = kit.split("\n").find((l) => l.startsWith("LOCKEY="));
assert(kline && kit.includes('echo "  $LOCCODE"') && /Connect code \(STUDIO ONLY/.test(kit), "The kit's private file has the location code and marks the connect code Studio-only");
const kitKey = execFileSync("bash", ["-c", kline + '\nprintf %s "$LOCKEY"'], { env: { ...process.env, FLEET: FT_C } }).toString().trim();
assert(kitKey === LK, "The kit's location key is the same as the one the Command accepts");

// 3. The location key reads Byron's status totals
const fleet = async (path, key, b) => { const r = await byron.fetch(new Request("https://byron.test/api/v1/fleet/" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
x = await fleet("status", LK);
assert(x.s === 200 && x.j.ok && x.j.business === "Test Academy Byron", "The location key reads that site's status totals");

// 4. ...and nothing else: every action that changes limits, money, plan, address or access is refused and changes nothing
const before = JSON.stringify(DBS["sb-byron.test"].team_settings);
const tries = [["fair-use", { monthly_aud: 0 }], ["topup", { usd: 2000, session: "cs_anything1" }], ["topup-config", { url: "https://buy.stripe.com/x" }], ["billing", { status: "paid" }], ["plan", { tier: "company" }], ["plan", { plan_aud: 1 }], ["domain", { host: "evil.example.com" }], ["trial", { days: 365 }], ["support-request", { reason: "x" }]];
for (const [p, b] of tries) { x = await fleet(p, LK, b); assert(x.s === 404 && x.j.ok === false, "Location key refused: POST fleet/" + p); }
x = await fleet("support-session", LK); assert(x.s === 404, "Location key refused: GET fleet/support-session");
assert(JSON.stringify(DBS["sb-byron.test"].team_settings) === before, "Nothing on Byron changed (no AI limit, allowance, billing, plan or address change)");

// 5. Studio's own fleet link is unchanged
x = await fleet("fair-use", FT_C, { monthly_aud: 150 });
assert(x.j.ok && x.j.monthly_aud === 150, "Studio's FLEET_TOKEN still manages the site as before");
x = await fleet("status", "ef".repeat(32));
assert(x.s === 404, "A made-up 64-character key reads nothing");

// 6. Data separation: Byron's location key opens nothing on Academy
let r = await academy.fetch(new Request("https://academy.test/api/v1/fleet/status", { headers: { Authorization: "Bearer " + LK } }), envN, ctx);
assert(r.status === 404, "Byron's location key is refused by Academy's Command (each site's key is its own)");
const noFleet = { ...envC }; delete noFleet.FLEET_TOKEN;
r = await byron.fetch(new Request("https://byron.test/api/v1/fleet/status", { headers: { Authorization: "Bearer " + LK } }), noFleet, ctx);
assert(r.status === 404, "A Command with no Studio link accepts no location key");

// 7. The owner connects Byron on Academy with the location code; Studio's connect code is refused
const sfc = "SFC1." + Buffer.from(JSON.stringify({ h: "https://byron.test", t: FT_C, b: "Test Academy Byron" })).toString("base64url");
x = await N("/api/v1/team/locations/add", { code: sfc });
assert(x.j.ok === false && /private connect code/.test(x.j.error) && !hits.length, "Pasting Studio's connect code (SFC1) is refused before anything is called");
x = await N("/api/v1/team/locations/add", { code: codeC });
assert(x.j.ok && x.j.business === "Test Academy Byron", "The owner connects Byron on Academy with Byron's location code");
assert(hits.every((h) => h === "GET /api/v1/fleet/status"), "Academy only ever calls Byron's status read");
const stored = DBS["sb-academy.test"].team_settings.find((s) => s.key === "locations");
assert(stored && !JSON.stringify(stored).includes(LK) && !JSON.stringify(stored).includes(FT_C), "Academy keeps Byron's key sealed, and never holds Byron's FLEET_TOKEN");
x = await N("/api/v1/team/locations");
const row = (x.j.rows || []).find((q) => !q.self);
assert(x.j.ok && row && row.online && row.business === "Test Academy Byron" && x.j.totals.sites === 2, "Money › All locations shows Byron live next to Academy");
assert(!JSON.stringify(x.j).includes(LK), "The roll-up never shows the key");

// 8. Wired in: the Money card offers "Copy this location's code"; RUNBOOK never tells Ty to hand over SFC1
const src = readFileSync(W, "utf8"), rb = readFileSync(new URL("../docs/RUNBOOK.md", import.meta.url), "utf8");
assert(src.includes("id=\"locMine\"") && src.includes("team('/locations/code')") && src.includes('placeholder="SFL1…"'), "The All locations card has the copy button and asks for SFL1 codes");
assert(/Never give the\s+owner a connect code \(SFC1\)/.test(rb) && /location code/.test(rb), "RUNBOOK: owners get location codes, never connect codes");
assert(!tg.length, "No Telegram message was sent");
console.log(n + " passed, 0 failed");
