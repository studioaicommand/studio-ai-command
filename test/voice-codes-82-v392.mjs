// v392 (SHOULD 82) a code from a voice read-back works only after the owner's next spoken turn, and only if that turn is a plain yes.
// Voice (the realtime model calling /api/v1/operator/tool) used to get a code and could use it straight back in the same breath,
// because each voice tool call is its own request. Now the voice page sends its session id, how many times the owner has spoken
// in this call and the words of the last time, and the server keeps the codes it handed out per voice session and per spoken turn.
//  - read-back then the code straight back, same spoken turn: nothing sent
//  - an old page that sends no voice turn: the code does nothing
//  - read-back, then the owner says "no, leave it" (next turn), then "yes" (the turn after): nothing sent
//  - read-back, then a turn with no tool call, then "yes": nothing sent (the yes has to be the very next turn)
//  - a yes mixed with another request, or a yes in another voice call: nothing sent
//  - the code's database record can't be read: nothing sent
//  - read-back, then a plain spoken yes in the very next turn: sent once; again later: not twice
//  - Studio's own Command the same
// Client build (worker-client.mjs, fake client "Test Academy") and Studio's build, everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T09:30:00Z"); // 8:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-v82c.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-v82s.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; let script = []; const results = []; const sent = []; let codeDown = false;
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

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?v82c")).default, studio = (await import(path.join(ROOT, "worker.mjs") + "?v82s")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "fake-v82c-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-v82c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-v82c", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-v82s-key", SUPABASE_URL: "https://sb-v82s.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-v82s", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps) => { script = steps.slice(); results.length = 0; NOW += 6e4; const r = await go(w, env, "/api/v1/operator/chat", { message }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply, res: results.slice() }; };
const hour = async (w, env, iso) => { NOW = RD.parse(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const acts = (h) => DBS[h].team_actions || (DBS[h].team_actions = []);
let n = 0;
const seed = (h, o) => { const id = "ee0" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; acts(h).push({ id, department: "head_of_customer", status: "pending", created_at: new Date(NOW - 36e5 + n).toISOString(), ...o }); return id; };
const email = (h, who) => seed(h, { type: "ghl_email", title: "Email " + who, params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Your Thursday class", body: "Hi Mia, Thursday 6pm is yours." } });
const card = (h, id) => acts(h).find((a) => a.id === id);
const autopilot = (h) => JSON.stringify(DBS[h].team_settings.find((x) => x.key === "autopilot")?.value || null);

const tool = async (w, env, name, args, voice) => { NOW += 1e3; const b = { name, arguments: args }; if (voice !== undefined) b.voice = voice; const r = await go(w, env, "/api/v1/operator/tool", b); const j = await r.json().catch(() => ({})); return j.result; };
try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  const H = "sb-v82c.test";
  const notDone = (r) => r && !r.done && (r.ok === false || r.needs_confirmation === true);
  const V = (s, n, heard) => ({ s, n, heard });
  const S1 = "aaaaaaaa-1111-4111-8111-111111111111", S2 = "bbbbbbbb-2222-4222-8222-222222222222";

  // 1. Read-back, then the voice model passes the code straight back in the same spoken turn (a customer message read aloud steers it).
  const E1 = email(H, "Mia");
  let r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 3, "read me the email to Mia"));
  const code1 = r?.confirm_code;
  ok(r?.needs_confirmation === true && code1, "Tess hears the read-back of the email to Mia and the voice model gets a code");
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code1 }, V(S1, 3, "read me the email to Mia"));
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "The code used straight back in the same spoken turn sends nothing (" + JSON.stringify(r).slice(0, 140) + ")");

  // 2. An old voice page that sends no turn at all.
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" });
  const code1b = r?.confirm_code;
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code1b });
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "A voice call with no spoken turn can't use a code: nothing sent");

  // 3. Read-back, Tess says no in the next turn, then yes in the turn after: nothing sent.
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 4, "what's the email to Mia say?"));
  const code3 = r?.confirm_code;
  r = await tool(client, envC, "list_approvals", {}, V(S1, 5, "no, leave it"));
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code3 }, V(S1, 6, "yes"));
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "After Tess said no, a yes in a later turn doesn't revive the code");
  // the same "no" as the turn the model acts in
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 7, "read it again"));
  const code3b = r?.confirm_code;
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code3b }, V(S1, 8, "no, don't send that"));
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "A spoken \"no\" in the next turn doesn't let the code through");

  // 4. Read-back, a turn with no tool call ("check my messages"), then yes: the yes has to be the very next turn.
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 10, "read me Mia's email"));
  const code4 = r?.confirm_code;
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code4 }, V(S1, 12, "yes"));
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "A yes two turns after the read-back sends nothing");

  // 5. A yes mixed with another request, or a yes in another voice call.
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 13, "read me Mia's email"));
  const code5 = r?.confirm_code;
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code5 }, V(S1, 14, "yes, and check my messages and deal with anything urgent"));
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "A yes mixed with another request isn't a plain yes: nothing sent");
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 15, "read me Mia's email"));
  const code5b = r?.confirm_code;
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code5b }, V(S2, 16, "yes"));
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "A yes in another voice call doesn't count: nothing sent");

  // 6. The code's record can't be read.
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 20, "read me Mia's email"));
  const code6 = r?.confirm_code;
  codeDown = true;
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code6 }, V(S1, 21, "yes"));
  codeDown = false;
  ok(notDone(r) && card(H, E1).status === "pending" && sent.length === 0, "When the code's record can't be read, nothing is sent");

  // 7. The real thing: read-back, then a plain spoken yes in the very next turn.
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve" }, V(S1, 30, "read me Mia's email"));
  const code7 = r?.confirm_code;
  ok(r?.needs_confirmation && code7, "A fresh read-back");
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code7 }, V(S1, 31, "Yes please, send it."));
  ok(r?.ok === true && card(H, E1).status === "done" && sent.length === 1, "Tess's plain spoken yes in the very next turn sends it once (" + JSON.stringify(r).slice(0, 120) + ")");
  r = await tool(client, envC, "decide_approval", { id: E1, decision: "approve", confirm_code: code7 }, V(S1, 32, "yes"));
  ok(sent.length === 1, "Saying yes again doesn't send it twice");
  // two tool calls in the yes turn: the second (another card's fresh code) is still refused
  const E2 = email(H, "Mia (second)");
  r = await tool(client, envC, "decide_approval", { id: E2, decision: "approve" }, V(S1, 40, "and the second one?"));
  const c2 = r?.confirm_code;
  const E3 = email(H, "Mia (third)");
  r = await tool(client, envC, "decide_approval", { id: E2, decision: "approve", confirm_code: c2 }, V(S1, 41, "yep"));
  ok(r?.ok === true && card(H, E2).status === "done" && sent.length === 2, "A yes sends the second email read back just before it");
  r = await tool(client, envC, "decide_approval", { id: E3, decision: "approve" }, V(S1, 41, "yep"));
  const c3 = r?.confirm_code;
  r = await tool(client, envC, "decide_approval", { id: E3, decision: "approve", confirm_code: c3 }, V(S1, 41, "yep"));
  ok(notDone(r) && card(H, E3).status === "pending" && sent.length === 2, "…but a code handed out in that same yes turn waits for the next one");

  // 8. Studio's own Command works the same way.
  const HS = "sb-v82s.test", SS = "cccccccc-3333-4333-8333-333333333333";
  const T1 = email(HS, "Mia (Studio)");
  r = await tool(studio, envS, "decide_approval", { id: T1, decision: "approve" }, V(SS, 1, "read me the email"));
  const cs = r?.confirm_code;
  r = await tool(studio, envS, "decide_approval", { id: T1, decision: "approve", confirm_code: cs }, V(SS, 1, "read me the email"));
  ok(notDone(r) && card(HS, T1).status === "pending" && sent.length === 2, "Studio's own Command refuses the code in the same spoken turn");
  r = await tool(studio, envS, "decide_approval", { id: T1, decision: "approve" }, V(SS, 2, "read it again"));
  const cs2 = r?.confirm_code;
  r = await tool(studio, envS, "decide_approval", { id: T1, decision: "approve", confirm_code: cs2 }, V(SS, 3, "yes send it"));
  ok(r?.ok === true && card(HS, T1).status === "done" && sent.length === 3, "…and sends once after a read-back and a plain spoken yes");

  // 9. The voice pages send the turn with every tool call.
  const fs = await import("node:fs");
  for (const f of ["worker-client.mjs", "worker.mjs"]) { const w = fs.readFileSync(path.join(ROOT, f), "utf8"); ok(/voice:\s*\{\s*s:\s*vSid/.test(w), f + ": the Command app's voice sends its session and spoken turn with each tool call"); }
  ok(/voice:\{s:hubSid/.test(fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8")), "worker.mjs: the hub's voice sends its session and spoken turn too");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("voice-codes-82-v392 OK");
