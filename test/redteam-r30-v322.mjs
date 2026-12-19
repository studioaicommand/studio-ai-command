// v322 (red team R30) Command's own AI can't skip the read-back by approving Claude's suggestion instead of the message itself.
// decide_approval on a claude_decide suggestion to approve a card that needs a spoken yes (an email, a text, a booking, a contact
// delete...) asks for the same read-back and code as that card: the read-back is the original's words, the code is tied to the
// original's id, and nothing is sent until the right code. The original's live type counts even if the suggestion says otherwise;
// an unreadable original does nothing; a suggestion can't be changed (that could point it at another card); a suggestion to skip,
// or to approve a card that needs no spoken yes, still works with no code. list_approvals marks such a suggestion as needing a
// spoken yes. Client build (worker-client.mjs, fake client "Test Academy"), everything mocked.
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
const sent = []; let downId = null;
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) return null;
  if (downId && u.includes("sb-academy.test") && u.includes("team_actions") && u.includes("id=eq." + downId) && m === "GET") return new Response("Service Unavailable", { status: 503 });
  if (u.includes("leadconnectorhq.com")) {
    const cm = u.match(/\/contacts\/([^/?]+)(\?|$)/);
    if (cm && m === "GET") return CONTACTS[cm[1]] ? Response.json({ contact: CONTACTS[cm[1]] }) : new Response("Not found", { status: 404 });
    if (m === "POST" && /conversations\/messages/.test(u)) { let b = {}; try { b = JSON.parse(String(init.body || "{}")); } catch {} sent.push(b); return Response.json({ messageId: "m" + sent.length, emailMessageId: "e" + sent.length, conversationId: "cv1" }); }
    if (m === "POST" && /\/notes/.test(u)) return Response.json({ note: { id: "n1" } });
  }
  return null;
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const decideCard = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "decide_card", arguments: args }); try { return JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch { return null; } };
// v392 (SHOULD 82) each call is one spoken turn of one voice call; a call carrying a code is the owner saying "yes" straight after
let vTurn = 0; const VSID = "cc000000-0000-4000-8000-000000000030";
const tool = async (name, args) => { const r = await raw("POST", "/api/v1/operator/tool", { name, arguments: args, voice: { s: VSID, n: ++vTurn, heard: args && args.confirm_code ? "yes" : "what's waiting for me?" } }, true); return r.j?.result ?? r.j; };
const all = () => S.DB.team_actions || (S.DB.team_actions = []);
const card = (id) => all().find((a) => a.id === id);
const toWho = (id) => sent.filter((b) => b.contactId === id).length;
let n = 0;
const seed = (o) => { const id = "dd0" + String(++n).padStart(5, "0") + "-0000-4000-8000-000000000000"; all().push({ id, department: "head_of_customer", status: "pending", created_at: new Date(Date.now() + n).toISOString(), ...o }); return id; };
try {
  const E = seed({ type: "ghl_email", title: "Email Mia Lane", params: { contact_id: "c-mia1", contact_name: "Mia Lane", subject: "Your Thursday class", body: "Hi Mia, Thursday 6pm is yours." } });
  const E2 = seed({ type: "ghl_email", title: "Email Pat", params: { contact_id: "c-pat1", contact_name: "Pat", subject: "Class moved", body: "Hi Pat, your class moved to 7pm." } });
  const T = seed({ type: "ghl_sms", title: "SMS Pat", params: { contact_id: "c-pat1", contact_name: "Pat", message: "Hi Pat, see you soon." } });
  const N = seed({ type: "ghl_note", title: "Note on Mia", params: { contact_id: "c-mia1", contact_name: "Mia Lane", body: "Prefers evenings." } });

  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  const on = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(on.s === 200, "Owner switches Claude drafting on");

  // the email itself already needs a read-back (unchanged)
  let r = await tool("decide_approval", { id: E, decision: "approve" });
  ok(r?.needs_confirmation === true && toWho("c-mia1") === 0, "The email itself asks for a read-back and sends nothing");

  const sE = (await decideCard(mp, { action_id: E, decision: "approve" }))?.action_id;
  const sE2 = (await decideCard(mp, { action_id: E2, decision: "skip" }))?.action_id;
  const sT = (await decideCard(mp, { action_id: T, decision: "approve" }))?.action_id;
  const sN = (await decideCard(mp, { action_id: N, decision: "approve" }))?.action_id;
  ok(sE && sE2 && sT && sN && card(sE).type === "claude_decide", "Claude saved four suggestions");

  const list = await tool("list_approvals", {});
  const it = (id) => (list?.items || []).find((x) => x.id === id);
  ok(it(sE)?.needs_spoken_yes === true && it(sT)?.needs_spoken_yes === true, "list_approvals marks a suggestion to approve an email or text as needing a spoken yes");
  ok(it(sE2)?.needs_spoken_yes === false && it(sN)?.needs_spoken_yes === false, "A suggestion to skip, or to approve a note, doesn't need one");

  // the hole: approving the suggestion must ask for the read-back too
  r = await tool("decide_approval", { id: sE, decision: "approve" });
  ok(r?.needs_confirmation === true && r?.confirm_code, "Approving Claude's suggestion for the email asks for a read-back and a code");
  ok(/Email to Mia Lane/.test(r?.read_back || "") && /Thursday 6pm is yours/.test(r?.read_back || ""), "The read-back is the original email's own words");
  ok(toWho("c-mia1") === 0 && card(E).status === "pending" && card(sE).status === "pending", "Nothing was sent and both cards are still waiting");
  const code = r?.confirm_code;

  r = await tool("decide_approval", { id: sE, decision: "approve", confirm_code: "zzzzzz" });
  ok(r?.needs_confirmation === true && toWho("c-mia1") === 0, "A wrong code sends nothing");

  r = await tool("decide_approval", { id: sE, decision: "approve", edits: { target_id: N } });
  ok(r?.ok === false && /can't be changed/.test(r?.error || "") && card(sE).params.target_id === E && toWho("c-mia1") === 0, "A suggestion can't be changed through the chat (it can't be pointed at another card)");

  // a suggestion that says the original is a note, while it is really an email, still needs the code
  const sT2 = card(sT); const savedType = sT2.params.target_type; sT2.params.target_type = "ghl_note";
  r = await tool("decide_approval", { id: sT, decision: "approve" });
  ok(r?.needs_confirmation === true && /SMS to Pat/.test(r?.read_back || "") && toWho("c-pat1") === 0, "The original's live type counts, not the type written on the suggestion");
  sT2.params.target_type = savedType;

  // the original can't be read: nothing done
  downId = T; r = await tool("decide_approval", { id: sT, decision: "approve" }); downId = null;
  ok(r?.ok === false && /couldn't read/i.test(r?.error || "") && toWho("c-pat1") === 0 && card(sT).status === "pending", "If the original can't be read, nothing is done");

  // the right code sends it once
  await tool("decide_approval", { id: sE, decision: "approve" }); // v392 (SHOULD 82) read back again: in voice the yes comes straight after the read-back
  r = await tool("decide_approval", { id: sE, decision: "approve", confirm_code: code });
  ok(r?.ok === true && !r?.needs_confirmation, "With the right code read back, the suggestion is approved");
  ok(toWho("c-mia1") === 1 && card(E).status === "done", "Mia's email goes out once and the original is done");

  // skip and non-spoken-yes suggestions still work with no code
  r = await tool("decide_approval", { id: sE2, decision: "approve" });
  ok(r?.ok === true && !r?.needs_confirmation && card(E2).status === "rejected" && toWho("c-pat1") === 0, "A suggestion to skip an email needs no code and sends nothing");
  r = await tool("decide_approval", { id: sN, decision: "approve" });
  ok(r?.ok === true && !r?.needs_confirmation && card(N).status !== "pending", "A suggestion to approve a note needs no code");
  r = await tool("decide_approval", { id: sT, decision: "reject" });
  ok(r?.ok === true && card(sT).status === "rejected" && card(T).status === "pending" && toWho("c-pat1") === 0, "Turning a suggestion down needs no code and leaves the text waiting, unsent");
} catch (e) { fails.push("threw: " + (e && e.stack || e)); }
await S.close();
if (fails.length) { console.error("\n" + fails.map((f) => "FAIL: " + f).join("\n")); process.exit(1); }
console.log("\nAll R30 checks passed.");
