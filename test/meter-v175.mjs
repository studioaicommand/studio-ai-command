// v175 Exact cost meter: every Claude call is priced at the exact model's rates (input, output, 5m and 1h cache
// writes, cache reads, web searches, Haiku's long-prompt rate), tagged with the job, and shown as cost per lead.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const close = (a, b) => Math.abs(a - b) < 1e-9;
let seq = 0;
const now = () => new Date().toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }], team_usage: [], team_actions: [], team_audit: [], agent_prospects: [{ id: "p1", created_at: now(), status: "replied", updated_at: now(), enrolled_at: now() }, { id: "p2", created_at: now(), status: "sent", enrolled_at: now() }] };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { let m = v.match(/^eq\.(.*)$/); if (m) return String(r[k] ?? "") === m[1]; m = v.match(/^gte\.(.*)$/); if (m) return String(r[k] ?? "") >= m[1]; return true; });
const J = (o, s = 200) => Response.json(o, { status: s });
let usage = null, model = "claude-sonnet-5-5";
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return J(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return J(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return J(rows); }
    return J([]); }
  if (u.includes("api.anthropic.com")) return J({ model: body.model, content: [{ type: "text", text: "Hello Ty." }], stop_reason: "end_turn", usage: usage || { input_tokens: 10, output_tokens: 5 } });
  if (u.includes("api.telegram.org")) return J({ ok: true, result: { message_id: 1 } });
  return new Response("", { status: 404 }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", PUBLIC_ORIGIN: O, TEAM_MODEL: "claude-sonnet-5-5" };
const call = async (path, b) => { const jobs = []; const r = await w.fetch(new Request(O + "/api/v1" + path, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil(p) { jobs.push(p); } }); const j = await r.json().catch(() => ({})); await Promise.all(jobs); await new Promise((r) => setTimeout(r, 30)); return j; };

usage = { input_tokens: 1000, output_tokens: 2000, cache_creation_input_tokens: 3000, cache_creation: { ephemeral_5m_input_tokens: 1000, ephemeral_1h_input_tokens: 2000 }, cache_read_input_tokens: 10000, server_tool_use: { web_search_requests: 3 } };
await call("/operator/chat", { message: "Hi" });
const rows = DB.team_usage.filter((r) => String(r.source).startsWith("meter:"));
const chat = rows.find((r) => r.source === "meter:command_chat" && r.model === "claude-sonnet-5-5");
const want = (1000 * 2 + 2000 * 10 + 1000 * 2.5 + 2000 * 4 + 10000 * 0.1) / 1e6 + 3 * 0.01;
assert(chat, "A chat with Command is metered and tagged as Command chat (" + rows.map((r) => r.source + "/" + r.model).join(", ") + ")");
assert(close(chat.cost_usd, Math.round(want * 1e6) / 1e6) && chat.input_tokens === 1000 && chat.output_tokens === 2000 && chat.cache_write_tokens === 3000 && chat.cache_read_tokens === 10000 && chat.web_searches === 3, "Sonnet 5.5 is priced exactly: input, output, 5m and 1h cache writes, cache reads and web searches (US$" + chat.cost_usd + ")");
assert(close(chat.cost_aud, Math.round(want * 1.55 * 1e6) / 1e6), "And converted to AUD at the set rate");
assert(!DB.team_usage.some((r) => !String(r.source).startsWith("meter:") && +r.cost_aud > 0), "Older cost logs no longer add their own estimate, so nothing is counted twice");
const src = (await import("fs")).readFileSync(W, "utf8");
const g = new Function(src.match(/var METER_PRICES = [\s\S]*?\n\];/)[0] + "\nvar METER_WEB_SEARCH_USD = 10 / 1000;\n" + src.match(/function meterRates[\s\S]*?\n}\n/)[0] + src.match(/function meterCost[\s\S]*?\n}\n/)[0] + "return meterCost;")();
const haiku = g("claude-haiku-5-5", { input_tokens: 1000, output_tokens: 1000 });
assert(close(haiku.usd, (1000 * 0.1 + 1000 * 0.5) / 1e6), "Haiku 5.5 short prompts: US$0.10 in and US$0.50 out per million");
const haikuLong = g("claude-haiku-5-5", { input_tokens: 150000, output_tokens: 1000 });
assert(close(haikuLong.usd, (150000 * 0.5 + 1000 * 2.5) / 1e6), "Haiku 5.5 prompts over 100,000 tokens use the higher rate");
const opus = g("claude-opus-5-5", { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6 });
assert(close(opus.usd, 4 + 20 + 0.2), "Opus 5.5: US$4 in, US$20 out, US$0.20 cache read per million");
const costs = await call("/team/costs?days=30");
const X = costs.exact || {};
assert(X.rows >= 1 && X.by_model["claude-sonnet-5-5"] && X.by_model["claude-sonnet-5-5"].rates.input === 2 && X.by_stage.command_chat, "The Costs screen gets exact figures by model (with the rates used) and by job");
assert(X.per_lead && "finding_per_researched_lead" in X.per_lead && "acquisition_per_reply" in X.per_lead, "And cost per lead found, per contacted, per reply, per booked call and per client");
assert(/Exact AI costs/.test(src) && /By model/.test(src), "The app shows the exact costs section");
console.log("v175 exact cost meter: all passed");
process.exit(0);
