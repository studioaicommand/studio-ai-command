// v157: after several lookups, Command's chat must always answer from what it found, never "didn't write a result".
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const DB = { team_settings: [], team_actions: [], team_audit: [], team_memory: [], team_threads: [], team_messages: [], team_usage: [], team_reports: [], team_jobs: [] };
const reqs = [];
let mode = "empty";
const text = (t, stop = "end_turn") => Response.json({ content: t ? [{ type: "text", text: t }] : [], stop_reason: stop, usage: { input_tokens: 5, output_tokens: 5 } });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t);
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); t.push(...rows); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.anthropic.com")) { const names = (body.tools || []).map((t) => t.name);
    if (!names.includes("team_jobs")) return text(JSON.stringify({ learn: [], forget: [] }));
    reqs.push(body);
    const last = body.messages[body.messages.length - 1];
    if (body.tool_choice && body.tool_choice.type === "none") return text(mode === "empty" ? "Outreach this week: 0 of 20 booked. 3 emails approved." : "and 2 replies so far.");
    if (Array.isArray(last.content) && last.content.some((c) => c.type === "tool_result")) return mode === "empty" ? text("", "end_turn") : text("So far: 12 emails sent,", "max_tokens");
    return Response.json({ content: [{ type: "tool_use", id: "t" + reqs.length, name: "team_jobs", input: {} }], stop_reason: "tool_use", usage: { input_tokens: 5, output_tokens: 5 } }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", PUBLIC_ORIGIN: O };
const call = (path, b) => w.fetch(new Request(O + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: JSON.stringify(b) }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));

let r = await call("/api/v1/operator/chat", { message: "How is outreach going this week?" });
const fin = reqs.at(-1);
assert(r.s === 200 && /0 of 20 booked/.test(r.j.reply) && !/didn't write a result/.test(r.j.reply), "After lookups with an empty reply, Command asks once more and answers (" + String(r.j.reply).slice(0, 60) + ")");
assert(fin.tool_choice?.type === "none" && /using only the results you already have/.test(JSON.stringify(fin.messages.at(-1))), "The retry turns tools off and asks for the answer from what it already has");
assert(reqs[0].max_tokens >= 4000, "Command has room for a long answer");
mode = "cut"; reqs.length = 0;
r = await call("/api/v1/operator/chat", { message: "And replies?" });
assert(/12 emails sent,\s*and 2 replies/.test(r.j.reply), "An answer cut off mid-way is finished, not lost (" + String(r.j.reply).slice(0, 60) + ")");
console.log("v157 chat answers: all passed");
process.exit(0);
