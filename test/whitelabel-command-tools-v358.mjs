// v358 (58b8b13) White-label: the descriptions of Studio's own Command tools never ship to a client.
// Before v358 a client's build carried, inside Command's tool table, Studio's own tool wording: "The Growth Pack
// re-approach", "Ty's plan of attack for today", "Do a job in a real Chrome window on Ty's Mac", "Ty's receptionist
// clients", the demo-page offer and Studio's offers page. R31 (v329) already kept a client's AI from being offered or
// running them; now their definitions live in the Studio-only module 043f-studio-command-text, left out of a client build.
// - The client build holds none of that wording.
// - A client's Command chat offers none of those tools, and calling one still answers "That isn't part of this Command."
// - Studio's own Command offers all ten, in their usual places, with the same wording.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8");
const TOOLS = ["growth_pack", "outreach_plan", "fix_demo_photos", "browser_task", "browser_task_status", "clients_overview", "update_client", "update_offer", "offers_catalog", "update_offers_page"];
const WORDS = { growth_pack: "The Growth Pack re-approach: every business we built a front desk demo for", outreach_plan: "Ty's plan of attack for today, from live data", fix_demo_photos: "Fill every missing photo on every homepage concept", browser_task: "Do a job in a real Chrome window on Ty's Mac", browser_task_status: "Check the current or last browser task", clients_overview: "Ty's receptionist clients: id, name, status", update_client: "Change a receptionist client on Ty's say-so", update_offer: "Change the offer on the demo pages", offers_catalog: "Read the current offers landing-page content", update_offers_page: "Update offer-page headline, intro, card titles" };

// 1. The client build holds none of Studio's tool wording
for (const [n, s] of Object.entries(WORDS)) assert(!C.includes(s), "The client build doesn't contain " + n + "'s wording \"" + s + "\"");

// 2. Each build's Command chat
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

const W_ = { syd: (await import(CLIENT + "?cmdtools-syd")).default, studio: (await import(STUDIO + "?cmdtools-studio")).default }, ENV = {};
for (const h of HOSTS) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const call = async (h, p, b) => { waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const chat = async (h) => { asks[h].length = 0; const r = await call(h, "/api/v1/operator/chat", { message: "Anything waiting for me?" }); const b = asks[h].find((x) => Array.isArray(x.tools) && x.tools.length); return { r, b, sys: b ? (Array.isArray(b.system) ? b.system.map((x) => x.text || "").join("\n") : String(b.system || "")) : "" }; };

assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).s === 200, "Test Academy (client build) is set up");
const cl = await chat("syd");
assert(cl.r.s === 200 && cl.b, "Test Academy's Command chat answers and asks the AI with its tools");
const cn = cl.b.tools.map((t) => t.name);
assert(cn.includes("team_control") && cn.includes("email_rules") && cn.includes("clear_approvals"), "Test Academy's AI still has its own tools (team_control, email_rules, clear_approvals)");
for (const n of TOOLS) assert(!cn.includes(n), "Test Academy's AI isn't offered " + n);
for (const n of ["growth_pack", "browser_task", "clients_overview", "update_offers_page"]) {
  const r = await call("syd", "/api/v1/operator/tool", { name: n, arguments: n === "browser_task" ? { goal: "look something up" } : n === "growth_pack" ? { action: "status" } : n === "update_offers_page" ? { changes: { headline: "x" } } : {} });
  assert(/isn't part of this Command/.test(JSON.stringify(r.j)), "Calling " + n + " on Test Academy still answers \"That isn't part of this Command.\"");
}

const st = await chat("studio");
assert(st.r.s === 200 && st.b, "Studio's own Command chat answers");
const sn = st.b.tools.map((t) => t.name), sd = Object.fromEntries(st.b.tools.map((t) => [t.name, t]));
for (const n of TOOLS) assert(sn.includes(n) && String(sd[n].description || "").startsWith(WORDS[n]), "Studio's own Command still offers " + n + " with its own wording");
assert(sn.indexOf("growth_pack") === sn.indexOf("team_control") + 1 && sn.indexOf("fix_demo_photos") === sn.indexOf("growth_pack") + 2 && sn.indexOf("command_status") === sn.indexOf("fix_demo_photos") + 1, "growth_pack, outreach_plan and fix_demo_photos sit in their usual place, after team_control");
assert(sn.indexOf("browser_task_status") === sn.indexOf("browser_task") + 1 && sn.indexOf("email_rules") === sn.indexOf("browser_task_status") + 1, "browser_task and browser_task_status sit in their usual place, before email_rules");
assert(["clients_overview", "update_client", "update_offer", "offers_catalog", "update_offers_page", "clear_approvals"].every((n, i, a) => !i || sn.indexOf(n) === sn.indexOf(a[i - 1]) + 1) && sn.indexOf("clients_overview") === sn.indexOf("send_telegram_to_ty") + 1, "The client and offer tools sit in their usual place, between send_telegram_to_ty and clear_approvals");
const up = sd.update_client.input_schema || sd.update_client.parameters;
assert(JSON.stringify(up.required) === '["client","changes"]' && up.properties.confirm_code && up.properties.changes, "update_client keeps its parameters (client, changes, confirm_code)");
console.log("whitelabel-command-tools-v358: all passed");
