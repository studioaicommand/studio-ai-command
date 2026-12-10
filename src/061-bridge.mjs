// v171 Claude bridge: Studio builds for interested leads are written by Ty's own Claude (his subscription, on a
// schedule) instead of the API. Command prepares each job (research, photos, the brief), a GitHub workflow carries the
// jobs to the Claude session and the finished pages back, and Command finishes them (link, email, Telegram).
// The workflow proves who it is with GitHub's signed OIDC token, so no extra secret is needed. Studio's Command only.
// If a job isn't delivered within the backup window (default 90 minutes), Command builds it itself with the API.
var BR_QUEUE = "sb_claude_queue";
var BR_ISS = "https://token.actions.githubusercontent.com";
async function brQueue(env) { const v = await secGet(env, BR_QUEUE).catch(() => null); return Array.isArray(v?.items) ? v.items : []; }
async function brSave(env, items) { await secPut(env, BR_QUEUE, { items: items.slice(-40) }); }
async function brEnqueue(env, it) { const q = (await brQueue(env)).filter((x) => x.slug !== it.slug); q.push({ ...it, at: new Date().toISOString() }); await brSave(env, q); }
function brB64(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
async function brJwks() {
  const c = globalThis.__sfGhJwks;
  if (c && Date.now() - c.at < 36e5) return c.keys;
  const r = await fetch(BR_ISS + "/.well-known/jwks", { signal: AbortSignal.timeout(1e4) });
  const j = await r.json();
  globalThis.__sfGhJwks = { at: Date.now(), keys: j.keys || [] };
  return j.keys || [];
}
// Check a GitHub Actions OIDC token: signature, issuer, audience, expiry, repository and the exact workflow.
async function brVerify(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("bad token");
  const head = JSON.parse(new TextDecoder().decode(brB64(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(brB64(parts[1])));
  if (head.alg !== "RS256") throw new Error("bad alg");
  const jwk = (await brJwks()).find((k) => k.kid === head.kid);
  if (!jwk) throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, brB64(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) throw new Error("bad signature");
  const repo = env.BRIDGE_REPO || "studioaicommand/studio-ai-command";
  const now = Math.floor(Date.now() / 1e3);
  if (claims.iss !== BR_ISS || claims.aud !== "studio-command" || !(claims.exp > now) || claims.repository !== repo || !String(claims.workflow_ref || "").startsWith(repo + "/.github/workflows/studio-bridge.yml@refs/heads/main")) throw new Error("not allowed");
  return claims;
}
async function brPublic(request, env, url) {
  const J = (o, s = 200) => Response.json(o, { status: s, headers: { "Cache-Control": "no-store" } });
  const i = await instGet(env).catch(() => ({}));
  if (i.custom) return J({ error: "Not available." }, 404);
  try { await brVerify(env, (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "")); } catch (e) { return J({ error: "Not allowed." }, 401); }
  const p = url.pathname.replace(/^\/api\/v1\/bridge/, "");
  if (p === "/queue" && request.method === "GET") {
    const q = await brQueue(env);
    const jobs = [];
    for (const it of q.slice(0, 5)) {
      const draft = await secGet(env, "sbuild_draft:" + it.slug).catch(() => null);
      if (draft) jobs.push({ slug: it.slug, name: it.name, queued_at: it.at, brief: sbBrief(draft) });
    }
    return J({ ok: true, rules: SB_RULES, reference_html: jobs.length ? ((SITE_DEMOS["playball-sunny-coast"] || {}).page || "") : "", jobs });
  }
  if (p === "/deliver" && request.method === "POST") {
    const raw = await request.text().catch(() => "");
    if (raw.length > 1.5e6) return J({ error: "Too large." }, 413);
    let b = {}; try { b = JSON.parse(raw); } catch { return J({ error: "Bad JSON." }, 400); }
    return J(await brDeliver(env, b));
  }
  return J({ error: "Not found." }, 404);
}
async function brDeliver(env, b) {
  const slug = String(b.slug || "");
  const q = await brQueue(env);
  const it = q.find((x) => x.slug === slug);
  if (!it) return { ok: false, error: "That job isn't waiting (already built, or built by the backup)." };
  const html = String(b.html || "").trim();
  if (!/^<!doctype html>/i.test(html) || !/<\/body>/i.test(html) || html.length < 4000) return { ok: false, error: "The page looks incomplete." };
  const draft = await secGet(env, "sbuild_draft:" + slug).catch(() => null);
  if (!draft) return { ok: false, error: "The job's brief is missing." };
  const r = await sbSave(env, slug, draft, html, { scores: null, applied: 0, summary: String(b.summary || "Written and checked in a Claude session.").slice(0, 600) }, 0, { by: "claude" });
  await brSave(env, (await brQueue(env)).filter((x) => x.slug !== slug));
  await brFinish(env, it, r, "Claude");
  return { ok: true, slug, url: r.url };
}
// After a page is ready (from Claude or the backup): link it to their pack, send the concept-ready email, tell Ty.
async function brFinish(env, it, r, by) {
  await secPut(env, "packbuild:" + it.token, { status: "done", at: new Date().toISOString(), cost_aud: r.cost_aud, slug: r.slug, studio: true, by });
  if (it.manual) {
    const cold = it.send ? await sbColdIntro(env, it, r).catch((e) => ({ error: String(e.message || e).slice(0, 120) })) : null;
    await notify(env, "\u2728 <b>Upgraded " + esc(it.name) + "</b> (by " + by + ", " + r.photos.real + " of their own photos" + (r.photos.concept ? " + " + r.photos.concept + " concept" : "") + ").\n" + esc(r.preview) + (cold ? "\n" + (cold.status === "done" ? "\u2709\uFE0F Cold intro sent to " + esc(it.p.email) + "." : cold.held ? "\u2709\uFE0F Cold intro goes out at 7am." : cold.skipped ? "No email sent: " + esc(cold.skipped) + "." : "Email failed: " + esc(cold.error || "unknown")) : "")).catch(() => {});
    return;
  }
  const act = await sbFollowup(env, { p: it.p, name: it.name, url: r.url }).catch(() => null);
  await notify(env, "\u{1F3E0} <b>" + esc(it.name) + " opened their Growth Pack, so their homepage concept is built</b> (by " + by + ", " + r.photos.real + " of their own photos" + (r.photos.concept ? " + " + r.photos.concept + " concept" : "") + (r.cost_aud ? ", $" + r.cost_aud.toFixed(2) : "") + ").\n" + esc(r.preview) + (act ? (act.status === "done" ? "\nThe “your concept is ready” email went to them automatically." : "\nThe “your concept is ready” email goes out automatically at 7am.") : "") + (it.p && it.p.phone ? "\nGood moment to call: " + esc(it.p.phone) : "")).catch(() => {});
}
// Backup: anything Claude hasn't delivered within the window is built by Command with the API (2 per run).
async function brBackup(env) {
  const bud = await sbBudget(env).catch(() => ({}));
  const win = Math.max(20, +bud.fallback_min || 90) * 6e4;
  // Claude runs hourly 7am to 8pm Brisbane: overnight requests wait for its morning runs, so the backup only acts 9am to 10pm.
  const h = brisbaneNow().hour;
  if (h < 9 || h >= 22) return 0;
  const q = await brQueue(env);
  const late = q.filter((x) => !x.manual && Date.now() - Date.parse(x.at || 0) > win).slice(0, 2);
  let n = 0;
  for (const it of late) {
    await brSave(env, (await brQueue(env)).filter((x) => x.slug !== it.slug));
    try { const r = await sbBuild(env, it.slug); await brFinish(env, it, r, "Command (backup)"); n++; }
    catch (e) { await secPut(env, "packbuild:" + it.token, { status: "failed", at: new Date().toISOString(), why: String(e.message).slice(0, 160) }).catch(() => {}); }
  }
  return n;
}
