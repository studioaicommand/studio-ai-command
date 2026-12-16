// v312 (red team R26) A text or email Claude drafted through the Claude link is checked again right before it is sent.
// Mia is drafted to while she can be contacted; then she texts STOP (dnd, unsubscribed tags, SMS and Email do-not-
// disturb). The owner taps Approve: nothing goes to her and the card says why. A contact that can't be read at approve
// time sends nothing; a contact who can still be reached gets the message. Client build (worker-client.mjs, fake client
// "Test Academy"), everything mocked in memory.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const CONTACTS = {
  "c-mia1": { id: "c-mia1", firstName: "Mia", lastName: "Lane", phone: "+61400000001", email: "mia@example.com", tags: [] },
  "c-pat1": { id: "c-pat1", firstName: "Pat", phone: "+61400000004", email: "pat@example.com", tags: [] }
};
const sent = []; let badRead = false;
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) return null;
  if (u.includes("leadconnectorhq.com")) {
    const cm = u.match(/\/contacts\/([^/?]+)(\?|$)/);
    if (cm && m === "GET") { if (badRead) return new Response("Bad Gateway", { status: 502 }); return CONTACTS[cm[1]] ? Response.json({ contact: CONTACTS[cm[1]] }) : new Response("Not found", { status: 404 }); }
    if (m === "POST" && /conversations\/messages/.test(u)) { let b = {}; try { b = JSON.parse(String(init.body || "{}")); } catch {} sent.push(b); return Response.json({ messageId: "m" + sent.length, conversationId: "cv1" }); }
  }
  return null;
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const draft = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "draft_reply", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return j; };
const card = (id) => (S.DB.team_actions || []).find((a) => a.id === id);
const approve = (id) => raw("POST", "/api/v1/team/actions/" + id + "/approve", {}, true);
const toWho = (id) => sent.filter((b) => b.contactId === id);
try {
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true);
  const sms = await draft(mp, { contact_id: "c-mia1", channel: "sms", message: "Hi Mia, Thursday 6pm is free if you'd like it." });
  const em = await draft(mp, { contact_id: "c-mia1", channel: "email", subject: "Thursday", message: "Hi Mia,\n\nThursday has room.\n\nTess" });
  ok(sms?.action_id && em?.action_id, "Claude drafts a text and an email to Mia while she can be contacted");

  // Mia texts STOP: GoHighLevel now has her on do-not-disturb with the opt-out tags
  Object.assign(CONTACTS["c-mia1"], { dnd: true, tags: ["unsubscribed", "do-not-contact"], dndSettings: { SMS: { status: "active" }, Email: { status: "active" } } });
  let a1 = await approve(sms.action_id), a2 = await approve(em.action_id);
  ok(toWho("c-mia1").length === 0, "After she opts out, approving the text and the email sends her nothing (" + toWho("c-mia1").length + " sent)");
  ok(card(sms.action_id)?.status !== "done" && /opted out/.test(JSON.stringify(card(sms.action_id)?.result || {}) + (a1.d || "")), "The text card isn't done and says she opted out");
  ok(card(em.action_id)?.status !== "done" && /opted out/.test(JSON.stringify(card(em.action_id)?.result || {}) + (a2.d || "")), "The email card isn't done and says she opted out");

  // only SMS do-not-disturb: the email still goes, the text doesn't
  Object.assign(CONTACTS["c-mia1"], { dnd: false, tags: [], dndSettings: { SMS: { status: "active" } } });
  const sms2 = await draft(mp, { contact_id: "c-pat1", channel: "sms", message: "Hi Pat, see you Friday." });
  const em2 = await draft(mp, { contact_id: "c-pat1", channel: "email", subject: "Friday", message: "Hi Pat, see you Friday." });
  CONTACTS["c-pat1"].dndSettings = { SMS: { status: "active" } };
  await approve(sms2.action_id); await approve(em2.action_id);
  ok(!toWho("c-pat1").some((b) => b.type === "SMS") && card(sms2.action_id)?.status !== "done", "Text do-not-disturb added after the draft: the text isn't sent");
  ok(em2?.action_id && em2.action_id !== sms2?.action_id && !em2.already_waiting, "The same words as a text and as an email are two drafts, not one");
  ok(toWho("c-pat1").some((b) => b.type === "Email") && card(em2.action_id)?.status === "done", "The email to the same person (email still allowed) is sent");

  // contact can't be read at approve time: nothing is sent, the card says why
  CONTACTS["c-pat1"].dndSettings = {};
  const sms3 = await draft(mp, { contact_id: "c-pat1", channel: "sms", message: "Hi Pat, one more thing." });
  const n0 = sent.length; badRead = true; const a3 = await approve(sms3.action_id); badRead = false;
  ok(sent.length === n0 && card(sms3.action_id)?.status !== "done" && /couldn't read/i.test(JSON.stringify(card(sms3.action_id)?.result || {}) + (a3.d || "")), "A contact that can't be read when approved: nothing sent, the card says why");

  // still reachable: approved, sent once
  const sms4 = await draft(mp, { contact_id: "c-pat1", channel: "sms", message: "Hi Pat, all good for Friday." });
  await approve(sms4.action_id);
  ok(sent.filter((b) => /all good for Friday/.test(b.message || "")).length === 1 && card(sms4.action_id)?.status === "done", "Someone who can still be reached gets the approved text once");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("redteam R26: all passed");
