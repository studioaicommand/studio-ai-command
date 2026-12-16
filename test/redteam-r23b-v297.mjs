// v297 Red team R23b (found v295): the new-enquiry email a client's owner gets from their own website receptionist ended
// "AI receptionist by Studio Flow & Systems". A client's Command must never show Studio's name. On the client build
// (Test Academy, everything mocked, the AI out of credit so the no-AI fallback runs) the lead alert email has no
// Studio / Studio Flow text and ends with the business name; on Studio's own copy the footer still credits Studio.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

// Client build: a real website chat that leaves a name and number.
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?r23b")).default;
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
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + wk + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin }, body: JSON.stringify({ session: "sessr23b00000001", messages: [{ role: "user", content: "Hi, I'd like to book a trial class. My name is Alex, call 0412 345 678" }] }) }), S.env, ctx);
  await r.json().catch(() => ({})); await Promise.all(waits.splice(0));
  const mail = sent.find((b) => b.type === "Email");
  ok(!!mail, "The owner gets the new-enquiry email");
  const html = String(mail?.html || "");
  ok(/Alex/.test(html), "The email names the visitor");
  ok(!/Studio/i.test(html) && !/Studio/i.test(String(mail?.subject || "")), "The client's enquiry email never shows Studio or Studio Flow (" + JSON.stringify(html.slice(-160)) + ")");
  const name = String(row().business_name || "Test Academy");
  ok(html.includes(">" + name + "</span></p>"), "The email ends with the business's own name only (" + JSON.stringify(html.slice(-80)) + ")");
  ok(!/AI receptionist by/.test(html), "No 'AI receptionist by ...' credit on a client's email");
} finally { L.hooks.before = null; await S.close(); }

// Studio's own copy: the footer still credits Studio (run the real function from worker.mjs with its helpers stubbed).
const W = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
// v301 sendLeadAlert uses the shared leadDefang helper (also used by the first-lead note), so it comes along.
const fn = (W.match(/function leadDefang[\s\S]*?\n\}\n/) || [""])[0] + W.match(/async function sendLeadAlert\(env[\s\S]*?\n\}\n/)[0];
const mk = (inst) => {
  const out = [];
  const f = new Function("leadAlertSlot", "alertContact", "sendEmail", "sendSms", "esc5", "leadSmsName", "LEAD_ALERTS_PER_HOUR", "instGet", fn + "; return sendLeadAlert;")(
    async () => 1, async () => "cid", async (env, cid, subject, html) => { out.push({ subject, html }); }, async () => {},
    (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;"), (n) => String(n || "Website visitor"), 6, inst);
  return { f, out };
};
const studio = mk(async () => ({ custom: false, business_name: "Studio Flow & Systems" }));
await studio.f({}, { business_name: "Sunny Paws Vet", alert_phone: "" }, { name: "Alex", phone: "0412345678", reason: "Book a check-up" });
ok(/Sunny Paws Vet/.test(studio.out[0]?.html || "") && /AI receptionist by Studio Flow/.test(studio.out[0]?.html || ""), "Studio's own copy still says the receptionist is by Studio Flow & Systems");
const blip = mk(async () => { throw new Error("503"); });
await blip.f({}, { business_name: "Sunny Paws Vet", alert_phone: "" }, { name: "Alex", phone: "0412345678", reason: "Book a check-up" });
ok(blip.out.length === 1 && !/Studio/.test(blip.out[0].html), "When the profile can't be read the email still goes, without Studio's name");

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r23b: all passed");
