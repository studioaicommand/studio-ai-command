// v230 Test Academy (SHOULD 5d): the direct Supabase calls outside the database library have a time limit too.
// Sign-in reads its security settings and writes the sealed security log straight to Supabase (secGet/secPut/secRest);
// "forget this memory" deleted with a bare fetch. With the database hanging, each of these now gives up after
// SUPABASE_TIMEOUT_MS instead of waiting forever. The memory delete goes through the library (429 retried, a 5xx
// write never repeated). Data separation: one client's delete never touches another client's database.
// Finally a sweep of the built worker: every fetch to /rest/v1/ carries a time limit.
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const W = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [], team_memory: [], team_audit: [] }, "sb-other.test": { team_settings: [], team_memory: [], team_audit: [] } };
// Faults: per host, what the next "watched" request does. Watched = security settings, the security log, memory deletes.
const plan = { "sb-academy.test": [], "sb-other.test": [] };
const hits = { "sb-academy.test": [], "sb-other.test": [] };
let seq = 0, unlimited = [];
const watched = (path, qq, m) => (path === "team_settings" && /key=eq\.security/.test(qq)) || (path === "team_settings" && m === "POST" && /security/.test(qq + "")) || path === "team_audit" || (path === "team_memory" && m === "DELETE");
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^eq\.(.*)$/); return !m || String(r[k] ?? "") === m[1]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/(sb-[a-z]+\.test)\/rest\/v1\//) || [])[1];
  if (host) {
    const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (!init.signal) unlimited.push(m + " " + path);
    if (watched(path, qq, m)) {
      hits[host].push(m + " " + path);
      const f = plan[host].shift();
      if (f === "hang") return new Promise((_, rej) => init.signal?.addEventListener("abort", () => rej(new DOMException("The operation was aborted due to timeout", "TimeoutError"))));
      if (f === "500") return new Response("upstream error", { status: 500 });
      if (f === "429") return new Response("slow down", { status: 429, headers: { "retry-after": "1" } });
    }
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); DB[path] = t.filter((r) => !gone.includes(r)); return new Response(null, { status: 204 }); }
    return Response.json([]);
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
// AbortSignal.timeout() timers don't keep Node alive on their own (they do run in Workers): keep the loop awake.
const keepAlive = setInterval(() => {}, 1000);
const w = (await import(W)).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a" };
const academy = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-academy-bot", PUBLIC_ORIGIN: "https://academy.test", SUPABASE_TIMEOUT_MS: "300" };
const other = { ...base, STUDIO_TEST_KEY: "other-key", FLEET_TOKEN: "ef".repeat(24), SUPABASE_URL: "https://sb-other.test", TELEGRAM_BOT_TOKEN: "fake-other-bot", PUBLIC_ORIGIN: "https://other-client.test", SUPABASE_TIMEOUT_MS: "300" };
const call = async (env, path, b, method) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: method || (b ? "POST" : "GET"), headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
let clock = Date.now(); const realNow = Date.now; Date.now = () => clock;
const A = "sb-academy.test", O = "sb-other.test";
const reset = (h) => { hits[h].length = 0; plan[h].length = 0; };
const timed = async (f) => { const t0 = realNow(); const r = await f(); return { ...r, ms: realNow() - t0 }; };

assert((await call(academy, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "courses_coaching", apply_template: true, modules: {} })).s === 200, "Test Academy client copy is set up");
assert((await call(other, "/api/v1/team/instance", { business_name: "Other Client", owner_name: "Olive Other", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "A second client copy is set up");

// 1. Sign-in with a healthy database works and writes the sealed security log.
reset(A); unlimited = [];
let r = await call(academy, "/api/v1/auth/start", {});
assert(r.s === 200 && r.j.session === true, "Sign-in works with a healthy database");
assert(hits[A].some((h) => h === "GET team_settings") && hits[A].some((h) => /team_audit/.test(h)), "and reads security settings and writes the security log directly");
assert(unlimited.length === 0, "every database call during sign-in carries a time limit (" + unlimited.join(", ") + ")");

// 2. Database hangs on the security settings and the security log: sign-in still answers, after the time limit.
reset(A); plan[A].push("hang", "hang", "hang", "hang", "hang", "hang", "hang", "hang");
r = await timed(() => call(academy, "/api/v1/auth/start", {}));
assert(r.s === 200 && r.j.session === true, "Sign-in still answers when the security settings and log hang");
assert(r.ms < 6000, "and doesn't wait forever (" + r.ms + "ms with a 300ms limit)");
assert(hits[A].filter((h) => h === "GET team_settings").length >= 2, "both security reads were tried (and cut off)");

// 3. Forget a memory: goes through the library. A hang gives a clear error in time, not a frozen request.
DBS[A].team_memory.push({ id: "m1", fact: "Academy fact", category: "other" }, { id: "m3", fact: "Academy second fact", category: "other" });
DBS[O].team_memory.push({ id: "m2", fact: "Other fact", category: "other" });
clock += 120e3; reset(A); plan[A].push("hang");
r = await timed(() => call(academy, "/api/v1/team/memory/m1", null, "DELETE"));
assert(r.s >= 400 && r.ms < 6000, "A memory delete that hangs answers with an error after the time limit (" + r.s + ", " + r.ms + "ms)");
assert(hits[A].length === 1, "and a timed-out delete (a write) is not repeated");

// 4. A delete turned away with 429 is retried and done once; a 500 is not repeated.
clock += 120e3; reset(A); plan[A].push("429");
r = await call(academy, "/api/v1/team/memory/m1", null, "DELETE");
assert(r.s === 200 && hits[A].length === 2 && !DBS[A].team_memory.some((x) => x.id === "m1"), "A delete turned away with 429 is retried and the memory is gone");
clock += 120e3; reset(A); plan[A].push("500");
r = await call(academy, "/api/v1/team/memory/m3", null, "DELETE");
assert(r.s >= 400 && hits[A].length === 1, "A delete that gets a 500 reports the error and isn't repeated (it used to say ok)");

// 5. Data separation: Test Academy deleting the other client's memory id touches only its own database.
clock += 120e3; reset(A); reset(O);
r = await call(academy, "/api/v1/team/memory/m2", null, "DELETE");
assert(hits[O].length === 0 && DBS[O].team_memory.some((x) => x.id === "m2"), "Test Academy can't delete another client's memory (its database is never called)");
r = await call(other, "/api/v1/team/memory");
assert(r.s === 200 && (r.j.memory || []).some((x) => x.fact === "Other fact") && !(r.j.memory || []).some((x) => /Academy/.test(x.fact)), "and the other client still sees only its own memory");

// 6. The other client's sign-in is unaffected by Test Academy's hanging database.
reset(A); plan[A].push("hang", "hang", "hang", "hang"); reset(O);
r = await timed(() => call(other, "/api/v1/auth/start", {}));
assert(r.s === 200 && r.ms < 2000 && hits[A].length === 0, "Another client signs in normally while Test Academy's database hangs");

// 7. Sweep: every direct fetch to Supabase's REST API in the built worker carries a time limit.
const src = readFileSync(W, "utf8"); const bare = [];
for (const mm of src.matchAll(/fetch\(([^\n]*?)\/rest\/v1\//g)) {
  const stmt = src.slice(mm.index, mm.index + 1500).split(/\);\s*\n|\}\);/)[0];
  if (!/signal|secDbLimit\(/.test(stmt)) bare.push(src.slice(0, mm.index).split("\n").length);
}
assert(bare.length === 0, "No Supabase fetch in the worker is without a time limit" + (bare.length ? " (lines " + bare.join(", ") + ")" : ""));

Date.now = realNow; clearInterval(keepAlive);
console.log("academy direct db time limits: all passed");
