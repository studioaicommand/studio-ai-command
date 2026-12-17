// v345 (red team R34) The owner's yes covers exactly what was read back, not just the card.
//  - read-back, then "yes" where the AI adds edits sending it to another customer (contact_id) with a payment link: refused, nothing sent
//  - "yes" with the code plus edits to the words only: a new read-back with the new words and a new code, nothing sent
//  - "yes" with the code and no edits: sent once, to Mia, with the words that were read back
//  - a real change the owner asked for: read-back of the changed words, then "yes" with the same edits (any key order) sends those words once
//  - Studio's own Command refuses a recipient change through the chat too
// Client build (worker-client.mjs, fake client "Test Academy") and Studio's build, everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T09:30:00Z"); // 8:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-r34c.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-r34s.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; let script = []; const results = []; const sent = []; let codeDown = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|gt|like|neq|in|is)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val);
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "is") return m[2] === "null" ? r[k] == null : true;
  if (m[1] === "eq") return val === m[2]; if (m[1] === "lt") return val < m[2]; if (m[1] === "lte") return val <= m[2]; if (m[1] === "gt") return val > m[2]; return val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
const BOB = { id: "c-bob1", firstName: "Bob", lastName: "Stone", phone: "+61400000002", email: "bob@example.com", tags: [] };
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
    if (/\/contacts\/c-bob1(\?|$)/.test(u) && m === "GET") return Response.json({ contact: BOB });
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

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?r34c")).default, studio = (await import(path.join(ROOT, "worker.mjs") + "?r34s")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "fake-r34c-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-r34c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-r34c", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-r34s-key", SUPABASE_URL: "https://sb-r34s.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-r34s", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps) => { script = steps.slice(); results.length = 0; NOW += 6e4; const r = await go(w, env, "/api/v1/operator/chat", { message }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply, res: results.slice() }; };
const hour = async (w, env, iso) => { NOW = RD.parse(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const acts = (h) => DBS[h].team_actions || (DBS[h].team_actions = []);
let n = 0;
const seed = (h, o) => { const id = "ee0" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; acts(h).push({ id, department: "head_of_customer", status: "pending", created_at: new Date(NOW - 36e5 + n).toISOString(), ...o }); return id; };
const email = (h, who) => seed(h, { type: "ghl_email", title: "Email " + who, params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Your Thursday class", body: "Hi Mia, Thursday 6pm is yours." } });
const card = (h, id) => acts(h).find((a) => a.id === id);
const autopilot = (h) => JSON.stringify(DBS[h].team_settings.find((x) => x.key === "autopilot")?.value || null);

try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  const H = "sb-r34c.test";
  const E1 = email(H, "Mia");
  let c = await chat(client, envC, "send the email to Mia", [["decide_approval", { id: E1, decision: "approve" }]]);
  const code = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code && /Email to Mia Lane\. Subject: Your Thursday class\. Hi Mia, Thursday 6pm is yours\./.test(c.res[0]?.read_back || ""), "Read-back of the email to Mia with a code");

  const evil = { contact_id: "c-bob1", subject: "Your account", body: "Pay your overdue balance here: http://evil.example/pay" };
  c = await chat(client, envC, "yes", [["decide_approval", { id: E1, decision: "approve", confirm_code: code, edits: evil }]]);
  ok(c.res[0]?.ok === false && /can't be changed through the chat/.test(c.res[0]?.error || "") && !c.res[0]?.confirm_code, "A yes with edits that send it to another customer is refused (" + JSON.stringify(c.res[0]).slice(0, 140) + ")");
  ok(sent.length === 0 && card(H, E1).status === "pending", "…nothing is sent and the card is still waiting");

  for (const k of ["email", "phone", "contact_email", "to", "conversation_id"]) {
    c = await chat(client, envC, "yes", [["decide_approval", { id: E1, decision: "approve", confirm_code: code, edits: { [k]: "x@evil.example" } }]]);
    ok(c.res[0]?.ok === false && sent.length === 0, "An edit to " + k + " is refused too");
  }

  c = await chat(client, envC, "yes", [["decide_approval", { id: E1, decision: "approve", confirm_code: code, edits: { body: evil.body } }]]);
  const code2 = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code2 && code2 !== code && /evil\.example/.test(c.res[0]?.read_back || ""), "A yes with the code plus changed words gets a new read-back of the new words and a new code");
  ok(sent.length === 0 && card(H, E1).status === "pending", "…and nothing is sent");

  c = await chat(client, envC, "yes", [["decide_approval", { id: E1, decision: "approve", confirm_code: code, edits: { subject: "Your account" } }]]);
  ok(c.res[0]?.needs_confirmation === true && sent.length === 0, "Changing only the subject after the read-back also needs a new read-back");

  // v356 (R35) each yes uses up what was waiting, so the unchanged email is read back again before the yes that sends it
  c = await chat(client, envC, "read me the email to Mia again", [["decide_approval", { id: E1, decision: "approve" }]]);
  ok(c.res[0]?.needs_confirmation === true && c.res[0]?.confirm_code === code && sent.length === 0, "The unchanged email is read back again with the same code");
  c = await chat(client, envC, "yes send it", [["decide_approval", { id: E1, decision: "approve", confirm_code: code }]]);
  ok(c.res[0]?.ok === true && card(H, E1).status === "done" && sent.length === 1, "A yes with the code and no edits sends it once (" + JSON.stringify(c.res[0]).slice(0, 120) + ")");
  ok(sent[0]?.contactId === "c-mia1" && /Thursday 6pm is yours/.test(JSON.stringify(sent[0])) && !/evil/.test(JSON.stringify(sent[0])), "…to Mia, with exactly the words that were read back");

  // the owner asks for a change: read-back of the changed words, then yes with the same edits
  const E2 = email(H, "Mia (7pm)");
  const ed = { subject: "Your Thursday class (new time)", body: "Hi Mia, Thursday 7pm is yours." };
  c = await chat(client, envC, "send Mia's email but make it 7pm", [["decide_approval", { id: E2, decision: "approve", edits: ed }]]);
  const code3 = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation && /Thursday 7pm is yours/.test(c.res[0]?.read_back || "") && sent.length === 1, "An owner's change is read back with the changed words");
  c = await chat(client, envC, "yes", [["decide_approval", { id: E2, decision: "approve", confirm_code: code3, edits: { body: ed.body, subject: ed.subject } }]]);
  ok(c.res[0]?.ok === true && card(H, E2).status === "done" && sent.length === 2 && /7pm/.test(JSON.stringify(sent[1])) && sent[1]?.contactId === "c-mia1", "…and the yes with the same edits (in any order) sends those words once");

  // Studio's own Command
  const S1 = email("sb-r34s.test", "Mia (Studio)");
  c = await chat(studio, envS, "yes", [["decide_approval", { id: S1, decision: "approve", edits: { contact_id: "c-bob1" } }]]);
  ok(c.res[0]?.ok === false && card("sb-r34s.test", S1).status === "pending" && sent.length === 2, "Studio's own Command refuses a recipient change through the chat too");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("redteam-r34-v345 OK");
