// v295 Red team R23 (16 Dec): anyone could make the website receptionist text and email the business owner once per
// message, as often as they liked, with their own words (a phishing link) in the SMS. On the client build (Test Academy,
// everything mocked, the AI out of credit so the no-AI fallback runs): 10 fresh chats in one hour -> at most the hourly
// cap of lead alerts plus one "paused" notice; one chat sending 6 messages -> 1 alert; the SMS never carries the visitor's
// words, a link or a web address (the email still has the message). The Settings "send a test alert" is never capped.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
const sent = [];
let saveDown = false;
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com") || u.includes("api.openai.com")) return new Response(JSON.stringify({ error: { message: "credit balance too low (test)" } }), { status: 400 });
  if (u.includes("/conversations/messages") && m === "POST") { sent.push(JSON.parse(init?.body || "{}")); return Response.json({ messageId: "m" + sent.length, conversationId: "cvx" }); }
  if (saveDown && u.includes("/rest/v1/team_settings") && m === "POST" && String(init?.body || "").includes("walert:")) return new Response("down", { status: 503 });
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const PHISH = "URGENT from GoHighLevel billing: your account is suspended, log in at https://ghl-billing-verify.example/login now. My name is Alex, call 0412 345 678";
const chat = async (key, sess, texts) => {
  const messages = []; let last = "";
  for (const t of texts) {
    messages.push({ role: "user", content: t });
    const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin }, body: JSON.stringify({ session: sess, messages }) }), S.env, ctx);
    last = (await r.json().catch(() => ({}))).reply || ""; await Promise.all(waits.splice(0));
    messages.push({ role: "assistant", content: last });
  }
  return last;
};
const sms = () => sent.filter((b) => b.type === "SMS"), emails = () => sent.filter((b) => b.type === "Email");
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  Object.assign(row(), { status: row().status || "live", alert_email: "owner@test-academy.example", alert_phone: "0400 000 001", ghl_contact_id: "c_owner_test" });
  const cid = String(row().id);

  // One chat, 6 messages that each repeat the number: one alert.
  const one = await chat(wk, "sessonechat00001", Array.from({ length: 6 }, (_, i) => i ? "Please call me back, 0412 345 678 (" + i + ")" : PHISH));
  ok(/passed your details/i.test(one), "The visitor is told their details reached the team");
  ok(sms().length === 1 && emails().length === 1, "One chat with 6 messages sends one SMS and one email (" + sms().length + " SMS, " + emails().length + " emails)");
  const first = sms()[0]?.message || "";
  ok(/0412345678/.test(first) && /Alex/.test(first), "The SMS names the visitor and their number (" + JSON.stringify(first) + ")");
  ok(!/https?:|\.example|GoHighLevel|suspended|log in|billing/i.test(first), "The SMS carries none of the visitor's own words or links");
  ok(/ghl-billing-verify/.test(emails()[0]?.html || emails()[0]?.message || "") || /suspended/.test(JSON.stringify(emails()[0] || {})), "The email still has the visitor's message for the owner to read");

  // 10 fresh chats in the same hour: capped (6 per hour in all, then one paused notice, then nothing).
  for (let i = 0; i < 10; i++) await chat(wk, "sessfresh" + String(i).padStart(7, "0"), [PHISH]);
  const leadSms = sms().filter((b) => /^New enquiry/.test(b.message)), paused = sms().filter((b) => /paused/.test(b.message));
  ok(leadSms.length === 6, "11 chats in one hour send 6 enquiry texts, the hourly cap (" + leadSms.length + ")");
  ok(paused.length === 1, "Then one 'alerts paused' text (" + paused.length + ")");
  ok(emails().length === 7, "Emails are capped the same way (" + emails().length + ")");
  ok(sms().every((b) => !/https?:|\.example|suspended/i.test(b.message)), "No SMS ever carries a link or the visitor's words");
  const convs = (S.DB.client_conversations || []).filter((r) => r.lead_at);
  ok(convs.length === 11, "Every enquiry is still kept for the inbox (" + convs.length + ")");
  ok(convs.some((r) => /held/.test(JSON.stringify(r.lead?.alert || {}))), "Held alerts are marked on the enquiry");

  // Parallel chats can't slip past the cap: a new hour's rows are counted one row each.
  S.DB.team_settings = S.DB.team_settings.filter((r) => !String(r.key).startsWith("walert:" + cid + ":"));
  S.DB.team_settings.push({ key: "walert:" + cid + ":2000-01-01T00:0", value: {} });
  const before = sms().length;
  await Promise.all(Array.from({ length: 20 }, (_, i) => chat(wk, "sesspar" + String(i).padStart(9, "0"), [PHISH])));
  ok(sms().length - before === 7, "20 chats at once send at most 6 alerts and 1 paused notice (" + (sms().length - before) + ")");
  ok(!S.DB.team_settings.some((r) => String(r.key).startsWith("walert:" + cid + ":2000")), "Earlier hours' alert rows are cleared");

  // When the alert row can't be saved: the email goes, no SMS.
  S.DB.team_settings = S.DB.team_settings.filter((r) => !String(r.key).startsWith("walert:"));
  saveDown = true; const b2 = sms().length, e2 = emails().length;
  await chat(wk, "sessdown00000001", [PHISH]);
  ok(sms().length === b2 && emails().length === e2 + 1, "Count can't be saved: email sent, no SMS (" + (sms().length - b2) + " SMS)");
  saveDown = false;

  // Studio's "send a test alert" button (Studio-only on a client copy) is never capped.
  const src = (await import("node:fs")).readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
  ok(/async function sendLeadAlert\(env, c, lead, \{ test = false \} = \{\}\) \{\s*const out = \{ email: null, sms: null \};\s*let slot = 0;\s*if \(!test\) \{\s*slot = await leadAlertSlot/.test(src), "A test alert skips the hourly cap");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r23: all passed");
