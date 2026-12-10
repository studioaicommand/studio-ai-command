// v208 Test Academy: the database library has a time limit and retries short-lived trouble (SHOULD 5a).
// Reads retry once on a 5xx, a network error or a timeout, and up to twice on 429 (honouring Retry-After).
// Writes retry only on 429 (never on a 5xx, so nothing is saved twice). A 400 is never retried.
// When a database keeps failing, retries pause for 60 seconds for that database only: another client's
// database still gets its retry (data separation), and the hourly run doesn't triple its wait.
import { fileURLToPath } from "node:url";
const W = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [], team_memory: [] }, "sb-other.test": { team_settings: [], team_memory: [] } };
// Faults for team_memory only: per host, a queue of what the next team_memory requests do.
const plan = { "sb-academy.test": [], "sb-other.test": [] };
const hits = { "sb-academy.test": [], "sb-other.test": [] };
let seq = 0, sawSignal = true;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^eq\.(.*)$/); return !m || String(r[k] ?? "") === m[1]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/(sb-[a-z]+\.test)\/rest\/v1\//) || [])[1];
  if (host) {
    const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (path === "team_memory") {
      hits[host].push(m); if (!init.signal) sawSignal = false;
      const f = plan[host].shift();
      if (f === "net") throw new TypeError("fetch failed");
      if (f === "hang") return new Promise((_, rej) => init.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))));
      if (f === "500") return new Response("upstream error", { status: 500 });
      if (f === "503") return new Response("unavailable", { status: 503 });
      if (f === "400") return new Response("bad column", { status: 400 });
      if (f === "429") return new Response("slow down", { status: 429, headers: { "retry-after": "1" } });
    }
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]);
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a" };
const academy = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-academy-bot", PUBLIC_ORIGIN: "https://academy.test", SUPABASE_TIMEOUT_MS: "300" };
const other = { ...base, STUDIO_TEST_KEY: "other-key", FLEET_TOKEN: "ef".repeat(24), SUPABASE_URL: "https://sb-other.test", TELEGRAM_BOT_TOKEN: "fake-other-bot", PUBLIC_ORIGIN: "https://other-client.test" };
const call = async (env, path, b) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
let clock = Date.now(); const realNow = Date.now; Date.now = () => clock;
const has = (r, f) => (r.j.memory || []).some((x) => x.fact === f);
const reset = (h) => { hits[h].length = 0; plan[h].length = 0; };
const A = "sb-academy.test", O = "sb-other.test";

assert((await call(academy, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "Test Academy client copy is set up");
assert((await call(other, "/api/v1/team/instance", { business_name: "Other Client", owner_name: "Olive Other", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "A second client copy is set up");
DBS[A].team_memory.push({ id: "m1", fact: "Academy fact", category: "other" });
DBS[O].team_memory.push({ id: "m2", fact: "Other fact", category: "other" });

// 1. A read that hits a 503 once is retried and succeeds.
reset(A); plan[A].push("503");
let r = await call(academy, "/api/v1/team/memory");
assert(r.s === 200 && has(r, "Academy fact") && !has(r, "Other fact"), "A read that gets a 503 once still succeeds");
assert(hits[A].length === 2, "and took exactly one retry");
assert(sawSignal, "Every database call carries a time limit");

// 2. A read that hangs is cut off at the time limit and retried.
reset(A); plan[A].push("hang");
let t0 = realNow(); r = await call(academy, "/api/v1/team/memory");
assert(r.s === 200 && has(r, "Academy fact"), "A read that hangs is cut off and retried");
assert(hits[A].length === 2 && realNow() - t0 < 5000, "after the time limit (not forever)");

// 3. A read refused with 429 twice then answered: waits and retries twice.
reset(A); plan[A].push("429", "429");
r = await call(academy, "/api/v1/team/memory");
assert(r.s === 200 && hits[A].length === 3, "A busy (429) database is retried up to twice for a read");

// 4. A 400 (our own mistake) is never retried.
reset(A); plan[A].push("400");
r = await call(academy, "/api/v1/team/memory");
assert(r.s >= 400 && hits[A].length === 1, "A 400 is not retried");

// 5. A write that gets a 500 is NOT retried (it may have been saved), and nothing is saved twice.
clock += 120e3; reset(A); plan[A].push("500");
const before = DBS[A].team_memory.length;
r = await call(academy, "/api/v1/team/memory", { fact: "Write once" });
assert(r.s >= 400 && hits[A].length === 1 && DBS[A].team_memory.length === before, "A write that gets a 500 is not retried");

// 6. A write turned away with 429 is retried and saved exactly once.
clock += 120e3; reset(A); plan[A].push("429");
r = await call(academy, "/api/v1/team/memory", { fact: "Saved once" });
assert(r.s === 200 && hits[A].length === 2, "A write turned away with 429 is retried");
assert(DBS[A].team_memory.filter((x) => x.fact === "Saved once").length === 1, "and saved exactly once");

// 7. A database that keeps failing: the first read retries once, then retries pause for that database.
clock += 120e3; reset(A); plan[A].push("net", "net", "net", "net", "net");
r = await call(academy, "/api/v1/team/memory");
assert(r.s >= 400 && hits[A].length === 2, "A database that's down: the read tries twice, then gives up");
hits[A].length = 0;
r = await call(academy, "/api/v1/team/memory");
assert(r.s >= 400 && hits[A].length === 1, "the next read within a minute isn't retried (no tripled waits while it's down)");

// 8. Data separation: Test Academy's trouble doesn't stop the other client's retries, and never shows its data.
reset(O); plan[O].push("503");
r = await call(other, "/api/v1/team/memory");
assert(r.s === 200 && hits[O].length === 2, "Another client's database still gets its retry while Test Academy's is down");
assert(has(r, "Other fact") && !has(r, "Academy fact") && !(r.j.memory || []).some((x) => x.fact === "Saved once"), "and only ever sees its own data");

// 9. After a minute Test Academy's retries come back, and one success clears the pause.
clock += 61e3; plan[A].length = 0; plan[A].push("503"); hits[A].length = 0;
r = await call(academy, "/api/v1/team/memory");
assert(r.s === 200 && hits[A].length === 2, "A minute later, reads are retried again and succeed");

Date.now = realNow;
console.log("academy db retry: all passed");
