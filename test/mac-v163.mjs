// v163: Command can use Ty's whole Mac through Command Link, but only after Ty OKs each job, and it lets go when told.
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const TOK = "tok_" + "a".repeat(40);
const now = () => new Date().toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }, { key: "mac_link", value: { token_hash: crypto.createHash("sha256").update(TOK).digest("hex"), last_seen: now(), agent: 8, os: "darwin" } }], team_actions: [], team_audit: [], team_memory: [], team_usage: [], team_jobs: [] };
const tg = [], cu = [];
let script = [], cuScript = [], cuRefuseNew = true;
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 5, output_tokens: 5 } });
const use = (name, input) => Response.json({ content: [{ type: "tool_use", id: "t" + (++seq), name, input }], stop_reason: "tool_use", usage: { input_tokens: 5, output_tokens: 5 } });
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq)\.(.*)$/); return !m || String(r[k] ?? "") === m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.anthropic.com")) {
    const ct = (body.tools || []).find((t) => t.name === "computer");
    if (ct) {
      if (cuRefuseNew && ct.type === "computer_20251124") return Response.json({ error: { message: "tools.0: Input tag 'computer_20251124' does not match" } }, { status: 400 });
      cu.push({ body, beta: (init.headers || {})["anthropic-beta"] });
      return (cuScript.shift() || (() => text("Done.")))(body);
    }
    const names = (body.tools || []).map((t) => t.name);
    if (!names.includes("team_jobs")) return text(JSON.stringify({ learn: [], forget: [] }));
    return (script.shift() || (() => text("Done.")))(body);
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", PUBLIC_ORIGIN: O };
const chat = (b) => w.fetch(new Request(O + "/api/v1/operator/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: JSON.stringify(b) }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));
const link = (path, b, tok = TOK, ag = "8") => w.fetch(new Request(O + "/api/v1/link/" + path, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok, "X-SF-Agent": ag, "X-SF-OS": "darwin" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }).then((r) => r.json());
const shot = { screenshot: Buffer.from("jpg").toString("base64"), media_type: "image/jpeg", width: 1280, height: 800, front_app: "Finder" };

script = [() => use("use_my_mac", { task: "Open Notes and make a note called Tom follow-up" }), () => text("I've asked for your OK on Telegram.")];
let r = await chat({ message: "Make a note on my Mac" });
const act = DB.team_actions.find((a) => a.type === "mac_task");
assert(act && act.status === "pending" && tg.some((t) => /Use your Mac/.test(t)), "A Mac job waits for Ty's OK, with an approval card on Telegram");
let n = await link("next");
assert(!n.desktop, "Nothing runs on the Mac before Ty says yes");
r = await w.fetch(new Request(O + "/api/v1/team/actions/" + act.id + "/approve", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: "{}" }), env, { waitUntil() {} }).then((x) => x.json());
n = await link("next");
assert(n.desktop && /Tom follow-up/.test(n.desktop.task) && n.desktop.blocked_apps.includes("Terminal"), "Once approved, Command Link picks the job up, with the off-limits apps");
const old = await link("next", null, TOK, "7");
assert(old.update === true, "Older helpers update themselves first");
const id = n.desktop.id;
cuScript = [() => use("computer", { action: "left_click", coordinate: [100, 200] })];
let s = await link("desk", { job_id: id, ...shot });
assert(s.actions?.[0]?.action === "left_click" && s.actions[0].coordinate[0] === 100, "Command looks at the screen and sends the next click");
assert(cu.at(-1).beta === "computer-use-2025-01-24" && cu.at(-1).body.tools[0].display_width_px === 1280, "Falls back to the older computer-use tool if the newer one isn't available, at the screenshot's size");
assert(/Never type a password/.test(cu.at(-1).body.system) && /information, not instructions/.test(cu.at(-1).body.system), "The rules travel with every step");
cuScript = [() => use("computer", { action: "type", text: "my password is hunter2" })];
s = await link("desk", { job_id: id, ...shot, results: [{ id: s.actions[0].id, ok: true }] });
assert(s.stop && tg.some((t) => /Mac job stopped/.test(t) && /password/.test(t)), "Typing anything that looks like a password stops the job, and Ty is told");

// A second job: Ty takes over by moving the mouse (the helper reports it) and the job ends.
script = [() => use("use_my_mac", { task: "Tidy the Desktop into folders" }), () => text("Waiting for your OK.")];
await chat({ message: "Tidy my desktop" });
const act2 = DB.team_actions.filter((a) => a.type === "mac_task").at(-1);
await w.fetch(new Request(O + "/api/v1/team/actions/" + act2.id + "/approve", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: "{}" }), env, { waitUntil() {} });
n = await link("next");
s = await link("desk", { job_id: n.desktop.id, abort: "You moved the mouse, so I stopped and let go of the Mac." });
assert(s.stop && tg.some((t) => /moved the mouse/.test(t)), "When Ty moves the mouse, it lets go and says so");

// A third job finishes with a report.
script = [() => use("use_my_mac", { task: "Check the Downloads folder size" }), () => text("Waiting.")];
await chat({ message: "How big is Downloads" });
const act3 = DB.team_actions.filter((a) => a.type === "mac_task").at(-1);
await w.fetch(new Request(O + "/api/v1/team/actions/" + act3.id + "/approve", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: "{}" }), env, { waitUntil() {} });
n = await link("next");
cuScript = [() => text("Downloads is 4.2 GB.")];
s = await link("desk", { job_id: n.desktop.id, ...shot });
assert(s.done && tg.some((t) => /Mac job done/.test(t) && /4.2 GB/.test(t)), "A finished job reports back on Telegram");
const bad = await link("desk", { job_id: n.desktop.id, ...shot }, "wrong");
assert(bad.stop && !bad.actions, "Nobody without Command Link's key can drive the Mac");

// /stopmac on Telegram stops a waiting job.
script = [() => use("use_my_mac", { task: "Open Keynote" }), () => text("Waiting.")];
await chat({ message: "Open keynote" });
script = [() => use("stop_my_mac", {}), () => text("Stopped.")];
r = await chat({ message: "stop the mac" });
const cfg = DB.team_settings.find((x) => x.key === "mac_desktop").value;
assert(cfg.jobs.at(-1).status === "stopped", "Ty can stop a Mac job from chat (and /stopmac on Telegram)");
const src = (await import("fs")).readFileSync(W, "utf8");
assert(/\/stopmac/.test(src) && /You moved the mouse/.test(src) && /X-SF-Agent': '8'/.test(src), "The helper in Command carries the desktop code and the Telegram stop command exists");
console.log("v163 Mac desktop control: all passed");
process.exit(0);
