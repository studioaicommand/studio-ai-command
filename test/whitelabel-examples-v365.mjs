// v365 (58b8b20) White-label: Studio's own examples (moonmane.com, Karinya, Moonmane) and Ty's Mac never ship to a client.
// Before v365 a client's build still carried, in Command's show_on_screen tool, "e.g. moonmane.com" and "Also open this page
// in Chrome on Ty's Mac", the "Opened in Chrome on Ty's Mac" notes, the background agent's line "You can also use Ty's Mac
// (use_my_mac)", and in the app code the chat's "Show me moonmane.com" suggestions, the Clients screen's "(like Moonmane)"
// and Sub-account care's "/support Karinya" example.
// - The client build holds none of it; its Command chat is offered show_on_screen with plain wording and no Chrome option.
// - The client's app code still parses and uses plain wording.
// - Studio's own Command and app keep every word.
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("\u2713", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8"), S = fs.readFileSync(STUDIO, "utf8");
const MARKS = [
  "A public website, e.g. moonmane.com or a demo link.",
  "Also open this page in Chrome on Ty's Mac.",
  "Opened in Chrome on Ty's Mac",
  "You can also use Ty's Mac (use_my_mac) when a job truly needs his computer",
  "Show me moonmane.com",
  " (like Moonmane)",
  "/support Karinya: tour reminders aren\u2019t sending"
];

// 1. The client build holds none of it, Studio's build holds all of it
for (const m of MARKS) assert(!C.includes(m), "The client build doesn't contain " + JSON.stringify(m));
for (const s of ["moonmane", "Moonmane", "Karinya", "Ty's Mac"]) assert(!C.includes(s), "The client build never says " + JSON.stringify(s) + " (" + (C.split(s).length - 1) + ")");
assert(MARKS.every((m) => S.includes(m)), "Studio's own build still has all of it (missing: " + MARKS.filter((m) => !S.includes(m)).join(" | ") + ")");

// 2. The app code each build serves
const ctx0 = { waitUntil() {} };
const appJs = async (file, tag, origin) => {
  const W = (await import(file + "?examples-app-" + tag)).default;
  const env = { COMMAND_2FA: "off", SUPABASE_URL: "https://sb-app-" + tag + ".test", SUPABASE_SECRET_KEY: "s", SEAL_KEY: "a".repeat(64), PUBLIC_ORIGIN: origin };
  const r = await W.fetch(new Request(origin + "/app/app.js"), env, ctx0);
  assert(r.status === 200, tag + ": /app/app.js answers 200");
  return r.text();
};
const realFetch = globalThis.fetch;
globalThis.fetch = async () => Response.json({}); globalThis.caches = undefined;
const cj = await appJs(CLIENT, "client", "https://academy.test"), sj = await appJs(STUDIO, "studio", "https://studioflowandsystems.app");
assert(!/moonmane|Karinya|prospect hunt for dental/i.test(cj), "The client's app code names no Studio client and suggests no prospect hunt");
let ok = true; try { new vm.Script(cj); } catch (e) { ok = e.message; }
assert(ok === true, "The client's app code still parses (" + ok + ")");
assert(cj.includes("const SUGG = [];") && cj.includes("Who enquired this week and did they book?"), "The client's chat keeps its own suggestions (Studio's list is empty there)");
assert(cj.includes("You can also add one with \u201CAdd client\u201D.") && cj.includes("On Telegram: /support Client name: the problem</p>"), "The client's app code uses plain wording for those two examples");
assert(sj.includes('const SUGG = ["Build my most important tasks for today", "Show me moonmane.com", "Brief me on the business today", "What needs my approval?", "How are we tracking to the monthly target?", "Who should I call today?", "Run a prospect hunt for dental clinics", "What did the team do overnight?"];'), "Studio's own chat suggestions are unchanged");
assert(sj.includes("You can also add one (like Moonmane) with \u201CAdd client\u201D.") && sj.includes("On Telegram: /support Karinya: tour reminders aren\u2019t sending</p>"), "Studio's own Clients and Sub-account care screens keep their examples");
globalThis.fetch = realFetch;

// 3. Each build's Command chat
const HOSTS = ["syd", "studio"];
const DBS = Object.fromEntries(HOSTS.map((h) => ["sb-" + h + ".test", { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }]));
const asks = Object.fromEntries(HOSTS.map((h) => [h, []])); let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { const k = String(init.headers?.["x-api-key"] || ""); const h = HOSTS.find((x) => k.endsWith("-" + x)); if (h && body) asks[h].push(body); return Response.json({ content: [{ type: "text", text: "All quiet. Nothing waiting." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }); }
  if (u.includes("api.openai.com")) return Response.json({});
  return Response.json({}); };
globalThis.caches = undefined;

const W_ = { syd: (await import(CLIENT + "?examples-syd")).default, studio: (await import(STUDIO + "?examples-studio")).default }, ENV = {};
for (const h of HOSTS) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const call = async (h, p, b) => { waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const chat = async (h) => { asks[h].length = 0; const r = await call(h, "/api/v1/operator/chat", { message: "Anything waiting for me?" }); const b = asks[h].find((x) => Array.isArray(x.tools) && x.tools.length); return { r, b, sys: b ? (Array.isArray(b.system) ? b.system.map((x) => x.text || "").join("\n") : String(b.system || "")) : "" }; };

assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).s === 200, "Test Academy (client build) is set up");
const cl = await chat("syd");
assert(cl.r.s === 200 && cl.b, "Test Academy's Command chat answers and asks the AI with its tools");
const cs = cl.b.tools.find((t) => t.name === "show_on_screen"), cp = cs && (cs.input_schema || cs.parameters);
assert(cs && /^Put something on the owner's screen/.test(cs.description) && !/Ty|Chrome|Mac/.test(cs.description), "Test Academy's AI is offered show_on_screen in plain wording (" + String(cs?.description).slice(0, 60) + ")");
assert(cp && cp.properties.url && cp.properties.view && cp.properties.items && !cp.properties.open_in_chrome && !/moonmane/i.test(JSON.stringify(cp)), "...with url, view and items, no Chrome option and no Studio example");
const st = await chat("studio");
assert(st.r.s === 200 && st.b, "Studio's own Command chat answers");
const sn = st.b.tools.map((t) => t.name), ss = st.b.tools.find((t) => t.name === "show_on_screen"), sp = ss && (ss.input_schema || ss.parameters);
assert(ss && ss.description.startsWith("Put something on Ty's holo screen in the command centre while you talk.") && ss.description.includes("it opens in Chrome on his Mac through Command Link"), "Studio's own Command offers show_on_screen word for word");
assert(sp && sp.properties.url.description === "A public website, e.g. moonmane.com or a demo link." && sp.properties.open_in_chrome && sp.properties.open_in_chrome.description === "Also open this page in Chrome on Ty's Mac.", "...with its example site and the open-in-Chrome option");
assert(sn.indexOf("show_on_screen") === sn.indexOf("todays_priorities") + 1 && sn.indexOf("browser_task") === sn.indexOf("show_on_screen") + 1, "...in its usual place, between todays_priorities and browser_task");
console.log("whitelabel-examples-v365: all passed");
