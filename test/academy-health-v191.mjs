// v191 /api/v1/instance/health: what deploys and client updates check. ok only when the database answers; shows the
// version and minutes since the hourly run; never any business data.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let dbDown = false;
globalThis.fetch = async (u) => { u = String(u?.url || u); if (u.includes("sb-academy.test")) return dbDown ? new Response("down", { status: 503 }) : Response.json([]); return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", PUBLIC_ORIGIN: "https://academy.test" };
const ctx = { waitUntil() {} };
let r = await w.fetch(new Request("https://academy.test/api/v1/instance/health"), env, ctx); let j = await r.json();
assert(r.status === 200 && j.ok === true && j.db === true && /^[0-9a-f]{10}$/.test(j.version), "Healthy: database answers and the version is shown");
assert(Object.keys(j).sort().join(",") === "client_copy,db,hourly_run_minutes_ago,ok,version", "No business data in the health check");
dbDown = true;
r = await w.fetch(new Request("https://academy.test/api/v1/instance/health"), env, ctx); j = await r.json();
assert(r.status === 503 && j.ok === false && j.db === false, "Database down: the check fails (so a deploy or client update rolls back)");
console.log("academy health: all passed");
