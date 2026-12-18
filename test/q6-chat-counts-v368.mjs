// v368 QA Q6 (18 Dec): the deploy of v367 stopped on GitHub's runner at redteam-r28-v314 (13 AI calls from one visitor
// address, limit 12) and redteam-r6-v292 (shown day count 697 after 800 chats). Both were real counting faults that a
// slower or faster machine shows more often:
// 1. Each chat's count row is keyed by the time it was made plus a random tail, and a chat counted only rows keyed up to
//    its own. Two chats made in the same millisecond were ordered by their random tails, not by which was saved first,
//    so the later one could miss the earlier one and both got an AI answer (13 for a limit of 12, or past 800 a day).
//    A chat now counts every row already saved in the window, its own included, so a chat saved earlier is always counted.
// 2. Every answered chat wrote its own place in the day as the receptionist's shown day count, and the last write to land
//    won, so the count could go back (697 after 800). The count now only ever goes up within a day.
// On the client build (Test Academy, everything mocked). Time is held still and the random tails run downwards, the
// worst case for the old ordering; agent_clients writes with lower counts are made to land last.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
// Hold the clock still and make every random tail smaller than the one before.
const D = globalThis.Date, realNow = D.now.bind(D); let frozen = null; D.now = () => (frozen === null ? realNow() : frozen);
const realRand = crypto.getRandomValues.bind(crypto); let desc = null;
crypto.getRandomValues = (a) => { if (desc === null) return realRand(a); desc--; const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); b.fill(0); for (let i = 0; i < 4 && i < b.length; i++) b[i] = (desc >>> (24 - 8 * i)) & 255; return a; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ai = 0;
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com")) { ai++; await sleep(5); return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  // A write of a lower day count lands after a higher one (the order a slow machine or network can give).
  if (m === "PATCH" && u.includes("/rest/v1/agent_clients")) { let n = 0; try { n = +JSON.parse(init.body).day_count || 0; } catch {} if (n) await sleep(Math.max(0, 900 - n) * 0.3); }
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const chat = async (key, sess, ip) => {
  const headers = { "content-type": "application/json", origin: S.origin }; if (ip) headers["CF-Connecting-IP"] = ip;
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx);
  const j = await r.json().catch(() => ({})); return { status: r.status, reply: j.reply || j.error || "" };
};
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });
  const first = await chat(wk, "sessq6first00001"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(first.reply), "One chat gets an AI answer");
  const day = row()?.day, cid = String(row()?.id || "");

  // 1. One visitor address, 20 chats in the same millisecond.
  ai = 0; frozen = realNow(); desc = 2 ** 31;
  const out = await Promise.all(Array.from({ length: 20 }, (_, i) => chat(wk, "sessq6ip" + String(i).padStart(9, "0"), "198.51.100.77")));
  await Promise.all(waits.splice(0));
  frozen = null; desc = null;
  ok(ai <= 12, "20 chats from one address in the same millisecond: at most 12 AI calls (" + ai + ")");
  ok(ai === 12, "...and the first 12 still get their answer (" + ai + ")");
  ok(out.filter((r) => r.status === 429 && /wait a minute/i.test(r.reply)).length === 8, "The other 8 are asked to wait a minute");
  ai = 0;
  const next = await chat(wk, "sessq6ipnext0001", "198.51.100.77"); await Promise.all(waits.splice(0));
  ok(next.status === 429 && ai === 0, "The next chat from that address in the same minute is asked to wait too");
  ai = 0;
  const other = await chat(wk, "sessq6ipother001", "198.51.100.78"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(other.reply) && ai === 1, "Another address still gets an AI answer");

  // 2. The day's cap (800), 1,000 chats in the same millisecond from fresh sessions.
  const before = S.DB.team_settings.filter((r) => String(r.key).startsWith("wchat:" + cid + ":" + day + ":")).length;
  ai = 0; frozen = realNow(); desc = 2 ** 31;
  const replies = await Promise.all(Array.from({ length: 1000 }, (_, i) => chat(wk, "sessq6day" + String(i).padStart(9, "0"))));
  frozen = null; desc = null;
  await Promise.all(waits.splice(0));
  ok(ai <= 800 - before, "1,000 chats in the same millisecond with " + before + " already today: at most " + (800 - before) + " AI calls (" + ai + ")");
  ok(ai === 800 - before, "...and the day's allowance is still used in full (" + ai + ")");
  ok(replies.filter((r) => /very busy/.test(r.reply)).length === 1000 - (800 - before), "The rest are told the assistant is very busy");

  // 3. The shown day count never goes back, though lower counts were written last.
  ok(row()?.day === day && row()?.day_count === 800, "The receptionist's shown day count is 800 after the day's 800 chats (" + row()?.day_count + ")");
  const busy = await chat(wk, "sessq6daybusy001"); await Promise.all(waits.splice(0));
  ok(/very busy/.test(busy.reply) && row()?.day_count === 800, "A chat after the cap leaves the count at 800");

  // 4. A new day still starts the count again at 1.
  Object.assign(row(), { day: "2000-01-01", day_count: 650 });
  S.DB.team_settings = S.DB.team_settings.filter((r) => !String(r.key).startsWith("wchat:" + cid + ":"));
  ai = 0;
  const fresh = await chat(wk, "sessq6fresh00001"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(fresh.reply) && ai === 1, "The first chat of a new day gets an AI answer");
  ok(row()?.day === day && row()?.day_count === 1, "...and the shown count starts again at 1 (" + row()?.day + ", " + row()?.day_count + ")");
} finally { L.hooks.before = null; frozen = null; desc = null; crypto.getRandomValues = realRand; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("q6 chat counts: all passed");
