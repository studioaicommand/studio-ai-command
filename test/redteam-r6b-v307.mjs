// v307 Red team R6b (12 Dec): one visitor address could send website chats as fast as it liked by rotating session ids,
// using up the receptionist's 800 chats a day (and the AI allowance) in seconds so real visitors got "very busy".
// On the client build (Test Academy, everything mocked): 30 chats at once from one address -> at most 12 AI calls, the
// rest "please wait a minute" (429, no AI); another address at the same moment still gets an answer; rejected chats leave
// no rows behind and the address is stored only as a hash; a minute later the address is answered again and its old rows
// are trimmed; when the per-address count can't be saved no AI is called.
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
const IP = "203.0.113.7", IP2 = "198.51.100.23";
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });
  const first = await chat(wk, "sessip1first0001", IP); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(first.reply), "One chat from a visitor gets an AI answer");
  const cid = String(row()?.id || "");
  const ipRows = () => S.DB.team_settings.filter((r) => String(r.key).startsWith("wchat:ip-" + cid + ":"));
  ai = 0;
  const [flood, other] = await Promise.all([
    Promise.all(Array.from({ length: 30 }, (_, i) => chat(wk, "sessflood" + String(i).padStart(7, "0"), IP))),
    (async () => { await new Promise((r) => setTimeout(r, 2)); return chat(wk, "sessotherip00001", IP2); })(),
  ]);
  await Promise.all(waits.splice(0));
  const slowed = flood.filter((r) => r.status === 429 && /wait a minute/i.test(r.reply)).length;
  const answered = flood.filter((r) => /beginners course/i.test(r.reply)).length;
  ok(answered <= 11, "30 chats at once from one address (1 already this minute): at most 11 more AI answers (" + answered + ")");
  ok(slowed >= 19, "The rest are asked to wait a minute (" + slowed + ", status 429)");
  ok(ai <= 12, "No AI call for a slowed chat (" + ai + " AI calls for 31 chats)");
  ok(/beginners course/i.test(other.reply), "Another visitor's address at the same moment still gets an AI answer");
  const rowsNow = ipRows();
  ok(rowsNow.length <= 13, "Slowed chats leave no rows behind (" + rowsNow.length + " per-address rows)");
  ok(!S.DB.team_settings.some((r) => JSON.stringify(r).includes(IP) || JSON.stringify(r).includes(IP2)), "The visitor's address is never stored, only a hash");
  // A minute later: the same address is answered again, and its rows older than a minute are trimmed.
  for (const r of rowsNow) r.key = String(r.key).replace(/:(\d{15}):/, (_, t) => ":" + String(+t - 61000).padStart(15, "0") + ":");
  const { createHash } = await import("node:crypto");
  const h1 = createHash("sha256").update(cid + "|" + IP).digest("hex").slice(0, 16);
  const oldKeys = new Set(rowsNow.filter((r) => String(r.key).includes(":" + h1 + ":")).map((r) => r.key));
  ok(oldKeys.size >= 12, "The flooding address's rows are under one hash (" + oldKeys.size + ")");
  ai = 0;
  const later = await chat(wk, "sessiplater00001", IP); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(later.reply) && ai === 1, "A minute later the same address gets an AI answer again");
  ok(!S.DB.team_settings.some((r) => oldKeys.has(r.key)), "That address's rows older than a minute are trimmed");
  // A chat sent without Cloudflare's address header (never from a real visitor) still works as before.
  const noip = await chat(wk, "sessnoipheader01"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(noip.reply), "A chat with no visitor address still gets an AI answer");
  // The per-address count can't be saved: the visitor gets the no-AI fallback, never unmetered AI.
  L.hooks.before = async (u, m, init) => { if (u.includes("/rest/v1/team_settings") && m === "POST" && String(init?.body || "").includes("wchat:ip-")) return new Response("down", { status: 503 }); return aiHook(u); };
  ai = 0;
  const down = await chat(wk, "sessipdown000001", "192.0.2.9"); await Promise.all(waits.splice(0));
  ok(ai === 0 && down.reply && !/beginners course/i.test(down.reply), "When the per-address count can't be saved no AI is called and the visitor still gets an answer (" + JSON.stringify(down.reply.slice(0, 80)) + ")");
  // A new day: the first chat clears earlier days' per-address rows.
  L.hooks.before = aiHook;
  Object.assign(row(), { day: "2000-01-01", day_count: 0 });
  S.DB.team_settings = S.DB.team_settings.filter((r) => !String(r.key).startsWith("wchat:" + cid + ":"));
  for (let i = 0; i < 5; i++) S.DB.team_settings.push({ key: "wchat:ip-" + cid + ":2000-01-01:abcdef0123456789:" + String(i).padStart(15, "0") + ":aa", value: {} });
  S.DB.team_settings.push({ key: "wchat:ip-other-client:2000-01-01:abcdef0123456789:000000000000001:aa", value: {} });
  const fresh = await chat(wk, "sessipfresh00001", IP2); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(fresh.reply), "The first chat of a new day gets an AI answer");
  ok(!S.DB.team_settings.some((r) => String(r.key).startsWith("wchat:ip-" + cid + ":2000-01-01")), "Earlier days' per-address rows for this receptionist are cleared");
  ok(S.DB.team_settings.some((r) => String(r.key).startsWith("wchat:ip-other-client:")), "Another receptionist's rows are left alone");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r6b: all passed");
