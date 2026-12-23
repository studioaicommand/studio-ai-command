// v465 (NICE 12d) "Won back this month" on a client's home screen (Overview). Test Academy (client build,
// worker-client.mjs, Growth, Sydney) plus Studio's worker.mjs, everything mocked in memory.
// - GET /api/v1/team/winback/month gives the same count as Value: December's win-back messages sent (Ava, Ben, Cal) and
//   the past customers won back in December (Mia, messaged in November, plus Ava and Cal), with their names, and that
//   win-back is on. Reading it changes nothing, sends nothing and asks no AI.
// - An unreadable win-back record says so (unread:true) instead of showing 0.
// - A month with nothing yet still shows while win-back is on; switched off with nothing this month, nothing shows.
// - Core and Studio's own Command show nothing. Only the owner can read it (managers, staff and support can't, like Value).
// - The home screen ships a Won back this month card under the hero, owner only, on a client Command, linking to Value.
// Fails on v464: /winback/month answers 404 and the home screen has no card.
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const ROOT = new URL("..", import.meta.url).pathname;
const W = ROOT + "worker.mjs", WC = ROOT + "worker-client.mjs";
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0, FAIL_WB = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); if (m[1] === "gte") return val >= m[2]; if (m[1] === "lt") return val < m[2]; if (m[1] === "lte") return val <= m[2]; return val === m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const sent = [], ais = [], ghlWrites = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_WB && path === "team_settings" && /key=eq\.winback(&|$)/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) { if (m !== "GET" && !u.includes("/search")) ghlWrites.push(u); if (u.includes("/conversations/messages") && m === "POST") sent.push(body); return Response.json({ contacts: [], conversations: [], messages: [], events: [], calendars: [] }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { ais.push(1); return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.join(" "));
const client = (await import(WC + "?wb12d-c")).default, studio = (await import(W + "?wb12d-s")).default;
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const C = DBS["sb-academy.test"];

let r = await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Dance classes for kids in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");

// 1. This month's count, the same as Value
const q = (id, name, done, at, won) => ({ id, name, first: name, channel: "email", tries: 0, ...(done ? { done } : {}), ...(at ? { at } : {}), ...(won ? { won } : {}) });
const WB = { sent: {}, campaigns: [
  { id: "wbA", created: "2026-11-24T00:00:00Z", status: "sent", total: 3, sent: 2, won: 1, people: [], queue: [q("cMia", "Mia Lane", "sent", "2026-11-28T00:00:00Z", "2026-12-03T00:00:00Z"), q("cNoah", "Noah Park", "sent", "2026-11-29T00:00:00Z"), q("cZoe", "Zoe Ray", "booked")] },
  { id: "wbB", created: "2026-12-06T23:00:00Z", status: "sending", total: 5, sent: 3, won: 2, people: [], queue: [q("cAva", "Ava Stone", "sent", "2026-12-08T00:00:00Z", "2026-12-10T00:00:00Z"), q("cBen", "Ben Hart", "sent", "2026-12-08T01:00:00Z"), q("cCal", "Cal Moss", "sent", "2026-12-09T00:00:00Z", "2026-12-12T00:00:00Z"), q("cDee", "Dee Fox", "dnc"), q("cEve", "Eve Wu")] }
] };
C.team_settings.push({ key: "winback", value: JSON.parse(JSON.stringify(WB)) });
const wb0 = JSON.stringify(C.team_settings.find((x) => x.key === "winback").value), cards0 = C.team_actions.length;
r = await go(client, envC, "academy-key", "/api/v1/team/winback/month");
const h = r.j || {};
assert(r.s === 200 && h.ok === true && h.show === true && h.sent === 3 && h.won === 3, "GET /winback/month: 3 win-back messages sent and 3 past customers won back this month (" + JSON.stringify(h) + ")");
assert(Array.isArray(h.names) && ["Mia Lane", "Ava Stone", "Cal Moss"].every((x) => h.names.includes(x)) && !h.names.includes("Ben Hart") && !h.names.includes("Noah Park"), "...naming who booked again, not who hasn't");
assert(h.on === true && h.month === "December 2026", "...says win-back is on and which month (" + h.month + ")");
const v = (await go(client, envC, "academy-key", "/api/v1/team/value")).j || {};
assert(v.won_back && v.won_back.sent === h.sent && v.won_back.won === h.won, "...the same numbers Value shows");
assert(JSON.stringify(C.team_settings.find((x) => x.key === "winback").value) === wb0 && C.team_actions.length === cards0 && !sent.length && !ais.length && !ghlWrites.length, "Reading it changes nothing, sends nothing and asks the AI nothing");

// 2. Unreadable record
FAIL_WB = true;
r = await go(client, envC, "academy-key", "/api/v1/team/winback/month");
assert(r.s === 200 && r.j && r.j.ok === true && r.j.unread === true && r.j.show === true && /Couldn\u2019t read this month\u2019s win-back messages/.test(r.j.error || "") && r.j.sent == null, "An unreadable win-back record says so rather than show 0 (" + JSON.stringify(r.j) + ")");
FAIL_WB = false;

// 3. A month with nothing yet: shows while on, nothing once switched off
NOW = RD.parse("2027-02-10T02:00:00Z");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/month");
assert(r.j && r.j.show === true && r.j.sent === 0 && r.j.won === 0 && r.j.on === true, "February with nothing yet still shows while win-back is on (" + JSON.stringify(r.j) + ")");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: false });
assert(r.s === 200, "Tess switches win-back off (" + r.s + ")");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/month");
assert(r.j && r.j.ok === true && r.j.show === false && r.j.on === false, "Switched off with nothing this month: nothing to show (" + JSON.stringify(r.j) + ")");
NOW = RD.parse("2026-12-18T02:00:00Z");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/month");
assert(r.j && r.j.show === true && r.j.on === false && r.j.won === 3, "Switched off but people won back this month: it still shows, and says it's off");
await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: true });

// 4. Core and Studio's own Command
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "core");
r = await go(client, envC, "academy-key", "/api/v1/team/winback/month");
assert(r.s === 403 && r.j && r.j.plan_needed === "growth" && r.j.sent == null, "On Core there's no count (the plan answer, which the home screen draws nothing for) (" + JSON.stringify(r.j) + ")");
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");
r = await go(studio, envS, "studio-key", "/api/v1/team/winback/month");
assert(r.s === 200 && r.j && r.j.show === false && r.j.sent == null, "Studio's own Command has nothing to show (" + JSON.stringify(r.j) + ")");

// 5. Owner only, like Value
const wsrc = fs.readFileSync(WC, "utf8");
const ms = wsrc.indexOf("function memAllowed("), me = wsrc.indexOf("\nfunction ", ms + 10);
const memAllowed = new Function(wsrc.slice(ms, me) + "\nreturn memAllowed;")();
for (const role of ["manager", "staff", "support"]) assert(memAllowed(role, "/api/v1/team/winback/month", "GET") === false && memAllowed(role, "/api/v1/team//winback/month", "GET") === false, role + " can't read the won-back count");
assert(memAllowed("owner", "/api/v1/team/winback/month", "GET") === true, "the owner can");

// 6. The home screen card
const js = (await go(client, envC, "academy-key", "/app/app.js")).t;
const a = js.indexOf("// v465 home winback start"), b = js.indexOf("// v465 home winback end");
assert(a > 0 && b > a, "A client's app ships the Won back this month card for the home screen");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const part = js.slice(a, b);
const fns = new Function("esc", part.slice(0, part.indexOf("async function v465won")) + "\nreturn { v465html, v465on };")(esc);
let T = fns.v465html({ ok: true, show: true, on: true, sent: 3, won: 3, names: ["Mia Lane", "Ava Stone", "Cal Moss"] }, esc);
assert(/WON BACK THIS MONTH/.test(T) && /3 past customers won back/.test(T) && /3 past customers sent a win-back message this month\./.test(T) && /Mia Lane, Ava Stone, Cal Moss have booked again\./.test(T) && /href="#\/value"/.test(T), "Overview shows 3 past customers won back, 3 messaged, who booked again and a link to Value");
assert(/waits for your approval before anything is sent/.test(T), "...and says each list waits for the owner's approval");
T = fns.v465html({ ok: true, show: true, on: true, sent: 0, won: 0, names: [] }, esc);
assert(/No one won back yet/.test(T) && /No win-back messages have gone out this month yet\./.test(T), "A month with nothing yet says so calmly");
T = fns.v465html({ ok: true, show: true, on: false, sent: 0, won: 1, names: ["Mia Lane"] }, esc);
assert(/1 past customer won back/.test(T) && /Messaged last month, booked again this month\./.test(T) && /Mia Lane has booked again/.test(T) && /switched off in Settings/.test(T), "Someone back from last month's message shows, and an off switch is named");
T = fns.v465html({ ok: true, show: true, on: true, sent: 12, won: 12, names: ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"] }, esc);
assert(/and 2 more have booked again/.test(T), "More than ten names ten and counts the rest");
assert(!/<b>Mia/.test(fns.v465html({ ok: true, show: true, sent: 1, won: 1, names: ["<b>Mia</b>"] }, esc)), "Names are escaped");
assert(/Couldn\u2019t read this month/.test(fns.v465html({ ok: true, show: true, unread: true, error: "Couldn\u2019t read this month\u2019s win-back messages just now." }, esc)), "An unreadable record says so on the card");
assert(fns.v465html({ ok: false, error: "Win back past customers is part of the Growth plan.", plan_needed: "growth" }, esc) === "" && fns.v465html({ ok: true, show: false }, esc) === "" && fns.v465html(null, esc) === "" && fns.v465html({}, esc) === "", "Nothing drawn when there's nothing to show (or on an older server)");
assert(fns.v465on({ role: "owner" }, { dataset: {} }) === true && fns.v465on({ role: "manager" }, { dataset: {} }) === false && fns.v465on({ role: "staff" }, { dataset: {} }) === false && fns.v465on({ role: "owner" }, { dataset: { embed: "1" } }) === false, "Drawn for the owner only, never in an embedded view");
assert(/VIEWS\.home = async \(el\) => \{ await H465\(el\); if \(!still\('home', el\) \|\| !v465on\(ME, el\) \|\| !\(INST && INST\.custom\)\) return; if \(await pfoCheck\(\)\) return;/.test(part), "Only on a client Command's own home, never a portfolio Command's");
assert(!/Studio Flow|\bTy\b/.test(part), "No Studio words in the card");
let parses = true; try { new Function(js); } catch (e) { parses = e.message; }
assert(parses === true, "the app's script still parses (" + parses + ")");
assert(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "no crashes" + (errs.length ? " (" + (errs.find((e) => /TypeError|ReferenceError/.test(e)) || "") + ")" : ""));
console.error = ce;
console.log("winback-home-nice12d-v465: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
process.exit(bad ? 1 : 0);
