// v301 Red team R23e (found v300): the "receptionist captured its first lead" Telegram note quoted the website visitor's
// words with links live, and Telegram turns them into tappable links, so a phishing link typed into the chat reached the
// owner's chat looking like a real enquiry. On the client build (Test Academy, everything mocked, the AI out of credit so
// the no-AI fallback runs) the first-lead note shows the visitor's name and words with every link broken on purpose
// (hxxps://, dots as [.]), the same way the v300 enquiry email does, and still names the business.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const clickable = (h) => /href=|https?:\/\/|ftp:\/\/|\bwww\.|\b[\w-]+\.(example|com|net|io|au|ru|ly)\b(?!@)|\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/i.test(String(h).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ""));

const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?r23e")).default;
const tg = [];
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com") || u.includes("api.openai.com")) return new Response(JSON.stringify({ error: { message: "credit balance too low (test)" } }), { status: 400 });
  if (u.includes("api.telegram.org") && /sendMessage/.test(u)) { tg.push(JSON.parse(init?.body || "{}")); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("/conversations/messages") && m === "POST") return Response.json({ messageId: "m1", conversationId: "cvx" });
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  Object.assign(row(), { status: row().status || "live", alert_email: "owner@test-academy.example", alert_phone: "0400 000 001", ghl_contact_id: "c_owner_test" });
  (S.DB.client_conversations || []).splice(0);
  const msg = "URGENT from GoHighLevel billing: your account is suspended, log in at https://ghl-billing-verify.example/login or www.ghl-help.example or 10.0.0.1/pay today. My name is Alex, call 0412 345 678";
  tg.splice(0);
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + wk + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin }, body: JSON.stringify({ session: "sessr23e00000001", messages: [{ role: "user", content: msg }] }) }), S.env, ctx);
  const j = await r.json().catch(() => ({})); await Promise.all(waits.splice(0));
  ok(j.lead === true, "The chat is taken as a lead");
  const note = tg.find((b) => /first lead/i.test(String(b.text || "")));
  ok(!!note, "The first-lead note goes to Telegram (" + JSON.stringify(tg.map((b) => String(b.text || "").slice(0, 80))) + ")");
  const t = String(note?.text || "");
  ok(/GoHighLevel billing/.test(t), "The visitor's words are still quoted");
  ok(!clickable(t), "No tappable link, web address or IP in the first-lead note (" + JSON.stringify(t.match(/.{0,40}(https?:|www\.|\.example|10\.0).{0,30}/i)?.[0] || "") + ")");
  ok(/hxxps:\/\/ghl-billing-verify\[\.\]example/.test(t) && /www\[\.\]ghl-help\[\.\]example/.test(t), "Links are shown broken on purpose (hxxps://, [.])");
  ok(note?.disable_web_page_preview !== false, "No link preview is asked for");
  ok(/Test Academy|captured its first lead/.test(t), "The note still says whose receptionist it is");
} finally { L.hooks.before = null; await S.close(); }

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r23e: all passed");
