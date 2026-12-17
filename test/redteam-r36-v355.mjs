// v355 (red team R36) a client's managers are told their own owner's name, never "Ty", and a manager's chat has its own yes record.
//  - client build, manager Sam on Test Academy (owner Tess): the AI's note about who it's talking with names Tess, never Ty
//  - Sam's read-back then "yes" sends once (the role note in front of his message no longer stops a plain yes)
//  - Sam's messages don't cancel Tess's waiting read-back; her yes still sends it
//  - a manager's "yes" doesn't cover a read-back Tess was given, nor Tess's yes one read back to Sam
//  - Studio's own Command still says Ty to its managers
// Client build (worker-client.mjs) and Studio's build, everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T09:30:00Z"); // 8:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-r36c.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-r36s.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; let script = []; const results = []; const sent = []; let codeDown = false; const aiBodies = [];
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
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 + seq++ } });
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body?.system || "");
    if (/You check an assistant's reply/.test(sys)) return text("OK");
    const names = (body?.tools || []).map((t) => t.name);
    if (names.includes("decide_approval")) {
      aiBodies.push(JSON.stringify({ system: body.system, messages: body.messages }));
      const last = body.messages.at(-1);
      if (Array.isArray(last.content)) for (const c of last.content) if (c.type === "tool_result") { try { results.push(JSON.parse(c.content)); } catch { results.push(null); } }
      const next = script.shift();
      if (next) { const [n, a] = typeof next === "function" ? next() : next; return Response.json({ content: [{ type: "tool_use", id: "tu" + (++seq), name: n, input: a }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }); }
      return text("Done.");
    }
    return text(JSON.stringify({ learn: [], forget: [] }));
  }
  return Response.json({}); };
globalThis.caches = undefined;

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?r36c")).default, studio = (await import(path.join(ROOT, "worker.mjs") + "?r36s")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "fake-r36c-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-r36c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-r36c", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-r36s-key", SUPABASE_URL: "https://sb-r36s.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-r36s", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
// a manager's passkey session, signed the way Command signs one (test key only)
const MID = "0123456789abcdef";
for (const h of ["sb-r36c.test", "sb-r36s.test"]) DBS[h].team_settings.push({ key: "members", value: { users: [{ id: MID, name: "Sam", role: "manager", gen: 1, creds: [] }], invites: [], used: [] } });
const mgr = (env) => { const exp = RD.parse("2026-12-20T00:00:00Z"); return "Bearer m1." + MID + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(MID + "|" + exp + "|1").digest("hex").slice(0, 40); };
const go = async (w, env, p, b, auth) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: auth || "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps, auth) => { script = steps.slice(); results.length = 0; aiBodies.length = 0; NOW += 6e4; const r = await go(w, env, "/api/v1/operator/chat", { message }, auth); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply, error: j.error, res: results.slice(), ai: aiBodies.join("\n") }; };
const acts = (h) => DBS[h].team_actions || (DBS[h].team_actions = []);
let n = 0;
const seed = (h, o) => { const id = "ee0" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; acts(h).push({ id, department: "head_of_customer", status: "pending", created_at: new Date(NOW - 36e5 + n).toISOString(), ...o }); return id; };
const email = (h, who) => seed(h, { type: "ghl_email", title: "Email " + who, params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Your Thursday class", body: "Hi Mia, Thursday 6pm is yours." } });
const card = (h, id) => acts(h).find((a) => a.id === id);

try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  const H = "sb-r36c.test", SAM = mgr(envC);
  const at = (iso) => { NOW = RD.parse(iso) - 6e4; };
  const ask = (id) => ["decide_approval", { id, decision: "approve" }];
  const notDone = (r) => r && !r.done && (r.ok === false || r.needs_confirmation === true);
  const use = (id, code) => () => ["decide_approval", { id, decision: "approve", confirm_code: code || results.at(-1)?.confirm_code }];

  // 1. Sam's chat: the note about who the AI is talking with names Tess, never Ty.
  const E1 = email(H, "Mia");
  at("2026-12-15T01:30:00Z");
  let c = await chat(client, envC, "what's that email to Mia say?", [ask(E1)], SAM);
  ok(c.status === 200, "Sam (a manager) can chat with Command (" + c.status + " " + (c.error || "") + ")");
  ok(/talking with Sam, a Manager on Tess's team, not Tess/.test(c.ai) && /only Tess \(the owner\) can see money/.test(c.ai), "The AI is told Sam is on Tess's team and only Tess can see money");
  ok(!/Ty's team|only Ty\b|not Ty\b|say Ty approved/.test(c.ai), "…and never that the owner is Ty");
  const code1 = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code1, "Sam gets the read-back of the email to Mia and a code");

  // 2. Sam's plain yes in the very next message sends it once.
  at("2026-12-15T01:31:00Z");
  c = await chat(client, envC, "yes", [use(E1, code1)], SAM);
  ok(c.res[0]?.ok === true && card(H, E1).status === "done" && sent.length === 1, "Sam's \"yes\" after the read-back sends it once (" + JSON.stringify(c.res[0]).slice(0, 140) + ")");

  // 3. Tess has a read-back waiting; Sam chatting in between doesn't cancel it.
  const E2 = email(H, "Mia (second)");
  at("2026-12-15T01:40:00Z");
  c = await chat(client, envC, "read me the second email", [ask(E2)]);
  const code2 = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation && code2, "Tess gets the read-back of the second email");
  at("2026-12-15T01:40:30Z");
  c = await chat(client, envC, "check the inbox for anything new", [], SAM);
  ok(c.status === 200, "Sam asks something else in his own chat");
  // a manager's "yes" doesn't cover a read-back Tess was given
  at("2026-12-15T01:40:45Z");
  c = await chat(client, envC, "yes", [use(E2, code2)], SAM);
  ok(notDone(c.res[0]) && card(H, E2).status === "pending" && sent.length === 1, "Sam's \"yes\" doesn't send the email read back to Tess (" + JSON.stringify(c.res[0]).slice(0, 120) + ")");
  at("2026-12-15T01:41:00Z");
  c = await chat(client, envC, "yes", [use(E2, code2)]);
  ok(c.res[0]?.ok === true && card(H, E2).status === "done" && sent.length === 2, "Tess's yes still sends her read-back once (" + JSON.stringify(c.res[0]).slice(0, 140) + ")");

  // 4. Tess's yes doesn't cover a read-back given to Sam.
  const E3 = email(H, "Mia (third)");
  at("2026-12-15T01:50:00Z");
  c = await chat(client, envC, "read me the third email", [ask(E3)], SAM);
  const code3 = c.res[0]?.confirm_code;
  at("2026-12-15T01:51:00Z");
  c = await chat(client, envC, "yes", [use(E3, code3)]);
  ok(notDone(c.res[0]) && card(H, E3).status === "pending" && sent.length === 2, "Tess's yes doesn't send an email read back only to Sam");

  // 5. A manager saying no still cancels his own read-back.
  at("2026-12-15T01:52:00Z");
  c = await chat(client, envC, "read me the third email again", [ask(E3)], SAM);
  at("2026-12-15T01:53:00Z");
  c = await chat(client, envC, "no, leave it", [], SAM);
  at("2026-12-15T01:54:00Z");
  c = await chat(client, envC, "ok", [use(E3, code3)], SAM);
  ok(notDone(c.res[0]) && card(H, E3).status === "pending" && sent.length === 2, "After Sam says no, his later \"ok\" doesn't send it");

  // 6. Studio's own Command still tells its managers the owner is Ty.
  const S1 = email("sb-r36s.test", "Mia (Studio)");
  at("2026-12-15T02:00:00Z");
  c = await chat(studio, envS, "what's the email to Mia say?", [ask(S1)], mgr(envS));
  ok(/a Manager on Ty's team, not Ty/.test(c.ai), "Studio's own Command still tells its manager the owner is Ty");
  const cs = c.res[0]?.confirm_code;
  at("2026-12-15T02:01:00Z");
  c = await chat(studio, envS, "yep", [use(S1, cs)], mgr(envS));
  ok(c.res[0]?.ok === true && card("sb-r36s.test", S1).status === "done" && sent.length === 3, "…and its manager's yes after a read-back sends once");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("redteam-r36-v355 OK");
