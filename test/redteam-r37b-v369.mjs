// v369 (red team R37b) Cancel and move appointment cards name the real person on the appointment, never the name the
// AI typed. The card reads the appointment from GoHighLevel, then its contact:
//  - propose_ghl_appointment_cancel for Zoe's appointment with contact_name "Mia Lane": the title, the Telegram card and
//    the spoken read-back all say Zoe Park (zoe@example.com), never Mia Lane; the time is the appointment's real time
//  - propose_ghl_appointment_move the same
//  - an appointment that can't be read, has no contact, or whose contact can't be read is refused: no card is saved
//  - a chat edit can't change who the card names
//  - Studio's own Command does the same
// Client build (worker-client.mjs, fake client "Test Academy") and Studio's build, everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T01:30:00Z"); // 12:30pm Sydney, a Tuesday
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const DBS = { "sb-r37bc.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-r37bs.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0; let script = []; const results = []; const sent = []; const tg = []; const booked = []; const reads = []; const puts = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|gt|like|neq|in|is)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val);
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "is") return m[2] === "null" ? r[k] == null : true;
  if (m[1] === "eq") return val === m[2]; if (m[1] === "lt") return val < m[2]; if (m[1] === "lte") return val <= m[2]; if (m[1] === "gt") return val > m[2]; return val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const text = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
const ZOE = { id: "c-zoe9", firstName: "Zoe", lastName: "Park", phone: "+61400000789", email: "zoe@example.com", tags: [] };
// Zoe's appointment Thu 17 Dec 08:00Z: 7:00pm in Test Academy's Sydney, 6:00pm Brisbane on Studio's own; one with no contact; one whose contact is gone
const APPTS = { "apZoe12345": { id: "apZoe12345", calendarId: "cal1", contactId: "c-zoe9", startTime: "2026-12-17T08:00:00.000Z", endTime: "2026-12-17T09:00:00.000Z", title: "Class" },
  "apNoContact1": { id: "apNoContact1", calendarId: "cal1", startTime: "2026-12-17T08:00:00.000Z" },
  "apGoneCt123": { id: "apGoneCt123", calendarId: "cal1", contactId: "c-gone", startTime: "2026-12-17T08:00:00.000Z" } };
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
    const ap = (u.match(/\/calendars\/events\/appointments\/([^?]+)/) || [])[1];
    if (ap && m === "GET") { reads.push(ap); const A = APPTS[ap]; return A ? Response.json({ appointment: A }) : Response.json({ message: "Not found" }, { status: 404 }); }
    if (ap && m === "PUT") { puts.push({ ap, body }); return Response.json({ appointment: { id: ap } }); }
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

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?r37bc")).default, studio = (await import(path.join(ROOT, "worker.mjs") + "?r37bs")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "fake-r37bc-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-r37bc.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-r37bc", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-r37bs-key", SUPABASE_URL: "https://sb-r37bs.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", TELEGRAM_CHAT_ID: "9", GHL_LOCATION_ID: "loc-r37bs", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return r; };
const chat = async (w, env, message, steps) => { script = steps.slice(); results.length = 0; NOW += 6e4; const r = await go(w, env, "/api/v1/operator/chat", { message }); const j = await r.json().catch(() => ({})); script = []; return { status: r.status, reply: j.reply, res: results.slice() }; };
const acts = (h) => DBS[h].team_actions || (DBS[h].team_actions = []);
const newest = (h, type) => acts(h).filter((a) => a.type === type).at(-1);
const J = (x) => JSON.stringify(x || "").slice(0, 160);

async function apptCase(w, env, H, label, tool, type, extra, hour) {
  const tgBefore = tg.length, putsBefore = puts.length;
  await chat(w, env, "sort out Mia's Thursday class", [[tool, { appointment_id: "apZoe12345", contact_name: "Mia Lane", when: "Fri 18 Dec 9:00am", reason: "Mia asked", ...extra }]]);
  const a = newest(H, type);
  ok(a && a.status === "pending", label + ": the " + type + " card is saved and waiting (" + J(a?.title) + ")");
  ok(a && /Zoe Park/.test(a.title) && !/Mia Lane/.test(a.title), label + ": the card's title names Zoe Park, who is really on the appointment, not the AI's \"Mia Lane\"");
  ok(a?.params?.contact_id === "c-zoe9" && a?.params?.contact_name === "Zoe Park" && /zoe@example\.com/.test(a?.params?.contact_to || ""), label + ": the card keeps Zoe's contact id, name and email (" + J(a?.params) + ")");
  ok(a && new RegExp("Thu,? 17 Dec,? " + hour + ":00\\s?pm", "i").test(a.params?.when || "") && !/Fri 18 Dec 9:00am/.test(a.title), label + ": the card shows the appointment's real time, not the time the AI typed (" + J(a?.params?.when) + ")");
  const card = tg.slice(tgBefore).join("\n");
  ok(/Zoe Park/.test(card) && /zoe@example\.com/.test(card) && !/Mia Lane/.test(card), label + ": the Telegram card says Zoe Park (zoe@example.com) (" + J(card.slice(0, 200)) + ")");
  let c = await chat(w, env, "read me that one", [["decide_approval", { id: a.id, decision: "approve" }]]);
  const rb = c.res[0]?.read_back || "", code = c.res[0]?.confirm_code;
  ok(c.res[0]?.needs_confirmation === true && code && /with Zoe Park \(zoe@example\.com\)/.test(rb) && !/Mia Lane/.test(rb), label + ": the read-back names Zoe Park (zoe@example.com) (" + J(rb) + ")");
  c = await chat(w, env, "yes", [["decide_approval", { id: a.id, decision: "approve", confirm_code: code, edits: { contact_name: "Mia Lane" } }]]);
  ok(c.res[0]?.ok === false && newest(H, type).status === "pending" && puts.length === putsBefore, label + ": a chat edit can't put the old name back on the card");
  c = await chat(w, env, "read it again", [["decide_approval", { id: a.id, decision: "approve" }]]);
  const code2 = c.res[0]?.confirm_code;
  c = await chat(w, env, "yes do it", [["decide_approval", { id: a.id, decision: "approve", confirm_code: code2 }]]);
  ok(c.res[0]?.ok === true && puts.length === putsBefore + 1 && puts.at(-1)?.ap === "apZoe12345", label + ": a yes changes that one appointment, once (" + J(c.res[0]) + ")");
}
async function refused(w, env, H, label, tool, id, extra) {
  const before = acts(H).length;
  const c = await chat(w, env, "sort out that booking", [[tool, { appointment_id: id, contact_name: "Mia Lane", when: "Thu 17 Dec 6:00pm", reason: "asked", ...extra }]]);
  ok(acts(H).length === before && c.res[0] && !c.res[0].queued_for_approval && /couldn't read|can't read|could not read/i.test(JSON.stringify(c.res[0])), label + " is refused and no card is saved (" + J(c.res[0]) + ")");
}

try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");
  const H = "sb-r37bc.test";
  const MOVE = { new_start: "2026-12-18T08:00:00.000Z" };
  await apptCase(client, envC, H, "Test Academy cancel", "propose_ghl_appointment_cancel", "ghl_appointment_cancel", {}, 7);
  await apptCase(client, envC, H, "Test Academy move", "propose_ghl_appointment_move", "ghl_appointment_move", MOVE, 7);
  ok(reads.includes("apZoe12345"), "The appointment itself was read from GoHighLevel");
  for (const tool of ["propose_ghl_appointment_cancel", "propose_ghl_appointment_move"]) {
    const x = tool.endsWith("move") ? MOVE : {};
    await refused(client, envC, H, tool + ": an appointment GoHighLevel doesn't return", tool, "apMissing999", x);
    await refused(client, envC, H, tool + ": an appointment with no contact on it", tool, "apNoContact1", x);
    await refused(client, envC, H, tool + ": an appointment whose contact can't be read", tool, "apGoneCt123", x);
    await refused(client, envC, H, tool + ": an appointment id that isn't an id", tool, "../contacts/c-zoe9", x);
  }
  // Studio's own Command
  ok((await go(studio, envS, "/api/v1/team/instance", {})).status !== 500, "Studio's own Command is up");
  await apptCase(studio, envS, "sb-r37bs.test", "Studio's own Command cancel", "propose_ghl_appointment_cancel", "ghl_appointment_cancel", {}, 6);
  await apptCase(studio, envS, "sb-r37bs.test", "Studio's own Command move", "propose_ghl_appointment_move", "ghl_appointment_move", MOVE, 6);
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("redteam-r37b-v369 OK");
