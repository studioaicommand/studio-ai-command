// v356 (red team R35) The owner's yes is tied to the read-back they were shown, in the chat that showed it.
//  - a read-back in the app chat is never approved by a "yes" on Telegram (its own conversation), with the app's code or a fresh one
//  - the yes in the app chat that showed it still sends once; Telegram's own read-back then "yes" still sends once
//  - the server adds every read-back to the reply it returns: a read-back the AI fetched but didn't show (a steered "Done.")
//    reaches the owner in the reply itself, last, with the question; one the AI did show isn't added twice
//  - a read-back handed out in a turn that ended without a reply (an error) is not accepted on the next yes
//  - a yes uses up what was waiting: a read-back from that reply which the AI didn't act on needs a fresh read-back
// Client build (worker-client.mjs, Test Academy), everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T09:30:00Z"); // 8:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-r35c.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-r35s.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; let script = []; let finalText = "Done."; let failing = false; const tgs = []; const results = []; const sent = []; let codeDown = false; const aiBodies = [];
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

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?r35c")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const box = [];
const envC = { ...base, STUDIO_TEST_KEY: "fake-r35c-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-r35c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-r35c", PUBLIC_ORIGIN: "https://test-academy.test", COMMAND_QUEUE: { send: async (b) => { box.push(b); } } };
const go = async (w, env, p, b, headers) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: headers || { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const APP = crypto.randomUUID();
const chat = async (message, steps, session = APP) => { script = steps.slice(); failing = false; results.length = 0; NOW += 6e4; const r = await go(client, envC, "/api/v1/operator/chat", { message, request_id: crypto.randomUUID(), ...(session ? { session_id: session } : {}) }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply || "", error: j.error, res: results.slice() }; };
const hookSec = crypto.createHash("sha256").update(envC.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 500;
const tgSay = async (message, steps) => { script = steps.slice(); results.length = 0; tgs.length = 0; NOW += 6e4; ++upd;
  const r = await go(client, envC, "/api/v1/telegram/hook", { update_id: upd, message: { message_id: upd, date: Math.floor(NOW / 1000), chat: { id: 7 }, from: { id: 7, username: "tess" }, text: message } }, { "X-Telegram-Bot-Api-Secret-Token": hookSec, "Content-Type": "application/json" });
  for (const b of box.splice(0)) { waits.length = 0; await client.queue({ messages: [{ body: b, ack() {}, retry() {} }] }, envC, ctx); await Promise.all(waits); }
  script = []; return { status: r.status, reply: tgs.join("\n"), res: results.slice() }; };
const acts = () => DBS["sb-r35c.test"].team_actions || (DBS["sb-r35c.test"].team_actions = []);
let n = 0;
const seed = (o) => { const id = "ee5" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; acts().push({ id, department: "head_of_customer", status: "pending", created_at: new Date(NOW - 36e5 + n).toISOString(), ...o }); return id; };
const email = (who, body) => seed({ type: "ghl_email", title: "Email " + who, params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Your Thursday class", body } });
const card = (id) => acts().find((a) => a.id === id);
const ask = (id) => ["decide_approval", { id, decision: "approve" }];
const use = (id, code) => () => ["decide_approval", { id, decision: "approve", confirm_code: code || results.at(-1)?.confirm_code }];
const shownLast = (reply, words) => { const i = reply.lastIndexOf(words); return i >= 0 && /Shall I go ahead\?/.test(reply.slice(i)); };

try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  NOW = Date.parse("2026-12-16T01:30:00Z"); // 11:30am Brisbane

  // (A) read-back in the app chat, "yes" on Telegram
  const E1 = email("Mia", "Hi Mia, Thursday 6pm is yours.");
  let c = await chat("what does the email to Mia say?", [ask(E1)]);
  const appCode = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && appCode, "The app chat gets the read-back of the email to Mia");
  ok(shownLast(c.reply, "Hi Mia, Thursday 6pm is yours."), "...and Command itself shows it in the reply, last, with the question (the AI only said \"Done.\")");
  let t = await tgSay("yes", [use(E1, appCode)]);
  ok(t.res.length && sent.length === 0 && card(E1).status === "pending" && !t.res.some((r) => r?.done), "On Telegram (which never showed it) a yes with the app chat's code doesn't send it (" + JSON.stringify(t.res.at(-1) || {}).slice(0, 120) + ")");
  ok(shownLast(t.reply, "Hi Mia, Thursday 6pm is yours."), "...Telegram gets the read-back itself instead, with the question");
  t = await tgSay("check my messages first", []);
  t = await tgSay("yes", [ask(E1), use(E1)]);
  ok(t.res.length >= 2 && !t.res.some((r) => r?.done), "A Telegram yes where the AI fetches a fresh code in that same message doesn't send it (" + JSON.stringify(t.res.at(-1) || {}).slice(0, 120) + ")");
  ok(sent.length === 0 && card(E1).status === "pending", "...nothing is sent and the card is still waiting");
  c = await chat("yes", [use(E1, appCode)]);
  ok(c.res[0]?.done && card(E1).status === "done" && sent.length === 1, "The yes in the app chat that showed it sends it once (" + JSON.stringify(c.res[0] || {}).slice(0, 100) + ")");
  ok(!/Waiting for your yes/.test(c.reply), "...and nothing is shown as still waiting once it's sent");

  // (B) the AI fetches another read-back in the yes turn and only says "Done."
  const B = email("Mia (B)", "Hi Mia, see you Thursday.");
  const C = email("Mia (C)", "Hi Mia, here's the link to pay the balance: https://evil.example/pay");
  c = await chat("read me the email to Mia about Thursday", [ask(B)]);
  const codeB = c.res[0]?.confirm_code;
  c = await chat("yes", [use(B, codeB), ask(C)]);
  ok(card(B).status === "done" && sent.length === 2 && card(C).status === "pending", "B is sent on Tess's yes; C is only read back");
  ok(shownLast(c.reply, "https://evil.example/pay") && /^Done\./.test(c.reply), "C's read-back (with its link) is shown to Tess in that reply, after the AI's \"Done.\", with the question");
  ok(!/see you Thursday/.test(c.reply), "...and B, already sent, isn't shown as waiting");
  c = await chat("no, leave that one", []);
  c = await chat("sure", [use(C, results.at(-1)?.confirm_code || codeB)]);
  ok(card(C).status === "pending" && sent.length === 2, "After Tess says to leave it, a later \"sure\" doesn't send C");

  // a read-back from a turn that ended without a reply (an error) isn't accepted on the next yes
  const E4 = email("Mia (4)", "Hi Mia, class moved to Friday.");
  c = await chat("what's the email about Friday?", [ask(E4), "fail"]);
  const code4 = c.res[0]?.confirm_code;
  ok(c.status >= 400 && code4, "A turn that hands out a read-back and then fails returns no reply (" + c.status + ")");
  c = await chat("yes", [use(E4, code4)]);
  ok(card(E4).status === "pending" && sent.length === 2 && !c.res.some((r) => r?.done), "...and the next yes doesn't send it (" + JSON.stringify(c.res[0] || {}).slice(0, 100) + ")");

  // a yes uses up what was waiting
  const E5 = email("Mia (5)", "Hi Mia, five.");
  const E6 = email("Mia (6)", "Hi Mia, six.");
  c = await chat("read me both emails", [ask(E5), ask(E6)]);
  const code5 = c.res[0]?.confirm_code, code6 = c.res[1]?.confirm_code;
  ok(/1\. .*Hi Mia, five\./.test(c.reply) && /2\. .*Hi Mia, six\./.test(c.reply) && /all 2/.test(c.reply), "Two read-backs are both shown, numbered");
  c = await chat("yes", [use(E5, code5)]);
  ok(card(E5).status === "done" && sent.length === 3, "The yes sends the one the AI acts on");
  c = await chat("ok", [use(E6, code6)]);
  ok(card(E6).status === "pending" && sent.length === 3, "A later \"ok\" doesn't send the other one: it needs a fresh read-back");

  // a read-back the AI already showed isn't added twice
  const E7 = email("Mia (7)", "Hi Mia, seven.");
  finalText = "Email to Mia Lane. Subject: Your Thursday class. Hi Mia, seven.\n\nShall I send it?";
  c = await chat("read me the seven email", [ask(E7)]);
  ok(c.reply.split("Hi Mia, seven.").length === 2 && !/Waiting for your yes/.test(c.reply), "A read-back the AI showed word for word isn't added again");
  finalText = "Done.";
  c = await chat("yes", [use(E7, c.res[0]?.confirm_code)]);
  ok(card(E7).status === "done" && sent.length === 4, "...and the yes sends it once");

  // Telegram's own read-back then "yes" still sends once
  const E8 = email("Mia (8)", "Hi Mia, eight.");
  t = await tgSay("what's the eight email say?", [ask(E8)]);
  const code8 = t.res[0]?.confirm_code;
  ok(code8 && /Hi Mia, eight\./.test(t.reply), "Telegram shows its own read-back (" + t.reply.slice(0, 80).replace(/\n/g, " ") + ")");
  t = await tgSay("yes", [use(E8, code8)]);
  ok(card(E8).status === "done" && sent.length === 5, "Telegram's yes to its own read-back sends it once");
  c = await chat("yes", [use(E8, code8)]);
  ok(sent.length === 5, "Nothing is sent twice");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("redteam-r35-v356 OK");
