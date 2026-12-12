// v269 Test Academy: Command's background and scheduled work names the client's owner, never Ty (SHOULD 52j).
// A Sydney Test Academy (owner Tess) and Studio's own Command, each its own database and bot:
//  - on the client copy every tool description Claude is given (work_in_background, publish_report, save_playbook,
//    schedule_task and the rest) says Tess where Studio's says Ty; tool names and input schemas are unchanged
//  - a scheduled job on the real hourly run is briefed "Tess isn't watching", never "Ty isn't watching"
//  - Studio's own Command is unchanged (Ty, in its tools and its job briefing)
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-14T10:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);

const DBS = { "sb-syd.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const tg = { syd: [], studio: [] }; let seq = 0; let script = [];
const calls = { syd: [], studio: [] };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
let who = "syd";
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] });
  if (u.includes("api.telegram.org")) { tg[u.includes("fake-tg-syd") ? "syd" : "studio"].push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 + seq++ } }); }
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body?.system || "");
    if (/You check an assistant's reply/.test(sys)) return text("OK");
    const names = (body?.tools || []).map((t) => t.name);
    if (names.includes("work_in_background")) {
      calls[who].push(body);
      const next = script.shift();
      if (next) return Response.json({ content: [{ type: "tool_use", id: "tu" + (++seq), name: next[0], input: next[1] }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
      return text("Done: 2 new enquiries.");
    }
    return text(JSON.stringify({ learn: [], forget: [] }));
  }
  return Response.json({}); };
globalThis.caches = undefined;

const syd = (await import(W + "?on-syd")).default, studio = (await import(W + "?on-studio")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envT = { ...base, STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps) => { script = steps.slice(); const r = await go(w, env, "/api/v1/operator/chat", { message }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply }; };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const tool = (body, name) => (body?.tools || []).find((t) => t.name === name) || {};
const descs = (body) => (body?.tools || []).filter((t) => t.input_schema || t.description).map((t) => JSON.stringify({ d: t.description, s: t.input_schema })).join("\n");
const lastUser = (body) => { const m = body?.messages?.find((x) => x.role === "user"); return typeof m?.content === "string" ? m.content : JSON.stringify(m?.content || ""); };

assert((await go(syd, envS, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Sydney Test Academy is set up (owner Tess)");

// 1. Client copy: the tools Claude is given name Tess, never Ty.
who = "syd";
let c = await chat(syd, envS, "Every weekday at 8am check for new enquiries", [["schedule_task", { task: "Check for new enquiries", first_run: "2026-12-15T08:00", repeat: "weekdays" }]]);
assert(c.status === 200 && calls.syd.length, "Tess's Command chat answers with the agent tools");
const b0 = calls.syd[0];
assert(/goes to Tess on Telegram/.test(tool(b0, "work_in_background").description) && /Tess says 'do it in the background'/.test(tool(b0, "work_in_background").description), "work_in_background says the result goes to Tess (" + tool(b0, "work_in_background").description.slice(80, 160) + ")");
assert(/plans Tess will keep or share/.test(tool(b0, "publish_report").description), "publish_report says plans Tess will keep or share");
assert(/when Tess explains/.test(tool(b0, "save_playbook").description), "save_playbook says when Tess explains");
assert(!/\bTy\b|Ty's|Ty Brazel|Studio AI Command/.test(descs(b0)), "No tool description or schema on Tess's Command mentions Ty or Studio AI Command");
const studioNames = (await (async () => { who = "studio"; await chat(studio, envT, "Every day at 8am check enquiries", [["schedule_task", { task: "Studio enquiries", first_run: "2026-12-15T08:00", repeat: "daily" }]]); return calls.studio[0]; })());
assert(JSON.stringify(b0.tools.map((t) => [t.name, Object.keys(t.input_schema?.properties || {})]).filter(([n]) => ["work_in_background", "schedule_task", "publish_report"].includes(n))) === JSON.stringify(studioNames.tools.map((t) => [t.name, Object.keys(t.input_schema?.properties || {})]).filter(([n]) => ["work_in_background", "schedule_task", "publish_report"].includes(n))), "Tool names and their inputs are the same on both Commands (only the wording changes)");
assert(b0.tools.some((t) => t.cache_control), "The prompt-cache marker on the tools is kept on the client copy");

// 2. Studio's own Command is unchanged.
assert(/goes to Ty on Telegram/.test(tool(studioNames, "work_in_background").description) && /plans Ty will keep/.test(tool(studioNames, "publish_report").description), "Studio's own tools still say Ty");

// 3. The scheduled job on the real hourly run: Tess isn't watching.
calls.syd.length = 0; calls.studio.length = 0;
who = "syd"; await hour(syd, envS, "2026-12-14T21:00:00Z"); // 8am Sydney
const jobS = calls.syd.find((b) => /Scheduled job/.test(lastUser(b)));
assert(jobS && /Tess isn't watching/.test(lastUser(jobS)) && !/\bTy\b/.test(lastUser(jobS)), "Tess's scheduled job is briefed 'Tess isn't watching', never Ty");
assert(!/\bTy\b/.test(descs(jobS)), "The scheduled job's tools never mention Ty either");
assert(tg.syd.some((t) => /Scheduled: <\/b>Check for new enquiries/.test(t)) && !tg.studio.some((t) => /new enquiries/.test(t)), "The result goes to Tess's own Telegram only");
who = "studio"; await hour(studio, envT, "2026-12-14T22:00:00Z"); // 8am Brisbane
const jobT = calls.studio.find((b) => /Scheduled job/.test(lastUser(b)));
assert(jobT && /Ty isn't watching/.test(lastUser(jobT)), "Studio's own scheduled job is still briefed 'Ty isn't watching'");

assert(!JSON.stringify(DBS["sb-syd.test"]).includes("Studio enquiries") && !JSON.stringify(DBS["sb-studio.test"]).includes("Check for new enquiries"), "Each Command's jobs stay in its own database");
console.log("academy owner name: all passed");
process.exit(0);
