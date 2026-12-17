// v324 (BLOCKER 59b2b1) A cloud browser task carries on by itself. After the owner approves one of its cards (here through
// Command's own approve, the same approveAction Telegram uses) the task does the approved step and carries on with no tap;
// the 5-minute trigger carries a running task on too. Proves: the 5-minute trigger leaves a task alone (no browser opened)
// while it waits on the owner's own bit or on a card, and one that hasn't moved for 30 minutes; it stops one that waited 20
// minutes on the owner; an approval answers at once and the click happens in the background; two runs at once never both
// step a task (one claim each, every claim taken back after), and a claim that can't be saved means no run; an approved
// click goes ahead only on the element that was approved (a page that changed underneath it is refused); a session that
// closed by itself while a card waited stops the task and clicks nothing; a client copy doesn't have any of it.
// Studio build (worker.mjs), Cloudflare, the page and the AI all mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const W = (await import(path.join(ROOT, "worker.mjs") + "?ui")).default;
const VOICE_CRON = "5,10,15,20,25,30,35,40,45,50,55 * * * *";
const waits = []; const sctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
const tick = async () => { const r = await W.scheduled({ cron: VOICE_CRON, scheduledTime: Date.now() }, S.env, sctx); await Promise.all(waits.splice(0)); return r; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const raw = (method, p, body) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", authorization: "Bearer academy-key", ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const setting = (k) => S.DB.team_settings.find((r) => r.key === k)?.value;
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
const claims = () => S.DB.team_settings.filter((r) => String(r.key).startsWith("cbrun:"));
const become = async (studio) => {
  if (studio) delete S.env.FLEET_TOKEN; else S.env.FLEET_TOKEN = "ab".repeat(24);
  const cur = setting("instance") || {};
  put("instance", studio ? { is_studio: true, modules: cur.modules } : { ...cur, is_studio: false, business_name: "Test Academy" });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
};
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(50); } return f(); };

// ── a pretend web (same shape as the v323 test) ──
const SITE = {
  "https://app.gohighlevel.com/": { title: "GHL home", text: "GHL HOME", els: [{ tag: "input", type: "search", label: "Search workflows", enter: "https://app.gohighlevel.com/search" }, { tag: "a", label: "Workflows", go: "https://app.gohighlevel.com/workflows" }] },
  "https://app.gohighlevel.com/search": { title: "Search", text: "SEARCH RESULTS", els: [{ tag: "a", label: "Workflows", go: "https://app.gohighlevel.com/workflows" }] },
  "https://app.gohighlevel.com/workflows": { title: "Workflows", text: "WORKFLOWS PAGE", els: [{ tag: "input", type: "password", label: "Password" }, { tag: "button", label: "Publish", go: "https://app.gohighlevel.com/published" }] },
  "https://app.gohighlevel.com/published": { title: "Done", text: "PUBLISHED OK", els: [] },
  // where Publish was approved, the page now has a different button in that place
  "https://app.gohighlevel.com/changed": { title: "Workflows", text: "CHANGED PAGE", els: [{ tag: "a", label: "Home" }, { tag: "button", label: "Delete everything", go: "https://app.gohighlevel.com/deleted" }] },
  "https://app.gohighlevel.com/deleted": { title: "Gone", text: "DELETED", els: [] },
  "https://slow.example/": { title: "Slow", text: "SLOW PAGE", els: [] },
};
const P = { url: "about:blank", clicks: [], typed: [], keys: [], focus: null, history: [] };
const go = (u) => { P.history.push(P.url); P.url = u; };
const kindOf = (e) => String(e.type || "") + "||" + e.label;
const page = () => SITE[P.url] || { title: "", text: "", els: [] };
function evalPage(arg) {
  const pg = page(), el = (r) => pg.els[Number(r) - 1];
  if (arg.cmd === "snap") return { ready: "complete", url: P.url, title: pg.title, text: pg.text, vw: 1280, vh: 800, elements: pg.els.map((e, i) => ({ r: i + 1, tag: e.tag, type: e.type || "", label: e.label })) };
  if (arg.cmd === "rect") { const e = el(arg.ref); return e ? { x: 100 + Number(arg.ref), y: 200, kind: kindOf(e) } : null; }
  if (arg.cmd === "under") { const e = pg.els[Math.round(arg.x) - 101]; return { kind: e ? kindOf(e) : "" }; }
  if (arg.cmd === "focused") { const e = P.focus ? el(P.focus) : null; return { kind: e ? kindOf(e) : "" }; }
  if (arg.cmd === "clear") { const e = el(arg.ref); if (!e) return null; P.focus = Number(arg.ref); return { kind: kindOf(e), focused: true }; }
  if (arg.cmd === "back") { P.url = P.history.pop() || P.url; return { ok: true }; }
  return null;
}
const CF = { calls: [], sessions: new Map(), n: 0, cdp: [], ws: 0 };
function fakeWs() {
  const L = { message: [], close: [] };
  const answer = (id, result, sessionId, error) => setTimeout(() => L.message.forEach((f) => f({ data: JSON.stringify({ id, ...(error ? { error: { message: error } } : { result }), ...(sessionId ? { sessionId } : {}) }) })), 1);
  return {
    accept() {}, addEventListener(t, f) { (L[t] || (L[t] = [])).push(f); }, close() { L.close.forEach((f) => f({})); },
    send(raw) {
      const m = JSON.parse(raw); CF.cdp.push(m);
      const p = m.params || {};
      if (m.method === "Target.attachToTarget") return [...CF.sessions.values()].some((s) => s.some((t) => t.id === p.targetId)) ? answer(m.id, { sessionId: "PS1" }) : answer(m.id, null, null, "No target");
      if (m.method === "Target.getTargets") return answer(m.id, { targetInfos: [] });
      if (m.method === "Runtime.evaluate") { const arg = JSON.parse(p.expression.split("/*@sfarg*/")[1].slice(0, -1)); return answer(m.id, { result: { value: evalPage(arg) } }, m.sessionId); }
      if (m.method === "Page.captureScreenshot") return answer(m.id, { data: "aGVsbG8=" });
      if (m.method === "Page.navigate") { go(p.url); return answer(m.id, { frameId: "F" }); }
      if (m.method === "Input.dispatchMouseEvent") { if (p.type === "mousePressed") { const e = page().els[Math.round(p.x) - 101]; P.clicks.push(e ? e.label : "?"); if (e?.go) go(e.go); } return answer(m.id, {}); }
      if (m.method === "Input.insertText") { const e = page().els[(P.focus || 0) - 1]; P.typed.push({ into: e ? e.label : "?", text: p.text }); return answer(m.id, {}); }
      if (m.method === "Input.dispatchKeyEvent") { if (p.type === "keyDown") { P.keys.push(p.key); const e = page().els[(P.focus || 0) - 1]; if (p.key === "Enter" && e?.enter) go(e.enter); } return answer(m.id, {}); }
      return answer(m.id, {});
    },
  };
}
const asks = []; let slow = 0, failClaims = false, tgSlow = 0;
const use = (input) => Response.json({ content: [{ type: "tool_use", id: "t" + asks.length, name: "browser_action", input }], stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 20 } });
const tgs = [];
hooks.before = async (u, m, init) => {
  if (failClaims && u.includes("sb-academy.test") && m === "POST" && /team_settings/.test(u) && String(init.body || "").includes("cbrun:")) return new Response("down", { status: 503 });
  if (u.includes("api.telegram.org")) { if (tgSlow) await sleep(tgSlow); try { tgs.push(JSON.parse(init.body).text || ""); } catch {} return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    const body = JSON.parse(init.body); if (!(body.tools || []).some((t) => t.name === "browser_action")) return null;
    const txt = body.messages[0].content.find((x) => x.type === "text").text; asks.push(txt);
    if (slow) await sleep(slow);
    const ref = (re) => { const sec = txt.split("INTERACTIVE ELEMENTS:\n")[1]?.split("\n\nPAGE TEXT")[0] || ""; const line = sec.split("\n").find((l) => re.test(l)); return line ? +line.split(":")[0] : 0; };
    if (/SLOW PAGE|CHANGED PAGE|DELETED/.test(txt)) return use({ kind: "finish", why: "done", summary: "Nothing more to do here." });
    if (/PUBLISHED OK/.test(txt)) return use({ kind: "finish", why: "done", summary: "The Leads workflow is published." });
    if (/WORKFLOWS PAGE/.test(txt)) { if (!/Asked Ty/.test(txt)) return use({ kind: "type", ref: ref(/Password/), text: "hunter2", why: "log in" }); return use({ kind: "click", ref: ref(/Publish/), why: "publish it" }); }
    if (/SEARCH RESULTS/.test(txt)) return use({ kind: "click", ref: ref(/Workflows/), why: "open" });
    if (/GHL HOME/.test(txt)) return use({ kind: "type", ref: ref(/Search workflows/), text: "leads", enter: true, why: "search" });
    return use({ kind: "finish", why: "?", summary: "Lost" });
  }
  if (u.startsWith("https://api.cloudflare.com/") && /\/browser-run\/devtools\/browser\/[^/?]+$/.test(u) && /websocket/i.test(String(init.headers?.Upgrade || init.headers?.upgrade || ""))) {
    const sid = u.split("/").pop();
    if (!CF.sessions.has(sid)) return new Response("gone", { status: 404 });
    CF.ws++;
    return { status: 101, webSocket: fakeWs() };
  }
  const mm = u.match(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([^/]+)\/browser-run\/devtools\/browser(\/[^?]*)?(\?.*)?$/);
  if (!mm) return null;
  CF.calls.push({ m, path: mm[2] || "", q: mm[3] || "" });
  const parts = (mm[2] || "").split("/").filter(Boolean);
  if (!parts.length && m === "POST") { const id = "sess-" + (++CF.n) + "-abcdef"; CF.sessions.set(id, []); return Response.json({ sessionId: id }); }
  const sid = parts[0], s = CF.sessions.get(sid);
  if (!s) return Response.json({ success: false }, { status: 404 });
  if (parts[1] === "json" && parts[2] === "new" && m === "PUT") { const url = new URLSearchParams((mm[3] || "").slice(1)).get("url"); const t = { id: "T" + (++CF.n), type: "page", url }; s.push(t); P.url = url; return Response.json(t); }
  if (parts[1] === "json" && parts[2] === "list") return Response.json(s);
  if (parts[1] === "live_view") return Response.json({ success: true, result: { devtoolsFrontendUrl: "https://live.browser.run/ui/view?jwt=x" } });
  if (parts.length === 1 && m === "DELETE") { CF.sessions.delete(sid); return Response.json({}); }
  return Response.json({ success: false }, { status: 400 });
};
const ago = (min) => new Date(Date.now() - min * 6e4).toISOString();
try {
  await become(true);
  S.env.CF_BROWSER_TOKEN = "cf-token-123"; S.env.CF_ACCOUNT_ID = "acct123";

  // a task works up to the password box and waits on the owner's own bit
  let r = await raw("POST", "/api/v1/team/cloud-browser/task", { goal: "Publish the Leads workflow in GoHighLevel" });
  let t = setting("browser_task");
  ok(r.s === 200 && t?.where === "cloud" && t.status === "needs_ty", "A task starts and waits on the owner at the password box (" + r.s + " " + t?.status + ")");

  // 1. the 5-minute trigger leaves a task waiting on the owner alone: no browser connection at all
  let ws0 = CF.ws;
  await tick();
  ok(CF.ws === ws0 && setting("browser_task").status === "needs_ty", "The 5-minute trigger leaves a task waiting on the owner's own bit alone (no browser opened)");

  // the owner taps Carry on: Publish becomes an Approve card
  r = await raw("POST", "/api/v1/team/cloud-browser/task/run", {});
  t = setting("browser_task");
  const card = (S.DB.team_actions || []).find((a) => a.type === "browser_step" && a.params?.task_id === t.id);
  ok(t.status === "waiting" && card?.status === "pending" && !P.clicks.includes("Publish"), "Carry on: Publish waits for an Approve card, nothing clicked");
  ok(!claims().length, "Each run takes its claim back when it ends");

  // 2. while the card waits, the 5-minute trigger opens nothing and clicks nothing
  ws0 = CF.ws;
  await tick(); await tick();
  ok(CF.ws === ws0 && !P.clicks.includes("Publish") && setting("browser_task").status === "waiting", "The 5-minute trigger leaves a task whose card still waits alone (no browser opened, nothing clicked)");

  // 3. the owner approves the card: the approval answers at once and the task carries on by itself, no tap
  // (Q3: Telegram answers slowly here, like the deploy's slower runner, so the "done" note and the freed claim land a
  // moment after the task is saved as done)
  tgSlow = 400;
  r = await raw("POST", "/api/v1/team/actions/" + card.id + "/approve", {});
  ok(r.s === 200 && r.j?.ok && /cloud browser/.test(JSON.stringify(r.j.action?.result || r.j)), "The approval answers at once and says it carries on in the cloud browser (" + r.s + ")");
  await until(() => setting("browser_task").status === "done");
  // the owner's note and the freed claim come just after the task is saved as done (Q3), so wait for them too
  await until(() => tgs.some((x) => /Browser task done/.test(x)) && !claims().length);
  t = setting("browser_task");
  ok(P.clicks.includes("Publish") && t.status === "done" && /published/.test(t.result || ""), "After the approval it clicks Publish and finishes by itself (" + t.status + ")");
  ok(t.steps.some((s) => /Ty approved: .*Publish/.test(s.desc)), "The step shows the owner approved it");
  ok(tgs.some((x) => /Browser task done/.test(x)), "The owner hears it's done");
  ok(!claims().length, "...and its claim is gone");
  tgSlow = 0;

  // 4. the 5-minute trigger carries a running task on (a run that stopped after its 8 steps, or a Carry on that timed out)
  P.url = "https://slow.example/"; CF.sessions.get(setting("cloud_browser").session_id).push({ id: "TSLOW", type: "page", url: P.url });
  put("cloud_browser", { ...setting("cloud_browser"), target_id: "TSLOW" });
  put("browser_task", { id: "a1b2c3d4", goal: "Look around the slow page", where: "cloud", status: "running", steps: [{ n: 1, kind: "goto", desc: "Open the slow page", result: "ok" }], created_at: ago(3), updated_at: ago(2) });
  await tick();
  t = setting("browser_task");
  ok(t.status === "done" && /Nothing more/.test(t.result || ""), "The 5-minute trigger carries a running task on by itself (" + t.status + ")");

  // 5. one run at a time: two Carry on taps and the 5-minute trigger all at once
  put("browser_task", { id: "a1b2c3d5", goal: "Look around the slow page again", where: "cloud", status: "running", steps: [], created_at: ago(1), updated_at: ago(1) });
  slow = 400;
  const att0 = CF.cdp.filter((x) => x.method === "Target.attachToTarget").length, ask0 = asks.length;
  const both = await Promise.all([raw("POST", "/api/v1/team/cloud-browser/task/run", {}), raw("POST", "/api/v1/team/cloud-browser/task/run", {}), tick()]);
  const attached = CF.cdp.filter((x) => x.method === "Target.attachToTarget").length - att0;
  ok(attached <= 1 && asks.length - ask0 <= 1, "Two taps and the trigger at once: at most one run steps the task (" + attached + " runs)");
  ok(both.slice(0, 2).every((x) => x.s === 200 || (x.s === 409 && /already working/.test(x.j?.error || ""))) && both.slice(0, 2).some((x) => x.s === 409), "A tap that finds another run going is told so (" + both.slice(0, 2).map((x) => x.s).join(", ") + ")");
  ok(!claims().length, "Every claim is taken back afterwards");
  slow = 0;
  if (setting("browser_task").status !== "done") { await raw("POST", "/api/v1/team/cloud-browser/task/run", {}); }
  ok(setting("browser_task").status === "done", "With the others finished, the next run goes through");

  // 6. a claim that can't be saved: nothing runs
  put("browser_task", { id: "a1b2c3d6", goal: "Look around once more", where: "cloud", status: "running", steps: [], created_at: ago(1), updated_at: ago(1) });
  failClaims = true; ws0 = CF.ws;
  r = await raw("POST", "/api/v1/team/cloud-browser/task/run", {});
  await tick();
  failClaims = false;
  ok(r.s === 503 && /Nothing was done/.test(r.j?.error || "") && CF.ws === ws0 && setting("browser_task").status === "running", "When the claim can't be saved nothing runs, from a tap or the trigger (" + r.s + ")");

  // 7. a task that hasn't moved for 30 minutes is left alone
  put("browser_task", { id: "a1b2c3d7", goal: "An old job", where: "cloud", status: "running", steps: [], created_at: ago(40), updated_at: ago(31) });
  ws0 = CF.ws;
  await tick();
  ok(CF.ws === ws0 && setting("browser_task").status === "running", "A cloud task that hasn't moved for 30 minutes is left alone");

  // 8. a task that waited 20 minutes on the owner is stopped (and told)
  put("browser_task", { id: "a1b2c3d8", goal: "Waiting on a sign-in", where: "cloud", status: "needs_ty", ask: "Sign in", ask_at: ago(21), steps: [], created_at: ago(25), updated_at: ago(21) });
  tgs.length = 0;
  await tick();
  ok(setting("browser_task").status === "stopped" && tgs.some((x) => /waited 20 minutes/.test(x)), "A task left 20 minutes waiting on the owner is stopped and the owner told");

  // 9. an approved click only lands on the element that was approved
  P.url = "https://app.gohighlevel.com/changed"; P.clicks = [];
  const [row] = (S.DB.team_actions = S.DB.team_actions || [], [{ id: "act-changed", type: "browser_step", status: "done", params: { task_id: "a1b2c3d9" } }]);
  S.DB.team_actions.push(row);
  put("browser_task", { id: "a1b2c3d9", goal: "Publish the Leads workflow", where: "cloud", status: "waiting", steps: [], created_at: ago(5), updated_at: ago(2),
    pending: { action_id: "act-changed", summary: "Click “Publish”", at: ago(4), act: { kind: "click", ref: 2, allow_risky: true, want: "Publish", say: "Click “Publish”", ms: 300 } } });
  await tick();
  t = setting("browser_task");
  ok(!P.clicks.includes("Delete everything") && !P.url.includes("deleted"), "An approved Publish click is refused when that place now holds a different button (" + JSON.stringify(P.clicks) + ")");
  ok(t.steps.some((s) => /Ty approved/.test(s.desc) && /failed: The page changed/.test(s.result || "")), "...and the step says the page changed since it was approved");

  // 10. the session closed by itself while the card waited: the task stops, nothing is clicked on a fresh page
  const sid = setting("cloud_browser").session_id;
  S.DB.team_actions.push({ id: "act-gone", type: "browser_step", status: "pending", title: "Browser: Click Publish", params: { task_id: "a1b2c3e0" }, department: "chief_of_staff" });
  put("browser_task", { id: "a1b2c3e0", goal: "Publish the Leads workflow", where: "cloud", status: "waiting", steps: [], created_at: ago(30), updated_at: ago(2),
    pending: { action_id: "act-gone", summary: "Click “Publish”", at: ago(25), act: { kind: "click", ref: 2, allow_risky: true, want: "Publish", say: "Click “Publish”", ms: 300 } } });
  CF.sessions.delete(sid); P.clicks = [];
  r = await raw("POST", "/api/v1/team/actions/act-gone/approve", {});
  await until(() => setting("browser_task").status === "stopped");
  t = setting("browser_task");
  ok(r.s === 200 && t.status === "stopped" && /closed by itself/.test(t.result || "") && !P.clicks.length, "A session that closed by itself while the card waited stops the task and clicks nothing (" + t.status + ")");
  ok(!setting("cloud_browser").session_id, "...and the closed session is forgotten, so the next task opens a fresh one");

  const everything = JSON.stringify(S.DB);
  ok(!everything.includes("cf-token-123") && !everything.includes("hunter2"), "Neither the token nor a password is saved anywhere");

  // 11. a client copy has none of it
  await become(false); const c0 = CF.calls.length, w0 = CF.ws;
  put("browser_task", { id: "a1b2c3e1", goal: "A client job", where: "cloud", status: "running", steps: [], created_at: ago(1), updated_at: ago(1) });
  await tick();
  ok(CF.calls.length === c0 && CF.ws === w0, "On a client copy the 5-minute trigger opens nothing");
  const client = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
  ok(!client.includes("cbrun:") && !client.includes("browser-run/devtools"), "The client build doesn't contain the carry-on or the cloud driver");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("cloud browser carries on by itself: all passed");
