// v263 Test Academy: Command's own scheduled jobs, research and AI day follow the client's own time zone (SHOULD 52h, first part).
// A Sydney Test Academy and a Perth Test Academy (each its own Command, database, bot) and Studio's own Command:
//  - schedule_task is described in the client's place ("Sydney time"), "8am" means 8am THEIR time, the reply and the
//    job list say "Sydney", and the job runs on the real hourly run at 8am their time (Studio: Brisbane, as before)
//  - a weekday job skips the client's own weekend, and a daily 8am job stays at 8am when Sydney's daylight saving ends
//  - research_in_parallel's researchers are told the client's date and city
//  - a published report page carries the client's product name, never "Studio AI Command"
//  - the background AI daily cap counts from midnight in the client's zone (Studio: Brisbane midnight)
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-14T10:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);

const DBS = { "sb-syd.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-per.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const tg = { syd: [], per: [], studio: [] }; let seq = 0; let script = [], results = [], lastTools = null; const research = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] });
  if (u.includes("api.telegram.org")) { const who = u.includes("fake-tg-syd") ? "syd" : u.includes("fake-tg-per") ? "per" : "studio"; tg[who].push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 + seq++ } }); }
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body?.system || "");
    if (/careful researcher/.test(sys)) { research.push(body); return text("Answer.\nSources: https://example.com"); }
    if (/You check an assistant's reply/.test(sys)) return text("OK");
    const names = (body?.tools || []).map((t) => t.name), last = body?.messages?.at(-1);
    if (names.includes("schedule_task")) {
      lastTools = body.tools;
      if (Array.isArray(last?.content)) for (const c of last.content) if (c.type === "tool_result") results.push(JSON.parse(typeof c.content === "string" ? c.content : c.content[0].text));
      const next = script.shift();
      if (next) return Response.json({ content: [{ type: "tool_use", id: "tu" + (++seq), name: next[0], input: next[1] }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
      return text("2 new enquiries.");
    }
    return text(JSON.stringify({ learn: [], forget: [] }));
  }
  return Response.json({}); };
globalThis.caches = undefined;

const syd = (await import(W + "?sl-syd")).default, per = (await import(W + "?sl-per")).default, studio = (await import(W + "?sl-studio")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envP = { ...base, STUDIO_TEST_KEY: "fake-per-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-per.test", TELEGRAM_BOT_TOKEN: "fake-tg-per", TELEGRAM_CHAT_ID: "8", GHL_LOCATION_ID: "loc-per", PUBLIC_ORIGIN: "https://test-academy-perth.test" };
const envT = { ...base, STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps) => { script = steps.slice(); results = []; const r = await go(w, env, "/api/v1/operator/chat", { message }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply, results }; };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const jobs = (db) => (DBS[db].team_settings.find((x) => x.key === "cmd_schedules") || {}).value;
const desc = (name, prop) => { const t = (lastTools || []).find((x) => x.name === name); return prop ? JSON.stringify(t?.input_schema?.properties?.[prop] || {}) : t?.description || ""; };
const iso = (t) => new RD(t).toISOString();

assert((await go(syd, envS, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Sydney Test Academy is set up (no time zone: Sydney)");
assert((await go(per, envP, "/api/v1/team/instance", { business_name: "Test Academy Perth", owner_name: "Pat Perth", owner_first: "Pat", timezone: "Australia/Perth", modules: {} })).status === 200, "Perth Test Academy is set up on Australia/Perth");

// 1. Sydney: "every weekday at 8am" means 8am Sydney time (Tue 15 Dec 8am AEDT = Mon 14 Dec 21:00Z).
let c = await chat(syd, envS, "Every weekday at 8am check for new enquiries", [["schedule_task", { task: "Check for new enquiries", first_run: "2026-12-15T08:00", repeat: "weekdays" }], ["list_scheduled_tasks", {}]]);
assert(c.status === 200, "Sydney owner's Command chat answers");
assert(/Sydney time/.test(desc("schedule_task")) && !/Brisbane/.test(desc("schedule_task")) && /Sydney local date/.test(desc("schedule_task", "first_run")), "schedule_task is described in Sydney time, never Brisbane");
const r0 = c.results[0];
assert(r0?.ok && r0.starts === "2026-12-15 08:00 Sydney", "The reply says it starts 2026-12-15 08:00 Sydney (" + r0?.starts + ")");
let j = jobs("sb-syd.test").find((x) => /new enquiries/.test(x.task));
assert(iso(j.next_at) === "2026-12-14T21:00:00.000Z", "8am is saved as 8am Sydney daylight time (21:00Z), not 8am Brisbane (" + iso(j.next_at) + ")");
assert(c.results[1]?.jobs?.[0]?.next === "2026-12-15 08:00 Sydney", "The job list shows the next run in Sydney time (" + c.results[1]?.jobs?.[0]?.next + ")");

// 2. It runs at 8am Sydney on the real hourly run, not at Brisbane's 8am.
await hour(syd, envS, "2026-12-14T20:00:00Z"); // 7am Sydney
assert(!tg.syd.some((t) => /Scheduled: <\/b>Check for new enquiries/.test(t)), "Nothing at 7am Sydney");
await hour(syd, envS, "2026-12-14T21:00:00Z"); // 8am Sydney, 7am Brisbane
assert(tg.syd.some((t) => /Scheduled: <\/b>Check for new enquiries/.test(t)), "The job runs at 8am Sydney and reports to the Sydney owner's Telegram");
j = jobs("sb-syd.test").find((x) => /new enquiries/.test(x.task));
assert(iso(j.next_at) === "2026-12-15T21:00:00.000Z", "Next run: Wednesday 8am Sydney (" + iso(j.next_at) + ")");
await hour(syd, envS, "2026-12-17T21:00:00Z"); // Fri 18 Dec 8am Sydney
j = jobs("sb-syd.test").find((x) => /new enquiries/.test(x.task));
assert(iso(j.next_at) === "2026-12-20T21:00:00.000Z", "After Friday's run the next is Monday 8am Sydney: the client's own weekend is skipped (" + iso(j.next_at) + ")");

// 3. A daily 8am job stays at 8am when Sydney's daylight saving ends (Sun 4 Apr 2027).
NOW = Z("2027-04-01T10:00:00Z");
c = await chat(syd, envS, "Every day at 8am send me the bookings", [["schedule_task", { task: "Bookings summary", first_run: "2027-04-03T08:00", repeat: "daily" }]]);
j = jobs("sb-syd.test").find((x) => /Bookings summary/.test(x.task));
assert(iso(j.next_at) === "2027-04-02T21:00:00.000Z", "Sat 3 Apr 8am Sydney is 21:00Z (daylight time)");
await hour(syd, envS, "2027-04-02T21:00:00Z");
j = jobs("sb-syd.test").find((x) => /Bookings summary/.test(x.task));
assert(iso(j.next_at) === "2027-04-03T22:00:00.000Z", "Sun 4 Apr: still 8am Sydney after daylight saving ends (22:00Z), not 7am (" + iso(j.next_at) + ")");
assert(!tg.syd.some((t) => /Brisbane/.test(t)), "Nothing the Sydney owner was told says Brisbane");

// 4. Perth's 8am is Perth's.
NOW = Z("2026-12-14T10:00:00Z");
c = await chat(per, envP, "Tomorrow at 8am check the diary", [["schedule_task", { task: "Check the diary", first_run: "2026-12-15T08:00" }]]);
assert(/Perth time/.test(desc("schedule_task")) && c.results[0]?.starts === "2026-12-15 08:00 Perth", "Perth: described and confirmed in Perth time (" + c.results[0]?.starts + ")");
assert(iso(jobs("sb-per.test")[0].next_at) === "2026-12-15T00:00:00.000Z", "Perth: 8am is 8am Perth (00:00Z)");

// 5. Studio's own Command is unchanged: Brisbane.
c = await chat(studio, envT, "Tomorrow at 8am check enquiries", [["schedule_task", { task: "Studio enquiries", first_run: "2026-12-15T08:00", repeat: "daily" }]]);
assert(/Brisbane time/.test(desc("schedule_task")) && c.results[0]?.starts === "2026-12-15 08:00 Brisbane", "Studio: still described and confirmed in Brisbane time");
assert(iso(jobs("sb-studio.test").find((x) => /Studio enquiries/.test(x.task)).next_at) === "2026-12-14T22:00:00.000Z", "Studio: 8am Brisbane (22:00Z), as before");

// 6. Research and report pages on the client copy.
NOW = Z("2026-12-14T20:00:00Z"); // Tue 7am Sydney, Tue 6am Brisbane, Tue 4am Perth
c = await chat(syd, envS, "Research two things", [["research_in_parallel", { questions: ["Yoga studios near Bondi", "Average class size"] }]]);
const rs = research.at(-1);
assert(research.length >= 2 && /Today is 2026-12-15 \(Sydney\)/.test(JSON.stringify(rs.system)) && rs.tools[0].user_location.city === "Sydney" && rs.tools[0].user_location.timezone === "Australia/Sydney", "Researchers are told Sydney's date and search from Sydney");
let url = "";
c = await chat(syd, envS, "Put it in a report", [["publish_report", { title: "Bondi studios", markdown: "# Bondi\n\n- one" }]]);
url = c.results[0]?.url || "";
const page = await syd.fetch(new Request(url), envS, ctx); const html = await page.text();
assert(page.status === 200 && /Prepared by Test Academy Command/.test(html) && !/Studio AI/.test(html) && /Sydney time/.test(html), "The client's report page says Prepared by Test Academy Command, in Sydney time");
const pageT = await (async () => { const cc = await chat(studio, envT, "Report", [["publish_report", { title: "Studio report", markdown: "x" }]]); return (await studio.fetch(new Request(cc.results[0].url), envT, ctx)).text(); })();
assert(/Prepared by Studio AI Command/.test(pageT) && !/Brisbane time/.test(pageT), "Studio's own report page is unchanged");

// 7. The background AI daily cap's day starts at the client's midnight.
const usage = [{ created_at: "2026-12-14T12:30:00.000Z", cost_usd: 5, source: "t" }, { created_at: "2026-12-14T13:30:00.000Z", cost_usd: 2, source: "t" }, { created_at: "2026-12-14T14:30:00.000Z", cost_usd: 3, source: "t" }];
for (const db of Object.keys(DBS)) DBS[db].team_usage = usage.map((x) => ({ ...x }));
const spent = async (w, env) => (await (await go(w, env, "/api/v1/team/lean")).json()).spent;
assert(await spent(syd, envS) === 5, "Sydney: today's AI spend counts from midnight Sydney (13:00Z): $2 + $3");
assert(await spent(studio, envT) === 3, "Studio: still from midnight Brisbane (14:00Z): $3");
assert(await spent(per, envP) === 0, "Perth: nothing yet since midnight Perth (16:00Z)");

assert(!JSON.stringify(DBS["sb-syd.test"].team_settings).includes("Check the diary") && !JSON.stringify(DBS["sb-per.test"].team_settings).includes("new enquiries") && !JSON.stringify(DBS["sb-studio.test"].team_settings).includes("Bondi"), "Each Command's jobs and reports stay in its own database");
console.log("academy schedule local: all passed");
process.exit(0);
