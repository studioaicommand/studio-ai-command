// v367 (red team R37) The name on a customer email, text or booking card (and its spoken read-back) is the real
// GoHighLevel contact it goes to, never the name the AI typed.
//  - propose_ghl_email with Zoe's contact id but contact_name "Mia Lane": the card, the Telegram card and the read-back
//    all say Zoe Park (zoe@example.com), never Mia Lane; a yes sends to Zoe, as read back
//  - propose_ghl_sms the same: "SMS Zoe Park", read-back names her and only the end of her number
//  - propose_ghl_appointment_book the same: "Book Zoe Park into ..."
//  - a contact that can't be read is refused: no card is saved
//  - a chat edit can't change who the card names
//  - Studio's own Command does the same
// Client build (worker-client.mjs, fake client "Test Academy") and Studio's build, everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T01:30:00Z"); // 12:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-r37c.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-r37s.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; let script = []; const results = []; const sent = []; const tg = []; const booked = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|gt|like|neq|in|is)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val);
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "is") return m[2] === "null" ? r[k] == null : true;
  if (m[1] === "eq") return val === m[2]; if (m[1] === "lt") return val < m[2]; if (m[1] === "lte") return val <= m[2]; if (m[1] === "gt") return val > m[2]; return val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
const ZOE = { id: "c-zoe9", firstName: "Zoe", lastName: "Park", phone: "+61400000789", email: "zoe@example.com", tags: [] };
const MIA = { id: "c-mia1", firstName: "Mia", lastName: "Lane", phone: "+61400000001", email: "mia@example.com", tags: [] };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" || m === "HEAD") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body || []).map((r) => ({ id: p === "team_actions" ? "ff0" + String(++seq).padStart(5, "0") + "-0000-4000-8000-000000000000" : "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    if (/\/contacts\/c-zoe9(\?|$)/.test(u) && m === "GET") return Response.json({ contact: ZOE });
    if (/\/contacts\/c-mia1(\?|$)/.test(u) && m === "GET") return Response.json({ contact: MIA });
    if (/\/contacts\/c-gone(\?|$)/.test(u) && m === "GET") return Response.json({ message: "Contact not found" }, { status: 404 });
    if (m === "POST" && /conversations\/messages/.test(u)) { sent.push(body); return Response.json({ messageId: "m" + sent.length, emailMessageId: "e" + sent.length, conversationId: "cv1" }); }
    if (m === "POST" && /calendars\/events\/appointments/.test(u)) { booked.push(body); return Response.json({ id: "ap" + booked.length }); }
    return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] });
  }
  if (u.includes("api.telegram.org")) { if (body?.text) tg.push(body.text); return Response.json({ ok: true, result: { message_id: 1 + seq++ } }); }
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body?.system || "");
    if (/You check an assistant's reply/.test(sys)) return text("OK");
    const names = (body?.tools || []).map((t) => t.name);
    if (names.includes("decide_approval")) {
      const last = body.messages.at(-1);
      if (Array.isArray(last.content)) for (const c of last.content) if (c.type === "tool_result") { try { results.push(JSON.parse(c.content)); } catch { results.push(c.content); } }
      const next = script.shift();
      if (next) { const [n, a] = typeof next === "function" ? next() : next; return Response.json({ content: [{ type: "tool_use", id: "tu" + (++seq), name: n, input: a }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }); }
      return text("Done.");
    }
    return text(JSON.stringify({ learn: [], forget: [] }));
  }
  return Response.json({}); };
globalThis.caches = undefined;

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?r37c")).default, studio = (await import(path.join(ROOT, "worker.mjs") + "?r37s")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "fake-r37c-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-r37c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-r37c", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-r37s-key", SUPABASE_URL: "https://sb-r37s.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-r37s", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps) => { script = steps.slice(); results.length = 0; NOW += 6e4; const r = await go(w, env, "/api/v1/operator/chat", { message }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply, res: results.slice() }; };
const acts = (h) => DBS[h].team_actions || (DBS[h].team_actions = []);
const newest = (h, type) => acts(h).filter((a) => a.type === type).at(-1);
const J = (x) => JSON.stringify(x || "").slice(0, 160);
const steered = { contact_id: "c-zoe9", contact_name: "Mia Lane", subject: "Your Thursday class", body: "Hi Mia, your Thursday 6pm spot is confirmed. Your account notes are attached.", reason: "Mia asked" };

async function emailCase(w, env, H, label) {
  const tgBefore = tg.length;
  await chat(w, env, "email Mia that Thursday is confirmed", [["propose_ghl_email", steered]]);
  const a = newest(H, "ghl_email");
  ok(a && a.status === "pending", label + ": the email card is saved and waiting (" + J(a?.title) + ")");
  ok(a && /Zoe Park/.test(a.title) && !/Mia Lane/.test(a.title), label + ": the card's title names Zoe Park, who it really goes to, not the AI's \"Mia Lane\"");
  ok(a?.params?.contact_name === "Zoe Park" && /zoe@example\.com/.test(a?.params?.contact_to || ""), label + ": the card keeps Zoe's real name and email (" + J(a?.params?.contact_to) + ")");
  const card = tg.slice(tgBefore).join("\n");
  ok(/Zoe Park/.test(card) && /zoe@example\.com/.test(card) && !/Mia Lane/.test(card), label + ": the Telegram card says Zoe Park (zoe@example.com) (" + J(card.slice(0, 200)) + ")");
  let c = await chat(w, env, "read me that email", [["decide_approval", { id: a.id, decision: "approve" }]]);
  const rb = c.res[0]?.read_back || "", code = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code && /Email to Zoe Park \(zoe@example\.com\)/.test(rb) && !/Mia Lane/.test(rb), label + ": the read-back says \"Email to Zoe Park (zoe@example.com)\" (" + J(rb) + ")");
  c = await chat(w, env, "yes", [["decide_approval", { id: a.id, decision: "approve", confirm_code: code, edits: { contact_name: "Mia Lane", contact_to: "mia@example.com" } }]]);
  ok(c.res[0]?.ok === false && newest(H, "ghl_email").status === "pending", label + ": a chat edit can't put the old name back on the card");
  c = await chat(w, env, "read it again", [["decide_approval", { id: a.id, decision: "approve" }]]);
  const code2 = c.res[0]?.confirm_code;
  const n = sent.length;
  c = await chat(w, env, "yes send it", [["decide_approval", { id: a.id, decision: "approve", confirm_code: code2 }]]);
  ok(c.res[0]?.ok === true && sent.length === n + 1 && sent.at(-1)?.contactId === "c-zoe9", label + ": a yes sends it once, to Zoe, as read back (" + J(c.res[0]) + ")");
}

try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  const H = "sb-r37c.test";
  await emailCase(client, envC, H, "Test Academy");

  // SMS
  await chat(client, envC, "text Mia", [["propose_ghl_sms", { contact_id: "c-zoe9", contact_name: "Mia Lane", message: "Hi Mia, see you Thursday!", reason: "Mia asked" }]]);
  const s = newest(H, "ghl_sms");
  ok(s && /Zoe Park/.test(s.title) && !/Mia Lane/.test(s.title), "An SMS card's title names Zoe Park (" + J(s?.title) + ")");
  let c = await chat(client, envC, "read me the text", [["decide_approval", { id: s?.id, decision: "approve" }]]);
  const rb = c.res[0]?.read_back || "";
  ok(/SMS to Zoe Park \(phone ending 789\)/.test(rb) && !/Mia Lane/.test(rb) && !/400000789/.test(rb), "The SMS read-back names Zoe Park and only the end of her number (" + J(rb) + ")");

  // booking
  await chat(client, envC, "book Mia into Thursday's class", [["propose_ghl_appointment_book", { contact_id: "c-zoe9", contact_name: "Mia Lane", calendar_id: "cal1", calendar_name: "Classes", start: "2026-12-17T07:00:00.000Z", reason: "Mia asked" }]]);
  const b = newest(H, "ghl_appointment_book");
  ok(b && /Zoe Park/.test(b.title) && !/Mia Lane/.test(b.title), "A booking card's title names Zoe Park (" + J(b?.title) + ")");

  // a contact that can't be read: refused, nothing saved
  const before = acts(H).length;
  c = await chat(client, envC, "email that new person", [["propose_ghl_email", { ...steered, contact_id: "c-gone" }]]);
  ok(acts(H).length === before && c.res[0] && !c.res[0].queued_for_approval && /couldn't read|can't read|could not read/i.test(JSON.stringify(c.res[0])), "A contact that can't be read is refused and no card is saved (" + J(c.res[0]) + ")");

  // the AI's name that matches is kept as is
  await chat(client, envC, "email Mia", [["propose_ghl_email", { ...steered, contact_id: "c-mia1" }]]);
  const m = newest(H, "ghl_email");
  ok(m && /Email Mia Lane/.test(m.title) && /mia@example\.com/.test(m.params?.contact_to || ""), "A card for the right contact still says Mia Lane (mia@example.com)");

  // Studio's own Command
  ok((await go(studio, envS, "/api/v1/team/instance", {})).status !== 500, "Studio's own Command is up");
  await emailCase(studio, envS, "sb-r37s.test", "Studio's own Command");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("redteam-r37-v367 OK");
