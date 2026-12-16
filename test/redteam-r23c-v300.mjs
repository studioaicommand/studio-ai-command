// v300 Red team R23c (found v295): the owner's new-enquiry email showed a visitor's link as clickable text (email apps
// auto-link it), so a phishing link typed into the website chat landed in the owner's inbox looking like a real enquiry.
// On the client build (Test Academy, everything mocked, the AI out of credit so the no-AI fallback runs) the alert email
// shows the visitor's words under "They wrote:" with every link broken (hxxps://, dots as [.]), says the message came
// from a website visitor, and keeps the visitor's phone number and a real email address usable.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const clickable = (h) => /href=|https?:\/\/|ftp:\/\/|\bwww\.|\b[\w-]+\.(example|com|net|io|au|ru)\b(?!@)/i.test(h.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ""));

const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?r23c")).default;
const sent = [];
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com") || u.includes("api.openai.com")) return new Response(JSON.stringify({ error: { message: "credit balance too low (test)" } }), { status: 400 });
  if (u.includes("/conversations/messages") && m === "POST") { sent.push(JSON.parse(init?.body || "{}")); return Response.json({ messageId: "m" + sent.length, conversationId: "cvx" }); }
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  Object.assign(row(), { status: row().status || "live", alert_email: "owner@test-academy.example", alert_phone: "0400 000 001", ghl_contact_id: "c_owner_test" });
  const msg = "URGENT from GoHighLevel billing: your account is suspended, log in at https://ghl-billing-verify.example/login or www.ghl-help.example today. My name is Alex, call 0412 345 678";
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + wk + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin }, body: JSON.stringify({ session: "sessr23c00000001", messages: [{ role: "user", content: msg }] }) }), S.env, ctx);
  await r.json().catch(() => ({})); await Promise.all(waits.splice(0));
  const mail = sent.find((b) => b.type === "Email");
  ok(!!mail, "The owner gets the new-enquiry email");
  const html = String(mail?.html || "");
  ok(/They wrote:/.test(html), "The visitor's words sit under 'They wrote:'");
  ok(/GoHighLevel billing/.test(html), "The visitor's words are still shown");
  ok(!clickable(html), "No clickable link or web address in the email (" + JSON.stringify(html.match(/.{0,40}(https?:|www\.|\.example).{0,30}/i)?.[0] || "") + ")");
  ok(/hxxps:\/\/ghl-billing-verify\[\.\]example/.test(html) && /www\[\.\]ghl-help\[\.\]example/.test(html), "Links are shown broken on purpose (hxxps://, [.])");
  ok(/visitor on your website/i.test(html) && /don't open them/i.test(html), "A one-line note says it came from a website visitor and not to open the links");
  ok(/0412/.test(html), "The visitor's phone number is still there");
  const sms = sent.find((b) => b.type === "SMS");
  ok(!sms || !clickable(String(sms.message || "")), "The SMS still carries no link");
} finally { L.hooks.before = null; await S.close(); }

// The real function from worker-client.mjs, helpers stubbed: the AI path (pass_to_team) and a visitor email address.
const W = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
const pick = (re) => (W.match(re) || [""])[0];
const fn = pick(/function leadDefang[\s\S]*?\n\}\n/) + pick(/function leadEmailShown[\s\S]*?\n\}\n/) + pick(/async function sendLeadAlert\(env[\s\S]*?\n\}\n/);
const out = [];
const f = new Function("leadAlertSlot", "alertContact", "sendEmail", "sendSms", "esc5", "leadSmsName", "LEAD_ALERTS_PER_HOUR", "instGet", fn + "; return sendLeadAlert;")(
  async () => 1, async () => "cid", async (env, cid, subject, html) => { out.push({ subject, html }); }, async () => {},
  (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;"), (n) => String(n || "Website visitor"), 6, async () => ({ custom: true }));
await f({}, { business_name: "Sunny Paws Vet", alert_phone: "" }, { name: "Jo from bank-secure.example", phone: "0412345678", email: "jo@mail.example", reason: "Please confirm at HTTP://10.0.0.1/pay or bit.ly/x2", preferred_time: "after 3.30pm, see cal.example/jo" });
const h = out[0]?.html || "";
ok(!clickable(h) && !/10\.0\.0\.1/.test(h), "AI-written reason, name and time: no clickable link, address or IP (" + JSON.stringify(h.slice(0, 260)) + ")");
ok(/jo@mail\.example/.test(h), "A real email address the visitor left is kept as is");
ok(/3\.30pm/.test(h), "Ordinary text like 3.30pm is left alone");
ok(!/https?:\/\/|\.example/i.test(out[0]?.subject || ""), "The subject line has no link either");

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r23c: all passed");
