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
async function brVerify(env, token, wf = "studio-bridge.yml") {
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
  // v305 (red team R25): the workflow must be the one on main exactly, not any branch whose name starts with "main"
  // (main-x, mainline), so only code merged to main can write into Command; a token naming another triggering ref is refused too.
  if (claims.iss !== BR_ISS || claims.aud !== "studio-command" || !(claims.exp > now) || claims.repository !== repo || claims.workflow_ref !== repo + "/.github/workflows/" + wf + "@refs/heads/main" || (claims.ref != null && claims.ref !== "refs/heads/main")) throw new Error("not allowed");
  return claims;
}
async function brPublic(request, env, url) {
  const J = (o, s = 200) => Response.json(o, { status: s, headers: { "Cache-Control": "no-store" } });
  const i = await instGet(env).catch(() => ({}));
  if (i.custom) return J({ error: "Not available." }, 404);
  const p = url.pathname.replace(/^\/api\/v1\/bridge/, "");
  // v298 lead import has its own workflow; each workflow can only reach its own door.
  try { await brVerify(env, (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""), p === "/leads" ? "lead-import.yml" : "studio-bridge.yml"); } catch (e) { return J({ error: "Not allowed." }, 401); }
  if (p === "/leads" && request.method === "POST") {
    const raw = await request.text().catch(() => "");
    if (raw.length > 4e5) return J({ error: "Too large." }, 413);
    let b = {}; try { b = JSON.parse(raw); } catch { return J({ error: "Bad JSON." }, 400); }
    try { return J(await brImportLeads(env, b)); } catch (e) { return J({ ok: false, error: "Couldn't save the leads, try again." }, 503); }
  }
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

// v298 Lead import: Duet's lead-research saves each batch as leads/inbox/<name>.json in the repo; the lead-import
// workflow posts it here. Each lead joins the prospect list like a hunted one (status to_send), so the call sheet,
// packs and the one-email-a-day rule all apply. An email is kept only with the page where the business
// published it (the same consent rule as the finder); otherwise the lead is call-only. Duplicates are skipped.
var BR_LEAD_MAX = 100;
function brClean(v, n) { const t = String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").trim(); return t ? t.slice(0, n) : null; }
function brPhoneKey(p) { const d = String(p || "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-9) : ""; }
async function brImportLeads(env, b) {
  const list = Array.isArray(b?.leads) ? b.leads : Array.isArray(b) ? b : null;
  if (!list) return { ok: false, error: "Send {\"leads\": [...]}." };
  if (list.length > BR_LEAD_MAX) return { ok: false, error: "At most " + BR_LEAD_MAX + " leads per file." };
  const batch = brClean(b.batch, 80) || "duet";
  const have = await select(env, "agent_prospects", "select=business_name,website,email,phone&order=created_at.desc&limit=5000");
  if (!Array.isArray(have)) throw new Error("read failed");
  const names = new Set(), sites = new Set(), mails = new Set(), phones = new Set();
  const remember = (r) => {
    if (r.business_name) names.add(String(r.business_name).toLowerCase().replace(/[^a-z0-9]+/g, ""));
    if (r.website) sites.add(siteKey(r.website));
    if (r.email) mails.add(String(r.email).toLowerCase());
    const pk = brPhoneKey(r.phone); if (pk) phones.add(pk);
  };
  have.forEach(remember);
  const res = { ok: true, batch, added: 0, duplicates: 0, skipped: 0, call_only: 0, with_email: 0, problems: [] };
  for (const raw of list) {
    const name = brClean(raw?.business_name || raw?.name, 200);
    const phone = brClean(raw?.phone, 40);
    let web = brClean(raw?.website, 300);
    if (web && !/^https?:\/\//i.test(web)) web = "https://" + web;
    if (web && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(web)) web = null;
    if (!name || (!phone && !web)) { res.skipped++; if (res.problems.length < 5) res.problems.push((name || "A lead") + ": needs a name and a phone or website"); continue; }
    let email = brClean(raw?.email, 200);
    if (email) email = email.toLowerCase();
    const src = brClean(raw?.email_source_url, 400);
    if (email && (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) || !src || !/^https?:\/\//i.test(src))) email = null;
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, ""), sk = web ? siteKey(web) : "", pk = brPhoneKey(phone);
    if (names.has(key) || (sk && sites.has(sk)) || (email && mails.has(email)) || (pk && phones.has(pk))) { res.duplicates++; continue; }
    const row = {
      business_name: name, website: web ? sk : null, phone, email, email_source_url: email ? src : null,
      consent_basis: email ? "Published by the business at " + src + ", found by lead research (" + batch + ")." : null,
      instagram: brClean(raw?.instagram, 200), location: brClean(raw?.location, 200), niche: brClean(raw?.niche, 60), vertical: brClean(raw?.niche, 60),
      decision_maker: brClean(raw?.decision_maker || raw?.owner, 120), leak: brClean(raw?.leak || raw?.gap, 400), evidence: brClean(raw?.evidence || raw?.notes, 800),
      source: "lead_research", source_url: brClean(raw?.source_url, 400), status: "to_send",
    };
    if (typeof raw?.google_rating === "number") row.google_rating = raw.google_rating;
    if (Number.isInteger(raw?.google_reviews)) row.google_reviews = raw.google_reviews;
    await insert(env, "agent_prospects", [row]);
    remember(row);
    res.added++;
    if (email) res.with_email++; else res.call_only++;
  }
  if (res.added) await notify(env, "\ud83d\udce5 <b>" + res.added + " new lead" + (res.added === 1 ? "" : "s") + " from lead research</b> (" + esc(batch) + "): " + res.with_email + " with a published email, " + res.call_only + " call-only." + (res.duplicates ? " " + res.duplicates + " already on your list." : "")).catch(() => {});
  return res;
}
