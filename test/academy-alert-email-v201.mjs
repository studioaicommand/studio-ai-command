// v201 Test Academy: alerts that don't depend on Telegram. An alert that can't reach Telegram (the owner hasn't
// linked it yet, or Telegram refuses or is down) is emailed to ALERT_EMAIL through that Command's own GoHighLevel.
// Covers: a client copy with no Telegram (calm wording, the client's own GHL), the "back" message, a second client
// with no ALERT_EMAIL (nothing guessed, never Test Academy's address or GHL), Studio with Telegram refusing (technical
// wording, Studio's GHL), Telegram working (no email), and ordinary urgent pings never falling back to email.
import { fileURLToPath } from "node:url";
const W = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [] }, "sb-other.test": { team_settings: [] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 55 } }] } };
const down = new Set();
const tg = [], ghl = []; let seq = 0, tgRefuses = false;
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
  if (u.includes("services.leadconnectorhq.com")) {
    const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
    if (u.endsWith("/contacts/upsert")) { ghl.push({ kind: "upsert", auth, body }); return Response.json({ contact: { id: "c-" + String(body?.locationId) } }); }
    if (u.endsWith("/conversations/messages") && m === "POST") { ghl.push({ kind: "send", auth, body }); return Response.json({ messageId: "m" + (++seq) }); }
    return Response.json({ conversations: [], contacts: [], events: [] });
  }
  if (u.includes("api.telegram.org")) { const bot = (u.match(/\/bot([^/]+)\//) || [])[1]; if (tgRefuses) return Response.json({ ok: false, description: "Too Many Requests" }, { status: 429 }); tg.push({ bot, chat: String(body?.chat_id), text: String(body?.text || "") }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a" };
const academy = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl-academy", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test", ALERT_EMAIL: "tess@academy.example" };
const other = { ...base, STUDIO_TEST_KEY: "other-key", FLEET_TOKEN: "ef".repeat(24), SUPABASE_URL: "https://sb-other.test", TELEGRAM_BOT_TOKEN: "fake-other-bot", GHL_TOKEN: "fake-ghl-other", GHL_LOCATION_ID: "loc-other", PUBLIC_ORIGIN: "https://other-client.test" };
const studio = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-studio-bot", GHL_TOKEN: "fake-ghl-studio", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app", ALERT_EMAIL: "ty@studio.example" };
const call = async (env, path, b) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
let clock = Date.now();
const realNow = Date.now; Date.now = () => clock;
const cron = async (env) => { waits.length = 0; await w.scheduled({ scheduledTime: clock }, env, ctx); await Promise.all(waits); };
const hour = () => { clock += 36e5; };
const sends = () => ghl.filter((g) => g.kind === "send" && g.body?.type === "Email");

assert((await call(academy, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "Test Academy client copy is set up (Telegram not linked yet)");
assert((await call(other, "/api/v1/team/instance", { business_name: "Other Client", owner_name: "Olive Other", template: "fitness_wellness", apply_template: true, modules: {} })).s === 200, "A second client copy is set up (no Telegram, no ALERT_EMAIL)");

// 1. Healthy hour: no alert email.
ghl.length = 0; await cron(academy);
assert(!sends().some((g) => /database/i.test(g.body.html || "")), "A healthy hour emails nothing");

// 2. Database down, no Telegram linked: the alert is emailed to the client's ALERT_EMAIL through the client's own GHL.
down.add("sb-academy.test"); hour(); ghl.length = 0; tg.length = 0;
let threw = null; try { await cron(academy); } catch (x) { threw = x; }
assert(!threw, "The hourly run finishes with the database down");
assert(!tg.length, "Nothing goes to Telegram (it isn't linked)");
const up = ghl.filter((g) => g.kind === "upsert");
assert(up.length === 1 && up[0].body.email === "tess@academy.example" && up[0].body.locationId === "loc-academy" && up[0].auth === "Bearer fake-ghl-academy", "The owner's alert address is found in the client's own GoHighLevel");
const e1 = sends();
assert(e1.length === 1 && e1[0].body.contactId === "c-loc-academy" && e1[0].auth === "Bearer fake-ghl-academy", "One alert email is sent from the client's own GoHighLevel");
assert(/^Command alert: /.test(e1[0].body.subject) && /database/i.test(e1[0].body.subject), "The subject says what the alert is");
assert(/can.t reach its database/.test(e1[0].body.html) && /Studio Flow/.test(e1[0].body.html), "The email has the same calm client wording");
assert(!/Supabase|SUPABASE|secret|<b>/.test(e1[0].body.html), "No technical detail and no Telegram markup in the client's email");
assert(/couldn.t reach Telegram/.test(e1[0].body.html), "The email says why it came by email");

// 3. Still down next hour: no repeat email (the alert counted as delivered).
hour(); ghl.length = 0; await cron(academy);
assert(!sends().length, "No repeat email the next hour");

// 4. Database back: the "back" message also arrives by email.
down.delete("sb-academy.test"); hour(); ghl.length = 0; await cron(academy);
const e2 = sends();
assert(e2.length === 1 && /database is back/.test(e2[0].body.html) && e2[0].auth === "Bearer fake-ghl-academy", "The owner is emailed when the database is back");

// 5. Data separation: another client with no ALERT_EMAIL: no email is guessed, and Test Academy's address and GHL are never used.
down.add("sb-other.test"); hour(); ghl.length = 0; tg.length = 0;
try { await cron(other); } catch (x) { threw = x; }
assert(!threw, "Other client's hourly run finishes with its database down");
assert(!ghl.some((g) => g.auth === "Bearer fake-ghl-academy" || g.body?.email === "tess@academy.example" || g.body?.locationId === "loc-academy"), "Another Command never uses Test Academy's GoHighLevel or alert address");
assert(!sends().length && !ghl.some((g) => g.kind === "upsert"), "No ALERT_EMAIL: no alert email is sent");

// 6. Studio's own Command, Telegram linked but refusing: the technical alert is emailed to Ty via Studio's GHL.
await cron(studio); // a healthy hour first, so Studio's chat is remembered
down.add("sb-studio.test"); hour(); ghl.length = 0; tg.length = 0; tgRefuses = true;
try { await cron(studio); } catch (x) { threw = x; }
assert(!threw, "Studio's hourly run finishes with the database down and Telegram refusing");
const s1 = sends();
assert(s1.length === 1 && s1[0].auth === "Bearer fake-ghl-studio" && ghl.some((g) => g.kind === "upsert" && g.body.email === "ty@studio.example" && g.body.locationId === "loc-studio"), "Studio's alert is emailed to Ty through Studio's own GoHighLevel");
assert(/Supabase/.test(s1[0].body.html) && /not reachable/.test(s1[0].body.html), "Studio's email has the technical detail");

// 7. Telegram working again: the "back" message goes to Telegram only, no email.
down.delete("sb-studio.test"); tgRefuses = false; hour(); ghl.length = 0; tg.length = 0; await cron(studio);
assert(tg.some((m) => m.chat === "55" && /answering again/.test(m.text)), "With Telegram working, the alert goes to Telegram");
assert(!sends().length, "and no email is sent");

// 8. Ordinary urgent pings (not alerts) never fall back to email.
tgRefuses = true; ghl.length = 0;
const t = await call(studio, "/api/v1/team/telegram/test", {});
assert(t.s === 200 && t.j.sent === false, "A Telegram test with Telegram refusing reports not sent");
assert(!sends().length, "and is not emailed (only alerts use the email fallback)");
tgRefuses = false;

Date.now = realNow;
console.log("academy alert email: all passed");
