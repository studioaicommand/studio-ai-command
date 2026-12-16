// v292 Red team R6a (12 Dec): the website receptionist's daily cap (800 chats) was read-then-write counted, so 1,000
// chats sent at once all got an AI answer and the stored count afterwards was 1. On the client build (Test Academy,
// everything mocked): 1,000 chats at once from fresh sessions with the cap at 800 -> at most 800 AI calls, the rest
// "very busy", and the day's count reads 800+. Another receptionist's rows don't count against this one; when the count
// can't be saved the visitor gets the no-AI fallback (never unlimited AI); the first chat of a new day clears old rows.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
let ai = 0;
L.hooks.before = async (u) => { if (u.includes("api.anthropic.com")) { ai++; await new Promise((r) => setTimeout(r, 5)); return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); } return null; };
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const chat = async (key, sess) => { const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin }, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx); return (await r.json().catch(() => ({}))).reply || ""; };
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });
  const first = await chat(wk, "sessfirst0000001"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(first), "One chat gets an AI answer");
  const day = row()?.day, cid = String(row()?.id || "");
  ok(!!day && !!cid, "Today's day is recorded (" + day + ")");
  // Another receptionist's rows for today (Studio's own Command keeps many) don't count against this one.
  for (let i = 0; i < 900; i++) S.DB.team_settings.push({ key: "wchat:other-client:" + day + ":" + i, value: {} });
  const second = await chat(wk, "sessother0000002"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(second), "Another receptionist's 900 chats today don't make this one 'very busy'");
  ai = 0;
  const replies = await Promise.all(Array.from({ length: 1000 }, (_, i) => chat(wk, "sesspar" + String(i).padStart(9, "0"))));
  await Promise.all(waits.splice(0));
  const busy = replies.filter((r) => /very busy/.test(r)).length;
  ok(ai <= 798, "1,000 chats at once with 2 already today: at most 798 AI calls (" + ai + ")");
  ok(busy >= 202, "The rest are told the assistant is very busy (" + busy + ")");
  const todays = S.DB.team_settings.filter((r) => String(r.key).startsWith("wchat:" + cid + ":" + day + ":")).length;
  ok(todays === 1002, "Every chat today is on record (" + todays + " count rows)");
  ok((row()?.day_count || 0) > 700, "The receptionist's shown day count follows (" + row()?.day_count + "), not 1");
  // The count can't be saved: the visitor gets the no-AI fallback, not an unmetered AI answer.
  Object.assign(row(), { day: "2000-01-01", day_count: 0 });
  S.DB.team_settings = S.DB.team_settings.filter((r) => !String(r.key).startsWith("wchat:" + cid + ":"));
  L.hooks.before = async (u, m) => { if (u.includes("api.anthropic.com")) { ai++; return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "AI answer", handoff: false }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); } if (u.includes("/rest/v1/team_settings") && m === "POST") return new Response("down", { status: 503 }); return null; };
  ai = 0;
  const down = await chat(wk, "sessdown00000003"); await Promise.all(waits.splice(0));
  ok(ai === 0 && down && !/AI answer/.test(down), "When the count can't be saved no AI is called and the visitor still gets an answer (" + JSON.stringify(down.slice(0, 80)) + ")");
  // A new day: the first chat clears earlier days' rows for this receptionist only.
  L.hooks.before = async (u) => u.includes("api.anthropic.com") ? Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }) : null;
  for (let i = 0; i < 5; i++) S.DB.team_settings.push({ key: "wchat:" + cid + ":2000-01-01:" + i, value: {} });
  const fresh = await chat(wk, "sessfresh0000004"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(fresh), "The first chat of a new day gets an AI answer");
  ok(!S.DB.team_settings.some((r) => String(r.key).startsWith("wchat:" + cid + ":2000-01-01")), "Earlier days' count rows for this receptionist are cleared");
  ok(S.DB.team_settings.filter((r) => String(r.key).startsWith("wchat:other-client:")).length === 900, "Another receptionist's rows are left alone");
  // The settings loader doesn't read the per-chat rows.
  ok(S.DB.team_settings.some((r) => r.key === "telegram"), "Settings rows are intact");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r6a: all passed");
