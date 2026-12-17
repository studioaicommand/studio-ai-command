// v350 (QA Q4) Outreach Autopilot's hold and Check-replies drafts, without a browser: the Mac helper is played by hand over
// /api/v1/link/next and /api/v1/link/pb. When the helper reports that someone Ty messages has an old chat ("has_thread"),
// Command must draft a reply that follows on from it and put it on Telegram as a dm_reply card. v348 moved Studio's DM
// playbook out of 031-team-actions, but apDraft (034-team-tools) still named the old DM_PLAYBOOK variable: the draft threw,
// the error was swallowed, Kristýna was held with no draft and no card, and every deploy stopped at test/autopilot-v92.mjs.
import http from "node:http";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const now = new Date().toISOString();
const item = (id, name, url, message) => ({ id, channel: "facebook", step: "warm", person_name: name, business_name: name, profile_url: url, message, hook: "", status: "ready", created_at: now, updated_at: now, prospect_id: "p" + id });
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 42 } }], team_usage: [], team_actions: [], agent_clients: [], agent_prospects: [] };
let seq = 0; const tgs = [], asks = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "or", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|neq|in|is)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "is") return m[2] === "null" ? r[k] == null : true; return true; });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body; } catch { body = init.body; }
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); if (path === "team_settings") { for (const r of rows) { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } } else t.push(...rows); return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.anthropic.com")) { asks.push(body); const names = (body.tools || []).map((t) => t.name);
    const use = (name, input) => Response.json({ content: [{ type: "tool_use", id: "t" + (++seq), name, input }], stop_reason: "tool_use", usage: { input_tokens: 3000, output_tokens: 120 } });
    if (names.includes("save_reply")) return use("save_reply", { needs_reply: true, context: "She launched her tiered membership; you asked about Kajabi.", reply: "Hey Kristýna! So good to hear the membership is live. How are people finding the tiers?", intent: "friendly" });
    return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  if (u.includes("api.telegram.org")) { tgs.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 + tgs.length } }); }
  return new Response("", { status: 404 }); };
const w = (await import(W)).default;
const O = "https://cmd.test";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", AP_TEST_FAST: "1", PUBLIC_ORIGIN: O };
const ctx = { waitUntil: () => {} };
const req = async (path, { method = "GET", body, headers = {} } = {}) => { const r = await w.fetch(new Request(O + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined }), env, ctx); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch {} return { s: r.status, j, text }; };
const team = (path, b) => req("/api/v1/team" + path, { method: b ? "POST" : "GET", body: b, headers: { Authorization: "Bearer k" } });
const st = (k) => DB.team_settings.find((r) => r.key === k)?.value;

DB.team_settings.push({ key: "dm_queue", value: { cfg: {}, items: [item("k1", "Kristýna Novak", "https://www.facebook.com/kristyna.novak", "Hey Kristýna! Hope you're well. How's everything been going?")] } });

// The Mac helper links up and checks in as the current Command Link
let x = await team("/mac-link/setup", {});
const code = x.j.command.match(/install\/([a-f0-9]{24})/)[1];
const script = (await req("/link/install/" + code)).text;
const token = script.match(/<key>SF_T<\/key><string>([a-f0-9]{64})<\/string>/)?.[1];
const ver = /'X-SF-Agent': '(\d+)'/.exec(script.split("<<'SFAGENT'\n")[1] || "")?.[1];
assert(token && +ver >= 4, "The installer gives the helper its token and it's Command Link 4 or newer");
const link = (path, body) => req("/api/v1/link/" + path, { method: body ? "POST" : "GET", body, headers: { Authorization: "Bearer " + token, "X-SF-Agent": ver, "X-SF-OS": "darwin" } });
x = await link("next");
assert(x.j.ok && !x.j.update, "The helper checks in");

x = await team("/dm-queue/send-batch", { ids: ["k1"] });
assert(x.j.ok && x.j.autopilot && x.j.count === 1, "Ty approves Kristýna's hello and Autopilot takes it");
x = await link("next");
const task = x.j.task;
assert(task && task.id && task.mode === "pb", "The helper picks up the Autopilot run");

x = await link("pb", { task_id: task.id });
const op = x.j.op;
assert(op && op.op === "send" && op.check_history === true && /Kristýna/.test(op.names.join(" ")), "Autopilot asks the helper to message Kristýna, checking for an old chat first");

const rows = ["Kristýna: We launched the tiered membership!", "You: Amazing! Kajabi or your own site?"];
const asks0 = asks.length;
x = await link("pb", { task_id: task.id, last: { n: op.n, status: "has_thread", rows } });
assert(x.s === 200 && x.j.ok, "The helper reports the old chat");
const ask = asks.slice(asks0).find((a) => (a.tools || []).some((t) => t.name === "save_reply"));
assert(ask && /DM DESK PLAYBOOK/.test(ask.system) && /follows on naturally/.test(ask.system) && /Kajabi/.test(JSON.stringify(ask.messages)), "The Reply Coach reads the old chat with the DM playbook");
const card = DB.team_actions.find((a) => a.type === "dm_reply" && a.params.name === "Kristýna Novak");
assert(card && card.params.via === "profile" && /membership is live/.test(card.params.message), "Someone Ty has chatted with is held: a reply that follows on from the chat is saved as a card");
assert(tgs.some((t) => /Kristýna/.test(t) && /membership is live/.test(t)), "...and goes to Telegram for Ty to approve");
const k1 = st("dm_queue").items.find((k) => k.id === "k1");
assert(k1.held === true && /membership is live/.test(k1.alt || "") && /on Telegram to approve/.test(k1.send_error || ""), "The DM Desk shows Kristýna held, with the reply that fits");
console.log("v350 autopilot hold draft OK"); process.exit(0);
