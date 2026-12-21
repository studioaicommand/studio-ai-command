// v425 (PREMIUM 4c) Urgent words in website receptionist chats. The owner's urgent words (Settings › Brand & features ›
// Urgent words, v423) now also cover the Command's own website receptionist: a visitor who writes one of them sends ONE
// urgent Telegram to the owner's own chat ("Urgent: Kai on your website chat", what they wrote with links made harmless,
// the word, their number once they've left one), once per chat for 3 days. The receptionist's own words don't count, a
// preview chat never alerts, an ordinary chat doesn't alert, and the visitor still gets the receptionist's answer.
// Client build (worker-client.mjs, Test Academy on Growth), everything mocked in memory.
// Fails on v424: a website chat never sends an urgent-word alert.
import fs from "node:fs";
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let n = 0, bad = 0; const ok = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
const tg = [];
let ai = 0;
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) { let b = {}; try { b = JSON.parse(init && init.body || "{}"); } catch {} if (/sendMessage/.test(u)) tg.push(b); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    ai++;
    let b = {}; try { b = JSON.parse(init && init.body || "{}"); } catch {}
    const msgs = b.messages || [], last = msgs[msgs.length - 1] || {};
    const usage = { input_tokens: 1, output_tokens: 1 };
    const lastText = typeof last.content === "string" ? last.content : "";
    if (/My name is Kai/.test(lastText)) return Response.json({ content: [{ type: "tool_use", id: "tl1", name: "pass_to_team", input: { name: "Kai Ward", phone: "0400 000 004", reason: "Burst pipe in the hall", urgent: true } }], stop_reason: "tool_use", usage });
    return Response.json({ content: [{ type: "text", text: "Thanks for letting us know. The team will be in touch shortly." }], stop_reason: "end_turn", usage });
  }
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const chat = async (key, session, messages, { preview = false } = {}) => {
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat" + (preview ? "?preview=1" : ""), { method: "POST", headers: { "content-type": "application/json", origin: S.origin }, body: JSON.stringify({ session, messages }) }), S.env, ctx);
  const j = await r.json().catch(() => ({})); await Promise.all(waits.splice(0)); return j;
};
const urgentTg = () => tg.filter((t) => t && /Urgent: /.test(String(t.text || "")));
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = (S.DB.agent_clients || []).find((c) => c.widget_key === wk);
  ok(row && row.mode === "self", "...its own (mode self) receptionist record");
  const r0 = await S.call("/api/v1/team/settings", { urgent_words: { words: ["flooded", "burst pipe", "no power"] } });
  ok(r0 && r0.ok !== false, "the owner saves urgent words: flooded, burst pipe, no power");

  // 1. An ordinary chat: answered, no urgent alert
  tg.length = 0;
  let j = await chat(wk, "sessurg4c0000001", [{ role: "user", content: "When does the beginners course start? I'm unflooded with free time." }]);
  ok(/team will be in touch/.test(j.reply || ""), "an ordinary chat gets the receptionist's answer");
  ok(!urgentTg().length, "...and no urgent alert (a word inside another word doesn't count)");

  // 2. A visitor writes an urgent word: one urgent alert to the owner's own chat, the visitor still answered
  j = await chat(wk, "sessurg4c0000002", [{ role: "user", content: "Help, the studio carpark is FLOODED! Photos at www.example.com" }]);
  ok(/team will be in touch/.test(j.reply || ""), "the visitor still gets the receptionist's answer");
  let u = urgentTg();
  ok(u.length === 1, "one urgent alert (" + u.length + ")");
  ok(u[0] && String(u[0].chat_id) === "7", "...to this Command's own linked chat, the owner");
  ok(u[0] && /Urgent: A website visitor on your website chat/.test(u[0].text) && /They wrote: .*FLOODED/.test(u[0].text) && /Urgent word: flooded/.test(u[0].text), "it says it's a website visitor on the website chat, what they wrote and the word");
  ok(u[0] && /No phone number yet/.test(u[0].text) && /website receptionist is still answering them/.test(u[0].text), "...that there's no number yet and the receptionist is still answering them");
  ok(u[0] && !/www\.example\.com/.test(u[0].text), "a link the visitor wrote is made harmless");
  ok(u[0] && !/Studio|\bTy\b|Brazel/.test(u[0].text), "no Studio words in the alert");

  // 3. The same chat again: no second alert
  tg.length = 0;
  j = await chat(wk, "sessurg4c0000002", [{ role: "user", content: "Help, the studio carpark is FLOODED!" }, { role: "assistant", content: "Thanks for letting us know." }, { role: "user", content: "It's still flooded and now there's no power." }]);
  ok(!urgentTg().length, "a second urgent message in the same chat doesn't alert again");

  // 4. Only the receptionist said the word: no alert
  j = await chat(wk, "sessurg4c0000003", [{ role: "user", content: "Hi" }, { role: "assistant", content: "Hi! Is anything flooded or is there a burst pipe?" }, { role: "user", content: "No, just asking about parking." }]);
  ok(!urgentTg().length, "a word only the receptionist said doesn't count");

  // 5. A preview chat never alerts
  j = await chat(wk, "sessurg4c0000004", [{ role: "user", content: "Testing: the hall is flooded" }], { preview: true });
  ok(!urgentTg().length, "a preview chat never sends an urgent alert");

  // 6. A visitor who leaves their name and number in the same message: named, with the number to ring
  j = await chat(wk, "sessurg4c0000005", [{ role: "user", content: "My name is Kai, 0400 000 004, there's a Burst  Pipe in the hall!" }]);
  u = urgentTg();
  ok(u.length === 1 && /Urgent: Kai Ward on your website chat/.test(u[0].text) && /Urgent word: burst pipe/.test(u[0].text) && /Ring them: 0400 000 004/.test(u[0].text), "a visitor who left their details is named, with the number to ring (any case, extra spaces)");

  // 7. Remembered per chat in this Command's own database
  const al = ((S.DB.team_settings || []).find((x) => x.key === "urgent_alerts") || {}).value || {};
  const keys = Object.keys(al.items || {});
  ok(keys.length === 2 && keys.includes("w:" + row.id + ":sessurg4c0000002") && keys.includes("w:" + row.id + ":sessurg4c0000005"), "two chats remembered as alerted (" + keys.join(", ") + ")");
  ok(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "no crashes" + (errs.length ? " (" + (errs.find((e) => /TypeError|ReferenceError/.test(e)) || "") + ")" : ""));
  const mod = fs.readFileSync(ROOT + "/src/085-urgent-words.mjs", "utf8").split("\n").filter((x) => !/^\s*\/\//.test(x)).join("\n");
  ok(!/Studio|\bTy\b|Brazel/.test(mod), "no Studio words in the urgent words module");
} finally {
  try { await S.close?.(); } catch {}
}
if (bad) { console.error(bad + " check(s) failed"); process.exit(1); }
console.log("urgent site chat 4c OK (" + n + " checks)");
process.exit(0);
