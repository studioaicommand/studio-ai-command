// v215 Test Academy: every GoHighLevel call has a time limit, and short-lived trouble is retried (SHOULD 5b).
// Reads (the inbox sweep's conversation search) retry once on a 5xx, a network error or a timeout, and up to
// twice on 429 (honouring Retry-After). A customer message send is retried only on 429 (GHL turned it away),
// never on a 5xx or a timeout, so a customer never gets the same message twice. A 401 is never retried.
// When one client's GHL keeps failing, retries pause for that account only: another client still gets its retry.
import { fileURLToPath } from "node:url";
const W = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_memory: [] });
const DBS = { "sb-academy.test": mkDB(), "sb-other.test": mkDB() };
// Faults per GHL location: a queue of what the next search / send requests do.
const plan = { "loc-academy": [], "loc-other": [] };
const hits = { "loc-academy": [], "loc-other": [] };
const sent = []; let seq = 0, sawSignal = true;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const fault = (f, signal) => {
  if (f === "net") throw new TypeError("fetch failed");
  if (f === "hang") return new Promise((_, rej) => signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))));
  if (f === "500") return new Response(JSON.stringify({ message: "upstream error" }), { status: 500 });
  if (f === "503") return new Response(JSON.stringify({ message: "unavailable" }), { status: 503 });
  if (f === "401") return new Response(JSON.stringify({ message: "Invalid JWT" }), { status: 401 });
  if (f === "429") return new Response(JSON.stringify({ message: "Too many requests" }), { status: 429, headers: { "retry-after": "1" } });
  return null;
};
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/(sb-[a-z]+\.test)\/rest\/v1\//) || [])[1];
  if (host) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (!init.signal) sawSignal = false;
    if (/\/contacts\/c1(\?|$)/.test(u) && m === "GET") return Response.json({ contact: { id: "c1", firstName: "Sam", tags: [] } }); // v315 R26b: a customer send checks the contact right before it goes
    const loc = /fake-ghl-other/.test(String(init.headers?.Authorization || "")) ? "loc-other" : "loc-academy";
    const isSearch = u.includes("/conversations/search"), isSend = u.includes("/conversations/messages") && m === "POST";
    if (isSearch || isSend) {
      hits[loc].push(isSearch ? "search" : "send");
      const r = fault(plan[loc].shift(), init.signal); if (r) return r;
      if (isSend) { sent.push({ loc, body }); return Response.json({ messageId: "m" + sent.length }); }
      return Response.json({ conversations: [] });
    }
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a" };
const academy = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl-academy", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test", GHL_TIMEOUT_MS: "300" };
const other = { ...base, STUDIO_TEST_KEY: "other-key", FLEET_TOKEN: "ef".repeat(24), SUPABASE_URL: "https://sb-other.test", TELEGRAM_BOT_TOKEN: "fake-other-bot", GHL_TOKEN: "fake-ghl-other", GHL_LOCATION_ID: "loc-other", PUBLIC_ORIGIN: "https://other-client.test" };
const call = async (env, path, b) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
let clock = Date.now(); const realNow = Date.now; Date.now = () => clock;
const A = "loc-academy", O = "loc-other";
const reset = (l) => { hits[l].length = 0; plan[l].length = 0; };
const sweep = (env) => call(env, "/api/v1/team/inbox-sweep", {});
const sweepOk = (r) => r.s === 200 && !r.j.error;

assert((await call(academy, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "Test Academy client copy is set up");
assert((await call(other, "/api/v1/team/instance", { business_name: "Other Client", owner_name: "Olive Other", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "A second client copy is set up");

// READS
reset(A); plan[A].push("503");
let r = await sweep(academy);
assert(sweepOk(r) && hits[A].length === 2, "Inbox sweep: a GHL read that gets a 503 once is retried and succeeds");
assert(sawSignal, "Every GoHighLevel call carries a time limit");

clock += 120e3; reset(A); plan[A].push("hang");
let t0 = realNow(); r = await sweep(academy);
assert(sweepOk(r) && hits[A].length === 2 && realNow() - t0 < 5000, "A GHL read that hangs is cut off at the time limit and retried (not forever)");

clock += 120e3; reset(A); plan[A].push("net");
r = await sweep(academy);
assert(sweepOk(r) && hits[A].length === 2, "A network error on a read is retried once");

clock += 120e3; reset(A); plan[A].push("429", "429");
t0 = realNow(); r = await sweep(academy);
assert(sweepOk(r) && hits[A].length === 3, "A busy (429) GHL is retried up to twice for a read");
assert(realNow() - t0 >= 1500, "and Retry-After is honoured (waited ~1s each time)");

clock += 120e3; reset(A); plan[A].push("401");
r = await sweep(academy);
assert(r.j.error && /401/.test(r.j.error) && hits[A].length === 1, "An expired key (401) is not retried and still shows as a failure");

// WRITES: approving a customer reply
const card = (db, id, msg) => DBS[db].team_actions.push({ id, type: "ghl_sms", status: "pending", department: "head_of_sales", title: "Reply to Sam", params: { contact_id: "c1", message: msg }, created_at: new Date().toISOString() });
clock += 120e3; reset(A); sent.length = 0; plan[A].push("500");
card("sb-academy.test", "w1", "Hi Sam, class is Monday.");
r = await call(academy, "/api/v1/team/actions/w1/approve", {});
assert(hits[A].filter((x) => x === "send").length === 1 && !sent.length, "A send that gets a 500 is NOT retried (it may have gone through)");
assert(r.s >= 400 && DBS["sb-academy.test"].team_actions.find((a) => a.id === "w1").status !== "done", "and the owner sees it failed instead of 'sent'");

clock += 120e3; reset(A); sent.length = 0; plan[A].push("hang");
card("sb-academy.test", "w2", "Hi Jo, yes we have room.");
t0 = realNow(); r = await call(academy, "/api/v1/team/actions/w2/approve", {});
assert(hits[A].filter((x) => x === "send").length === 1 && realNow() - t0 < 5000, "A send that hangs is cut off and NOT sent again");

clock += 120e3; reset(A); sent.length = 0; plan[A].push("429");
card("sb-academy.test", "w3", "Hi Kim, see you Tuesday.");
r = await call(academy, "/api/v1/team/actions/w3/approve", {});
assert(r.s === 200 && sent.length === 1 && hits[A].filter((x) => x === "send").length === 2, "A send GHL turned away (429) is retried and the customer gets it exactly once");
assert(DBS["sb-academy.test"].team_actions.find((a) => a.id === "w3").status === "done", "and the card is marked done");

// TROUBLE PAUSE, PER ACCOUNT
clock += 120e3; reset(A); plan[A].push("503", "503");
r = await sweep(academy);
assert(r.j.error && hits[A].length === 2, "GHL that keeps failing: one retry, then a clear failure");
clock += 10e3; reset(A); plan[A].push("503");
r = await sweep(academy);
assert(r.j.error && hits[A].length === 1, "For the next minute that account fails fast instead of waiting on retries");
reset(O); plan[O].push("503");
r = await sweep(other);
assert(sweepOk(r) && hits[O].length === 2, "Another client's GHL still gets its retry (one client's trouble never slows another)");
assert(!sent.some((x) => x.loc === O), "Nothing was sent from the other client's account");
clock += 61e3; reset(A); plan[A].push("503");
r = await sweep(academy);
assert(sweepOk(r) && hits[A].length === 2, "After the pause, retries come back for that account");

Date.now = realNow;
console.log("academy GHL retry: all passed");
