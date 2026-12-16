// v310 (BLOCKER 59a2) Claude link log_call: with the owner's "Claude can draft" switch on, Claude can log a call with one
// GoHighLevel contact. The log is saved as a normal waiting note card (ghl_note) and sent to the owner; nothing is
// written to GoHighLevel until they approve, and then the note lands on that contact. Off, it isn't offered. A contact
// that can't be read, an empty or overlong summary, or a bad id saves nothing; the same log twice is one card; Claude's
// cards (drafts and call logs together) are capped. Client build (worker-client.mjs, fake client "Test Academy"), mocked.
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
  "c-ned1": { id: "c-ned1", firstName: "Ned", phone: "+61400000002", tags: ["outreach-opted-out", "hold-do-not-send"] }
};
const ghlWrites = [];
hooks.before = async (u, m, init) => {
  if (u.includes("leadconnectorhq.com")) {
    const cm = u.match(/\/contacts\/([^/?]+)(\?|$)/);
    if (cm && m === "GET") { if (cm[1] === "c-bad1") return new Response("Bad Gateway", { status: 502 }); return CONTACTS[cm[1]] ? Response.json({ contact: CONTACTS[cm[1]] }) : new Response("Not found", { status: 404 }); }
    if (m !== "GET") { ghlWrites.push({ m, u, body: String(init.body || "") }); if (/\/notes/.test(u)) return Response.json({ note: { id: "n1" } }); }
  }
  return null;
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const names = async (mp) => ((await rpc(mp, "tools/list")).j?.result?.tools || []).map((t) => t.name);
const logc = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "log_call", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return { r, j, err: r.j?.error }; };
const cards = () => (S.DB.team_actions || []).filter((a) => a.params?.source === "claude_link");
try {
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  ok(!(await names(mp)).includes("log_call"), "Switch off: log_call isn't offered");
  let d = await logc(mp, { contact_id: "c-mia1", summary: "Called Mia, she wants Thursday" });
  ok(d.err && !cards().length, "Switch off: log_call is refused and saves nothing");

  const on = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(on.s === 200, "Owner switches Claude drafting on");
  const nm = await names(mp); ok(nm.includes("log_call") && nm.includes("draft_reply"), "On: log_call is offered beside draft_reply");
  const tool = ((await rpc(mp, "tools/list")).j?.result?.tools || []).find((t) => t.name === "log_call");
  ok(tool && /approv/i.test(tool.description) && (tool.inputSchema?.required || []).includes("contact_id"), "log_call says it waits for approval and needs a contact");

  ghlWrites.length = 0;
  d = await logc(mp, { contact_id: "c-mia1", summary: "Spoke to Mia about the Thursday 6pm class. She'll come along this week.", outcome: "booked" });
  ok(d.j?.saved_for_approval === true && d.j?.action_id, "log_call saves the call log for approval");
  let cs = cards();
  ok(cs.length === 1 && cs[0].status === "pending" && cs[0].type === "ghl_note" && cs[0].params.contact_id === "c-mia1", "It is one waiting note card on Mia");
  ok(cs[0] && /Thursday 6pm/.test(cs[0].params.note || "") && /call/i.test(cs[0].params.note || "") && /booked/i.test(cs[0].params.note || ""), "The note holds the call summary and outcome");
  ok(cs[0] && /Claude/.test(cs[0].title) && /Mia/.test(cs[0].title) && /until you approve/.test(cs[0].reason || ""), "The card says Claude logged it and that nothing is written until approved");
  ok(cs[0] && !cs[0].auto && !(cs[0].result && cs[0].result.auto_at), "Never set to happen on its own");
  ok(!ghlWrites.length, "Nothing was written to GoHighLevel yet");
  d = await logc(mp, { contact_id: "c-mia1", summary: "Spoke to Mia about the Thursday 6pm class. She'll come along this week.", outcome: "booked" });
  ok(d.j?.already_waiting === true && cards().length === 1, "The same log again is still one card");

  // a call log isn't a message, so an opted-out contact can still have their call noted (nothing is sent to them)
  d = await logc(mp, { contact_id: "c-ned1", summary: "Ned rang to say he's moving away." });
  ok(d.j?.saved_for_approval === true, "A call with someone who opted out can still be logged (nothing is sent to them)");

  const before = cards().length;
  d = await logc(mp, { contact_id: "c-bad1", summary: "Hi" }); ok(d.j?.error && /Couldn't read/.test(d.j.error), "A contact that can't be read saves nothing");
  d = await logc(mp, { contact_id: "c-mia1", summary: "   " }); ok(d.j?.error, "An empty summary is refused");
  d = await logc(mp, { contact_id: "c-mia1", summary: "x".repeat(4100) }); ok(d.j?.error, "A summary over 4,000 characters is refused");
  d = await logc(mp, { contact_id: "../x", summary: "Hi" }); ok(d.j?.error, "A bad contact id is refused");
  ok(cards().length === before, "None of those saved a card");

  // the owner approves: the note lands on Mia in GoHighLevel
  const mia = cards().find((a) => a.params.contact_id === "c-mia1");
  const ap = mia ? await raw("POST", "/api/v1/team/actions/" + mia.id + "/approve", {}, true) : { s: 0 };
  ok(ap.s === 200 && ghlWrites.some((w) => w.m === "POST" && /\/contacts\/c-mia1\/notes/.test(w.u) && /Thursday 6pm/.test(w.body)), "Approved: the note is added to Mia in GoHighLevel");

  // Claude's cards are capped together (drafts and call logs): 20 waiting at most
  for (let i = 0; i < 25; i++) await logc(mp, { contact_id: "c-mia1", summary: "Call number " + i });
  ok(cards().filter((a) => a.status === "pending").length <= 20, "No more than 20 of Claude's cards wait at once");

  await raw("POST", "/api/v1/team/claude-link/actions", { on: false }, true);
  d = await logc(mp, { contact_id: "c-mia1", summary: "Another call" });
  ok(d.err && !(await names(mp)).includes("log_call"), "Switched off: refused and no longer offered");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link log_call: all passed");
