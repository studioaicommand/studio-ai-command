// v316 (BLOCKER 59a4) Claude link decide_card: with the owner's "Claude can draft" switch on, Claude can suggest
// approving or skipping one waiting card. The suggestion is its own waiting card for the owner (sent on Telegram with the
// original's words); the original is approved or skipped only when the owner taps Approve on the suggestion. If the
// original was changed or decided in the meantime nothing happens and the suggestion says why. A suggestion can't target
// a suggestion, a decided card or a card that doesn't exist; the same suggestion twice is one card; turning the
// suggestion down leaves the original waiting. Off, it isn't offered. Client build (worker-client.mjs, fake client "Test Academy"), everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const CONTACTS = {
  "c-mia1": { id: "c-mia1", firstName: "Mia", lastName: "Lane", phone: "+61400000001", email: "mia@example.com", tags: [] },
  "c-pat1": { id: "c-pat1", firstName: "Pat", phone: "+61400000004", email: "pat@example.com", tags: [] }
};
const sent = [], tg = []; let cardsDown = false;
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) { try { tg.push(JSON.parse(String(init?.body || "{}")).text || ""); } catch {} return null; }
  if (cardsDown && u.includes("sb-academy.test") && u.includes("team_actions") && u.includes("id=eq.") && m === "GET") return new Response("Service Unavailable", { status: 503 });
  if (u.includes("leadconnectorhq.com")) {
    const cm = u.match(/\/contacts\/([^/?]+)(\?|$)/);
    if (cm && m === "GET") return CONTACTS[cm[1]] ? Response.json({ contact: CONTACTS[cm[1]] }) : new Response("Not found", { status: 404 });
    if (m === "POST" && /conversations\/messages/.test(u)) { let b = {}; try { b = JSON.parse(String(init.body || "{}")); } catch {} sent.push(b); return Response.json({ messageId: "m" + sent.length, conversationId: "cv1" }); }
  }
  return null;
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const names = async (mp) => ((await rpc(mp, "tools/list")).j?.result?.tools || []).map((t) => t.name);
const decide = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "decide_card", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return { r, j, err: r.j?.error }; };
const all = () => S.DB.team_actions || (S.DB.team_actions = []);
const card = (id) => all().find((a) => a.id === id);
const sugg = () => all().filter((a) => a.type === "claude_decide");
const approve = (id) => raw("POST", "/api/v1/team/actions/" + id + "/approve", {}, true);
const reject = (id) => raw("POST", "/api/v1/team/actions/" + id + "/reject", {}, true);
const toWho = (id) => sent.filter((b) => b.contactId === id).length;
let n = 0;
const seed = (o) => { const id = "dc0" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; all().push({ id, department: "head_of_customer", status: "pending", created_at: new Date().toISOString(), ...o }); return id; };
try {
  const A = seed({ type: "ghl_sms", title: "SMS Mia Lane", reason: "Reply to her question", params: { contact_id: "c-mia1", contact_name: "Mia Lane", message: "Hi Mia, Thursday 6pm is free." } });
  const B = seed({ type: "ghl_sms", title: "SMS Pat", params: { contact_id: "c-pat1", contact_name: "Pat", message: "Hi Pat, your class moved to 7pm." } });
  const C = seed({ type: "ghl_sms", title: "SMS Pat (2)", params: { contact_id: "c-pat1", contact_name: "Pat", message: "Hi Pat, see you soon." } });
  const D = seed({ type: "ghl_sms", title: "SMS Mia (2)", params: { contact_id: "c-mia1", contact_name: "Mia Lane", message: "Hi Mia, one more thing." } });
  const DONE = seed({ type: "ghl_sms", status: "done", title: "SMS old", params: { contact_id: "c-pat1", message: "Old" } });

  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  ok(!(await names(mp)).includes("decide_card"), "Switch off: decide_card isn't offered");
  let d = await decide(mp, { action_id: A, decision: "approve" });
  ok(d.err && !sugg().length, "Switch off: decide_card is refused and saves nothing");

  const on = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(on.s === 200, "Owner switches Claude drafting on");
  const tool = ((await rpc(mp, "tools/list")).j?.result?.tools || []).find((t) => t.name === "decide_card");
  ok(tool && /approv/i.test(tool.description) && ["action_id", "decision"].every((k) => (tool.inputSchema?.required || []).includes(k)), "On: decide_card is offered, says the owner approves, needs a card and a decision");

  d = await decide(mp, { action_id: DONE, decision: "approve" }); ok(d.j?.error && /isn't waiting/.test(d.j.error), "A card that was already decided can't be suggested");
  d = await decide(mp, { action_id: "dc099999-0000-4000-8000-000000000000", decision: "approve" }); ok(d.j?.error && /no card/.test(d.j.error), "A card that doesn't exist is refused");
  d = await decide(mp, { action_id: A, decision: "send it now" }); ok(d.j?.error, "A decision other than approve or skip is refused");
  d = await decide(mp, { action_id: "x';drop", decision: "approve" }); ok(d.j?.error, "A malformed id is refused");
  cardsDown = true; d = await decide(mp, { action_id: A, decision: "approve" }); cardsDown = false;
  ok(d.j?.error && /Couldn't read/.test(d.j.error), "An unreadable card saves nothing");
  ok(!sugg().length && toWho("c-mia1") === 0, "None of those saved a suggestion or sent anything");

  tg.length = 0;
  d = await decide(mp, { action_id: A, decision: "approve", reason: "She asked for Thursday evening" });
  ok(d.j?.saved_for_approval === true && d.j?.action_id, "decide_card saves the suggestion for approval");
  const sA = card(d.j?.action_id);
  ok(sA && sA.status === "pending" && sA.type === "claude_decide" && sA.params?.target_id === A && sA.params?.decision === "approve", "It is one waiting suggestion card pointing at Mia's text");
  ok(sA && /Claude suggests approving/.test(sA.title) && /SMS Mia Lane/.test(sA.title) && /Thursday evening/.test(sA.reason || "") && /nothing happens until you do/.test(sA.reason || ""), "The suggestion names the card, shows Claude's note and says nothing happens until approved");
  ok(sA && !sA.auto && !(sA.result && sA.result.auto_at), "Never set to happen on its own");
  const bh = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  if (bh >= 7 && bh < 21) ok(tg.some((t) => /Claude suggests approving/.test(t) && /Thursday 6pm is free/.test(t)), "The owner gets it on Telegram with the original card's words");
  else ok(!tg.some((t) => /Claude suggests/.test(t)), "Quiet hours: it waits in Approvals like every card, no late-night ping");
  ok(card(A).status === "pending" && toWho("c-mia1") === 0, "Nothing happened yet: Mia's text is still waiting and unsent");
  d = await decide(mp, { action_id: A, decision: "approve" });
  ok(d.j?.already_waiting === true && sugg().length === 1, "The same suggestion again is still one card");
  d = await decide(mp, { action_id: A, decision: "skip" });
  ok(d.j?.already_waiting === true && d.j?.error && sugg().length === 1, "A different suggestion for the same card is refused while one waits");
  const G = seed({ type: "claude_decide", title: "Claude suggests approving: SMS Pat", params: { target_id: B, decision: "approve", print: "x", source: "claude_link" } });
  d = await decide(mp, { action_id: G, decision: "approve" });
  ok(d.j?.error && /already a suggestion/.test(d.j.error) && sugg().length === 2, "A suggestion can't be suggested");
  card(G).status = "rejected";

  let ap = await approve(sA.id);
  ok(ap.s === 200 && card(sA.id)?.status === "done", "Owner approves the suggestion: it is done");
  ok(card(A).status === "done" && toWho("c-mia1") === 1, "...and Mia's text was approved and sent once");

  // skip: the original is skipped, nothing is sent
  d = await decide(mp, { action_id: B, decision: "skip", reason: "Pat already confirmed by phone" });
  const sB = card(d.j?.action_id);
  ok(sB && /Claude suggests skipping/.test(sB.title) && card(B).status === "pending", "A skip suggestion waits; the original is untouched");
  ap = await approve(sB.id);
  ok(ap.s === 200 && card(sB.id)?.status === "done" && card(B).status === "rejected" && toWho("c-pat1") === 0, "Approving the skip skips the original and sends Pat nothing");
  ok(!JSON.stringify(card(B).result || {}).includes("Pat already confirmed"), "Claude's note isn't recorded as the owner's own feedback on the original");

  // turned down: the original stays waiting
  d = await decide(mp, { action_id: C, decision: "approve" });
  const sC = card(d.j?.action_id);
  const rj = await reject(sC.id);
  ok(rj.s === 200 && card(sC.id)?.status === "rejected" && card(C).status === "pending" && toWho("c-pat1") === 0, "Turning the suggestion down leaves the original waiting and sends nothing");

  // the original changes after Claude looked: nothing happens and the suggestion says why
  d = await decide(mp, { action_id: D, decision: "approve" });
  const sD = card(d.j?.action_id);
  card(D).params = { ...card(D).params, message: "Hi Mia, totally different words now." };
  ap = await approve(sD.id);
  ok(card(sD.id)?.status === "failed" && /changed/.test(JSON.stringify(card(sD.id)?.result || {})) && card(D).status === "pending" && toWho("c-mia1") === 1, "Original changed after Claude looked: nothing is sent, the original still waits, the suggestion says why");

  // the original was decided first: nothing happens
  d = await decide(mp, { action_id: C, decision: "skip" });
  const sC2 = card(d.j?.action_id);
  await approve(C);
  const pat = toWho("c-pat1");
  ap = await approve(sC2.id);
  ok(card(sC2.id)?.status === "failed" && /isn't waiting/.test(JSON.stringify(card(sC2.id)?.result || {})) && card(C).status === "done" && toWho("c-pat1") === pat, "Original decided first: the suggestion does nothing and says why");

  // a hand-made suggestion pointing at another suggestion does nothing
  const fake = seed({ type: "claude_decide", title: "Claude suggests approving: x", params: { target_id: sC.id, decision: "approve", print: "x", source: "claude_link" } });
  ap = await approve(fake);
  ok(card(fake)?.status === "failed" && card(sC.id)?.status === "rejected", "A suggestion can never decide another suggestion");

  const F = seed({ type: "ghl_sms", title: "SMS Pat (3)", params: { contact_id: "c-pat1", contact_name: "Pat", message: "Hi Pat, last one." } });
  await raw("POST", "/api/v1/team/claude-link/actions", { on: false }, true);
  d = await decide(mp, { action_id: F, decision: "approve" });
  ok(d.err && !(await names(mp)).includes("decide_card"), "Switched off: refused and no longer offered");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link decide_card: all passed");
