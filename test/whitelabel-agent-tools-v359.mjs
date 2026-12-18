// v359 (58b8b14, red team R31c) White-label: Studio's own background-agent and Mac tools never reach a client.
// Before v359 a client's Command chat (the owner's chat in the app, Telegram, background and scheduled jobs) was still
// offered six Studio-only tools from 058-agent and 059-mac: build_studio_website ("like the Playball demo"),
// upgrade_draft_demos and cancel_draft_upgrades ("when the business opens its Growth Pack"), and use_my_mac / mac_status /
// stop_my_mac (desktop control of Ty's Mac through Command Link, Studio-only since v183). Their wording shipped in the
// client build, and a call to one went straight to its handler, past the client tool gate.
// - The client build holds none of that wording.
// - A client's Command chat offers none of the six, but keeps its own agent tools (work_in_background, schedule_task,
//   publish_report...); calling one of the six answers "That isn't part of this Command." and creates nothing.
// - Studio's own Command still offers all six with the same wording, and they still run there.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const CLIENT = process.env.V359_CLIENT || path.join(ROOT, "worker-client.mjs"), STUDIO = process.env.V359_STUDIO || path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8");
const TOOLS = ["build_studio_website", "upgrade_draft_demos", "cancel_draft_upgrades", "use_my_mac", "mac_status", "stop_my_mac"];
const WORDS = {
  build_studio_website: "Build a hand-made concept homepage for a business (Studio build",
  upgrade_draft_demos: "Upgrade every unsent template draft in Website demos to a Studio build",
  cancel_draft_upgrades: "Cancel the queued upgrades of template drafts that haven't been built yet",
  use_my_mac: "Do a job on Ty's Mac by looking at the screen",
  mac_status: "Is Command Link online on Ty's Mac",
  stop_my_mac: "Stop whatever Command is doing on Ty's Mac right now"
};

// 1. The client build holds none of that wording
for (const [n, s] of Object.entries(WORDS)) assert(!C.includes(s), "The client build doesn't contain " + n + "'s wording \"" + s + "\"");
assert(!C.includes("like the Playball demo") && !C.includes("when the business opens its Growth Pack"), "The client build no longer says \"like the Playball demo\" or \"opens its Growth Pack\"");

// 2. Each build's Command chat, with a mocked AI that calls the tools it's told to
const HOSTS = ["syd", "studio"];
const DBS = Object.fromEntries(HOSTS.map((h) => ["sb-" + h + ".test", { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }]));
const asks = Object.fromEntries(HOSTS.map((h) => [h, []])), plan = Object.fromEntries(HOSTS.map((h) => [h, []])); let seq = 0;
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
  if (u.includes("api.anthropic.com")) { const k = String(init.headers?.["x-api-key"] || ""); const h = HOSTS.find((x) => k.endsWith("-" + x));
    if (h && body && Array.isArray(body.tools) && body.tools.length) { asks[h].push(body); const next = plan[h].shift(); if (next) return Response.json({ content: next.map((c, i) => ({ type: "tool_use", id: "tu" + (++seq) + "_" + i, name: c.name, input: c.input || {} })), stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } }); }
    return Response.json({ content: [{ type: "text", text: "All quiet. Nothing waiting." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }); }
  if (u.includes("api.openai.com")) return Response.json({});
  return Response.json({}); };
globalThis.caches = undefined;

const W_ = { syd: (await import(CLIENT + "?agtools-syd")).default, studio: (await import(STUDIO + "?agtools-studio")).default }, ENV = {};
for (const h of HOSTS) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const call = async (h, p, b) => { waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const chat = async (h, calls = null, message = "Anything waiting for me?") => { asks[h].length = 0; plan[h] = calls ? [calls] : []; const r = await call(h, "/api/v1/operator/chat", { message }); return { r, b: asks[h][0], last: asks[h][asks[h].length - 1] }; };
const results = (body) => (body?.messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((c) => c.type === "tool_result").map((c) => (typeof c.content === "string" ? c.content : JSON.stringify(c.content)));

assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).s === 200, "Test Academy (client build) is set up");
const cl = await chat("syd");
assert(cl.r.s === 200 && cl.b, "Test Academy's Command chat answers and asks the AI with its tools");
const cn = cl.b.tools.map((t) => t.name);
assert(["work_in_background", "schedule_task", "list_scheduled_tasks", "research_in_parallel", "use_playbook", "publish_report"].every((n) => cn.includes(n)), "Test Academy's AI keeps its own agent tools (work_in_background, schedule_task, research_in_parallel, playbooks, publish_report)");
for (const n of TOOLS) assert(!cn.includes(n), "Test Academy's AI isn't offered " + n);
assert(!JSON.stringify(cl.b.tools).includes("Playball") && !JSON.stringify(cl.b.tools).includes("Ty's Mac"), "Nothing in Test Academy's tool list mentions Playball or Ty's Mac");

const before = JSON.stringify(DBS["sb-syd.test"].team_actions || []) + JSON.stringify((DBS["sb-syd.test"].team_settings || []).find((x) => x.key === "cmd_schedules") || null);
const cc = await chat("syd", TOOLS.map((name) => ({ name, input: name === "build_studio_website" ? { website: "https://example.com", name: "Example Gym" } : name === "use_my_mac" ? { task: "open Finder" } : name === "upgrade_draft_demos" ? { send_cold_when_built: true } : {} })), "Build a Studio website for Example Gym and check my Mac");
const rs = results(cc.last);
assert(cc.r.s === 200 && rs.length === TOOLS.length, "Test Academy's chat answers when the AI calls all six anyway (" + rs.length + " tool results)");
for (const [i, n] of TOOLS.entries()) assert(/isn't part of this Command/.test(rs[i] || ""), "Calling " + n + " in Test Academy's chat answers \"That isn't part of this Command.\"");
const after = JSON.stringify(DBS["sb-syd.test"].team_actions || []) + JSON.stringify((DBS["sb-syd.test"].team_settings || []).find((x) => x.key === "cmd_schedules") || null);
assert(after === before, "Nothing was queued on Test Academy: no Mac job card, no background build");

// 3. Studio's own Command
const st = await chat("studio");
assert(st.r.s === 200 && st.b, "Studio's own Command chat answers");
const sd = Object.fromEntries(st.b.tools.map((t) => [t.name, t]));
for (const n of TOOLS) assert(sd[n] && String(sd[n].description || "").startsWith(WORDS[n]), "Studio's own Command still offers " + n + " with its own wording");
assert(/like the Playball demo/.test(sd.build_studio_website.description) && /opens its Growth Pack/.test(sd.cancel_draft_upgrades.description), "Studio's descriptions are word for word (Playball demo, Growth Pack)");
const bs = sd.build_studio_website.input_schema || sd.build_studio_website.parameters, um = sd.use_my_mac.input_schema || sd.use_my_mac.parameters;
assert(bs.properties.website && bs.properties.name && bs.properties.industry_and_area && um.properties.task, "build_studio_website and use_my_mac keep their parameters");
const sc = await chat("studio", [{ name: "mac_status", input: {} }], "Is my Mac online?");
const sr = results(sc.last);
assert(sr.length === 1 && /"link_set_up":false/.test(sr[0]) && !/isn't part of this Command/.test(sr[0]), "mac_status still runs on Studio's own Command (Command Link not set up here)");
console.log("whitelabel-agent-tools-v359: all passed");
