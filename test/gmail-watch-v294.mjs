// v294 Gmail watch (Ty, 16 Dec): Command tells the owner on Telegram about new real email in their Gmail Primary inbox
// (sent by a script in their own Google account) and once a day lists emails still waiting for a reply. Each email is
// announced once, no-reply and newsletter senders never ping, a wrong address gets nothing, and a database blip sends
// nothing (the script simply tries again in 10 minutes).
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const tg = []; let dbDown = false;
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org") && /sendMessage/.test(u)) tg.push(String(init?.body || ""));
  if (dbDown && u.includes("sb-academy.test") && u.includes("key=eq.gmail_watch")) return new Response("down", { status: 503 });
  return null;
};
// (localhost goes through node:http: under schema/strict.mjs a fetch to the local server would loop through the mocks)
const post = (p, body) => new Promise((res, rej) => { const u = new URL(S.origin + p), data = JSON.stringify(body); const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data) } }, (rs) => { let b = ""; rs.on("data", (c) => b += c); rs.on("end", () => { let j = {}; try { j = JSON.parse(b); } catch {} res({ s: rs.statusCode, j }); }); }); r.on("error", rej); r.write(data); r.end(); });
try {
  const g = await S.call("/api/v1/team/gmail-watch");
  ok(g.ok && /\/api\/v1\/inbox\/gmail\/[0-9a-f]{32}$/.test(g.hook) && g.script.includes(g.hook) && /everyMinutes\(10\)/.test(g.script) && !g.connected, "Settings gives the owner a script with this Command's own private Gmail address");
  const hookPath = new URL(g.hook).pathname;
  ok((await post("/api/v1/inbox/gmail/" + "0".repeat(32), { new: [] })).s === 404, "A wrong address gets nothing");
  const A = { id: "m1", from: "Kerri <kerri@karinya.test>", subject: "Tour booking question", snippet: "Hi Ty, can we move the tour?", link: "https://mail.google.com/mail/u/0/#inbox/t1" };
  const N = { id: "m2", from: "Stripe <no-reply@stripe.com>", subject: "Your receipt", snippet: "Receipt", link: "" };
  let r = await post(hookPath, { new: [A, N], waiting: [] });
  ok(r.s === 200 && r.j.new === 1 && tg.length === 1 && /New email/.test(tg[0]) && /Kerri/.test(tg[0]) && /Tour booking question/.test(tg[0]) && !/Stripe/.test(tg[0]), "A new real email pings Telegram; the no-reply receipt doesn't");
  r = await post(hookPath, { new: [A], waiting: [] });
  ok(r.j.new === 0 && tg.length === 1, "The same email is never announced twice");
  const W = { id: "m3", from: "Tom Cronin <tom@zen.test>", subject: "Agreement", snippet: "Quick question", link: "https://mail.google.com/mail/u/0/#inbox/t3", age_h: 30 };
  r = await post(hookPath, { new: [], waiting: [W] });
  ok(r.j.waiting === 1 && tg.length === 2 && /Still waiting for your reply/.test(tg[1]) && /Tom Cronin/.test(tg[1]) && /30h/.test(tg[1]), "An email waiting over a day gets one reminder");
  r = await post(hookPath, { new: [], waiting: [W] });
  ok(r.j.waiting === 0 && tg.length === 2, "…and not again the same day");
  const evil = { id: "m4", from: "x <a@b.test>", subject: "<script>alert(1)</script>", snippet: "<b>hi</b>", link: "javascript:alert(1)" };
  dbDown = true; r = await post(hookPath, { new: [evil] }); dbDown = false;
  ok(r.s === 503 && tg.length === 2, "A database blip sends nothing (the script tries again in 10 minutes)");
  r = await post(hookPath, { new: [evil] });
  ok(tg.length === 3 && !/<script>/.test(tg[2]) && !/javascript:/.test(tg[2]), "Email text is escaped and only Gmail links are passed on");
  const g2 = await S.call("/api/v1/team/gmail-watch"); ok(g2.connected && g2.last, "Settings now says Connected");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("gmail watch: all passed");
