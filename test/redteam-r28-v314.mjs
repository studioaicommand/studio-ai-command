// v314 Red team R28 (17 Dec): v307's limit of 12 website chats a minute per visitor address counted each full IPv6
// address on its own, so one visitor with an ordinary IPv6 connection (a whole /64 from any home broadband or cheap
// server) rotated addresses and got no limit. Now an IPv6 address counts by its /64 (the first 4 groups, after
// expanding ::), whatever way it is written; IPv4 (and IPv4 written as IPv6) is counted as before.
// On the client build (Test Academy, everything mocked).
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
let ai = 0;
const aiHook = async (u) => { if (u.includes("api.anthropic.com")) { ai++; await new Promise((r) => setTimeout(r, 5)); return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); } return null; };
L.hooks.before = aiHook;
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const chat = async (key, sess, ip) => {
  const headers = { "content-type": "application/json", origin: S.origin }; if (ip) headers["CF-Connecting-IP"] = ip;
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx);
  const j = await r.json().catch(() => ({})); return { status: r.status, reply: j.reply || j.error || "" };
};
const sess = (p, i) => (p + String(i).padStart(10, "0")).slice(0, 20);
const flood = async (ips, p) => { ai = 0; const out = await Promise.all(ips.map((ip, i) => chat(wk, sess(p, i), ip))); await Promise.all(waits.splice(0)); return { ai, answered: out.filter((r) => /beginners course/i.test(r.reply)).length, slowed: out.filter((r) => r.status === 429 && /wait a minute/i.test(r.reply)).length }; };
const clearIpRows = () => { S.DB.team_settings = S.DB.team_settings.filter((r) => !String(r.key).startsWith("wchat:ip-")); };
let wk;
try {
  await setPlan(w, S.env, S.origin, "growth");
  wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });

  // 30 chats at once from 30 different addresses inside one /64, written in mixed ways.
  const same64 = Array.from({ length: 30 }, (_, i) => {
    const n = (i + 1).toString(16);
    return i % 3 === 0 ? "2001:db8:1234:5678::" + n : i % 3 === 1 ? "2001:0DB8:1234:5678:0:0:0:" + n.toUpperCase() : "2001:db8:1234:5678:" + n + "::1";
  });
  const a = await flood(same64, "sessv6a");
  ok(a.ai <= 12 && a.answered <= 12, "30 chats from 30 addresses in one IPv6 /64: at most 12 AI calls (" + a.ai + " AI calls, " + a.answered + " answered)");
  ok(a.slowed >= 18, "The rest from that /64 are asked to wait a minute (" + a.slowed + ", status 429)");

  // Another /64 right next to it is a different visitor and isn't affected.
  ai = 0;
  const b = await chat(wk, "sessv6other00001", "2001:db8:1234:5679::1"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(b.reply) && ai === 1, "A visitor in another /64 still gets an AI answer");

  // IPv4 still counts by the whole address: two different IPv4 addresses are two visitors.
  clearIpRows();
  const v4 = await flood(Array.from({ length: 20 }, () => "203.0.113.7"), "sessv4a");
  ok(v4.ai <= 12 && v4.slowed >= 8, "IPv4 still gets 12 a minute per address (" + v4.ai + " AI calls, " + v4.slowed + " slowed)");
  ai = 0;
  const v4b = await chat(wk, "sessv4other00001", "203.0.113.8"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(v4b.reply), "The next IPv4 address along is a different visitor");

  // IPv4 written as IPv6 (::ffff:a.b.c.d) counts as that IPv4 address, not as one shared /64 for every IPv4 visitor.
  clearIpRows();
  const mapped = await flood(Array.from({ length: 20 }, () => "::ffff:198.51.100.23"), "sessmap");
  ok(mapped.ai <= 12 && mapped.slowed >= 8, "IPv4 written as IPv6 is limited like that IPv4 address (" + mapped.ai + " AI calls)");
  ai = 0;
  const plain = await chat(wk, "sessmapplain0001", "198.51.100.23"); await Promise.all(waits.splice(0));
  ok(plain.status === 429 && ai === 0, "...and shares its count with the same address written plainly");
  ai = 0;
  const otherMapped = await chat(wk, "sessmapother0001", "::ffff:198.51.100.24"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(otherMapped.reply), "Another IPv4 address written as IPv6 is a different visitor");

  ok(!S.DB.team_settings.some((r) => /2001:db8|203\.0\.113|198\.51\.100/i.test(JSON.stringify(r))), "No visitor address is stored, only a hash");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r28: all passed");
