// v318 (BLOCKER 59a6) Claude link daily_cap: on Studio's own Command, with the owner's "Claude can draft" switch on, Claude
// can ask to change one daily cap (businesses emailed per day, emails per sending domain, the background AI daily spend
// cap). The ask is a waiting card for the owner (sent on Telegram) showing the old and new number; the cap changes only when
// they approve, read and written strictly (a database blip changes nothing and keeps the card waiting), and only that one
// number changes. A number out of range, the value it already has, a bad cap or an unreadable setting saves nothing; the
// same ask twice is one card; a cap changed by hand after the ask is left alone; never automatic and never in a one-tap
// Approve all. A client copy doesn't offer it and refuses it. Studio build (worker.mjs), everything mocked.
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
const become = async (studio) => {
  if (studio) delete S.env.FLEET_TOKEN; else S.env.FLEET_TOKEN = "ab".repeat(24);
  const cur = setting("instance") || {};
  put("instance", studio ? { is_studio: true, modules: cur.modules } : { ...cur, is_studio: false, business_name: "Test Academy" });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" }, true);
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const names = async (mp) => ((await rpc(mp, "tools/list")).j?.result?.tools || []).map((t) => t.name);
const ask = async (mp, args) => { const r = await rpc(mp, "tools/call", { name: "daily_cap", arguments: args }); let j = null; try { j = JSON.parse(r.j?.result?.content?.[0]?.text || "null"); } catch {} return { r, j, err: r.j?.error }; };
const cards = () => (S.DB.team_actions || []).filter((a) => a.params?.source === "claude_link" && a.type === "daily_cap");
const approve = (id) => raw("POST", "/api/v1/team/actions/" + id + "/approve", {}, true);
try {
  await become(true);
  put("outreach_daily", { on: true, target: 40, start: "2026-11-01T00:00:00.000Z", cities: ["Brisbane"], verticals: [], hours: [6, 19], pitch: "mix" });
  put("campaign", { name: "Campaign 02", entry_tag: "sf-au-campaign02-2026", per_domain_cap: 30, stream2: { on: true, start: "2026-11-02T00:00:00.000Z", sender: "ty@outreach.example" } });
  put("ai_lean", { mode: "off", bg_cap_usd: 12, checked: "2026-12-16", note: "" });
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  ok(!(await names(mp)).includes("daily_cap"), "Switch off: daily_cap isn't offered");
  let d = await ask(mp, { cap: "cold_email_target", value: 60 });
  ok(d.err && !cards().length, "Switch off: daily_cap is refused and saves nothing");

  const sw = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true); ok(sw.s === 200, "Owner switches Claude drafting on");
  const tool = ((await rpc(mp, "tools/list")).j?.result?.tools || []).find((t) => t.name === "daily_cap");
  ok(tool && /Approve/.test(tool.description) && (tool.inputSchema?.required || []).includes("cap") && (tool.inputSchema?.required || []).includes("value"), "On: daily_cap is offered, says it waits for approval and needs a cap and a value");
  const init = await rpc(mp, "initialize", {});
  ok(/daily_cap/.test(init.j?.result?.instructions || ""), "The link's instructions name daily_cap on Studio's own Command");

  d = await ask(mp, { cap: "cold_email_target", value: 40 }); ok(d.j?.refused && d.j?.current === 40, "Asking for the number it already has saves nothing");
  d = await ask(mp, { cap: "cold_email_target", value: 500 }); ok(d.j?.error && /5 to 150/.test(d.j.error), "Too high is refused with the allowed range");
  d = await ask(mp, { cap: "cold_email_target", value: 2 }); ok(d.j?.error && /5 to 150/.test(d.j.error), "Too low is refused");
  d = await ask(mp, { cap: "emails_per_domain", value: 12.5 }); ok(d.j?.error && /whole number/.test(d.j.error), "A part number is refused");
  d = await ask(mp, { cap: "background_ai_usd", value: "lots" }); ok(d.j?.error && /whole number/.test(d.j.error), "Words instead of a number are refused");
  d = await ask(mp, { cap: "everything", value: 10 }); ok(d.j?.error && /cap must be/.test(d.j.error), "An unknown cap is refused");
  readDown = "outreach_daily"; d = await ask(mp, { cap: "cold_email_target", value: 60 }); readDown = null;
  ok(d.j?.error && /Couldn't read/.test(d.j.error), "An unreadable setting saves nothing");
  ok(!cards().length, "None of those saved a card");

  d = await ask(mp, { cap: "cold_email_target", value: 60, reason: "Replies are up, room for more" });
  ok(d.j?.saved_for_approval === true && d.j?.action_id && d.j?.from === 40 && d.j?.to === 60, "Raising businesses per day from 40 to 60 is saved for approval");
  let cs = cards();
  ok(cs.length === 1 && cs[0].status === "pending" && cs[0].params.cap === "cold_email_target" && cs[0].params.from === 40 && cs[0].params.to === 60, "It is one waiting card with the old and new number");
  ok(cs[0] && /Claude/.test(cs[0].title) && /40/.test(cs[0].title) && /60/.test(cs[0].title) && /until you approve/.test(cs[0].reason || "") && /Replies are up/.test(cs[0].reason || ""), "The card says Claude asked, shows both numbers and Claude's note, and changes nothing until approved");
  ok(cs[0] && !cs[0].auto && !(cs[0].result && cs[0].result.auto_at), "Never set to happen on its own");
  ok(setting("outreach_daily").target === 40, "Nothing changed yet");
  d = await ask(mp, { cap: "cold_email_target", value: 60 });
  ok(d.j?.already_waiting === true && cards().length === 1, "The same ask again is still one card");
  d = await ask(mp, { cap: "cold_email_target", value: 80 });
  ok(d.j?.already_waiting === true && d.j?.error && cards().length === 1, "A different number for the same cap while one waits saves nothing new");

  writeDown = true; let ap = await approve(cs[0].id); writeDown = null;
  ok(setting("outreach_daily").target === 40 && cards()[0]?.status === "pending", "A failed save changes nothing and the card waits to be approved again");
  readDown = "outreach_daily"; ap = await approve(cs[0].id); readDown = null;
  ok(setting("outreach_daily").target === 40 && cards()[0]?.status === "pending", "An unreadable setting at approval changes nothing and the card waits");
  ap = await approve(cs[0].id);
  const od = setting("outreach_daily");
  ok(ap.s === 200 && cards()[0]?.status === "done" && od.target === 60, "Approved: businesses per day is 60");
  ok(od.on === true && od.pitch === "mix" && od.start === "2026-11-01T00:00:00.000Z" && od.cities?.[0] === "Brisbane", "Only the number changed; on, offer, cities and warm-up start are kept");

  // emails per domain: only per_domain_cap changes, the rest of the campaign (and the second address) is kept
  d = await ask(mp, { cap: "emails_per_domain", value: 20 });
  let c2 = cards().find((a) => a.status === "pending");
  ap = await approve(c2.id);
  const camp = setting("campaign");
  ok(ap.s === 200 && camp.per_domain_cap === 20, "Approved: emails per sending domain is 20");
  ok(camp.name === "Campaign 02" && camp.entry_tag === "sf-au-campaign02-2026" && camp.stream2?.on === true && camp.stream2?.sender === "ty@outreach.example", "The campaign and second address settings are untouched");

  // background AI cap: turned down leaves it alone; approved changes only bg_cap_usd
  d = await ask(mp, { cap: "background_ai_usd", value: 5 });
  c2 = cards().find((a) => a.status === "pending");
  ok(c2?.params?.from === 12 && c2?.params?.to === 5, "Lowering the background AI cap from US$12 to US$5 is saved for approval");
  const rj = await raw("POST", "/api/v1/team/actions/" + c2.id + "/reject", {}, true);
  ok(rj.s === 200 && setting("ai_lean").bg_cap_usd === 12, "Turned down: the AI cap stays US$12");
  d = await ask(mp, { cap: "background_ai_usd", value: 5 }); c2 = cards().find((a) => a.status === "pending");
  ap = await approve(c2.id);
  ok(ap.s === 200 && setting("ai_lean").bg_cap_usd === 5 && setting("ai_lean").mode === "off", "Approved: the AI cap is US$5 and lean mode is untouched");

  // changed by hand after Claude asked: approving changes nothing and says so
  d = await ask(mp, { cap: "cold_email_target", value: 90 }); c2 = cards().find((a) => a.status === "pending");
  put("outreach_daily", { ...setting("outreach_daily"), target: 70 });
  ap = await approve(c2.id);
  ok(ap.s === 200 && setting("outreach_daily").target === 70 && /changed to 70 after Claude asked/.test(JSON.stringify(cards().find((a) => a.id === c2.id)?.result || {})), "Changed by hand since the ask: approving leaves the owner's number and says so");

  // never in a one-tap Approve all
  const src = fs.readFileSync(path.join(ROOT, "worker.mjs"), "utf8");
  const dl = src.match(/async function apDecisionList\([\s\S]*?\n}/)?.[0] || "";
  const [pre, post] = [dl.split("const bulk")[0] || "", dl.split("const bulk")[1] || ""];
  ok(/ap_list", \{ ids: [^\n]*a\.type !== "daily_cap"/.test(pre) && /^[^\n]*a\.type !== "daily_cap"/.test(post), "A daily cap change is never in the one-tap Approve all");

  // a client copy doesn't offer it and refuses it, even with drafting on
  await become(false);
  const n2 = await names(mp);
  ok(n2.includes("draft_reply") && !n2.includes("daily_cap"), "A client copy offers Claude's drafting tools but not daily_cap");
  const before = cards().length;
  d = await ask(mp, { cap: "background_ai_usd", value: 50 });
  ok(d.err && cards().length === before, "A client copy refuses daily_cap and saves nothing");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link daily_cap: all passed");
