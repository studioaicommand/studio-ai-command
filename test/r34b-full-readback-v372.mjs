// v372 (SHOULD R34b) The spoken read-back the owner says yes to holds every word that will be sent.
//  - an email of about 900 characters: its read-back holds its last sentence, and the yes sends exactly those words once
//  - a text of about 700 characters: its read-back holds its last sentence
//  - a message too long to read out in full: no code at all, nothing sent, the card still waits in Approvals
//  - the Approvals list (list_approvals) keeps the short version
// Client build (worker-client.mjs, fake client "Test Academy"), everything mocked. Harness from test/redteam-r34-v345.mjs.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T09:30:00Z"); // 8:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-r34bc.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-r34bs.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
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

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?r34bc")).default, studio = (await import(path.join(ROOT, "worker.mjs") + "?r34bs")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "fake-r34bc-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-r34bc.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-r34bc", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-r34bs-key", SUPABASE_URL: "https://sb-r34bs.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-r34bs", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps) => { script = steps.slice(); results.length = 0; NOW += 6e4; const r = await go(w, env, "/api/v1/operator/chat", { message }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply, res: results.slice() }; };
const hour = async (w, env, iso) => { NOW = RD.parse(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const acts = (h) => DBS[h].team_actions || (DBS[h].team_actions = []);
let n = 0;
const seed = (h, o) => { const id = "ee0" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; acts(h).push({ id, department: "head_of_customer", status: "pending", created_at: new Date(NOW - 36e5 + n).toISOString(), ...o }); return id; };
const email = (h, who) => seed(h, { type: "ghl_email", title: "Email " + who, params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Your Thursday class", body: "Hi Mia, Thursday 6pm is yours." } });
const card = (h, id) => acts(h).find((a) => a.id === id);

// ~900 characters, the last sentence well past the old 600-character cut
const LONG_BODY = "Hi Mia, thanks for coming in on Tuesday. " + "Here is what we covered and what comes next for you this term, step by step. ".repeat(10) + "The last thing: please bring your blue folder on Thursday.";
const LONG_SMS = "Hi Mia, a quick note from the studio. " + "We moved a few things around this week so please check the times. ".repeat(9) + "Reply STOP to opt out of texts.";
const HUGE_BODY = "Hi Mia. " + "This is a very long newsletter paragraph about everything happening this term. ".repeat(90) + "The very end.";

try {
  ok(LONG_BODY.length > 850 && LONG_BODY.length < 1000 && LONG_SMS.length > 600 && HUGE_BODY.length > 6000, "Test messages are the right sizes (" + LONG_BODY.length + ", " + LONG_SMS.length + ", " + HUGE_BODY.length + ")");
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  const H = "sb-r34bc.test";

  // a long email: the read-back holds the last sentence
  const E1 = seed(H, { type: "ghl_email", title: "Email Mia", params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "This term", body: LONG_BODY } });
  let c = await chat(client, envC, "send the email to Mia", [["decide_approval", { id: E1, decision: "approve" }]]);
  const code = c.res[0]?.confirm_code, rb = c.res[0]?.read_back || "";
  ok(c.res[0]?.needs_confirmation === true && !!code, "The long email gets a read-back with a code");
  ok(rb.includes("please bring your blue folder on Thursday.") && rb.includes(LONG_BODY), "…and the read-back holds every word, the last sentence too (" + rb.length + " characters)");
  ok(/every word/.test(c.res[0]?.say || ""), "…and Command is told to read all of it out, not a summary");
  ok(sent.length === 0 && card(H, E1).status === "pending", "…nothing is sent before the yes");
  c = await chat(client, envC, "yes send it", [["decide_approval", { id: E1, decision: "approve", confirm_code: code }]]);
  ok(c.res[0]?.ok === true && card(H, E1).status === "done" && sent.length === 1 && JSON.stringify(sent[0]).includes("blue folder on Thursday"), "The yes sends the email once, with the words that were read back");

  // a long text: the read-back holds the last sentence
  const S1 = seed(H, { type: "ghl_sms", title: "Text Mia", params: { contact_id: "c-mia1", contact_name: "Mia Lane", message: LONG_SMS } });
  c = await chat(client, envC, "send the text to Mia", [["decide_approval", { id: S1, decision: "approve" }]]);
  ok(c.res[0]?.needs_confirmation === true && (c.res[0]?.read_back || "").includes("Reply STOP to opt out of texts.") && sent.length === 1, "A long text's read-back holds its last sentence and nothing is sent yet");

  // far too long to read out: no code, nothing sent, still waiting in Approvals
  const E2 = seed(H, { type: "ghl_email", title: "Email Mia (newsletter)", params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Newsletter", body: HUGE_BODY } });
  c = await chat(client, envC, "send the newsletter to Mia", [["decide_approval", { id: E2, decision: "approve" }]]);
  ok(c.res[0]?.ok === false && !c.res[0]?.confirm_code && /too long to read back in full/.test(c.res[0]?.error || "") && /Approvals/.test(c.res[0]?.error || ""), "A message too long to read out in full gets no code and points to Approvals (" + JSON.stringify(c.res[0]).slice(0, 120) + ")");
  c = await chat(client, envC, "yes", [["decide_approval", { id: E2, decision: "approve", confirm_code: "abc123" }]]);
  ok(sent.length === 1 && card(H, E2).status === "pending", "…a made-up code sends nothing and the card still waits");

  // the Approvals list keeps the short version
  c = await chat(client, envC, "what's waiting", [["list_approvals", {}]]);
  const it = (c.res[0]?.items || []).find((x) => x.id === E2);
  ok(!!it && it.would_do.length < 800, "The Approvals list keeps the short version (" + (it?.would_do || "").length + " characters)");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("r34b-full-readback-v372 OK");
