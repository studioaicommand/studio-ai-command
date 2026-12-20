// v404 SHOULD 80: the website receptionist's limit of 12 chats a minute per visitor address must hold across any boundary.
// The per-address count rows were filed under the local day, so at the Command's own midnight a visitor's count started
// again from zero: 15 chats at 11:59:59.7 pm and 15 more at 12:00:00.1 am got 24 AI answers in under a second, and the first
// chat of the new day also deleted the rows from the last minute of the day before. On the client build (Test Academy,
// everything mocked, the clock moved to the moments below): 30 chats across an ordinary minute's turn and 30 across local
// midnight each give at most 12 AI calls; the same address is answered again a minute later, its rows from before midnight
// that are more than a minute old are trimmed, and another address at midnight still gets an answer.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
// The clock: real time running, moved to a chosen moment with at().
const RD = Date; let off = 0;
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } };
const at = (ms) => { off = ms - RD.now(); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
let ai = 0;
const aiHook = async (u) => { if (u.includes("api.anthropic.com")) { ai++; return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); } return null; };
L.hooks.before = aiHook;
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
let sn = 0;
const chat = async (key, ip) => {
  const headers = { "content-type": "application/json", origin: S.origin, "CF-Connecting-IP": ip };
  const sess = "sessb80" + String(++sn).padStart(9, "0");
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx);
  const j = await r.json().catch(() => ({})); return { status: r.status, reply: j.reply || j.error || "" };
};
const answered = (rs) => rs.filter((r) => /beginners course/i.test(r.reply)).length;
// Local wall time in a zone as a sortable string, and the ms of the next local midnight after a moment.
const local = (tz, ms) => { const P = {}; for (const x of new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new RD(ms))) P[x.type] = x.value; return { date: P.year + "-" + P.month + "-" + P.day, hms: P.hour + ":" + P.minute + ":" + P.second }; };
const nextMidnight = (tz, from) => { const d0 = local(tz, from).date; let lo = from, hi = from + 36 * 36e5; while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (local(tz, m).date === d0) lo = m; else hi = m; } return hi; };
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });
  const inst = (S.DB.team_settings || []).find((r) => r.key === "instance")?.value || {};
  const tz = inst.timezone || "Australia/Sydney";
  const cid = String(row()?.id || "");
  const base = RD.now();
  const mid = nextMidnight(tz, base + 2 * 864e5);
  ok(local(tz, mid).hms === "00:00:00" && local(tz, mid - 1).hms === "23:59:59", "The test finds the Command's own midnight (" + tz + ", " + local(tz, mid).date + ")");

  // 1. An ordinary minute's turn (2:00 pm local, two days on): 15 chats at 1:59:59.7 pm, 15 at 2:00:00.1 pm.
  const two = mid - 10 * 36e5;
  at(two - 300); ai = 0;
  const a1 = await Promise.all(Array.from({ length: 15 }, () => chat(wk, "203.0.113.80")));
  await Promise.all(waits.splice(0));
  at(two + 100);
  const a2 = await Promise.all(Array.from({ length: 15 }, () => chat(wk, "203.0.113.80")));
  await Promise.all(waits.splice(0));
  ok(answered(a1) + answered(a2) <= 12 && ai <= 12, "30 chats across a minute's turn from one address: at most 12 AI answers (" + (answered(a1) + answered(a2)) + ", " + ai + " AI calls)");
  ok(answered(a1) >= 1, "...and the address is answered before the limit (" + answered(a1) + ")");

  // 2. Local midnight: 15 chats at 11:59:59.7 pm, then 15 at 12:00:00.1 am, from another address.
  at(mid - 300); ai = 0;
  const b1 = await Promise.all(Array.from({ length: 15 }, () => chat(wk, "198.51.100.80")));
  await Promise.all(waits.splice(0));
  const dayBefore = local(tz, mid - 300).date, dayAfter = local(tz, mid + 100).date;
  ok(dayBefore !== dayAfter, "The first chats are on " + dayBefore + ", the next on " + dayAfter);
  at(mid + 100);
  const b2 = await Promise.all(Array.from({ length: 15 }, () => chat(wk, "198.51.100.80")));
  await Promise.all(waits.splice(0));
  const nB = answered(b1) + answered(b2);
  ok(nB <= 12 && ai <= 12, "30 chats across local midnight from one address: at most 12 AI answers (" + nB + ", " + ai + " AI calls)");
  ok(answered(b1) === 12 && answered(b2) === 0, "The 12 before midnight are answered and the chats just after midnight are asked to wait (" + answered(b1) + " before, " + answered(b2) + " after)");
  ok(b2.filter((r) => r.status === 429 && /wait a minute/i.test(r.reply)).length === 15, "Each chat just after midnight gets \"please wait a minute\" (429)");
  const other = await chat(wk, "192.0.2.80"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(other.reply), "Another visitor's address just after midnight still gets an AI answer");
  const before = () => S.DB.team_settings.filter((r) => String(r.key).startsWith("wchat:ip-" + cid + ":" + dayBefore + ":"));
  ok(before().length >= 12, "The first chat of the new day keeps the rows from the last minute of the day before (" + before().length + ")");

  // 3. A minute later the same address is answered again, and its rows from before midnight are trimmed.
  at(mid + 62e3); ai = 0;
  const c1 = await chat(wk, "198.51.100.80"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(c1.reply) && ai === 1, "A minute after midnight the same address gets an AI answer again");
  const { createHash } = await import("node:crypto");
  const h = createHash("sha256").update(cid + "|198.51.100.80").digest("hex").slice(0, 16);
  ok(!before().some((r) => String(r.key).includes(":" + h + ":")), "That address's rows from before midnight are trimmed once they're a minute old");

  // 4. Rows from days before yesterday are still cleared by the first chat of a day.
  for (let i = 0; i < 3; i++) S.DB.team_settings.push({ key: "wchat:ip-" + cid + ":2000-01-01:abcdef0123456789:" + String(i).padStart(15, "0") + ":aa", value: {} });
  const next = nextMidnight(tz, mid + 36e5);
  at(next + 5e3);
  const d1 = await chat(wk, "192.0.2.81"); await Promise.all(waits.splice(0));
  ok(/beginners course/i.test(d1.reply), "The first chat of the following day gets an AI answer");
  ok(!S.DB.team_settings.some((r) => String(r.key).startsWith("wchat:ip-" + cid + ":2000-01-01")), "Rows from days before yesterday are cleared");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("chat ip boundary 80: all passed");
