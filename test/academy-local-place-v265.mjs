// v265 Test Academy: the last Brisbane wording and clocks on a client copy follow the client's own place (SHOULD 52i).
// A Sydney Test Academy (its own Command, database, bot) and Studio's own Command:
//  - Settings › Team shifts says "Sydney time." (the settings API gives place "Sydney"; Studio's says "Brisbane")
//  - the home screen's "no briefing yet" line says "7am Sydney time" (the summary API gives place)
//  - "new opportunities today" (home KPI and business_briefing) counts the client's own day, not Brisbane's
//  - the Arena runs at 2am Sydney (not 2am Brisbane) and is dated on the client's day; its "hasn't run yet" note says Sydney
//  - the goal tools no longer say "each Brisbane day"
// Studio's own Command keeps Brisbane everywhere.
import { readFileSync } from "node:fs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-14T13:30:00Z"); // 00:30 Tue 15 Dec in Sydney (daylight saving), 23:30 Mon 14 Dec in Brisbane
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);

const DBS = { "sb-syd.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0, script = [], results = [], lastTools = null;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
// Two opportunities: one at 00:10 Tue Sydney (23:10 Mon Brisbane), one at 23:00 Mon Sydney (22:00 Mon Brisbane).
const OPPS = [{ id: "o1", status: "open", createdAt: "2026-12-14T13:10:00Z", monetaryValue: 100 }, { id: "o2", status: "open", createdAt: "2026-12-14T12:00:00Z", monetaryValue: 100 }];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("/opportunities/search")) return Response.json({ opportunities: OPPS });
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 + seq++ } });
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body?.system || "");
    if (/You check an assistant's reply/.test(sys)) return text("OK");
    const names = (body?.tools || []).map((t) => t.name), last = body?.messages?.at(-1);
    if (names.includes("system_check")) {
      lastTools = body.tools;
      if (Array.isArray(last?.content)) for (const c of last.content) if (c.type === "tool_result") results.push(JSON.parse(typeof c.content === "string" ? c.content : c.content[0].text));
      const next = script.shift();
      if (next) return Response.json({ content: [{ type: "tool_use", id: "tu" + (++seq), name: next[0], input: next[1] }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
      return text("Done.");
    }
    return text(JSON.stringify({ score: 80, why: "fine", reply: "Thanks, see you soon.", learn: [], forget: [] }));
  }
  return Response.json({}); };
globalThis.caches = undefined;

const syd = (await import(W + "?lp5-syd")).default, studio = (await import(W + "?lp5-studio")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", GHL_PRIVATE_TOKEN: "fake-ghl-private" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envT = { ...base, STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const getJ = async (w, env, path) => (await go(w, env, path)).json();
const chat = async (w, env, message, steps) => { script = steps.slice(); results = []; const r = await go(w, env, "/api/v1/operator/chat", { message }); await r.json().catch(() => ({})); script = []; return results; };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const arena = async (w, env) => (await chat(w, env, "How did the Arena go?", [["system_check", { page: "arena" }]]))[0] || {};

assert((await go(syd, envS, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Sydney Test Academy is set up (no time zone: Sydney)");

// 1. Settings and home summary carry the client's place; the app shows it instead of "Brisbane".
const setS = await getJ(syd, envS, "/api/v1/team/settings"), setT = await getJ(studio, envT, "/api/v1/team/settings");
assert(setS.place === "Sydney", "Test Academy's settings say its shifts run on Sydney time (" + setS.place + ")");
assert(setT.place === "Brisbane", "Studio's settings still say Brisbane (" + setT.place + ")");
const sumS = await getJ(syd, envS, "/api/v1/team/summary"), sumT = await getJ(studio, envT, "/api/v1/team/summary");
assert(sumS.place === "Sydney" && sumT.place === "Brisbane", "The home summary gives the place too (Sydney / Brisbane)");
const src = readFileSync(W, "utf8");
assert(!/Brisbane time\. Results land/.test(src) && (src.match(/S\.place \|\| \\?"Brisbane\\?"\) \+ ' time\. Results land/g) || []).length === 2, "Both Team shifts panels show the place from the API, not a fixed 'Brisbane time.'");
assert(!/every morning at 7am Brisbane time/.test(src) && !/7am \(Brisbane\)/.test(src) && /every morning at 7am ' \+ esc\(S\.place/.test(src), "The home 'No briefing yet' line shows 7am in the client's place");
assert((src.match(/every morning at 7am \(?' \+ esc\(place \|\| \\?"Brisbane\\?"\)/g) || []).length === 2, "Both Reports 'No reports yet' lines show 7am in the place from the API");
const repS = await getJ(syd, envS, "/api/v1/team/reports"), repT = await getJ(studio, envT, "/api/v1/team/reports");
assert(repS.place === "Sydney" && repT.place === "Brisbane", "The reports list gives the place too (Sydney / Brisbane)");
assert(!/reset each Brisbane day/.test(src), "Goal tools no longer say 'each Brisbane day'");

// 2. "New opportunities today" counts the client's own day: at 00:30 Tue Sydney only o1 is today; Brisbane (23:30 Mon) has both.
const ovS = await getJ(syd, envS, "/api/v1/operator/overview"), ovT = await getJ(studio, envT, "/api/v1/operator/overview");
assert(ovS.day?.timezone === "Australia/Sydney" && ovS.day?.date === "2026-12-15", "Test Academy's business day is Tue 15 Dec in Sydney (" + JSON.stringify(ovS.day) + ")");
assert(ovS.ghl?.new_opportunities_today === 1, "Only the opportunity added after midnight Sydney counts as today (" + ovS.ghl?.new_opportunities_today + ")");
assert(ovT.day?.timezone === "Australia/Brisbane" && ovT.day?.date === "2026-12-14" && ovT.ghl?.new_opportunities_today === 2, "Studio still counts Brisbane's day: Mon 14 Dec, 2 new");

// 3. The Arena: note says Sydney; runs at 2am Sydney, not at 2am Brisbane; Studio runs at 2am Brisbane.
NOW = Z("2026-12-14T14:00:00Z");
let a = await arena(syd, envS);
assert(a.ok && !a.latest && /2am Sydney time/.test(a.note || ""), "Before its first run, Test Academy's Arena note says it runs at 2am Sydney time (" + a.note + ")");
a = await arena(studio, envT);
assert(a.ok && /2am Brisbane\./.test(a.note || ""), "Studio's note still says 2am Brisbane (" + a.note + ")");
await hour(syd, envS, "2026-12-14T14:00:00Z"); // 1am Sydney, midnight Brisbane
a = await arena(syd, envS);
assert(!a.latest, "No Arena at 1am Sydney");
await hour(syd, envS, "2026-12-14T15:00:00Z"); // 2am Sydney, 1am Brisbane
a = await arena(syd, envS);
assert(a.latest && a.latest.day === "2026-12-15", "The Arena runs at 2am Sydney and is dated the client's day, 2026-12-15 (" + JSON.stringify(a.latest && a.latest.day) + ")");
await hour(studio, envT, "2026-12-14T15:00:00Z"); // 1am Brisbane
a = await arena(studio, envT);
assert(!a.latest, "Studio's Arena doesn't run at 1am Brisbane");
await hour(studio, envT, "2026-12-14T16:00:00Z"); // 2am Brisbane
a = await arena(studio, envT);
assert(a.latest && a.latest.day === "2026-12-15", "Studio's Arena runs at 2am Brisbane as before");
// Sydney's 2am Brisbane hour (3am Sydney) runs nothing more: still one run.
await hour(syd, envS, "2026-12-14T16:00:00Z");
a = await arena(syd, envS);
assert(a.history?.length === 1, "Test Academy's Arena ran once that night (" + a.history?.length + ")");

// 4. Client build carries the same.
const cb = new URL("../worker-client.mjs", import.meta.url).pathname;
try { const c = readFileSync(cb, "utf8"); assert(!/reset each Brisbane day/.test(c) && !/Brisbane time\. Results land/.test(c), "The client build has the same wording"); } catch (e) { if (e.code !== "ENOENT") throw e; }
console.log("\nv265 local place: all passed");
