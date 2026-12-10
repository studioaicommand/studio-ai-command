// v197 Test Academy: when the database (Supabase) goes down, the hourly run used to fail silently, because the
// failure streaks and the Telegram chat both live in the database. Now the hourly run pings the database itself,
// the owner gets one urgent, calm alert through the chat remembered from a healthy run (or ALERT_CHAT_ID), it
// repeats only every 6 hours, and a "back" message follows. Studio gets the technical version. One Command never
// learns another Command's chat.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-other.test": { team_settings: [] }, "sb-studio.test": { team_settings: [] } };
const down = new Set();
const tg = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/(sb-[a-z]+\.test)\/rest\/v1\//) || [])[1];
  if (host) {
    if (down.has(host)) throw new TypeError("fetch failed");
    const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]);
  }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], events: [] });
  if (u.includes("api.telegram.org")) { const bot = (u.match(/\/bot([^/]+)\//) || [])[1]; tg.push({ bot, chat: String(body?.chat_id), text: String(body?.text || "") }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl" };
const academy = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const other = { ...base, STUDIO_TEST_KEY: "other-key", FLEET_TOKEN: "ef".repeat(24), SUPABASE_URL: "https://sb-other.test", TELEGRAM_BOT_TOKEN: "fake-other-bot", GHL_LOCATION_ID: "loc-other", PUBLIC_ORIGIN: "https://other-client.test" };
const studio = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-studio-bot", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app", ALERT_CHAT_ID: "99" };
const call = async (env, path, b) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
let clock = Date.parse("2026-12-09T01:00:00Z");
const realNow = Date.now; Date.now = () => clock;
const cron = async (env) => { waits.length = 0; await w.scheduled({ scheduledTime: clock }, env, ctx); await Promise.all(waits); };
const hour = () => { clock += 36e5; };

assert((await call(academy, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "Test Academy client copy is set up");
assert((await call(other, "/api/v1/team/instance", { business_name: "Other Client", owner_name: "Olive Other", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "A second client copy is set up (no Telegram linked)");

// 1. Healthy hour: no database alert, and the chat is remembered.
tg.length = 0; await cron(academy);
assert(!tg.some((m) => /database/i.test(m.text)), "A healthy hour sends no database alert");

// 2. Database goes down: one urgent, calm alert to the client's own chat through the client's own bot.
down.add("sb-academy.test"); hour(); tg.length = 0;
let threw = null; try { await cron(academy); } catch (x) { threw = x; }
assert(!threw, "The hourly run finishes even with the database down");
const a1 = tg.filter((m) => /database/i.test(m.text));
assert(a1.length === 1 && a1[0].chat === "7" && a1[0].bot === "fake-academy-bot", "The owner gets one database alert in their own chat, from their own bot");
assert(/can't reach its database/.test(a1[0].text) && /Studio Flow/.test(a1[0].text), "The client alert is calm and says Studio fixes it");
assert(!/Supabase|SUPABASE|secret/i.test(a1[0].text), "The client alert has no technical or Studio-internal detail");

// 3. Still down an hour later: no repeat. Still down 6 hours after the first alert: one reminder.
hour(); tg.length = 0; await cron(academy);
assert(!tg.some((m) => /database/i.test(m.text)), "No repeat alert the next hour");
clock += 5 * 36e5; tg.length = 0; await cron(academy);
assert(tg.filter((m) => /database/i.test(m.text)).length === 1, "A reminder after 6 hours if it's still down");

// 4. Database back: a "back" message, then quiet.
down.delete("sb-academy.test"); hour(); tg.length = 0; await cron(academy);
assert(tg.some((m) => m.chat === "7" && /database is back/.test(m.text)), "The owner is told when the database is back");
hour(); tg.length = 0; await cron(academy);
assert(!tg.some((m) => /database/i.test(m.text)), "Quiet again once it's back");

// 5. Data separation: another client's database goes down; it has no linked chat and no ALERT_CHAT_ID,
// so nothing is sent, and certainly not to Test Academy's chat or through Test Academy's bot.
down.add("sb-other.test"); hour(); tg.length = 0;
try { await cron(other); } catch (x) { threw = x; }
assert(!threw, "Other client's hourly run finishes with its database down");
assert(!tg.some((m) => m.chat === "7" || m.bot === "fake-academy-bot"), "Another Command never uses Test Academy's chat or bot");
assert(!tg.some((m) => /database/i.test(m.text)), "No chat known and no ALERT_CHAT_ID: no alert is guessed");

// 6. Studio's own Command, never seen its chat (fresh start) and the database down: ALERT_CHAT_ID gets the technical alert.
down.add("sb-studio.test"); hour(); tg.length = 0;
try { await cron(studio); } catch (x) { threw = x; }
assert(!threw, "Studio's hourly run finishes with its database down");
const s1 = tg.filter((m) => /database/i.test(m.text));
assert(s1.length === 1 && s1[0].chat === "99" && s1[0].bot === "fake-studio-bot", "Studio's alert goes to ALERT_CHAT_ID through Studio's bot");
assert(/Supabase/.test(s1[0].text) && /not reachable/.test(s1[0].text), "Studio's alert names Supabase and the error");

Date.now = realNow;
console.log("academy database down: all passed");
