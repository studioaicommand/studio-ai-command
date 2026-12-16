// v315 (red team R26b) On a client copy every customer send from a card is checked again right before it goes, not only
// the ones Claude drafted through the Claude link. The AI team drafts a reply (text and email), a text card and a
// follow-up for Mia while she can be contacted; she texts STOP while the cards wait; the owner taps Approve: nothing
// goes to her and each card says why. WhatsApp do-not-disturb stops a WhatsApp reply; a contact that can't be read sends
// nothing; someone who can still be reached gets the approved reply once. Client build (worker-client.mjs, fake client
// "Test Academy"), everything mocked in memory.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", authorization: "Bearer academy-key", ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const CONTACTS = {
  "c-mia1": { id: "c-mia1", firstName: "Mia", phone: "+61400000001", email: "mia@example.com", tags: [] },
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
let seq = 0;
const mk = (type, params) => { const id = "r26b-" + (++seq); (S.DB.team_actions ||= []).push({ id, type, status: "pending", department: "head_of_sales", title: "Reply", params, created_at: new Date().toISOString() }); return id; };
const card = (id) => (S.DB.team_actions || []).find((a) => a.id === id);
const approve = (id) => raw("POST", "/api/v1/team/actions/" + id + "/approve", {});
const why = (id, r) => JSON.stringify(card(id)?.result || {}) + (r?.d || "");
const toWho = (id) => sent.filter((b) => b.contactId === id);
try {
  const reply = mk("ghl_reply", { contact_id: "c-mia1", send_type: "SMS", message: "Hi Mia, Thursday 6pm is free." });
  const replyEm = mk("ghl_reply", { contact_id: "c-mia1", send_type: "Email", subject: "Thursday", message: "Hi Mia,\n\nThursday has room.\n\nTess" });
  const smsCard = mk("ghl_sms", { contact_id: "c-mia1", message: "Hi Mia, a spot opened up Friday." });
  const emCard = mk("ghl_email", { contact_id: "c-mia1", subject: "Friday", body: "Hi Mia, a spot opened up Friday." });
  const fu = mk("ghl_followup", { contact_id: "c-mia1", send_type: "SMS", message: "Hi Mia, just checking in." });

  // Mia texts STOP while the cards wait
  Object.assign(CONTACTS["c-mia1"], { dnd: true, tags: ["unsubscribed"], dndSettings: { SMS: { status: "active" }, Email: { status: "active" } } });
  const rs = {}; for (const id of [reply, replyEm, smsCard, emCard, fu]) rs[id] = await approve(id);
  ok(toWho("c-mia1").length === 0, "After she opts out, approving the AI team's reply, email, text and follow-up sends her nothing (" + toWho("c-mia1").length + " sent)");
  for (const [id, label] of [[reply, "text reply"], [replyEm, "email reply"], [smsCard, "text"], [emCard, "email"], [fu, "follow-up"]])
    ok(card(id)?.status !== "done" && /opted out/.test(why(id, rs[id])), "The " + label + " card isn't done and says she opted out");

  // WhatsApp do-not-disturb only: a WhatsApp reply isn't sent, a text still is
  Object.assign(CONTACTS["c-pat1"], { dndSettings: { WhatsApp: { status: "active" } } });
  const wa = mk("ghl_reply", { contact_id: "c-pat1", send_type: "WhatsApp", message: "Hi Pat, see you Friday." });
  const patSms = mk("ghl_reply", { contact_id: "c-pat1", send_type: "SMS", message: "Hi Pat, see you Friday at 10." });
  await approve(wa); await approve(patSms);
  ok(!toWho("c-pat1").some((b) => b.type === "WhatsApp") && card(wa)?.status !== "done", "WhatsApp do-not-disturb: the WhatsApp reply isn't sent");
  ok(toWho("c-pat1").filter((b) => b.type === "SMS").length === 1 && card(patSms)?.status === "done", "The text to the same person (texts still allowed) is sent once");

  // contact can't be read at approve time: nothing sent, the card says why
  const r3 = mk("ghl_reply", { contact_id: "c-pat1", send_type: "SMS", message: "Hi Pat, one more thing." });
  const n0 = sent.length; badRead = true; const a3 = await approve(r3); badRead = false;
  ok(sent.length === n0 && card(r3)?.status !== "done" && /couldn't read/i.test(why(r3, a3)), "A contact that can't be read when approved: nothing sent, the card says why");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("redteam R26b: all passed");
