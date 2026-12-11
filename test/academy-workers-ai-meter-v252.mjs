// v252 Test Academy: Workers AI text answers (the free model tried first for short structured jobs, FREE_AI_MODEL) and
// memory embeddings (bge-base, the meaning search index) count toward a client's AI allowance and stop at the hard
// monthly limit, like every other AI call. They are written to that Command's own usage (Workers AI's own token counts
// when it gives them, otherwise about 4 characters a token, at Cloudflare's listed rates or the CF_* overrides). Past
// the hard limit no Workers AI call goes out, the memory index waits without losing its place, and Studio is metered
// but never stopped. Workers AI, Vectorize, OpenAI, Telegram, Anthropic and Supabase are all mocked.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = () => new Date().toISOString();
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; const cf = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true; if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(String(r[k] ?? "")); return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.openai.com")) { if (u.endsWith("/v1/audio/speech")) return new Response(new Uint8Array([79, 103, 103, 83]), { headers: { "content-type": "audio/ogg" } }); return Response.json({}); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "tool_use", id: "t1", name: "save_script", input: { script: "Welcome back, all is well.", headline: "All good" } }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?v252c")).default, studio = (await import(W + "?v252s")).default;
const SCRIPT = { script: "Welcome back. Three enquiries came in and replies are waiting for you.", headline: "Welcome back" };
let usage = { prompt_tokens: 1200, completion_tokens: 80 };
const AI = { async run(model, inp) {
  cf.push({ model, inp });
  if (/bge/.test(model)) return { shape: [inp.text.length, 768], data: inp.text.map(() => new Array(768).fill(0.01)) };
  if (/llama/.test(model)) return usage ? { response: SCRIPT, usage } : { response: SCRIPT };
  return new Uint8Array([79, 103, 103, 83, 1]);
} };
const vec = []; const MEMORY_INDEX = { async upsert(items) { vec.push(...items); return { count: items.length }; }, async query() { return { matches: [] }; } };
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ef".repeat(24), SEAL_KEY: "e".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://academy.test", AI, MEMORY_INDEX };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "f".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "fake-openai-test", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app", AI, MEMORY_INDEX };
const settle = async () => { for (let i = 0; i < 3; i++) { const w = waits.splice(0); await Promise.all(w); await new Promise((r) => setTimeout(r, 20)); } };
const go = async (w, env, origin, key, path, b) => { const r = await w.fetch(new Request(origin + path, { method: b != null ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b == null ? undefined : JSON.stringify(b) }), env, ctx); const t = await r.text(); await settle(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j }; };
const meterRows = (DB, re) => (DB.team_usage || []).filter((r) => re.test(r.model || "") && String(r.source).startsWith("meter:"));
const near = (a, b) => Math.abs(+a - b) < 1e-6 + 1e-12; // the meter stores US$ to 6 decimals
const llama = () => cf.filter((x) => /llama/.test(x.model)), bge = () => cf.filter((x) => /bge/.test(x.model));
// Away mode switched off at once = the welcome-back voice note, whose script the free Workers AI model writes first.
const welcomeBack = async (w, env, origin, key) => { await go(w, env, origin, key, "/api/v1/team/away", { until: new Date(Date.now() + 2 * 36e5).toISOString() }); return go(w, env, origin, key, "/api/v1/team/away", { off: true }); };

await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", modules: {} });
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];

// 1. A Workers AI text answer is written to the client's own usage, priced from Workers AI's own token counts.
let r = await welcomeBack(client, envC, "https://academy.test", "academy-key");
assert(r.s === 200 && r.j.ok && llama().length === 1, "The welcome-back note asks the free Workers AI model first (" + r.t.slice(0, 120) + ")");
let rows = meterRows(C, /llama/);
assert(rows.length === 1 && rows[0].model === "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "It is written to the client's own usage by the meter with the Workers AI model (" + JSON.stringify(rows.map((x) => [x.source, x.model])) + ")");
assert(near(rows[0].cost_usd, (1200 * 0.293 + 80 * 2.253) / 1e6), "...at Cloudflare's listed rates for the tokens Workers AI reports (US$" + rows[0].cost_usd + ")");
assert(+rows[0].cost_aud > +rows[0].cost_usd, "...and counted in A$ toward the allowance (A$" + rows[0].cost_aud + ")");
assert(!meterRows(S, /llama/).length, "Nothing lands in Studio's database");

// 2. Without token counts it is estimated at about 4 characters a token; the rates can be set without a code change.
usage = null; cf.length = 0;
r = await welcomeBack(client, { ...envC, CF_LLM_USD_PER_M_IN: "1", CF_LLM_USD_PER_M_OUT: "10" }, "https://academy.test", "academy-key");
rows = meterRows(C, /llama/);
const sent = llama()[0].inp.messages.reduce((a, m) => a + String(m.content).length, 0);
const est = (Math.ceil(sent / 4) * 1 + Math.ceil(JSON.stringify(SCRIPT).length / 4) * 10) / 1e6;
assert(rows.length === 2 && near(rows[1].cost_usd, est), "An answer with no token counts is estimated from its length at the set rates (US$" + rows[1].cost_usd + " vs " + est + ")");

// 3. Memory embeddings (the hourly Memory index) are metered by length too.
C.team_memory = [{ id: "m1", fact: "Tess prefers replies signed from the Academy team.", created_at: now(), category: "preference" }, { id: "m2", fact: "Beginners course starts on Mondays.", created_at: now(), category: "fact" }];
cf.length = 0;
await client.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envC, ctx); await settle();
assert(bge().length >= 1 && vec.some((v) => v.id === "m:m1"), "The hourly Memory index embeds the client's memories (" + bge().length + " embedding calls)");
rows = meterRows(C, /bge/);
const chars = bge()[0].inp.text.reduce((a, t) => a + t.length, 0);
assert(rows.length >= 1 && rows[0].model === "@cf/baai/bge-base-en-v1.5" && near(rows[0].cost_usd, Math.ceil(chars / 4) * 0.067 / 1e6), "Each embedding call is written to the client's usage at US$0.067 per million tokens (" + JSON.stringify(rows.map((x) => [x.model, x.cost_usd])) + ")");
assert(!meterRows(S, /bge/).length, "...and nothing lands in Studio's database");

// 4. Past the hard limit: no Workers AI text answer, no embedding, the index keeps its place, nothing errors.
C.team_usage.push({ id: "big", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 400 });
await client.scheduled({ scheduledTime: Date.parse("2026-12-10T01:30:00Z") }, envC, ctx); await settle();
const fu = (C.team_settings.find((x) => x.key === "fair_use_status") || {}).value || {};
assert(fu.hard === true, "The client's hard AI limit is reached (A$" + fu.spend_aud + ")");
globalThis.__sfHardStop = null; cf.length = 0; vec.length = 0;
const curBefore = JSON.stringify((C.team_settings.find((x) => x.key === "mem_vec") || {}).value || null);
assert(curBefore !== "null" && /"total":[1-9]/.test(curBefore), "The index remembers its place (" + curBefore.slice(0, 120) + ")");
const nBefore = meterRows(C, /llama|bge/).length;
r = await welcomeBack(client, envC, "https://academy.test", "academy-key");
assert(r.s === 200 && !llama().length, "Past the hard limit the welcome-back note never reaches Workers AI (" + r.t.slice(0, 100) + ")");
C.team_memory.push({ id: "m3", fact: "Retreat in March is fully booked.", created_at: now(), category: "fact" });
globalThis.__sfHardStop = null;
await client.scheduled({ scheduledTime: Date.parse("2026-12-10T02:00:00Z") }, envC, ctx); await settle();
assert(!bge().length && !vec.length, "...and the hourly Memory index makes no embedding calls (" + bge().length + ")");
assert(JSON.stringify((C.team_settings.find((x) => x.key === "mem_vec") || {}).value || null) === curBefore, "...and keeps its place, so memory m3 is indexed once the allowance resets");
assert(!vec.some((v) => v.id === "m:m3"), "...memory m3 is not indexed while the limit holds");
assert(meterRows(C, /llama|bge/).length === nBefore, "...and nothing new is booked to Workers AI");
const ch = (C.team_settings.find((x) => x.key === "cron_health") || {}).value || {};
const memJob = JSON.stringify(ch).match(/Memory index[^}]*}/);
assert(!memJob || !/"ok":false|error/i.test(memJob[0]), "The paused Memory index isn't counted as a failing job (" + (memJob ? memJob[0].slice(0, 120) : "not listed") + ")");

// 5. Studio's own Command: metered, never stopped by a client's limit; rows stay in Studio's database.
usage = { prompt_tokens: 500, completion_tokens: 40 }; cf.length = 0;
S.team_usage = [{ id: "s1", created_at: now(), source: "meter:command_chat", model: "claude-sonnet-5-5", cost_aud: 900 }];
await studio.scheduled({ scheduledTime: Date.parse("2026-12-10T01:00:00Z") }, envS, ctx); await settle();
globalThis.__sfHardStop = null; cf.length = 0;
const cBefore = meterRows(C, /llama|bge/).length;
r = await welcomeBack(studio, envS, "https://studioflowandsystems.app", "studio-key");
assert(r.j.ok && llama().length === 1, "Studio's own Workers AI answer is never stopped (" + r.t.slice(0, 100) + ")");
assert(meterRows(S, /llama/).length === 1 && near(meterRows(S, /llama/)[0].cost_usd, (500 * 0.293 + 40 * 2.253) / 1e6), "...and is metered in Studio's database");
assert(meterRows(C, /llama|bge/).length === cBefore, "...and nothing lands in the client's database");

// 6. The pricing helpers: token counts win; zero or junk rates fall back to the listed ones.
const src = (await import("fs")).readFileSync(W.replace(/\?.*$/, ""), "utf8");
const grab = (name) => src.match(new RegExp("function " + name + "[\\s\\S]*?\\n}\\n"))[0];
const fns = new Function(grab("cfRate") + grab("cfTok") + grab("cfLlmCost") + grab("cfEmbedCost") + "return { cfLlmCost, cfEmbedCost };")();
assert(near(fns.cfLlmCost({}, 99999, { response: "x", usage: { prompt_tokens: 10, completion_tokens: 0 } }), 10 * 0.293 / 1e6), "Workers AI's own token counts win over the length estimate");
assert(near(fns.cfLlmCost({ CF_LLM_USD_PER_M_IN: "junk", CF_LLM_USD_PER_M_OUT: "-1" }, 400, "abcd"), (100 * 0.293 + 1 * 2.253) / 1e6), "Junk or negative rates fall back to the listed ones");
assert(near(fns.cfEmbedCost({ CF_EMBED_USD_PER_M: "0.5" }, 4000), 1000 * 0.5 / 1e6), "The embedding rate can be set");
console.log("academy workers ai meter v252: all passed");
process.exit(0);
