// v309 (BLOCKER 59a1) Claude link actions: a separate switch on the Claude link, off by default and off again on every
// new link. When the owner switches it on, Claude can DRAFT a text or email to one GoHighLevel contact (draft_reply);
// the draft is saved as a normal waiting approval card and sent to the owner on Telegram, and nothing is sent until
// they tap Approve. People who opted out can't be drafted to; a contact that can't be read, or a switch that can't be
// saved, changes nothing. Client build (worker-client.mjs, fake client "Test Academy"), everything mocked in memory.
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
// GoHighLevel contacts: Mia can be texted and emailed, Ned opted out, Ola has email do-not-disturb, c-bad can't be read.
const CONTACTS = {
  "c-mia1": { id: "c-mia1", firstName: "Mia", lastName: "Lane", phone: "+61400000001", email: "mia@example.com", tags: [] },
  "c-ned1": { id: "c-ned1", firstName: "Ned", phone: "+61400000002", email: "ned@example.com", tags: ["outreach-opted-out", "hold-do-not-send"] },
  "c-ola1": { id: "c-ola1", firstName: "Ola", phone: "+61400000003", email: "ola@example.com", tags: [], dndSettings: { Email: { status: "active" } } }
};
const tgSent = [], ghlWrites = []; let refuseLinkSave = false;
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) { try { tgSent.push(JSON.parse(String(init.body || "{}"))); } catch { tgSent.push({}); } return null; }
  if (u.includes("leadconnectorhq.com")) {
    const cm = u.match(/\/contacts\/([^/?]+)(\?|$)/);
    if (cm && m === "GET") { if (cm[1] === "c-bad1") return new Response("Bad Gateway", { status: 502 }); return CONTACTS[cm[1]] ? Response.json({ contact: CONTACTS[cm[1]] }) : new Response("Not found", { status: 404 }); }
    if (m !== "GET") ghlWrites.push(m + " " + u);
  }
  if (refuseLinkSave && u.includes("sb-academy.test") && u.includes("/team_settings") && m === "POST" && /"key":"claude_link(_actions)?"/.test(String(init.body || ""))) return new Response("Service Unavailable", { status: 503 });
  return null;
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const names = async (mp) => ((await rpc(mp, "tools/list")).j?.result?.tools || []).map((t) => t.name);
const draft = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "draft_reply", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return { r, j, err: r.j?.error }; };
const cards = () => (S.DB.team_actions || []).filter((a) => a.params?.source === "claude_link");
try {
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  let st = await S.call("/api/v1/team/claude-link"); ok(st.on === true && st.actions === false, "A new link starts with Claude drafting off");
  ok(!(await names(mp)).includes("draft_reply"), "Off: draft_reply isn't offered");
  let d = await draft(mp, { contact_id: "c-mia1", channel: "sms", message: "Hi Mia" });
  ok(d.err && !cards().length, "Off: draft_reply is refused and saves nothing");
  const init0 = await rpc(mp, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  ok(/Read-only/.test(init0.j?.result?.instructions || ""), "Off: still says read-only");

  // switching it on is owner-only (claude-link gate), needs a boolean and a link
  const bad = await raw("POST", "/api/v1/team/claude-link/actions", {}, true); ok(bad.s === 400, "The switch needs on: true or false (400)");
  const noKey = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }); ok(noKey.s === 401 || noKey.s === 403, "No key can't switch it (" + noKey.s + ")");
  // the database refuses the save: says so, stays off
  refuseLinkSave = true; const r503 = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); refuseLinkSave = false;
  st = await S.call("/api/v1/team/claude-link");
  ok(r503.s === 503 && st.actions === false && !(await names(mp)).includes("draft_reply"), "A failed save says so and leaves drafting off");
  const on = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(on.s === 200 && on.j?.actions === true, "Owner switches Claude drafting on");
  st = await S.call("/api/v1/team/claude-link"); ok(st.on === true && st.actions === true, "Settings shows it on");
  const nm = await names(mp); ok(nm.includes("draft_reply") && nm.includes("command_today"), "On: draft_reply is offered beside the read tools");
  ok(!nm.some((n) => /^(send|approve|delete)/.test(n)), "Still no tool that sends, approves or deletes");
  const init1 = await rpc(mp, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  ok(/approval/.test(init1.j?.result?.instructions || "") && !/Read-only/.test(init1.j?.result?.instructions || ""), "On: instructions say drafts wait for the owner's approval");

  // a draft becomes a waiting card and a Telegram ask; nothing goes to the customer
  tgSent.length = 0; ghlWrites.length = 0;
  d = await draft(mp, { contact_id: "c-mia1", channel: "sms", message: "Hi Mia, we have a spot on Thursday at 6pm if you'd like it.", reason: "She asked about Thursday" });
  ok(d.j?.saved_for_approval === true && d.j?.action_id, "draft_reply saves the draft for approval");
  let cs = cards();
  ok(cs.length === 1 && cs[0].status === "pending" && cs[0].type === "ghl_sms" && cs[0].params.contact_id === "c-mia1" && /Thursday/.test(cs[0].params.message), "It is one waiting SMS card for Mia");
  ok(cs[0] && /Drafted in Claude/.test(cs[0].title) && /Mia/.test(cs[0].title) && /Nothing is sent until you approve/.test(cs[0].reason || ""), "The card says Claude drafted it and that nothing is sent until approved");
  ok(cs[0] && !cs[0].auto && !(cs[0].result && cs[0].result.auto_at), "Never set to send on autopilot");
  // a normal approval card: Telegram outside quiet hours (9pm to 7am Brisbane waits in Approvals, like every card)
  const bh = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  if (bh >= 7 && bh < 21) ok(tgSent.some((m) => /Drafted in Claude/.test(String(m.text || "")) && cs[0] && JSON.stringify(m.reply_markup || "").includes(cs[0].id)), "The owner gets it on Telegram with Approve buttons");
  else ok(!tgSent.some((m) => /Drafted in Claude/.test(String(m.text || ""))), "Quiet hours: it waits in Approvals like every card, no late-night ping");
  ok(!ghlWrites.some((w) => /conversations\/messages/.test(w)), "Nothing was sent to the customer");
  d = await draft(mp, { contact_id: "c-mia1", channel: "sms", message: "Hi Mia, we have a spot on Thursday at 6pm if you'd like it." });
  ok(d.j?.already_waiting === true && cards().length === 1, "The same draft again is still one card");
  d = await draft(mp, { contact_id: "c-mia1", channel: "email", message: "Hi Mia,\n\nThe Thursday class has room.\n\nTess" });
  cs = cards(); const em = cs.find((a) => a.type === "ghl_email");
  ok(d.j?.saved_for_approval && em && em.params.body.includes("Thursday class") && em.params.subject, "An email draft is a waiting email card with a subject");

  // refused: opted out, do-not-disturb, unreadable contact, empty, too long, bad id
  const before = cards().length;
  d = await draft(mp, { contact_id: "c-ned1", channel: "sms", message: "Hi Ned" }); ok(d.j?.error && /opted out/.test(d.j.error), "Someone who opted out can't be drafted to");
  d = await draft(mp, { contact_id: "c-ola1", channel: "email", message: "Hi Ola" }); ok(d.j?.error, "Email do-not-disturb is respected");
  d = await draft(mp, { contact_id: "c-bad1", channel: "sms", message: "Hi" }); ok(d.j?.error && /Couldn't read/.test(d.j.error), "A contact that can't be read saves nothing");
  d = await draft(mp, { contact_id: "c-mia1", channel: "sms", message: "   " }); ok(d.j?.error, "An empty message is refused");
  d = await draft(mp, { contact_id: "c-mia1", channel: "sms", message: "x".repeat(1700) }); ok(d.j?.error, "A text over 1,600 characters is refused");
  d = await draft(mp, { contact_id: "../x", channel: "sms", message: "Hi" }); ok(d.j?.error, "A bad contact id is refused");
  ok(cards().length === before, "None of those saved a card");

  // off again: refused at once; a new link starts off
  await raw("POST", "/api/v1/team/claude-link/actions", { on: false }, true);
  d = await draft(mp, { contact_id: "c-mia1", channel: "sms", message: "Another one" });
  ok(d.err && !(await names(mp)).includes("draft_reply"), "Switched off: refused and no longer offered");
  await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true);
  const made2 = await S.call("/api/v1/team/claude-link", {}); const mp2 = new URL(made2.url).pathname;
  st = await S.call("/api/v1/team/claude-link");
  ok(st.actions === false && !(await names(mp2)).includes("draft_reply"), "A new link starts with drafting off again");
  d = await draft(mp2, { contact_id: "c-mia1", channel: "sms", message: "Another one" }); ok(d.err, "The new link can't draft until the owner switches it on");
  // turning the link off leaves nothing on
  await raw("DELETE", "/api/v1/team/claude-link", null, true);
  const noLink = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(noLink.s === 409, "No link, no switch (409)");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link actions: all passed");
