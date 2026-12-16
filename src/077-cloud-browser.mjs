// v320 (BLOCKER 59b1) Cloud browser: GoHighLevel steps that used to need Chrome on Ty's Mac can be done from the phone with
// the Mac off. Command opens the page in a private Cloudflare Browser Run session (the same Cloudflare account and
// CF_BROWSER_TOKEN already used for screenshots) and hands the owner a short-lived Live View link, where they see the page and
// click and type in it themselves. Owner only, Studio's own Command only (a client copy never has it). Only the session id
// and the page's host are saved; the API token and the Live View link (it carries a sign-in token) are never saved, logged
// or sent anywhere but back to the owner who asked. One session at a time; it closes by itself after 20 minutes unused.
// Next (59b2, 59b3): Command drives the same session itself, with every changing click as an approval card first, and
// the GoHighLevel sign-in is kept between sessions.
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
  const sid = cbSid(rec.value?.session_id);
  if (!c || !sid) return { status: 200, body: { ok: true, ready: !!c, on: false, ...(c ? {} : { setup: CB_SETUP }) } };
  const t = await cbApi(env, c, "GET", "/" + sid + "/json/list");
  if (!t.ok && (t.status === 404 || t.status === 410)) {
    await clPut(env, { closed_at: new Date().toISOString(), why: "ended" }, CB_KEY);
    return { status: 200, body: { ok: true, ready: true, on: false, note: "The last cloud browser closed itself after 20 minutes without use." } };
  }
  if (!t.ok || !Array.isArray(t.j)) return { status: 200, body: { ok: true, ready: true, on: true, reachable: false, started_at: rec.value.started_at || null, note: "Cloudflare didn't answer just now. Try Refresh in a minute." } };
  const pages = t.j.filter((x) => x && x.type === "page");
  const pg = pages.find((x) => x.id === rec.value.target_id) || pages[pages.length - 1] || null;
  const live = pg ? await cbLive(env, c, sid, pg.id) : null;
  return { status: 200, body: { ok: true, ready: true, on: true, started_at: rec.value.started_at || null, page: pg ? { title: String(pg.title || "").slice(0, 160), host: cbHost(pg.url) } : null, tabs: pages.length, live_url: live } };
}
async function cbOpen(env, body) {
  const c = cbCfg(env);
  if (!c) return { status: 400, body: { ok: false, error: CB_SETUP } };
  const asked = body && body.url != null && String(body.url).trim() !== "";
  const url = asked ? cbUrl(body.url) : CB_HOME;
  if (!url) return { status: 400, body: { ok: false, error: "Give an https:// address (or leave it empty for GoHighLevel)." } };
  const rec = await secGetStrict(env, CB_KEY);
  if (!rec.ok) return { status: 503, body: { ok: false, error: "Couldn't read the cloud browser just now (the database didn't answer). Nothing was opened." } };
  let sid = cbSid(rec.value?.session_id), fresh = false, tab = null;
  if (sid) { const r = await cbApi(env, c, "PUT", "/" + sid + "/json/new?url=" + encodeURIComponent(url)); if (r.ok && r.j?.id) tab = r.j; else sid = null; }
  if (!sid) {
    const s = await cbApi(env, c, "POST", "?keep_alive=" + CB_KEEP_MS);
    sid = cbSid(s.j?.sessionId);
    if (!s.ok || !sid) return { status: 502, body: { ok: false, error: s.status === 401 || s.status === 403 ? "Cloudflare refused the token. It needs the permission Browser Rendering - Edit (Cloudflare › My Profile › API Tokens)." : "Cloudflare couldn't start a cloud browser just now. Try again in a minute." } };
    fresh = true;
    const r = await cbApi(env, c, "PUT", "/" + sid + "/json/new?url=" + encodeURIComponent(url));
    if (!r.ok || !r.j?.id) { await cbClose(env, c, sid); return { status: 502, body: { ok: false, error: "The cloud browser started but couldn't open that page. Try again in a minute." } }; }
    tab = r.j;
  }
  const saved = await clPut(env, { session_id: sid, target_id: String(tab.id).slice(0, 80), started_at: fresh ? new Date().toISOString() : rec.value?.started_at || new Date().toISOString(), host: cbHost(url), at: new Date().toISOString() }, CB_KEY);
  if (!saved) { if (fresh) await cbClose(env, c, sid); return { status: 503, body: { ok: false, error: "Couldn't save that just now (the database didn't answer)" + (fresh ? ", so I closed the cloud browser again" : "") + ". Try again in a minute." } }; }
  await audit(env, { actor: "Owner", action: "cloud_browser_opened", target_type: "browser", target_id: sid, summary: "Opened " + cbHost(url) + " in the cloud browser" }).catch(() => {});
  const live = await cbLive(env, c, sid, tab.id);
  return { status: 200, body: { ok: true, on: true, page: { host: cbHost(url) }, live_url: live, ...(live ? {} : { note: "It's open, but the live view link didn't come back. Tap Refresh." }) } };
}
async function cbStop(env) {
  const c = cbCfg(env);
  const rec = await secGetStrict(env, CB_KEY);
  if (!rec.ok) return { status: 503, body: { ok: false, error: "Couldn't read the cloud browser just now (the database didn't answer). It closes by itself after 20 minutes without use." } };
  const sid = cbSid(rec.value?.session_id);
  if (!sid) return { status: 200, body: { ok: true, on: false } };
  if (c && !(await cbClose(env, c, sid))) return { status: 502, body: { ok: false, on: true, error: "Cloudflare didn't close it just now. Try again, or leave it: it closes by itself after 20 minutes without use." } };
  if (!(await clPut(env, { closed_at: new Date().toISOString(), why: "closed" }, CB_KEY))) return { status: 503, body: { ok: false, error: "It's closed, but Command couldn't note that just now. Refresh in a minute." } };
  await audit(env, { actor: "Owner", action: "cloud_browser_closed", target_type: "browser", target_id: sid, summary: "Closed the cloud browser" }).catch(() => {});
  return { status: 200, body: { ok: true, on: false } };
}
async function cbRoute(p, m, body, env) {
  let r = null;
  if (p === "/cloud-browser" && m === "GET") r = await cbStatus(env);
  else if (p === "/cloud-browser" && m === "POST") r = await cbOpen(env, body || {});
  else if (p === "/cloud-browser" && m === "DELETE") r = await cbStop(env);
  else return json({ ok: false, error: "Not found" }, 404);
  return json(r.body, r.status);
}
