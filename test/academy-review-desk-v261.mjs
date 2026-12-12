// v261 Test Academy: the daily review desk on a client's own clock. A Sydney and a Perth Test Academy (each its own
// Command, database, bot and GoHighLevel location) check reviews from 9am THEIR time, once per local day. When
// GoHighLevel is down the desk reports an error (the hourly run counts it), the day stays open and the next hour
// tries again. A nudge is still only a draft waiting for approval. Studio's own Command stays on Brisbane.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const OLD = "2026-12-01T00:00:00.000Z";
const seed = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { review_link: "https://g.page/r/test/review" } }, { key: "review_desk", value: { asked: { ct: { name: "Tom Lee", first_seen: OLD } }, seen: {} } }] });
const DBS = { "sb-syd.test": seed(), "sb-per.test": seed(), "sb-studio.test": seed() };
const GHL = { down: false, searches: { syd: 0, per: 0, studio: 0 } }, sent = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; const val = k.includes("->>") ? k.split("->>").reduce((o, x, i) => i === 0 ? (o[x.split("->")[0]] || {}) : (o || {})[x], r) : r[k]; return m[1] === "eq" ? String(val ?? "") === m[2] : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const errs = []; const ce = console.error; console.error = (...a) => { errs.push(a.join(" ")); };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const who = (init.headers && JSON.stringify(init.headers).includes("loc-per")) || u.includes("loc-per") || JSON.stringify(body || {}).includes("loc-per") ? "per" : JSON.stringify(body || {}).includes("loc-syd") || u.includes("loc-syd") ? "syd" : "studio";
    if (u.includes("/contacts/search")) { GHL.searches[who]++; if (GHL.down) return new Response("Service Unavailable", { status: 503 }); return Response.json({ contacts: [{ id: "ct", firstName: "Tom", lastName: "Lee", email: "tom@x.test", tags: ["ask-for-review"] }], total: 1 }); }
    if (/\/contacts\/ct$/.test(u.split("?")[0])) return Response.json({ contact: { id: "ct", firstName: "Tom", lastName: "Lee", email: "tom@x.test" } });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "m" }); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "Hi Tom, did you get a chance to leave a quick review? No pressure at all." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };

const syd = (await import(W + "?rd-syd")).default, per = (await import(W + "?rd-per")).default, studio = (await import(W + "?rd-studio")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-syd-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-syd.test", TELEGRAM_BOT_TOKEN: "fake-tg-syd", GHL_LOCATION_ID: "loc-syd", PUBLIC_ORIGIN: "https://test-academy.test" };
const envP = { ...base, STUDIO_TEST_KEY: "fake-per-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-per.test", TELEGRAM_BOT_TOKEN: "fake-tg-per", GHL_LOCATION_ID: "loc-per", PUBLIC_ORIGIN: "https://test-academy-perth.test" };
const envB = { ...base, STUDIO_TEST_KEY: "fake-studio-key", SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-studio", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; errs.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const desk = (h) => (DBS[h].team_settings.find((x) => x.key === "review_desk") || {}).value || {};
const nudges = (h) => (DBS[h].team_actions || []).filter((a) => a.params && a.params.kind === "review_chase");

NOW = Z("2026-12-14T10:00:00Z");
let r = await go(syd, envS, "fake-syd-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });
assert(r.status === 200, "Sydney Test Academy profile saved (no time zone: Australia/Sydney)");
r = await go(per, envP, "fake-per-key", "/api/v1/team/instance", { business_name: "Test Academy Perth", owner_name: "Pat Perth", owner_first: "Pat", timezone: "Australia/Perth", modules: {} });
assert(r.status === 200, "Perth Test Academy profile saved as Australia/Perth");

// Mon 14 Dec 21:00 UTC = Tue 8am Sydney (daylight saving, UTC+11) = 7am Brisbane = 5am Perth.
await hour(syd, envS, "2026-12-14T21:00:00Z");
assert(!desk("sb-syd.test").last_run && GHL.searches.syd === 0, "Sydney: no review check at 8am Sydney time");
await hour(syd, envS, "2026-12-14T22:00:00Z"); // 9am Sydney, 8am Brisbane
assert(desk("sb-syd.test").last_run === "2026-12-15", "Sydney: the review check runs at 9am Sydney time, on Sydney's Tuesday (Brisbane is still 8am)");
assert(nudges("sb-syd.test").length === 1 && nudges("sb-syd.test")[0].status === "pending" && !sent.length, "Tom gets one nudge draft waiting for approval; nothing is sent");
const s1 = GHL.searches.syd;
await hour(syd, envS, "2026-12-14T23:00:00Z");
assert(GHL.searches.syd === s1 && nudges("sb-syd.test").length === 1, "Sydney: no second check the same Sydney day");

// Perth (UTC+8): Brisbane's 9am is 7am Perth.
await hour(per, envP, "2026-12-14T23:00:00Z");
assert(!desk("sb-per.test").last_run && GHL.searches.per === 0, "Perth: nothing at 7am Perth time (Brisbane's 9am)");
await hour(per, envP, "2026-12-15T01:00:00Z");
assert(desk("sb-per.test").last_run === "2026-12-15", "Perth: the review check runs at 9am Perth time");

// Studio's own Command stays on Brisbane: 8am Brisbane nothing, 9am Brisbane runs.
await hour(studio, envB, "2026-12-14T22:00:00Z");
assert(!desk("sb-studio.test").last_run, "Studio's own Command: nothing at 8am Brisbane");
await hour(studio, envB, "2026-12-14T23:00:00Z");
assert(desk("sb-studio.test").last_run === "2026-12-15", "Studio's own Command: the check runs at 9am Brisbane, as before");

// Wed 9am Sydney: GoHighLevel is down. The desk fails loudly and leaves the day open.
GHL.down = true;
await hour(syd, envS, "2026-12-15T22:00:00Z");
assert(GHL.searches.syd > s1, "Sydney tried the review check at 9am Wednesday");
assert(desk("sb-syd.test").last_run === "2026-12-15", "GoHighLevel down: Wednesday isn't marked done");
assert(errs.some((e) => /^Review desk:/.test(e) && /GoHighLevel/.test(e)), "The hourly run records the review desk as failed (it builds a streak and alerts), not healthy");
GHL.down = false;
await hour(syd, envS, "2026-12-15T23:00:00Z"); // 10am Sydney
assert(desk("sb-syd.test").last_run === "2026-12-16" && !errs.some((e) => /^Review desk:/.test(e)), "GoHighLevel back: the next hour runs Wednesday's check and it's healthy");
assert(nudges("sb-syd.test").length === 1 && !sent.length, "Still only one nudge for Tom, still waiting for approval");
assert(!JSON.stringify(DBS["sb-per.test"]).includes("Tess") && !JSON.stringify(DBS["sb-syd.test"]).includes("Pat Perth"), "Each copy's review desk stays in its own database");
console.error = ce;
console.log("academy-review-desk-v261 OK");
