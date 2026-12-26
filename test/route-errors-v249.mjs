// v249 (NICE 9): a request mistake answers 400/404/409, a missing setting 503 and an AI that returned nothing usable
// 502, instead of a 500 "server error". Request mistakes and missing settings are never written to the console's
// server error list (api_errors); real crashes still answer 500 and are still written there.
// Calls the BUILT worker (Studio's own and the Test Academy client build) with a mocked database, GHL, Telegram and AI.
import fs from "fs"; import os from "os"; import path from "path";
const HERE = path.dirname(new URL(import.meta.url).pathname); const ROOT = path.join(HERE, "..");
const W = process.argv[2] || path.join(ROOT, "worker.mjs"); const WC = path.join(path.dirname(W), "worker-client.mjs");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

let errWrites = []; const hosts = [];
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body; } catch { body = init.body; }
  hosts.push(new URL(u).host);
  if (u.includes("/rest/v1/")) {
    if (m !== "GET" && JSON.stringify(body || "").includes('"api_errors"')) errWrites.push(new URL(u).host);
    if (m === "POST") return Response.json([].concat(body || {}).map((r, i) => ({ id: "row" + i, created_at: new Date().toISOString(), ...r })));
    return Response.json([]);
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1, id: 42 } });
  if (u.includes("leadconnectorhq.com")) return Response.json({});
  // The AI answers with plain text and never calls the tool it was asked to: "nothing usable"
  if (u.includes("api.anthropic.com")) return Response.json({ id: "m", type: "message", role: "assistant", content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return new Response("{}", { status: 404, headers: { "content-type": "application/json" } }); };
process.on("unhandledRejection", () => {});

const ENV_STUDIO = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "test-key-not-real", SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "fake", SUPABASE_SERVICE_ROLE_KEY: "fake", ANTHROPIC_API_KEY: "fake", TELEGRAM_BOT_TOKEN: "fake", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", SEAL_KEY: "b".repeat(64) };
const ENV_ACADEMY = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "test-key-not-real", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "fake", ANTHROPIC_API_KEY: "fake", TELEGRAM_BOT_TOKEN: "fake", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); } };

async function call(w, env, origin, meth, route, body) {
  errWrites = [];
  const req = new Request(origin + "/api/v1/team" + route, { method: meth, headers: { Authorization: "Bearer test-key-not-real", "content-type": "application/json" }, body: meth === "POST" ? JSON.stringify(body || {}) : undefined });
  const res = await w.fetch(req, env, ctx); const j = await res.json().catch(() => null);
  await new Promise((r) => setTimeout(r, 20));
  return { status: res.status, j, logged: errWrites.length > 0 };
}

const CASES = [
  // [method, route, body, expected status, logged as a server error?, what]
  ["GET", "/records/backfill", null, 400, false, "GET /records/backfill (a POST-only route) is a request mistake"],
  ["GET", "/records/import-telegram", null, 400, false, "GET /records/import-telegram is a request mistake"],
  ["GET", "/records/transcripts", null, 400, false, "GET /records/transcripts is a request mistake"],
  ["GET", "/records/00000000-0000-4000-8000-000000000000", null, 404, false, "a record that doesn't exist is not found"],
  ["POST", "/records/transcripts", {}, 400, false, "POST /records/transcripts with no batch is a request mistake"],
  ["POST", "/records/backfill", { table: "secrets" }, 400, false, "POST /records/backfill for an unsupported table is a request mistake"],
  ["GET", "/records?source=nope", null, 400, false, "an unknown record source is a request mistake"],
  ["POST", "/records/import-telegram", {}, 409, false, "importing before Telegram is linked is 409 (link it first)"],
];

// 1. Studio's own Command
const ws = (await import(W)).default;
for (const [m, r, b, want, logged, what] of CASES) {
  const x = await call(ws, ENV_STUDIO, "https://studioflowandsystems.app", m, r, b);
  assert(x.status === want && x.j && x.j.ok === false && x.j.error && x.logged === logged, `Studio: ${what} (${want}, plain message, ${logged ? "" : "not "}in the error list) [got ${x.status}${x.logged ? ", logged" : ""}]`);
}
let x = await call(ws, ENV_STUDIO, "https://studioflowandsystems.app", "POST", "/studio-builds", {});
assert(x.status === 400 && /website/.test(x.j.error) && !x.logged, "Studio: a studio build with no website or name is 400 with the reason, not logged");
x = await call(ws, ENV_STUDIO, "https://studioflowandsystems.app", "POST", "/voice-style/test", {});
assert(x.status === 503 && /OPENAI_API_KEY/.test(x.j.error) && !x.logged, "Studio: a voice test without the OpenAI key is 503 (not set up), not logged as a fault");
x = await call(ws, ENV_STUDIO, "https://studioflowandsystems.app", "POST", "/finder/suggest", {});
assert(x.status === 502 && /didn't return a result/.test(x.j.error) && x.logged, "Studio: the AI returning nothing usable is 502 and still shows in the error list");

// 2. Real crashes still answer 500 and are logged (a deliberately broken copy)
const src = fs.readFileSync(W, "utf8");
const TYPO = 'if (seg[0] === "ceo-home" && m === "GET") return json(await ceoHome(env, { member: member402 }));';
assert(src.split(TYPO).length === 2, "Self-check: the line to break is in the built worker");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rerr-"));
const broken = path.join(dir, "typo.mjs"); fs.writeFileSync(broken, src.replace(TYPO, TYPO.replace("ceoHome(", "ceoHomeTypo(")));
const wb = (await import(broken)).default;
x = await call(wb, ENV_STUDIO, "https://studioflowandsystems.app", "GET", "/ceo-home");
assert(x.status === 500 && /ceoHomeTypo is not defined/.test(x.j.error) && x.logged, "A real crash still answers 500 and is written to the error list");
fs.rmSync(dir, { recursive: true, force: true });

// 3. Test Academy (client build): same answers, only its own database is touched
assert(fs.existsSync(WC), "The client build (worker-client.mjs) exists");
const wa = (await import(WC)).default;
hosts.length = 0;
for (const [m, r, b, want, logged, what] of CASES) {
  const y = await call(wa, ENV_ACADEMY, "https://academy.test", m, r, b);
  assert(y.status === want && y.j && y.j.ok === false && y.logged === logged, `Test Academy: ${what} [got ${y.status}]`);
}
x = await call(wa, ENV_ACADEMY, "https://academy.test", "POST", "/finder/suggest", {});
assert(x.status === 502 && x.logged, "Test Academy: the good-fit finder's suggest is 502 when the AI returns nothing usable");
x = await call(wa, ENV_ACADEMY, "https://academy.test", "POST", "/studio-builds", {});
assert(x.status === 404, "Test Academy: Studio builds stay not found on a client copy");
assert(hosts.includes("sb-academy.test") && !hosts.includes("sb-studio.test"), "Test Academy only ever touched its own database");
console.log("route errors ok");
process.exit(0);
