// v317 (BLOCKER 59a5) Claude link outreach_stream: on Studio's own Command, with the owner's "Claude can draft" switch on,
// Claude can ask to pause or resume one outreach stream (daily cold emails, the second sending address, demo follow-ups).
// The ask is a waiting card for the owner (sent on Telegram); the stream's switch changes only when they approve, read and
// written strictly (a database blip changes nothing and keeps the card waiting). Asking for the state it's already in, a
// bad stream or an unreadable setting saves nothing; the same ask twice is one card; never automatic and never in a
// one-tap Approve all. A client copy doesn't offer it and refuses it. Studio build (worker.mjs), everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
let readDown = null, writeDown = null;
hooks.before = async (u, m) => {
  if (readDown && u.includes("sb-academy.test") && u.includes("team_settings") && u.includes("key=eq." + readDown) && m === "GET") return new Response("Service Unavailable", { status: 503 });
  if (writeDown && u.includes("sb-academy.test") && u.includes("team_settings") && m === "POST") return new Response("Service Unavailable", { status: 503 });
  return null;
};
const setting = (k) => S.DB.team_settings.find((r) => r.key === k)?.value;
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
// make this Studio's own Command (or a client copy again); the instance asset save re-reads the profile
const become = async (studio) => {
  if (studio) delete S.env.FLEET_TOKEN; else S.env.FLEET_TOKEN = "ab".repeat(24);
  const cur = setting("instance") || {};
  put("instance", studio ? { is_studio: true, modules: cur.modules } : { ...cur, is_studio: false, business_name: "Test Academy" });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" }, true);
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const names = async (mp) => ((await rpc(mp, "tools/list")).j?.result?.tools || []).map((t) => t.name);
const ask = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "outreach_stream", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return { r, j, err: r.j?.error }; };
const cards = () => (S.DB.team_actions || []).filter((a) => a.params?.source === "claude_link" && a.type === "outreach_stream");
const approve = (id) => raw("POST", "/api/v1/team/actions/" + id + "/approve", {}, true);
try {
  await become(true);
  put("outreach_daily", { on: true, target: 40, start: "2026-11-01T00:00:00.000Z", cities: ["Brisbane"], verticals: [], hours: [6, 19], pitch: "mix" });
  put("campaign", { name: "Campaign 02", entry_tag: "sf-au-campaign02-2026", per_domain_cap: 40, stream2: { on: false, start: null, entry_tag: "sf-au-campaign03-2026", workflow_name: "WF 3", sender: "ty@outreach.example" } });
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  const on0 = await rpc(mp, "tools/call", { name: "outreach_numbers", arguments: {} });
  ok(on0.s === 200 && !on0.j?.error && !/Not available/.test(on0.j?.result?.content?.[0]?.text || ""), "This is Studio's own Command (outreach_numbers answers)");
  ok(!(await names(mp)).includes("outreach_stream"), "Switch off: outreach_stream isn't offered");
  let d = await ask(mp, { stream: "cold_email", action: "pause" });
  ok(d.err && !cards().length, "Switch off: outreach_stream is refused and saves nothing");

  const sw = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(sw.s === 200, "Owner switches Claude drafting on");
  const tool = ((await rpc(mp, "tools/list")).j?.result?.tools || []).find((t) => t.name === "outreach_stream");
  ok(tool && /Approve/.test(tool.description) && (tool.inputSchema?.required || []).includes("stream") && (tool.inputSchema?.required || []).includes("action"), "On: outreach_stream is offered, says it waits for approval and needs a stream and an action");

  d = await ask(mp, { stream: "cold_email", action: "resume" }); ok(d.j?.refused && /already running/.test(d.j.error || ""), "Resuming a stream that is running saves nothing");
  d = await ask(mp, { stream: "demo_followups", action: "resume" }); ok(d.j?.refused, "Demo follow-ups are on by default, so resuming them saves nothing");
  d = await ask(mp, { stream: "everything", action: "pause" }); ok(d.j?.error && /stream must be/.test(d.j.error), "An unknown stream is refused");
  d = await ask(mp, { stream: "cold_email", action: "stop" }); ok(d.j?.error && /action must be/.test(d.j.error), "An unknown action is refused");
  readDown = "outreach_daily"; d = await ask(mp, { stream: "cold_email", action: "pause" }); readDown = null;
  ok(d.j?.error && /Couldn't read/.test(d.j.error), "An unreadable setting saves nothing (it isn't read as off)");
  ok(!cards().length, "None of those saved a card");

  d = await ask(mp, { stream: "cold_email", action: "pause", reason: "Replies dropped to zero this week" });
  ok(d.j?.saved_for_approval === true && d.j?.action_id, "Pausing the daily cold emails is saved for approval");
  let cs = cards();
  ok(cs.length === 1 && cs[0].status === "pending" && cs[0].params.stream === "cold_email" && cs[0].params.on === false, "It is one waiting Pause card for the daily cold emails");
  ok(cs[0] && /Claude/.test(cs[0].title) && /Pause/.test(cs[0].title) && /until you approve/.test(cs[0].reason || "") && /Replies dropped/.test(cs[0].reason || ""), "The card says Claude asked, shows Claude's note and changes nothing until approved");
  ok(cs[0] && !cs[0].auto && !(cs[0].result && cs[0].result.auto_at), "Never set to happen on its own");
  ok(setting("outreach_daily").on === true, "Nothing changed yet: cold emails still running");
  d = await ask(mp, { stream: "cold_email", action: "pause" });
  ok(d.j?.already_waiting === true && cards().length === 1, "The same ask again is still one card");

  // approved while the database can't save: nothing changes and the card keeps waiting
  writeDown = true; let ap = await approve(cs[0].id); writeDown = null;
  ok(setting("outreach_daily").on === true && cards()[0]?.status === "pending", "A failed save changes nothing and the card waits to be approved again");
  readDown = "outreach_daily"; ap = await approve(cs[0].id); readDown = null;
  ok(setting("outreach_daily").on === true && cards()[0]?.status === "pending", "An unreadable setting at approval changes nothing and the card waits");
  ap = await approve(cs[0].id);
  let od = setting("outreach_daily");
  ok(ap.s === 200 && cards()[0]?.status === "done" && od.on === false, "Approved: the daily cold emails are paused");
  ok(od.target === 40 && od.pitch === "mix" && od.start === "2026-11-01T00:00:00.000Z" && od.cities?.[0] === "Brisbane", "Only the on switch changed; target, offer, cities and warm-up start are kept");

  // the second address: resume it, warm-up starts on approval, the rest of the campaign settings stay
  d = await ask(mp, { stream: "second_address", action: "resume" });
  ok(d.j?.saved_for_approval === true, "Resuming the second sending address is saved for approval");
  let c2 = cards().find((a) => a.status === "pending");
  ok(setting("campaign").stream2.on === false, "Not on until approved");
  ap = await approve(c2.id);
  const camp = setting("campaign");
  ok(ap.s === 200 && camp.stream2.on === true && camp.stream2.start && camp.stream2.sender === "ty@outreach.example", "Approved: the second address is on, its warm-up started, sender kept");
  ok(camp.entry_tag === "sf-au-campaign02-2026" && camp.per_domain_cap === 40 && camp.name === "Campaign 02", "The main campaign settings are untouched");

  // demo follow-ups: pause; then a pause and a resume card for one stream can't both wait
  d = await ask(mp, { stream: "demo_followups", action: "pause" });
  ok(d.j?.saved_for_approval === true, "Pausing demo follow-ups is saved for approval");
  c2 = cards().find((a) => a.status === "pending" && a.params.stream === "demo_followups");
  // rejected: nothing changes
  const rj = await raw("POST", "/api/v1/team/actions/" + c2.id + "/reject", {}, true);
  ok(rj.s === 200 && setting("demo_followups")?.paused !== true, "Turned down: demo follow-ups keep running");
  d = await ask(mp, { stream: "demo_followups", action: "pause" }); c2 = cards().find((a) => a.status === "pending" && a.params.stream === "demo_followups");
  ap = await approve(c2.id);
  ok(ap.s === 200 && setting("demo_followups")?.paused === true, "Approved: demo follow-ups are paused");

  // approved after someone already changed it by hand: nothing to do, card says so
  d = await ask(mp, { stream: "cold_email", action: "resume" }); c2 = cards().find((a) => a.status === "pending");
  put("outreach_daily", { ...setting("outreach_daily"), on: true });
  ap = await approve(c2.id);
  ok(ap.s === 200 && /already running/.test(JSON.stringify(cards().find((a) => a.id === c2.id)?.result || {})), "Already resumed by hand: approving changes nothing and says so");

  // never in a one-tap Approve all
  const src = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
  const dl = src.match(/async function apDecisionList\([\s\S]*?\n}/)?.[0] || "";
  ok(/ap_list", \{ ids: list\.filter\(\(a\) => a\.type !== "outreach_stream"\)/.test(dl) && /list\.filter\(\(a\) => a\.type !== "outreach_stream"\)/.test(dl.split("const bulk")[1] || ""), "Pausing or resuming a stream is never in the one-tap Approve all");

  // a client copy doesn't offer it and refuses it, even with drafting on
  await become(false);
  const n2 = await names(mp);
  ok(n2.includes("draft_reply") && !n2.includes("outreach_stream"), "A client copy offers Claude's drafting tools but not outreach_stream");
  const before = cards().length;
  d = await ask(mp, { stream: "cold_email", action: "pause" });
  ok(d.err && cards().length === before, "A client copy refuses outreach_stream and saves nothing");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link outreach_stream: all passed");
