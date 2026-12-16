// v256 Test Academy: the rest of the client-facing dates follow the client's own time zone (SHOULD 52d).
// A Sydney Test Academy (no zone set, so Australia/Sydney) at 00:30 Tuesday Sydney time, which is still 11:30pm
// Monday in Brisbane:
// - the website receptionist's daily chat cap starts a new day at Sydney's midnight (not Brisbane's),
// - free trial start / extend / 7-day reminder dates are Sydney dates,
// - the "Studio Flow just opened your Command with support access (ends …)" notice is in Sydney time,
// - dated business updates ("closed until …") stop applying at the end of Sydney's day, and the AI's brief uses
//   Sydney's day for "applies from".
// Studio's own Command keeps Brisbane's day for business updates.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);

const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const tg = [], systems = { academy: [], studio: [] }; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|like)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val); if (m[1] === "lte") return val <= m[2]; return m[1] === "eq" ? val === m[2] : val >= m[2]; }); // v292 like/lte as Supabase reads them (the chat count rows)
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
let client, studio, envC, envS;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (host === "academy.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] });
  if (u.includes("api.telegram.org")) { tg.push((body?.chat_id ?? "") + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { const k = init.headers?.["x-api-key"] || ""; (k.includes("academy") ? systems.academy : systems.studio).push(JSON.stringify(body?.system || "")); return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi! Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;

client = (await import(W + "?ld-academy")).default; studio = (await import(W + "?ld-studio")).default;
const FT = "ab".repeat(24);
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: FT, SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-academy", TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-studio", TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const callC = (p, b) => go(client, envC, p, b), callS = (p, b) => go(studio, envS, p, b);
const cron = async (w, env) => { waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };

// Mon 14 Dec 13:30 UTC = Tue 15 Dec 00:30 Sydney (daylight saving), Mon 14 Dec 11:30pm Brisbane.
NOW = Z("2026-12-14T13:30:00Z");
assert((await callC("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course for $390.", colours: { primary: "#0f766e" }, modules: {} })).s === 200, "Test Academy (Sydney by default) is set up");
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");

// 1. Website receptionist: the daily chat cap's day is Sydney's.
const wk = (await callC("/api/v1/team/site-widget")).j.key;
assert(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
const row = () => (DBS["sb-academy.test"].agent_clients || []).find((c) => c.widget_key === wk || c.key === wk || JSON.stringify(c).includes(wk));
assert(row(), "Its receptionist record is in Test Academy's own database");
const chat = async (w, env, key, sess) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/w/" + key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: env.PUBLIC_ORIGIN }, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), env, ctx); await Promise.all(waits); return (await r.json()).reply || ""; };
Object.assign(row(), { day: "2026-12-14", day_count: 800 }); // yesterday's (Monday's) count, full
let rep = await chat(client, envC, wk, "sessaaaaaaaaaaaa1");
assert(/beginners course/i.test(rep) && !/very busy/.test(rep), "Just after Sydney's midnight Monday's full count no longer blocks visitors (Brisbane's day would still say 'very busy')");
assert(row().day === "2026-12-15" && row().day_count === 1, "Today's count starts again on Sydney's Tuesday");
Object.assign(row(), { day: "2026-12-15", day_count: 800 });
rep = await chat(client, envC, wk, "sessaaaaaaaaaaaa2");
assert(/very busy/.test(rep), "A full count for Sydney's today still holds visitors at the cap");

// 2. Dated business updates end on Sydney's day; Studio's end on Brisbane's.
NOW += 6e4; // 00:31 Sydney (the clock moves on, so the saved updates are newer than the cached brief)
for (const [call, label] of [[callC, "academy"], [callS, "studio"]]) {
  assert((await call("/api/v1/team/biz-updates", { fact: "Closed Monday 14 December for a staff day.", kind: "hours", ends: "2026-12-14" })).j.ok, `The owner saves a dated update (${label})`);
  assert((await call("/api/v1/team/biz-updates", { fact: "Pilates on Tuesdays from 15 December.", kind: "service", starts: "2026-12-15" })).j.ok, `…and one that starts on Tuesday (${label})`);
}
let li = (await callC("/api/v1/team/biz-updates")).j.items || [];
assert(!li.some((u) => /staff day/.test(u.fact)) && li.some((u) => /Pilates/.test(u.fact)), "On Test Academy Monday's 'closed' update has stopped applying at Sydney's midnight");
li = (await callS("/api/v1/team/biz-updates")).j.items || [];
assert(li.some((u) => /staff day/.test(u.fact)), "On Studio's Command it still applies until Brisbane's midnight");
Object.assign(row(), { day: "2026-12-15", day_count: 0 }); // the count was left at the cap above
systems.academy.length = 0;
await chat(client, envC, wk, "sessaaaaaaaaaaaa5");
const sys = systems.academy.join("\n");

assert(/Pilates on Tuesdays/.test(sys) && !/staff day/.test(sys), "The website receptionist's brief has today's updates and not Monday's closure");
assert(!/applies from 2026-12-15/.test(sys), "Tuesday's update is told as current (it's Tuesday in Sydney), not 'applies from'");
// Found v256: the AI team's brief (inbox, phone follow-ups, Command chat) never had the owner's updates on a client copy.
systems.academy.length = 0;
await callC("/api/v1/team/chat", { department: "head_of_sales", message: "Are we open today?" });
const tsys = systems.academy.join("\n");
assert(/LATEST UPDATES FROM THE OWNER/.test(tsys) && /Pilates on Tuesdays/.test(tsys) && !/staff day/.test(tsys), "The AI team's brief has the owner's current updates (and not Monday's closure)");

// 3. Free trial dates and the support-access notice, through Studio's console and the sealed fleet link.
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://academy.test", t: FT, b: "Test Academy" })).toString("base64url");
assert((await callS("/api/v1/team/fleet/add", { code })).j.ok, "Studio connects Test Academy's Command");
const id = (await callS("/api/v1/team/fleet")).j.items[0].id;
tg.length = 0;
let x = await callS(`/api/v1/team/fleet/${id}/trial`, { action: "start", days: 30, convert_url: "https://pay.test/fake-link", offer: { label: "Founding Command", setup_aud: 2900, monthly_aud: 997, months: 12 } });
assert(x.j.ok, "Ty starts a 30-day trial at 00:30 Tuesday Sydney time");
const started = tg.find((t) => /free trial has started/.test(t)) || "";
assert(/until 14 January/.test(started), "The owner is told it runs until 14 January (Sydney), not 13 January (Brisbane): " + started.split("\n")[1]);
tg.length = 0;
x = await callS(`/api/v1/team/fleet/${id}/trial`, { action: "extend", days: 1 });
assert(x.j.ok && /until 15 January/.test(tg.find((t) => /extended/.test(t)) || ""), "Extended by a day: 'until 15 January' in Sydney time");
// 7-day reminder: the trial now ends Sun 20 Dec 13:30 UTC = Mon 21 Dec 00:30 Sydney (Sun 20 Dec in Brisbane).
const trialRow = () => DBS["sb-academy.test"].team_settings.find((r) => r.key === "trial");
trialRow().value.end = new Date(NOW + 6 * 864e5).toISOString();
tg.length = 0;
await cron(client, envC);
const rem = tg.find((t) => /days left in your free trial/.test(t)) || "";
assert(/keeps working until 21 December/.test(rem), "The 7-day reminder says 'until 21 December' (Sydney), not 20 December");

tg.length = 0;
x = await callS(`/api/v1/team/fleet/${id}/support`, { reason: "Check your inbox connection" });
assert(x.j.ok && x.j.state === "pending", "Ty asks for support access");
assert((await callC("/api/v1/members/admin/support", { action: "approve" })).j.status === "approved", "The owner approves 24 hours");
x = await callS(`/api/v1/team/fleet/${id}/open`, {});
assert(x.j.ok, "Ty opens Test Academy's Command with support access");
const opened = tg.find((t) => /just opened your Command with support access/.test(t)) || "";
assert(/ends Wed,? 12:3\d\s?am/i.test(opened), "The owner is told it ends Wed 12:30am, Sydney time (Brisbane would say Tue 11:30pm): " + (opened.match(/\(ends [^)]*\)/) || [""])[0]);
assert(!tg.some((t) => t.startsWith("9:")), "None of this reaches Studio's own Telegram chat");

console.log("v256 academy local days: all passed");
