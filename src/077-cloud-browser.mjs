// v320 (BLOCKER 59b1) Cloud browser: GoHighLevel steps that used to need Chrome on Ty's Mac can be done from the phone with
// the Mac off. Command opens the page in a private Cloudflare Browser Run session (the same Cloudflare account and
// CF_BROWSER_TOKEN already used for screenshots) and hands the owner a short-lived Live View link, where they see the page and
// click and type in it themselves. Owner only, Studio's own Command only (a client copy never has it). Only the session id
// and the page's host are saved; the API token and the Live View link (it carries a sign-in token) are never saved, logged
// or sent anywhere but back to the owner who asked. One session at a time; it closes by itself after 20 minutes unused.
// Since then: Command drives the same session itself, every changing click an approval card first (59b2, v323-v326), and
// the GoHighLevel sign-in is kept between sessions (59b3, v327, at the end of this file).
var CB_KEEP_MS = 1200000;
var CB_LIVE_MS = 300000;
var CB_HOME = "https://app.gohighlevel.com/";
var CB_KEY = "cloud_browser";
var CB_SETUP = "The cloud browser isn't set up yet. In Cloudflare, make an API token with the permission Browser Rendering - Edit, then add it to the Command worker as the secret CF_BROWSER_TOKEN (Workers & Pages › the Command worker › Settings › Variables and secrets).";
function cbCfg(env) { const token = String(env.CF_BROWSER_TOKEN || "").trim(); return token ? { token, acct: String(env.CF_ACCOUNT_ID || ACCOUNT2) } : null; }
async function cbApi(env, c, method, path, body) {
  const r = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(c.acct) + "/browser-run/devtools/browser" + path, { method, headers: { Authorization: "Bearer " + c.token, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!r) return { ok: false, status: 0, j: null };
  let j = await r.json().catch(() => null);
  if (j && typeof j === "object" && !Array.isArray(j) && "success" in j && "result" in j) j = j.result;
  return { ok: r.ok, status: r.status, j };
}
// only an ordinary https page, with no user name or password in the address
function cbUrl(u) {
  try { const x = new URL(String(u || "").trim()); if (x.protocol !== "https:" || x.username || x.password || !/\./.test(x.hostname)) return null; return x.href; } catch { return null; }
}
var cbSid = (s) => typeof s === "string" && /^[A-Za-z0-9-]{8,80}$/.test(s) ? s : null;
// the Live View link is passed on only when it is Cloudflare's own Live View host
var cbLiveOk = (u) => typeof u === "string" && /^https:\/\/live\.browser\.run\//.test(u) ? u : null;
async function cbLive(env, c, sid, targetId) {
  const r = await cbApi(env, c, "POST", "/" + sid + "/live_view", { mode: "tab", expiresInMs: CB_LIVE_MS, ...(targetId ? { targetId } : {}) });
  return r.ok ? cbLiveOk(r.j?.devtoolsFrontendUrl) : null;
}
var cbHost = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
async function cbClose(env, c, sid) { const r = await cbApi(env, c, "DELETE", "/" + sid); return r.ok || r.status === 404 || r.status === 410; }
async function cbStatus(env) {
  const c = cbCfg(env);
  const rec = await secGetStrict(env, CB_KEY);
  if (!rec.ok) return { status: 503, body: { ok: false, error: "Couldn't read the cloud browser just now (the database didn't answer). Try again in a minute." } };
  const task = cbTaskView(await browserGet(env).catch(() => null));
  const sid = cbSid(rec.value?.session_id);
  if (!c || !sid) return { status: 200, body: { ok: true, ready: !!c, on: false, task, ...(c ? {} : { setup: CB_SETUP }) } };
  const t = await cbApi(env, c, "GET", "/" + sid + "/json/list");
  if (!t.ok && (t.status === 404 || t.status === 410)) {
    await clPut(env, { closed_at: new Date().toISOString(), why: "ended" }, CB_KEY);
    return { status: 200, body: { ok: true, ready: true, on: false, task, note: "The last cloud browser closed itself after 20 minutes without use." } };
  }
  if (!t.ok || !Array.isArray(t.j)) return { status: 200, body: { ok: true, ready: true, on: true, task, reachable: false, started_at: rec.value.started_at || null, note: "Cloudflare didn't answer just now. Try Refresh in a minute." } };
  const pages = t.j.filter((x) => x && x.type === "page");
  const pg = pages.find((x) => x.id === rec.value.target_id) || pages[pages.length - 1] || null;
  const live = pg ? await cbLive(env, c, sid, pg.id) : null;
  // v327 (59b3) Refresh keeps the GoHighLevel sign-in the owner just did in the live view
  await cbSigninSaveSid(env, c, sid).catch(() => false);
  return { status: 200, body: { ok: true, ready: true, on: true, task, started_at: rec.value.started_at || null, page: pg ? { title: String(pg.title || "").slice(0, 160), host: cbHost(pg.url) } : null, tabs: pages.length, live_url: live } };
}
async function cbOpen(env, body) {
  const c = cbCfg(env);
  if (!c) return { status: 400, body: { ok: false, error: CB_SETUP } };
  const asked = body && body.url != null && String(body.url).trim() !== "";
  const url = asked ? cbUrl(body.url) : CB_HOME;
  if (!url) return { status: 400, body: { ok: false, error: "Give an https:// address (or leave it empty for GoHighLevel)." } };
  const rec = await secGetStrict(env, CB_KEY);
  if (!rec.ok) return { status: 503, body: { ok: false, error: "Couldn't read the cloud browser just now (the database didn't answer). Nothing was opened." } };
  let sid = cbSid(rec.value?.session_id), fresh = false, tab = null, restored = 0;
  if (sid) { const r = await cbApi(env, c, "PUT", "/" + sid + "/json/new?url=" + encodeURIComponent(url)); if (r.ok && r.j?.id) tab = r.j; else sid = null; }
  if (!sid) {
    const s = await cbApi(env, c, "POST", "?keep_alive=" + CB_KEEP_MS);
    sid = cbSid(s.j?.sessionId);
    if (!s.ok || !sid) return { status: 502, body: { ok: false, error: s.status === 401 || s.status === 403 ? "Cloudflare refused the token. It needs the permission Browser Rendering - Edit (Cloudflare › My Profile › API Tokens)." : "Cloudflare couldn't start a cloud browser just now. Try again in a minute." } };
    fresh = true;
    // v327 (59b3) the saved GoHighLevel sign-in goes back in before the first page opens (nothing back is no reason to stop)
    restored = await cbSigninRestore(env, c, sid).catch(() => 0);
    const r = await cbApi(env, c, "PUT", "/" + sid + "/json/new?url=" + encodeURIComponent(url));
    if (!r.ok || !r.j?.id) { await cbClose(env, c, sid); return { status: 502, body: { ok: false, error: "The cloud browser started but couldn't open that page. Try again in a minute." } }; }
    tab = r.j;
  }
  const saved = await clPut(env, { session_id: sid, target_id: String(tab.id).slice(0, 80), started_at: fresh ? new Date().toISOString() : rec.value?.started_at || new Date().toISOString(), host: cbHost(url), at: new Date().toISOString() }, CB_KEY);
  if (!saved) { if (fresh) await cbClose(env, c, sid); return { status: 503, body: { ok: false, error: "Couldn't save that just now (the database didn't answer)" + (fresh ? ", so I closed the cloud browser again" : "") + ". Try again in a minute." } }; }
  await audit(env, { actor: "Owner", action: "cloud_browser_opened", target_type: "browser", target_id: sid, summary: "Opened " + cbHost(url) + " in the cloud browser" }).catch(() => {});
  const live = await cbLive(env, c, sid, tab.id);
  return { status: 200, body: { ok: true, on: true, page: { host: cbHost(url) }, live_url: live, ...(fresh ? { signin_restored: restored > 0 } : {}), ...(live ? {} : { note: "It's open, but the live view link didn't come back. Tap Refresh." }) } };
}
async function cbStop(env) {
  const c = cbCfg(env);
  const rec = await secGetStrict(env, CB_KEY);
  if (!rec.ok) return { status: 503, body: { ok: false, error: "Couldn't read the cloud browser just now (the database didn't answer). It closes by itself after 20 minutes without use." } };
  const sid = cbSid(rec.value?.session_id);
  if (!sid) return { status: 200, body: { ok: true, on: false } };
  // v327 (59b3) keep the GoHighLevel sign-in before the session goes
  if (c) await cbSigninSaveSid(env, c, sid).catch(() => false);
  if (c && !(await cbClose(env, c, sid))) return { status: 502, body: { ok: false, on: true, error: "Cloudflare didn't close it just now. Try again, or leave it: it closes by itself after 20 minutes without use." } };
  if (!(await clPut(env, { closed_at: new Date().toISOString(), why: "closed" }, CB_KEY))) return { status: 503, body: { ok: false, error: "It's closed, but Command couldn't note that just now. Refresh in a minute." } };
  await audit(env, { actor: "Owner", action: "cloud_browser_closed", target_type: "browser", target_id: sid, summary: "Closed the cloud browser" }).catch(() => {});
  return { status: 200, body: { ok: true, on: false } };
}
// v323 (BLOCKER 59b2a) Command drives the cloud browser itself: a browser task (the same step-by-step planner the Mac's
// Command Chrome uses, browserStep) runs in the cloud session over the Chrome DevTools Protocol, with the Mac off. Every step
// the planner holds for approval waits for the owner's Approve card exactly as on the Mac; this driver also refuses, on its
// own, a click on a send/submit/pay/delete-style button, an Enter, or a click by position on one, unless the planner marks the
// step as approved; it never types into password, code or card fields and only opens http(s) pages. One tab only here.
// A run does a few steps per tap (Run / Carry on); since v324 (59b2b1) it also carries on by itself after an approval and on the 5-minute trigger.
var CB_RUN_STEPS = 8;
var CB_RUN_MS = 50000;
var CB_KEYS = { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, PageDown: 34, PageUp: 33 };
var cbSleep = (ms) => new Promise((r) => setTimeout(r, ms));
// one DevTools connection to the session (browser level); commands for the page go with its sessionId
async function cbCdp(c, sid) {
  const r = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(c.acct) + "/browser-run/devtools/browser/" + sid, { headers: { Upgrade: "websocket", Authorization: "Bearer " + c.token } }).catch(() => null);
  const ws = r && r.webSocket;
  if (!ws) return null;
  ws.accept();
  let n = 0, dead = false;
  const wait = new Map();
  ws.addEventListener("message", (ev) => {
    let msg; try { msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data)); } catch { return; }
    const w = msg && msg.id ? wait.get(msg.id) : null;
    if (!w) return;
    wait.delete(msg.id);
    if (msg.error) w.no(new Error(String(msg.error.message || "The cloud browser refused that.").slice(0, 160))); else w.yes(msg.result || {});
  });
  ws.addEventListener("close", () => { dead = true; for (const w of wait.values()) w.no(new Error("The cloud browser closed.")); wait.clear(); });
  const send = (method, params = {}, sessionId) => new Promise((yes, no) => {
    if (dead) return no(new Error("The cloud browser closed."));
    const id = ++n;
    const to = setTimeout(() => { wait.delete(id); no(new Error("The cloud browser didn't answer in time.")); }, 20000);
    wait.set(id, { yes: (x) => { clearTimeout(to); yes(x); }, no: (e) => { clearTimeout(to); no(e); } });
    try { ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); } catch (e) { wait.delete(id); clearTimeout(to); no(new Error("The cloud browser closed.")); }
  });
  return { send, close: () => { dead = true; try { ws.close(); } catch {} } };
}
// runs inside the page; one function so it can be sent whole (same element list and labels as the Mac helper)
function cbPage(arg) {
  const lab = (e) => (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.title || e.name || e.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const kind = (e) => e ? String(e.type || '').toLowerCase() + '|' + String(e.autocomplete || '').toLowerCase() + '|' + lab(e) : '';
  const byRef = (r) => document.querySelector('[data-sfr="' + Number(r) + '"]');
  if (arg.cmd === 'snap') {
    const out = []; let n = 0;
    document.querySelectorAll('[data-sfr]').forEach((e) => e.removeAttribute('data-sfr'));
    const sel = 'a[href],button,input,select,textarea,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=option],[role=combobox],[contenteditable=true],summary';
    for (const e of document.querySelectorAll(sel)) {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight * 2.5) continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || e.disabled) continue;
      n++; e.setAttribute('data-sfr', String(n));
      out.push({ r: n, tag: e.tagName.toLowerCase(), type: String(e.type || e.getAttribute('role') || '').toLowerCase(), label: lab(e), href: e.href ? String(e.href).slice(0, 140) : undefined, ac: String(e.autocomplete || '').toLowerCase() || undefined, below: r.top >= innerHeight || undefined });
      if (n >= 160) break;
    }
    return { ready: document.readyState, url: location.href, title: document.title, text: document.body ? document.body.innerText.replace(/\n{3,}/g, '\n\n').slice(0, 7000) : '', elements: out, vw: innerWidth, vh: innerHeight };
  }
  if (arg.cmd === 'rect') {
    const e = byRef(arg.ref); if (!e) return null;
    e.scrollIntoView({ block: 'center', inline: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2, kind: kind(e) };
  }
  if (arg.cmd === 'under') { const e = document.elementFromPoint(arg.x, arg.y); return { kind: kind(e) }; }
  if (arg.cmd === 'focused') return { kind: kind(document.activeElement) };
  if (arg.cmd === 'clear') {
    const e = byRef(arg.ref); if (!e) return null;
    e.focus();
    if ('value' in e) { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); } else if (e.isContentEditable) e.textContent = '';
    return { kind: kind(e), focused: document.activeElement === e };
  }
  if (arg.cmd === 'select') {
    const e = byRef(arg.ref); if (!e || !e.options) return { ok: false };
    const want = String(arg.text || '').trim().toLowerCase();
    const o = [...e.options].find((x) => x.label.trim().toLowerCase() === want) || [...e.options].find((x) => x.value.trim().toLowerCase() === want);
    if (!o) return { ok: false };
    e.value = o.value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true };
  }
  if (arg.cmd === 'back') { history.back(); return { ok: true }; }
  return null;
}
var CB_PAGE_SRC = "(" + cbPage.toString() + ")(/*@sfarg*/";
async function cbEval(cdp, ps, arg) {
  const r = await cdp.send("Runtime.evaluate", { expression: CB_PAGE_SRC + JSON.stringify(arg) + ")", returnByValue: true, awaitPromise: false }, ps);
  if (r.exceptionDetails) throw new Error("The page didn't answer that.");
  return r.result ? r.result.value : null;
}
var cbSecret = (k) => /password|^[^|]*\|(cc-|one-time-code)/.test(String(k || "")) || BROWSER_PRIVATE.test(String(k || "").split("|").slice(2).join("|"));
var cbRisky = (k) => BROWSER_RISKY.test(String(k || "").split("|").slice(2).join("|"));
async function cbSnap(cdp, ps) {
  let s = null;
  for (let i = 0; i < 16; i++) { s = await cbEval(cdp, ps, { cmd: "snap" }).catch(() => null); if (s && s.ready !== "loading") break; await cbSleep(500); }
  if (!s) return { url: "", title: "", text: "", elements: [], shot: null, error: "Couldn't read the page." };
  const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 45 }, ps).catch(() => null);
  delete s.ready;
  return { ...s, shot: shot && typeof shot.data === "string" ? shot.data : null, tabs: [{ i: 0, url: String(s.url || "").slice(0, 160), on: true }] };
}
async function cbClick(cdp, ps, x, y) {
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await cdp.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 }, ps);
}
async function cbKey(cdp, ps, key) {
  const code = CB_KEYS[key];
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, ...(key === "Enter" ? { text: "\r" } : {}) }, ps);
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code }, ps);
}
// does one planned step; throws with a plain reason when it won't or can't
// v324 an approved step only goes ahead on the element that was approved: the page is read again before each step (and an
// approval can come much later), so if what is at that place now reads differently, nothing is clicked or typed
var cbNorm = (x) => String(x || "").replace(/\s+/g, " ").trim().toLowerCase();
function cbSame(a, k) {
  if (!a.allow_risky || a.want == null || !["click", "type", "select"].includes(a.kind)) return;
  const now = String(k || "").split("|").slice(2).join("|");
  if (cbNorm(now) !== cbNorm(a.want)) throw new Error("The page changed since that was approved (it now says “" + now.slice(0, 60) + "”), so I didn't do it.");
}
async function cbAct(cdp, ps, a) {
  const ok = !!a.allow_risky;
  if (a.kind === "goto") {
    let u; try { u = new URL(String(a.url || "")); } catch { throw new Error("Only web pages can be opened."); }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error("Only web pages can be opened.");
    await cdp.send("Page.navigate", { url: u.href }, ps);
  } else if (a.kind === "click") {
    const r = await cbEval(cdp, ps, { cmd: "rect", ref: a.ref });
    if (!r) throw new Error("That element is no longer on the page.");
    if (cbRisky(r.kind) && !ok) throw new Error("That's a button that needs Ty's approval first.");
    cbSame(a, r.kind);
    await cbClick(cdp, ps, r.x, r.y);
  } else if (a.kind === "click_xy") {
    const x = Number(a.x), y = Number(a.y);
    if (!(x >= 0 && y >= 0)) throw new Error("No position to click.");
    const u = await cbEval(cdp, ps, { cmd: "under", x, y });
    if (cbRisky(u && u.kind) && !ok) throw new Error("That spot is a button that needs Ty's approval first.");
    await cbClick(cdp, ps, x, y);
  } else if (a.kind === "type" || a.kind === "type_focused") {
    let k;
    if (a.kind === "type") { const r = await cbEval(cdp, ps, { cmd: "rect", ref: a.ref }); if (!r) throw new Error("That element is no longer on the page."); k = r.kind; cbSame(a, k); }
    else k = (await cbEval(cdp, ps, { cmd: "focused" }))?.kind;
    if (cbSecret(k)) throw new Error("Command never types passwords, codes or card details.");
    if (a.enter && !ok && !/search|find|query|\bq\b/i.test(String(k || ""))) throw new Error("Pressing Enter there needs Ty's approval first.");
    if (a.kind === "type") { const c2 = await cbEval(cdp, ps, { cmd: "clear", ref: a.ref }); if (!c2 || cbSecret(c2.kind)) throw new Error("Command never types passwords, codes or card details."); }
    await cdp.send("Input.insertText", { text: String(a.text || "").slice(0, 4000) }, ps);
    if (a.enter) await cbKey(cdp, ps, "Enter");
  } else if (a.kind === "select") {
    if (a.allow_risky && a.want != null) { const r0 = await cbEval(cdp, ps, { cmd: "rect", ref: a.ref }); if (!r0) throw new Error("That element is no longer on the page."); cbSame(a, r0.kind); }
    const r = await cbEval(cdp, ps, { cmd: "select", ref: a.ref, text: a.text });
    if (!r || !r.ok) throw new Error("Couldn't choose that option.");
  } else if (a.kind === "key") {
    if (!(a.key in CB_KEYS)) throw new Error("Key not allowed.");
    if (a.key === "Enter" && !ok) throw new Error("Pressing Enter needs Ty's approval first.");
    await cbKey(cdp, ps, a.key);
  } else if (a.kind === "scroll") {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 300, y: 300, deltaX: 0, deltaY: a.dir === "up" ? -700 : 700 }, ps);
  } else if (a.kind === "back") {
    await cbEval(cdp, ps, { cmd: "back" });
  } else if (["new_tab", "switch_tab", "close_tab"].includes(a.kind)) {
    throw new Error("The cloud browser uses one tab: open the page in this tab instead.");
  } else throw new Error("That step isn't available in the cloud browser.");
}
var cbTaskLive = (t) => t && t.where === "cloud" && ["running", "waiting", "needs_ty"].includes(t.status);
function cbTaskView(t) {
  if (!t || t.where !== "cloud") return null;
  return { id: t.id, goal: String(t.goal || "").slice(0, 200), status: t.status, steps: (t.steps || []).length, recent: (t.steps || []).slice(-4).map((s) => String(s.desc || "").slice(0, 160) + (s.result ? " (" + String(s.result).slice(0, 80) + ")" : "")), ask: t.status === "needs_ty" ? t.ask : t.pending ? "Approve: " + t.pending.summary : null, result: t.result || null };
}
// v324 (BLOCKER 59b2b1) one run at a time per task. Every run (a Carry on tap, an approval, the 5-minute trigger) first saves
// its own claim row (cbrun:<task>:<time>:<random>), then reads the task's claims: if any other claim younger than
// CB_LOCK_MS is there, another run is (or may be) stepping the task, so this one takes its claim back and does nothing.
// Each run saves before it reads, so two runs can never both miss each other (at worst both step back and the next
// trigger carries on). A claim that can't be saved or read means no run (fail closed). A run removes its claim when it
// ends; one cut off by the runtime expires after CB_LOCK_MS.
var CB_LOCK_MS = 90000;
var cbLockTs = (t) => String(Math.max(0, Math.floor(t))).padStart(15, "0");
var cbLockRe = /^cbrun:[0-9a-f]{4,40}:\d{15}:[0-9a-f]{12}$/;
async function cbLock(env, taskId) {
  const id = String(taskId || "");
  if (!/^[0-9a-f]{4,40}$/.test(id)) return null;
  const pre = "cbrun:" + id + ":", t = Date.now(), mine = pre + cbLockTs(t) + ":" + linkRand(6);
  try { await call(env, "POST", "team_settings", [{ key: mine, value: { at: t }, updated_at: new Date(t).toISOString() }], "return=minimal"); } catch { return null; }
  const release = () => remove(env, "team_settings", "key=eq." + encodeURIComponent(mine)).catch(() => {});
  let rows;
  try { rows = await select(env, "team_settings", "select=key&key=like." + encodeURIComponent(pre) + "*&key=gte." + encodeURIComponent(pre + cbLockTs(t - CB_LOCK_MS)) + "&limit=50"); } catch { rows = null; }
  if (!Array.isArray(rows)) { await release(); return null; }
  if (rows.some((r) => r && typeof r.key === "string" && cbLockRe.test(r.key) && r.key.startsWith(pre) && r.key !== mine)) { await release(); return { busy: true }; }
  await remove(env, "team_settings", "key=like." + encodeURIComponent("cbrun:") + "*&key=lt." + encodeURIComponent(pre + cbLockTs(t - CB_LOCK_MS))).catch(() => {});
  return { key: mine, release };
}
// runs the cloud task for a few steps, or until it waits for the owner or finishes (o.steps and o.ms make a shorter run)
async function cbTaskRun(env, o = {}) {
  const c = cbCfg(env);
  if (!c) return { status: 400, body: { ok: false, error: CB_SETUP } };
  const t = await browserGet(env);
  if (!cbTaskLive(t)) return { status: 400, body: { ok: false, error: "There's no cloud browser task to carry on.", task: cbTaskView(t) } };
  const lock = await cbLock(env, t.id);
  if (!lock) return { status: 503, body: { ok: false, error: "Couldn't check whether Command is already working on this task (the database didn't answer). Nothing was done. Try Carry on in a minute.", task: cbTaskView(t) } };
  if (lock.busy) return { status: 409, body: { ok: false, busy: true, error: "Command is already working on this task right now. Give it a minute, then tap Refresh.", task: cbTaskView(t) } };
  try { return await cbTaskRunLocked(env, c, t, o); } finally { await lock.release(); }
}
async function cbTaskRunLocked(env, c, t, o) {
  const maxSteps = Math.max(1, Math.min(CB_RUN_STEPS, Number(o.steps) || CB_RUN_STEPS)), maxMs = Math.max(5000, Math.min(CB_RUN_MS, Number(o.ms) || CB_RUN_MS));
  // the task may have moved on while this run waited for its claim
  t = await browserGet(env);
  if (!cbTaskLive(t)) return { status: 200, body: { ok: true, ran: 0, why: "finished", more: false, task: cbTaskView(t) } };
  let rec = await secGetStrict(env, CB_KEY);
  if (!rec.ok) return { status: 503, body: { ok: false, error: "Couldn't read the cloud browser just now (the database didn't answer). Nothing was done." } };
  if (!cbSid(rec.value?.session_id)) {
    const o = await cbOpen(env, { url: t.start_url || "" });
    if (o.status !== 200) return o;
    rec = await secGetStrict(env, CB_KEY);
    if (!rec.ok || !cbSid(rec.value?.session_id)) return { status: 503, body: { ok: false, error: "Couldn't read the cloud browser just now. Try Carry on in a minute." } };
  }
  const cdp = await cbCdp(c, rec.value.session_id);
  if (!cdp) {
    // v324 the session closed by itself (20 minutes without use, e.g. while an approval waited): the page and anything
    // approved on it are gone, so the task stops here rather than redo anything on a fresh page
    const g = await cbApi(env, c, "GET", "/" + rec.value.session_id + "/json/list");
    if (!g.ok && (g.status === 404 || g.status === 410)) {
      await clPut(env, { closed_at: new Date().toISOString(), why: "ended" }, CB_KEY);
      await browserFinish(env, t, "stopped", "The cloud browser closed by itself after 20 minutes without use, so I stopped before doing anything more (nothing else was clicked). Start the task again when you're ready.");
      return { status: 200, body: { ok: true, ran: 0, why: "closed", more: false, task: cbTaskView(await browserGet(env)) } };
    }
    return { status: 502, body: { ok: false, error: "Couldn't connect to the cloud browser just now. Try Carry on in a minute.", task: cbTaskView(t) } };
  }
  const t0 = Date.now();
  let did = 0, last = null, why = "steps";
  try {
    let ps = null;
    const at = await cdp.send("Target.attachToTarget", { targetId: String(rec.value.target_id || ""), flatten: true }).catch(() => null);
    ps = at && at.sessionId;
    if (!ps) {
      const all = await cdp.send("Target.getTargets").catch(() => null);
      const pg = (all?.targetInfos || []).find((x) => x && x.type === "page");
      const tid = pg ? pg.targetId : (await cdp.send("Target.createTarget", { url: "about:blank" }).catch(() => null))?.targetId;
      const at2 = tid ? await cdp.send("Target.attachToTarget", { targetId: tid, flatten: true }).catch(() => null) : null;
      ps = at2 && at2.sessionId;
      if (!ps) return { status: 502, body: { ok: false, error: "The cloud browser has no page open. Close it and try again.", task: cbTaskView(t) } };
    }
    for (let loops = 0; did < maxSteps && loops < maxSteps * 3 && Date.now() - t0 < maxMs; loops++) {
      const page = await cbSnap(cdp, ps);
      const a = await browserStep(env, { task_id: t.id, page, last, via: "cloud" });
      last = null;
      if (!a || a.kind === "finish") { why = "finished"; break; }
      if (a.kind === "wait") { if (a.quiet || (Number(a.ms) || 0) > 1000) { why = "waiting"; break; } continue; }
      did++;
      try { await cbAct(cdp, ps, a); last = { ok: true, kind: a.kind }; } catch (e) { last = { ok: false, kind: a.kind, error: String(e && e.message || e).slice(0, 200) }; }
      await cbSleep(Math.min(Math.max(Number(a.ms) || 1200, 300), 3000));
    }
    if (last) { const t2 = await browserGet(env); const ls = t2 && t2.id === t.id ? t2.steps[t2.steps.length - 1] : null; if (ls && !ls.result) { ls.result = last.ok ? "ok" : "failed: " + String(last.error || "").slice(0, 160); await browserSave(env, t2); } }
  } catch (e) {
    why = "error";
  } finally {
    // v327 (59b3) keep the GoHighLevel sign-in (a sign-in the owner did in the live view while the task waited)
    await cbSigninSave(env, cdp, rec.value.session_id).catch(() => false);
    cdp.close();
  }
  t = await browserGet(env);
  return { status: 200, body: { ok: true, ran: did, why, more: why === "steps", task: cbTaskView(t) } };
}
// v324 (BLOCKER 59b2b1) Carry on by itself. The 5-minute trigger, and the owner's approval of one of a cloud task's cards
// (Telegram, Command or Approve all), carry the task on without a tap: a task that is running, or whose waiting card was
// just decided, gets another run (with the claim above, so it never runs twice at once). A task waiting on the owner's own
// bit (a sign-in, a check) is left for their Carry on, except to stop it once it has waited 20 minutes; a card still
// waiting is left alone (no browser is opened) until it has waited an hour, when the task stops; a task that hasn't moved
// for 30 minutes is left alone. The owner's approval answers at once; the run after it does a short first stretch.
var CB_AUTO_IDLE_MS = 30 * 6e4;
var CB_KICK = { steps: 3, ms: 20000 };
async function cbAuto(env, o = {}) {
  if (!cbCfg(env)) return { skipped: "not set up" };
  // the same test studioOnlyGate uses: a client's Command never drives the Studio cloud browser
  if ((env.FLEET_TOKEN && !sfStudioHost(env)) || (await instGet(env).catch(() => ({ custom: !!env.FLEET_TOKEN }))).custom) return { skipped: "client copy" };
  const t = await browserGet(env).catch(() => null);
  if (!cbTaskLive(t)) return { skipped: "no cloud task" };
  if (o.task_id && t.id !== o.task_id) return { skipped: "another task" };
  const age = (x) => Date.now() - Date.parse(x || 0);
  if (t.status === "needs_ty") { if (!(age(t.ask_at || t.updated_at) > 20 * 6e4)) return { skipped: "waiting on the owner" }; }
  else if (t.pending) {
    let st = null;
    for (let i = 0; i < (o.action_id ? 12 : 1); i++) {
      const [a] = await select(env, "team_actions", "id=eq." + encodeURIComponent(t.pending.action_id) + "&select=status&limit=1").catch(() => [null]);
      st = a ? a.status : null;
      if (st && st !== "pending" && st !== "running") break;
      if (o.action_id) await cbSleep(700);
    }
    if ((!st || st === "pending" || st === "running") && !(age(t.pending.at) > 60 * 6e4)) return { skipped: "card still waiting" };
  } else if (age(t.updated_at || t.created_at) > CB_AUTO_IDLE_MS) return { skipped: "not moving" };
  const r = await cbTaskRun(env, o.short ? CB_KICK : {});
  return { ran: r.body.ran || 0, why: r.body.why || (r.body.busy ? "busy" : "error"), status: r.status };
}
// after an approval: carry on in the background, so the approval itself answers at once
function cbKick(env, taskId, actionId) {
  const p = cbAuto(env, { task_id: taskId, action_id: actionId, short: true }).catch((e) => ({ error: String(e && e.message || e).slice(0, 160) }));
  const bg = globalThis.__sfBg || (globalThis.__sfBg = new Set());
  bg.add(p); p.finally(() => bg.delete(p));
  return true;
}
async function cbTaskStart(env, body) {
  const c = cbCfg(env);
  if (!c) return { status: 400, body: { ok: false, error: CB_SETUP } };
  const goal = String(body?.goal || "").trim().slice(0, 1200);
  if (goal.length < 6) return { status: 400, body: { ok: false, error: "Say what you want done in the cloud browser." } };
  let start = null;
  if (body?.start_url != null && String(body.start_url).trim() !== "") { start = cbUrl(body.start_url); if (!start) return { status: 400, body: { ok: false, error: "Give an https:// address (or leave it empty)." } }; }
  const cur = await browserGet(env);
  if (browserLive(cur)) return { status: 409, body: { ok: false, error: "I'm already working on a browser task: “" + String(cur.goal || "").slice(0, 120) + "”. Stop it first, or wait for it to finish." } };
  const t = { id: linkRand(8), goal, start_url: start, where: "cloud", status: "running", steps: [], created_at: new Date().toISOString(), result: null, ask: null, pending: null };
  await browserSave(env, t);
  const chk = await browserGet(env);
  if (!chk || chk.id !== t.id) return { status: 503, body: { ok: false, error: "Couldn't save the task just now (the database didn't answer). Nothing was done." } };
  await audit(env, { actor: "Owner", action: "cloud_browser_task", target_type: "browser", target_id: t.id, summary: "Cloud browser task: " + goal.slice(0, 160) }).catch(() => {});
  // a start page opens in the cloud browser first (in the open session when there is one)
  if (start) { const o = await cbOpen(env, { url: start }); if (o.status !== 200) { await browserFinish(env, t, "failed", "Couldn't open " + cbHost(start) + " in the cloud browser.", false); return o; } }
  return cbTaskRun(env);
}
// v325 (BLOCKER 59b2b2) Command's chat tool browser_task (app chat or voice, the owner only; not Telegram yet) uses the cloud
// browser when the Mac can't take the task (Command Link not set up, Mac asleep or offline, helper too old). Same task,
// same rules as Settings › Cloud browser › Let Command do it here: every step the planner holds waits for an Approve card,
// the driver refuses risky clicks on its own, sign-ins and checks go to the owner. The chat answers at once; the first
// steps run in the background and the 5-minute trigger carries on. Never on a client copy, never without the token,
// never for a team member or a background job (browserStart only asks when the caller is the owner).
// Answers with where: "cloud" when it handled the ask; null leaves the Mac's own answer.
async function cbStudio(env) { return !((env.FLEET_TOKEN && !sfStudioHost(env)) || (await instGet(env).catch(() => ({ custom: !!env.FLEET_TOKEN }))).custom); }
async function cbChatStart(env, body, o = {}) {
  if (o.cloud !== true || !cbCfg(env) || !(await cbStudio(env))) return null;
  const goal = String(body?.goal || "").trim().slice(0, 1200);
  if (goal.length < 6) return null;
  const start = body?.start_url ? cbUrl(body.start_url) : null;
  const cur = await browserGet(env).catch(() => undefined);
  if (cur === undefined) return { ok: false, where: "cloud", error: "The Mac is offline and I couldn't check the cloud browser just now (the database didn't answer). Nothing was started. Try again in a minute." };
  if (browserLive(cur)) return { ok: false, where: "cloud", error: "I'm already working on a browser task: “" + String(cur.goal || "").slice(0, 120) + "”. Say stop first, or wait for it to finish." };
  const t = { id: linkRand(8), goal, start_url: start, where: "cloud", from: o.via === "telegram" ? "telegram" : "chat", status: "running", steps: [], created_at: new Date().toISOString(), result: null, ask: null, pending: null };
  await browserSave(env, t).catch(() => {});
  const chk = await browserGet(env).catch(() => null);
  if (!chk || chk.id !== t.id) return { ok: false, where: "cloud", error: "The Mac is offline and I couldn't save the cloud browser task just now (the database didn't answer). Nothing was started. Try again in a minute." };
  await audit(env, { actor: "Owner", action: "cloud_browser_task", target_type: "browser", target_id: t.id, summary: "Cloud browser task (asked " + (o.via === "telegram" ? "on Telegram" : "in Command chat") + ", Mac offline): " + goal.slice(0, 140) }).catch(() => {});
  cbBg(o.ctx, (async () => {
    if (start) { const r = await cbOpen(env, { url: start }); if (r.status !== 200) { await browserFinish(env, t, "failed", "Couldn't open " + cbHost(start) + " in the cloud browser: " + String(r.body?.error || "").slice(0, 200)); return; } }
    return cbAuto(env, { task_id: t.id, short: true });
  })());
  return { ok: true, started: true, where: "cloud", task_id: t.id, note: "The Mac is offline, so I'm doing this in the cloud browser instead. Anything that sends, submits, pays or deletes comes to you as an Approve card first, and a sign-in or check comes to you on Telegram. Watch it in Settings > Brand & features > Cloud browser (Open the live view); you get a message when it's done." };
}
// runs p after the answer has gone (the request hands every promise in __sfBg to waitUntil when it ends)
function cbBg(ctx, p) {
  p = Promise.resolve(p).catch((e) => console.error("Cloud browser (background):", String(e && e.message || e).slice(0, 200)));
  const bg = globalThis.__sfBg || (globalThis.__sfBg = new Set());
  bg.add(p); p.finally(() => bg.delete(p));
  if (ctx && typeof ctx.waitUntil === "function") { try { ctx.waitUntil(p); } catch {} }
  return true;
}
// browser_task_status continue from the owner's chat: a cloud task carries on straight away rather than at the next trigger
async function cbChatContinue(env, o = {}) {
  if (o.cloud !== true || !cbCfg(env) || !(await cbStudio(env))) return false;
  const t = await browserGet(env).catch(() => null);
  if (!cbTaskLive(t) || t.status !== "running") return false;
  return cbBg(o.ctx, cbAuto(env, { task_id: t.id, short: true }));
}
async function cbRoute(p, m, body, env) {
  let r = null;
  if (p === "/cloud-browser/task" && m === "POST") r = await cbTaskStart(env, body || {});
  else if (p === "/cloud-browser/task/run" && m === "POST") {
    // Carry on: when the task was waiting on the owner's own bit (a sign-in, a check), tapping it says that's done
    const t = await browserGet(env);
    if (cbTaskLive(t) && t.status === "needs_ty") await browserStatus(env, { continue: true });
    r = await cbTaskRun(env);
  } else if (p === "/cloud-browser/task" && m === "DELETE") {
    const t = await browserGet(env);
    if (!cbTaskLive(t)) r = { status: 200, body: { ok: true, task: cbTaskView(t) } };
    else { await browserStatus(env, { stop: true }); const t2 = await browserGet(env); if (t2 && t2.id === t.id && t2.status !== "stopped" && t2.stop_requested) { t2.status = "stopped"; t2.result = "Stopped on Ty's say-so."; t2.pending = null; await browserSave(env, t2); } r = { status: 200, body: { ok: true, task: cbTaskView(await browserGet(env)) } }; }
  }
  else if (p === "/cloud-browser/sign-in" && m === "DELETE") r = await cbSigninForget(env);
  else if (p === "/cloud-browser" && m === "GET") { r = await cbStatus(env); if (r.status === 200 && r.body.ready) r.body.signin = await cbSigninView(env).catch(() => null); }
  else if (p === "/cloud-browser" && m === "POST") r = await cbOpen(env, body || {});
  else if (p === "/cloud-browser" && m === "DELETE") r = await cbStop(env);
  else return json({ ok: false, error: "Not found" }, 404);
  return json(r.body, r.status);
}
// v327 (BLOCKER 59b3) Keep the GoHighLevel sign-in between cloud browser sessions, so Ty signs in once. While a session is
// open, Command reads its cookies over the DevTools connection (on Refresh, on Close, at the end of every task run and on the
// 5-minute trigger) and keeps only GoHighLevel's own (gohighlevel.com, leadconnectorhq.com, msgsndr.com): nothing from any
// other site the owner opened is kept. They are sealed (the same AES-GCM vault as client tokens) and saved in one record with
// only when, how many and which domains in the clear. A fresh session puts them back before its first page opens. Never
// returned by any route, never logged, never in an audit line; never on a client copy; ignored once 30 days old or when they
// can't be unsealed; a read or write that fails leaves the saved sign-in as it was and never stops the browser opening.
// Settings › Cloud browser › Forget the sign-in removes it (and the next session starts signed out).
var CB_SIGNIN_KEY = "cloud_browser_signin";
var CB_SIGNIN_MAX_MS = 30 * 864e5;
var CB_SIGNIN_DOMAINS = ["gohighlevel.com", "leadconnectorhq.com", "msgsndr.com"];
function cbGhlDomain(d) {
  const h = String(d || "").toLowerCase().replace(/^\./, "");
  return !!h && CB_SIGNIN_DOMAINS.some((x) => h === x || h.endsWith("." + x));
}
// only the fields a cookie needs to be put back, only GoHighLevel's, never an expired one, at most 150
function cbCookieList(list, now = Date.now()) {
  const out = [];
  for (const k of Array.isArray(list) ? list : []) {
    if (!k || typeof k.name !== "string" || typeof k.value !== "string" || !cbGhlDomain(k.domain)) continue;
    if (!k.name || k.name.length > 256 || k.value.length > 4096) continue;
    const exp = Number(k.expires);
    if (!k.session && exp > 0 && exp * 1000 <= now) continue;
    out.push({ name: k.name, value: k.value, domain: String(k.domain).toLowerCase(), path: typeof k.path === "string" && k.path.startsWith("/") ? k.path.slice(0, 256) : "/", secure: !!k.secure, httpOnly: !!k.httpOnly, ...(["Strict", "Lax", "None"].includes(k.sameSite) ? { sameSite: k.sameSite } : {}), ...(!k.session && exp > 0 ? { expires: exp } : {}) });
    if (out.length >= 150) break;
  }
  return out;
}
// the saved sign-in, unsealed, or [] (none, too old, unreadable or not unsealable)
async function cbSigninLoad(env) {
  const rec = await secGetStrict(env, CB_SIGNIN_KEY).catch(() => ({ ok: false }));
  const v = rec.ok ? rec.value : null;
  if (!v || typeof v.sealed !== "string" || !(Date.now() - Date.parse(v.at || 0) < CB_SIGNIN_MAX_MS)) return [];
  let txt = null; try { txt = await unseal(env, v.sealed); } catch { txt = null; }
  let list = null; try { list = JSON.parse(txt || "null"); } catch { list = null; }
  return cbCookieList(list);
}
// reads the open session's cookies and keeps GoHighLevel's (cdp: an open browser-level connection). true when saved.
async function cbSigninSave(env, cdp, sid) {
  if (!(await cbStudio(env).catch(() => false))) return false;
  const got = await cdp.send("Storage.getCookies", {}).catch(() => null);
  const list = cbCookieList(got && got.cookies);
  if (!list.length) return false;
  const fp = await memSig(env, "cbsignin", JSON.stringify(list.map((k) => [k.domain, k.path, k.name, k.value]).sort()));
  const prev = await secGetStrict(env, CB_SIGNIN_KEY).catch(() => ({ ok: false }));
  if (!prev.ok) return false;
  const p = prev.value;
  // after Forget, the session that was open then is never kept again (only a new sign-in in a later session)
  if (p && p.forgot_sid && (!sid || p.forgot_sid === sid)) return false;
  // the same sign-in as saved: only refresh the date once a day
  if (p && p.fp === fp && Date.now() - Date.parse(p.at || 0) < 864e5) return true;
  const domains = [...new Set(list.map((k) => k.domain.replace(/^\./, "").split(".").slice(-2).join(".")))].sort();
  const ok = await clPut(env, { sealed: await seal(env, JSON.stringify(list)), fp, at: new Date().toISOString(), count: list.length, domains }, CB_SIGNIN_KEY);
  if (ok && !(p && typeof p.sealed === "string")) await audit(env, { actor: "Command", action: "cloud_browser_signin_kept", target_type: "browser", target_id: "signin", summary: "Kept the GoHighLevel sign-in for the cloud browser (sealed)" }).catch(() => {});
  return ok;
}
// opens its own connection to the session to save the sign-in; never throws
async function cbSigninSaveSid(env, c, sid) {
  if (!c || !cbSid(sid)) return false;
  const cdp = await cbCdp(c, sid).catch(() => null);
  if (!cdp) return false;
  try { return await cbSigninSave(env, cdp, sid); } catch { return false; } finally { cdp.close(); }
}
// a fresh session gets the saved sign-in back before its first page opens. Answers how many cookies went back.
async function cbSigninRestore(env, c, sid) {
  if (!(await cbStudio(env).catch(() => false))) return 0;
  const list = await cbSigninLoad(env);
  if (!list.length) return 0;
  const cdp = await cbCdp(c, sid).catch(() => null);
  if (!cdp) return 0;
  try { const r = await cdp.send("Storage.setCookies", { cookies: list }).catch(() => null); return r ? list.length : 0; } finally { cdp.close(); }
}
async function cbSigninView(env) {
  const rec = await secGetStrict(env, CB_SIGNIN_KEY).catch(() => ({ ok: false }));
  if (!rec.ok) return null;
  const v = rec.value;
  if (!v || typeof v.sealed !== "string") return { kept: false };
  const old = !(Date.now() - Date.parse(v.at || 0) < CB_SIGNIN_MAX_MS);
  return { kept: !old, at: v.at || null, ...(old ? { note: "The saved GoHighLevel sign-in is over 30 days old, so it isn't used. Sign in again in the live view." } : {}) };
}
async function cbSigninForget(env) {
  const cur = await secGetStrict(env, CB_KEY);
  if (!cur.ok) return { status: 503, body: { ok: false, error: "Couldn't forget it just now (the database didn't answer). Try again in a minute." } };
  const sid = cbSid(cur.value?.session_id);
  const ok = await clPut(env, { forgotten_at: new Date().toISOString(), ...(sid ? { forgot_sid: sid } : {}) }, CB_SIGNIN_KEY);
  if (!ok) return { status: 503, body: { ok: false, error: "Couldn't forget it just now (the database didn't answer). Try again in a minute." } };
  await audit(env, { actor: "Owner", action: "cloud_browser_signin_forgotten", target_type: "browser", target_id: "signin", summary: "Forgot the cloud browser's saved GoHighLevel sign-in" }).catch(() => {});
  return { status: 200, body: { ok: true, signin: { kept: false } } };
}
// the 5-minute trigger: an open session's sign-in is saved even if the owner signed in and walked away. While a cloud task is
// live the trigger leaves the session alone (it only connects to carry the task on); that task's own runs keep the sign-in.
async function cbSigninTick(env) {
  const c = cbCfg(env);
  if (!c || !(await cbStudio(env))) return { skipped: true };
  const t = await browserGet(env).catch(() => undefined);
  if (t === undefined || cbTaskLive(t)) return { skipped: true };
  const rec = await secGetStrict(env, CB_KEY);
  const sid = rec.ok ? cbSid(rec.value?.session_id) : null;
  if (!sid) return { skipped: true };
  return { saved: await cbSigninSaveSid(env, c, sid) };
}
