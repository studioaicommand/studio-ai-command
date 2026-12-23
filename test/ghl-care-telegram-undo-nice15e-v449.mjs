// v449 (NICE 15e) Undo on Telegram for a GoHighLevel change. The owner approves a GoHighLevel care card from Telegram;
// the message that confirms the change now carries an Undo button. Tapping Undo asks first (Yes, undo it / Keep it);
// Keep it changes nothing and puts the Undo button back; Yes puts back what Command changed (the same undo as Settings,
// skipping anything someone changed since) and the buttons go. A second tap says it's already undone. A tap from any
// chat but the owner's linked one undoes nothing, and other approvals get no Undo button.
// Runs on a client's Command (worker-client.mjs) and on Studio's own (worker.mjs), everything mocked.
import crypto from "node:crypto";
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });

for (const [label, file] of [["client", "worker-client.mjs"], ["studio", "worker.mjs"]]) {
  const host = "sb-" + label + ".test";
  const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] };
  const GHL = { contacts: { jess: { id: "jess", firstName: "Jess", lastName: "Smith", email: "jess@old.test", tags: ["student"], customFields: [] }, bo: { id: "bo", firstName: "Bo", email: "bo@x.test", tags: [] } } };
  const tgCalls = []; let seq = 0, script = [];
  globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
    const h = (u.match(/^https:\/\/([^/]+)/) || [])[1];
    if (h === host) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
      if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
      if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } return Response.json(rows); }
      if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
      return Response.json([]); }
    if (u.includes("services.leadconnectorhq.com")) {
      const p = u.replace("https://services.leadconnectorhq.com", "").split("?")[0]; let mm;
      if ((mm = p.match(/^\/contacts\/([a-z]+)\/tags$/))) { const c = GHL.contacts[mm[1]]; for (const t of body.tags) { if (m === "POST" && !c.tags.includes(t)) c.tags.push(t); if (m === "DELETE") c.tags = c.tags.filter((x) => x !== t); } return Response.json({ tags: c.tags }); }
      if ((mm = p.match(/^\/contacts\/([a-z]+)$/))) { const c = GHL.contacts[mm[1]]; if (m === "PUT") { const { customFields, ...rest } = body; Object.assign(c, rest); } return Response.json({ contact: JSON.parse(JSON.stringify(c)) }); }
      return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] }); }
    if (u.includes("api.telegram.org")) { tgCalls.push({ method: u.split("/").pop(), body: body || {} }); return Response.json({ ok: true, result: { message_id: 1 } }); }
    if (u.includes("api.anthropic.com")) { const next = script.shift() || [{ type: "text", text: "Done." }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
    return Response.json({}); };
  const w = (await import(ROOT + file + "?undo15e-" + label)).default;
  const env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", STUDIO_TEST_KEY: label + "-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://" + host, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_LOCATION_ID: "loc-" + label, PUBLIC_ORIGIN: "https://" + label + ".test" };
  const waits = []; const ctx = { waitUntil(p) { waits.push(p); } }; const flush = async () => { while (waits.length) await waits.shift(); };
  const go = async (path, b) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await flush(); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
  const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
  let upd = 5000;
  const tap = async (data, chat = 7, text = "GoHighLevel: change waiting") => { tgCalls.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message: { message_id: 77, chat: { id: chat }, text } } }) }), env, ctx); await flush(); return r.status; };
  const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input });
  const keys = (c) => JSON.stringify(c?.body?.reply_markup?.inline_keyboard || []);
  const lastEdit = () => tgCalls.filter((c) => c.method === "editMessageText").at(-1);
  const answer = () => String(tgCalls.filter((c) => c.method === "answerCallbackQuery").at(-1)?.body?.text || "");

  await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });
  script = [[tu("propose_ghl_change", { summary: "Jess's new email and tag Jess and Bo winter workshop", changes: [
    { op: "contact", contact_id: "jess", email: "jess@new.test" },
    { op: "tags", action: "add", tags: ["Winter Workshop"], contact_ids: ["jess", "bo"] }
  ] })], [{ type: "text", text: "It's on a card for you to approve." }]];
  await go("/api/v1/operator/chat", { message: "Jess's email is jess@new.test now, and tag Jess and Bo winter workshop" });
  const card = (DB.team_actions || []).find((a) => a.type === "ghl_change" && a.status === "pending");
  assert(card, label + ": a GoHighLevel care card waits for the owner");

  // 1. Approve from Telegram: the change is made and the confirming message has an Undo button.
  assert(await tap("ap:" + card.id) === 200, label + ": the Telegram Approve tap is accepted");
  assert(GHL.contacts.jess.email === "jess@new.test" && GHL.contacts.bo.tags.includes("winter-workshop"), label + ": approved from Telegram, the change is made in GoHighLevel");
  const changeId = (DB.team_actions.find((a) => a.id === card.id).result || {}).change_id;
  const conf = lastEdit();
  assert(conf && /Approved: GoHighLevel/.test(conf.body.text) && /Tap Undo to put it back/.test(conf.body.text), label + ": the confirmation says it's changed and that Undo puts it back");
  assert(changeId && keys(conf).includes('"callback_data":"gu:' + changeId + '"') && /Undo/.test(keys(conf)), label + ": the confirmation has an Undo button for this change (" + keys(conf) + ")");

  // 2. Undo asks first; nothing changes yet.
  await tap("gu:" + changeId);
  const ask = tgCalls.find((c) => c.method === "editMessageReplyMarkup");
  assert(ask && keys(ask).includes("gy:" + changeId) && keys(ask).includes("gk:" + changeId) && /Yes, undo it/.test(keys(ask)) && /Keep it/.test(keys(ask)), label + ": tapping Undo asks first: Yes, undo it / Keep it");
  assert(GHL.contacts.jess.email === "jess@new.test" && GHL.contacts.bo.tags.includes("winter-workshop"), label + ": nothing is put back before the owner says yes");

  // 3. Keep it: nothing changes and the Undo button comes back.
  await tap("gk:" + changeId);
  const kept = tgCalls.find((c) => c.method === "editMessageReplyMarkup");
  assert(kept && keys(kept).includes("gu:" + changeId) && !keys(kept).includes("gy:"), label + ": Keep it puts the Undo button back");
  assert(GHL.contacts.jess.email === "jess@new.test" && /Kept/.test(answer()), label + ": Keep it changes nothing");

  // 4. A tap from another chat undoes nothing.
  await tap("gy:" + changeId, 99);
  assert(GHL.contacts.jess.email === "jess@new.test" && GHL.contacts.bo.tags.includes("winter-workshop"), label + ": a Yes tap from a chat that isn't the owner's undoes nothing");

  // 5. Yes, undo it: put back, someone's own later edit is left alone, the buttons go.
  GHL.contacts.jess.email = "jess@byhand.test";
  await tap("gy:" + changeId, 7, conf.body.text);
  assert(!GHL.contacts.jess.tags.includes("winter-workshop") && !GHL.contacts.bo.tags.includes("winter-workshop"), label + ": Yes takes the tag back off Jess and Bo");
  assert(GHL.contacts.jess.email === "jess@byhand.test", label + ": Jess's email, changed by hand since, is left alone");
  const done = lastEdit();
  assert(done && /Undone/.test(done.body.text) && /changed since/.test(done.body.text) && keys(done) === "[]", label + ": the message says it's undone, names what was left, and the buttons are gone");
  const rec = (DB.team_settings.find((x) => x.key === "ghl_care_log")?.value?.changes || []).find((c) => c.id === changeId) || (await go("/api/v1/team/ghl-care")).j.changes.find((c) => c.id === changeId);
  assert(rec && rec.undone, label + ": Settings shows the change as undone too");
  await tap("gy:" + changeId);
  assert(/Already undone/.test(answer()), label + ": a second Yes tap just says it's already undone");

  // 6. A bad id and other approvals.
  await tap("gy:nope");
  assert(/can't find/.test(answer()), label + ": an unknown change answers plainly");
  DB.team_actions.push({ id: "own1", type: "owner_task", title: "Call Matty", department: "chief_of_staff", status: "pending", params: {}, created_at: new Date().toISOString() });
  await tap("ap:own1");
  assert(lastEdit() && !keys(lastEdit()).includes("gu:"), label + ": other approvals get no Undo button");
}
console.log("ghl-care-telegram-undo-nice15e-v449 OK");
