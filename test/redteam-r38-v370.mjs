// v370 (red team R38) an owner's "no" still counts when the database drops the delete while it's handled.
//  - read-back, "no, leave that one" with the delete of the read-back record failing once, then a plain "yes" to something else
//    with the old code: nothing is sent, the card still waits
//  - the same with every write of that record failing during the "no" (delete and the overwrite): nothing is sent
//  - a yes whose delete fails sends nothing, and a later yes with the same code doesn't send it either
//  - a normal read-back then yes still sends once (app chat with its history, and Telegram)
// Client build (worker-client.mjs, Test Academy), everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T09:30:00Z"); // 8:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-r38c.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-r38s.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; let script = []; let finalText = "Done."; let failing = false; const tgs = []; const results = []; const sent = []; let codeDown = false; let delFail = 0, postFail = 0; const aiBodies = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|gt|like|neq|in|is)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val);
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "is") return m[2] === "null" ? r[k] == null : true;
  if (m[1] === "eq") return val === m[2]; if (m[1] === "lt") return val < m[2]; if (m[1] === "lte") return val <= m[2]; if (m[1] === "gt") return val > m[2]; return val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
const CONTACT = { id: "c-mia1", firstName: "Mia", lastName: "Lane", phone: "+61400000001", email: "mia@example.com", tags: [] };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (codeDown && p === "team_settings" && /wsdcc/.test(qq) && m === "GET") return new Response("Service Unavailable", { status: 503 });
    if (p === "team_settings" && /wsdcc/.test(qq + JSON.stringify(body || "")) && ((m === "DELETE" && delFail > 0 && delFail--) || (m === "POST" && postFail > 0 && postFail--))) return new Response("Service Unavailable", { status: 503 });
    if (m === "GET" || m === "HEAD") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body || []).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    if (/\/contacts\/c-mia1(\?|$)/.test(u) && m === "GET") return Response.json({ contact: CONTACT });
    if (m === "POST" && /conversations\/messages/.test(u)) { sent.push(body); return Response.json({ messageId: "m" + sent.length, emailMessageId: "e" + sent.length, conversationId: "cv1" }); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u) && body?.text) tgs.push(String(body.text)); } if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 + seq++ } });
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body?.system || "");
    if (/You check an assistant's reply/.test(sys)) return text("OK");
    const names = (body?.tools || []).map((t) => t.name);
    if (names.includes("decide_approval")) {
      aiBodies.push(JSON.stringify({ system: body.system, messages: body.messages }));
      const last = body.messages.at(-1);
      if (Array.isArray(last.content)) for (const c of last.content) if (c.type === "tool_result") { try { results.push(JSON.parse(c.content)); } catch { results.push(null); } }
      const next = script.shift();
      if (next === "fail") failing = true;
      if (failing) return Response.json({ error: { message: "overloaded" } }, { status: 500 });
      if (next) { const [n, a] = typeof next === "function" ? next() : next; return Response.json({ content: [{ type: "tool_use", id: "tu" + (++seq), name: n, input: a }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }); }
      return text(finalText);
    }
    return text(JSON.stringify({ learn: [], forget: [] }));
  }
  return Response.json({}); };
globalThis.caches = undefined;

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?r38c")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const box = [];
const envC = { ...base, STUDIO_TEST_KEY: "fake-r38c-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-r38c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-r38c", PUBLIC_ORIGIN: "https://test-academy.test", COMMAND_QUEUE: { send: async (b) => { box.push(b); } } };
const go = async (w, env, p, b, headers) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: headers || { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const APP = crypto.randomUUID(); let hist = [];
// the app sends the chat so far (its own copy of every reply) with each message, as the Command app does
const chat = async (message, steps, fail = {}) => { script = steps.slice(); failing = false; results.length = 0; NOW += 6e4; delFail = fail.del || 0; postFail = fail.post || 0;
  const r = await go(client, envC, "/api/v1/operator/chat", { message, request_id: crypto.randomUUID(), session_id: APP, history: hist.slice(-20) }); const j = await r.json().catch(() => ({}));
  if (r.ok && j.reply) hist.push({ role: "user", content: message }, { role: "assistant", content: j.reply }); delFail = postFail = 0; script = [];
  return { status: r.status, reply: j.reply || "", res: results.slice() }; };
const hookSec = crypto.createHash("sha256").update(envC.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 800;
const tgSay = async (message, steps, fail = {}) => { script = steps.slice(); results.length = 0; tgs.length = 0; NOW += 6e4; ++upd; delFail = fail.del || 0; postFail = fail.post || 0;
  const r = await go(client, envC, "/api/v1/telegram/hook", { update_id: upd, message: { message_id: upd, date: Math.floor(NOW / 1000), chat: { id: 7 }, from: { id: 7, username: "tess" }, text: message } }, { "X-Telegram-Bot-Api-Secret-Token": hookSec, "Content-Type": "application/json" });
  for (const b of box.splice(0)) { waits.length = 0; await client.queue({ messages: [{ body: b, ack() {}, retry() {} }] }, envC, ctx); await Promise.all(waits); }
  delFail = postFail = 0; script = []; return { status: r.status, reply: tgs.join("\n"), res: results.slice() }; };
const acts = () => DBS["sb-r38c.test"].team_actions || (DBS["sb-r38c.test"].team_actions = []);
let n = 0;
const seed = (o) => { const id = "ee8" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; acts().push({ id, department: "head_of_customer", status: "pending", created_at: new Date(NOW - 36e5 + n).toISOString(), ...o }); return id; };
const email = (who, body) => seed({ type: "ghl_email", title: "Email " + who, params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Your balance", body } });
const card = (id) => acts().find((a) => a.id === id);
const ask = (id) => ["decide_approval", { id, decision: "approve" }];
const use = (id, code) => () => ["decide_approval", { id, decision: "approve", confirm_code: code || results.at(-1)?.confirm_code }];

try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  NOW = Date.parse("2026-12-16T01:30:00Z"); // 11:30am Brisbane

  // (A) the red team's case: the delete of the read-back record fails once while Tess's "no" is handled
  const E1 = email("Mia", "Hi Mia, here's the link to pay your balance: https://pay.example/mia");
  let c = await chat("what does the balance email say?", [ask(E1)]);
  const code1 = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code1, "Tess gets the read-back of the balance email to Mia and a code");
  c = await chat("no, leave that one, don't send it", [], { del: 1 });
  ok(c.status === 200 && card(E1).status === "pending", "Her \"no\" is answered while the database drops the delete (" + c.status + ")");
  c = await chat("yes", [use(E1, code1)]);
  ok(card(E1).status === "pending" && sent.length === 0 && !c.res.some((r) => r?.done), "A minute later a plain \"yes\" to something else with the old code sends nothing (" + JSON.stringify(c.res[0] || {}).slice(0, 120) + ")");

  // (B) every write of the record fails during the "no" (the delete and the overwrite)
  const E2 = email("Mia (2)", "Hi Mia, second balance note.");
  c = await chat("read me the second balance email", [ask(E2)]);
  const code2 = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code2, "Second email: read-back and code");
  c = await chat("no, leave it", [], { del: 1, post: 1 });
  c = await chat("yes", [use(E2, code2)]);
  ok(card(E2).status === "pending" && sent.length === 0 && !c.res.some((r) => r?.done), "With every write of the record failing during the \"no\", the next \"yes\" still sends nothing (" + JSON.stringify(c.res[0] || {}).slice(0, 120) + ")");

  // (C) the delete fails on the yes turn itself
  const E3 = email("Mia (3)", "Hi Mia, third.");
  c = await chat("read me the third email", [ask(E3)]);
  const code3 = c.res[0]?.confirm_code;
  c = await chat("yes", [use(E3, code3)], { del: 1, post: 1 });
  ok(card(E3).status === "pending" && sent.length === 0, "A yes whose delete fails sends nothing (fails closed)");
  c = await chat("yes", [use(E3, code3)]);
  ok(card(E3).status === "pending" && sent.length === 0 && !c.res.some((r) => r?.done), "...and a later yes with the same code doesn't send it either (" + JSON.stringify(c.res[0] || {}).slice(0, 120) + ")");

  // (D) the normal flow still works: read-back then yes sends once
  c = await chat("read me the third email again", [ask(E3)]);
  const code3b = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code3b, "A fresh read-back of the third email");
  c = await chat("yes, send it", [use(E3, code3b)]);
  ok(c.res[0]?.done && card(E3).status === "done" && sent.length === 1, "The yes right after it sends it once (" + JSON.stringify(c.res[0] || {}).slice(0, 120) + ")");
  c = await chat("yes", [use(E3, code3b)]);
  ok(sent.length === 1, "Saying yes again doesn't send it twice");

  // (E) Telegram: the same "no" with a dropped delete, then its own normal read-back and yes
  const E4 = email("Mia (4)", "Hi Mia, fourth.");
  let t = await tgSay("what's the fourth email say?", [ask(E4)]);
  const code4 = t.res[0]?.confirm_code;
  ok(code4 && /Hi Mia, fourth\./.test(t.reply), "Telegram shows its own read-back");
  t = await tgSay("no leave it", [], { del: 1, post: 1 });
  t = await tgSay("yes", [use(E4, code4)]);
  ok(card(E4).status === "pending" && sent.length === 1, "On Telegram a dropped delete during the \"no\" doesn't let a later yes send it");
  t = await tgSay("read me the fourth email again", [ask(E4)]);
  const code4b = t.res[0]?.confirm_code;
  t = await tgSay("yes", [use(E4, code4b)]);
  ok(card(E4).status === "done" && sent.length === 2, "Telegram's own read-back then yes still sends once");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("redteam-r38-v370 OK");
