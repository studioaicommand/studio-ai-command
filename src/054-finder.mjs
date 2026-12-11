// v156 Ideal-client finder. The owner describes who they'd love to work with; Command researches real people and
// organisations on the public web, scores how well each fits (with the reason and the page it saw), and drafts a
// short, personal hello for each one. Nothing is ever sent by itself:
//   - social messages (LinkedIn, Instagram, Facebook) are copied and sent by the owner or their team, by hand;
//   - an email only goes to an address the organisation published, after the owner approves it in Approvals or on
//     Telegram, through their own GoHighLevel, with who it's from and an easy way to say no (Spam Act).
// Anyone marked "not interested" or "don't contact" is never suggested again.
var FINDER_MAX_ITEMS = 300;
var FINDER_SAVE_TOOL = {
  name: "save_matches",
  description: "Save the people and organisations you found that fit the ideal client.",
  input_schema: { type: "object", properties: { matches: { type: "array", items: { type: "object", properties: {
    name: { type: "string", description: "The person's full name, or the organisation's name if no person is named publicly." },
    organisation: { type: "string", description: "Their company or organisation (empty if an individual)." },
    role: { type: "string", description: "Their role or title as published (empty if unknown)." },
    kind: { type: "string", enum: ["person", "organisation"] },
    location: { type: "string" },
    why: { type: "string", description: "Two plain sentences on why they fit, naming the specific thing you saw (a program they run, a post, a job ad, an event, a value they publish)." },
    evidence_url: { type: "string", description: "The exact public page you saw it on." },
    evidence_date: { type: "string", description: "The date shown on that page for the thing you saw (YYYY-MM-DD or YYYY-MM). Empty only if the page shows no date." },
    score: { type: "integer", description: "1 to 100: how well they fit the ideal client and how likely a warm reply is." },
    email: { type: ["string", "null"], description: "A business email the organisation itself published (null if none). Never guess or build one." },
    email_source_url: { type: ["string", "null"], description: "The public page that shows that email." },
    linkedin: { type: ["string", "null"] }, instagram: { type: ["string", "null"] }, facebook: { type: ["string", "null"] }, website: { type: ["string", "null"] }, phone: { type: ["string", "null"], description: "A business phone number they published." },
    best_channel: { type: "string", enum: ["email", "linkedin", "instagram", "facebook", "phone", "website_form"] },
    hello: { type: "string", description: "The first message for the best channel, written as the owner. Under 450 characters (LinkedIn under 300)." },
    subject: { type: "string", description: "Email subject if best_channel is email (short, specific, no hype). Otherwise empty." }
  }, required: ["name", "kind", "why", "evidence_url", "score", "best_channel", "hello"] } } }, required: ["matches"] }
};
function finderClean(x) {
  const s = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const url = (v) => { const t = s(v, 400); try { const u = new URL(t); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; } };
  const email = (v) => { const t = s(v, 160).toLowerCase(); return /^[^\s@<>()]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? t : null; };
  return { name: s(x.name, 100), organisation: s(x.organisation, 120), role: s(x.role, 100), kind: x.kind === "person" ? "person" : "organisation", location: s(x.location, 80), why: s(x.why, 600), evidence_url: url(x.evidence_url), evidence_date: (String(x.evidence_date || "").match(/^\d{4}-\d{2}(-\d{2})?/) || [""])[0], score: Math.max(1, Math.min(100, Math.round(+x.score || 0))), email: email(x.email), email_source_url: url(x.email_source_url), linkedin: url(x.linkedin), instagram: url(x.instagram), facebook: url(x.facebook), website: url(x.website), phone: s(x.phone, 30) || null, best_channel: ["email", "linkedin", "instagram", "facebook", "phone", "website_form"].includes(x.best_channel) ? x.best_channel : "linkedin", hello: s(x.hello, 900), subject: s(x.subject, 120) };
}
// Lines a first message must never contain (prices, links, hype, AI tells, dashes, fake familiarity).
function finderProblems(m) {
  const t = String(m.hello || "") + " " + String(m.subject || "");
  const p = [];
  if (!m.hello || m.hello.length < 40) p.push("too short");
  if (/\$\s?\d|\b(price|pricing|per month|discount|limited time|act now|guarantee[ds]?|10x|skyrocket|game.?changer)\b/i.test(t)) p.push("mentions price or hype");
  if (/https?:\/\/|www\./i.test(m.hello)) p.push("has a link");
  if (/[—–]|\s-\s/.test(t)) p.push("has a dash");
  if (/(hope this (message )?finds you|came across your profile|wanted to reach out|\belevate\b|\bleverage\b|\bseamless(ly)?\b|\bsynerg)/i.test(t)) p.push("sounds like a template");
  if (/\b(as we (discussed|spoke)|as promised|following up on our call)\b/i.test(t)) p.push("fake familiarity");
  if (m.best_channel === "linkedin" && m.hello.length > 300) p.push("too long for LinkedIn");
  if (m.hello.length > 600) p.push("too long");
  return p;
}
// v158 Check each match the way a person would before contacting them: the email really is on the page it came from
// (or their own contact page), the page they were found on still exists, and they aren't already in the CRM or the
// outreach list (so nobody gets a cold hello after we've already been talking).
var FINDER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
async function finderPage(u) {
  if (!u) return { ok: false, status: 0, text: "" };
  try {
    const r = await fetch(u, { headers: { "User-Agent": FINDER_UA, Accept: "text/html,*/*" }, redirect: "follow", signal: AbortSignal.timeout(8e3) });
    const t = /text|html|json/.test(r.headers.get("content-type") || "text/html") ? (await r.text()).slice(0, 4e5) : "";
    return { ok: r.ok, status: r.status, text: t.replace(/&#64;|&#x40;|\[at\]|\(at\)/gi, "@").toLowerCase() };
  } catch { return { ok: false, status: 0, text: "" }; }
}
async function finderVerify(env, m, ctx) {
  const notes = [];
  // the page they were found on: a page that's gone (404/410) means the reason to write may be stale
  const ev = await finderPage(m.evidence_url);
  if (ev.status === 404 || ev.status === 410) return { drop: "the page it was found on is gone" };
  // email: must be printed on its source page, their website, or the website's contact page
  if (m.email) {
    let found = false;
    for (const u of [...new Set([m.email_source_url, m.evidence_url, m.website, m.website && new URL("/contact", m.website).href, m.website && new URL("/contact-us", m.website).href].filter(Boolean))].slice(0, 4)) {
      const pg = u === m.evidence_url ? ev : await finderPage(u);
      if (pg.text.includes(m.email)) { found = true; m.email_source_url = u; break; }
    }
    if (!found) { notes.push("email not found on their pages, removed"); m.email = null; m.email_source_url = null; }
  }
  // already known? (GoHighLevel contact, or a business already in the outreach list)
  const host = (v) => { try { return new URL(v).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const h = host(m.website);
  if (m.email && ctx.ghl) {
    const c = await findByEmail(env, m.email).catch(() => null);
    if (c && c.id) return { known: "already a contact in GoHighLevel" };
  }
  if ((m.email && ctx.emails.has(m.email)) || (h && ctx.hosts.has(h))) return { known: "already in your outreach list" };
  return { notes };
}
function finderKey(m) { return (String(m.name || "") + "|" + String(m.organisation || "")).toLowerCase().replace(/[^a-z0-9|]+/g, ""); }
async function finderLoad(env) {
  const v = (await secGet(env, "finder").catch(() => null)) || {};
  return { profile: v.profile || null, items: Array.isArray(v.items) ? v.items : [], suppressed: Array.isArray(v.suppressed) ? v.suppressed : [], runs: Array.isArray(v.runs) ? v.runs : [], weekly: v.weekly !== false && !!v.profile, last_weekly: v.last_weekly || null };
}
async function finderSave(env, f) {
  f.items = f.items.slice(-FINDER_MAX_ITEMS);
  f.suppressed = f.suppressed.slice(-2000);
  f.runs = f.runs.slice(-20);
  await secPut(env, "finder", f);
}
function finderProfileText(pr) {
  return [pr.who && "WHO: " + pr.who, pr.where && "WHERE: " + pr.where, pr.signals && "GOOD SIGNS: " + pr.signals, pr.avoid && "AVOID: " + pr.avoid].filter(Boolean).join("\n");
}
async function finderRun(env, { count = 10, by = "Command" } = {}) {
  const f = await finderLoad(env);
  if (!f.profile || !f.profile.who) throw new Error("Describe your ideal client first.");
  const i = await instGet(env).catch(() => ({}));
  const brief = (i.custom ? await instBrief(env, i).catch(() => "") : BUSINESS_BRIEF);
  const seen = new Set([...f.items.map(finderKey), ...f.suppressed]);
  const skipNames = f.items.slice(-120).map((x) => x.name + (x.organisation ? " (" + x.organisation + ")" : "")).join("; ").slice(0, 3000);
  const n = Math.max(3, Math.min(15, Math.round(+count || 10)));
  const learned = await examplesBlock(env, { scopes: ["finder", "dm"], dept: "head_of_sales", query: f.profile.who, n: 2 }).catch(() => "");
  const u = wsdUsage();
  const who = i.owner_first || "the owner", biz = i.business_name || "the business";
  const out = await wsdAsk(env, u, "smart", {
    max_tokens: 6000,
    system: `You research ideal clients for ${biz}${i.industry ? " (" + i.industry + ")" : ""}${i.location ? ", based in " + i.location : ""}, and draft a first hello from ${who} to each one.
Only real people and organisations you actually saw on public web pages in this search. Never invent a person, a role, an email, a quote or an event. If you can't confirm something, leave it out.
Contact details: only what they published themselves for their work (a business email on their own site or listing, a public LinkedIn, Instagram or Facebook page). Never a personal email, never one you built or guessed.
Score honestly: a strong, specific fit with a clear reason scores 75 or more; a weak or generic fit scores under 50.

HOW THE HELLO SOUNDS (this matters most):
- Written as ${who} from ${biz}, the way they'd type it to another person. Contractions, short sentences, plain words.
- Fresh reasons only: the thing you saw should be from the last 6 months (check the date on the page and give it as evidence_date). Never call something "new", "just opened" or "recent" unless the page dates it within 6 months. Anything over a year old isn't a reason to write.
- It's about THEM: open with the one specific, real thing you saw (their program, a post, a job ad, an event, something they published). If there's nothing specific, don't include that match.
- Who it's from, once and short. One easy, low-pressure question about them or their work. An easy out ("No worries if not.").
- Never prices, packages, discounts, links, hype, flattery you can't back up, health or results claims, or fake familiarity.
- No dashes of any kind, no "hope this finds you well", no "came across your profile", no "reach out", no "leverage", no "elevate". At most one emoji.
- Under 450 characters; LinkedIn under 300. Every hello opens differently.
- For an email: a short, specific subject (no hype), and the same rules. It will be sent with who it's from and a one-line opt out, so don't add a signature or an unsubscribe line.

ABOUT ${biz.toUpperCase()} (what they offer, in their words):
${String(brief).slice(0, 4000)}
${learned ? String(learned).slice(0, 3000) : ""}${await voiceText(env).catch(() => "")}`,
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: Math.min(20, n + 6), user_location: { type: "approximate", country: "AU", timezone: "Australia/Brisbane" } }, FINDER_SAVE_TOOL],
    messages: [{ role: "user", content: `Find up to ${n} new people or organisations who fit this ideal client:
${finderProfileText(f.profile)}

Already on the list (don't repeat them): ${skipNames || "none yet"}

Prefer decision makers (the person who would actually say yes). For each one, say why they fit, the page you saw, how to reach them and the best first channel, then write the hello. Then call save_matches.` }]
  }, "save_matches", "Now call save_matches with the people and organisations you found (only real ones you saw).");
  await wsdLog(env, u, "finder_run").catch(() => {});
  const now = new Date().toISOString(), added = [], dropped = [], known = [];
  const pros = await select(env, "agent_prospects", "select=email,website&limit=5000").catch(() => []);
  const vctx = { ghl: typeof enabled === "function" ? enabled(env) : !!env.GHL_TOKEN, emails: new Set(pros.map((r) => String(r.email || "").toLowerCase()).filter(Boolean)), hosts: new Set(pros.map((r) => { try { return new URL(/^https?:/.test(r.website || "") ? r.website : "https://" + r.website).hostname.replace(/^www\./, ""); } catch { return ""; } }).filter(Boolean)) };
  for (const raw of (out.matches || []).slice(0, n + 5)) {
    const m = finderClean(raw);
    if (!m.name || !m.evidence_url || m.score < 40) { dropped.push((m.name || "?") + ": weak or no source"); continue; }
    const age = m.evidence_date ? (Date.now() - Date.parse(m.evidence_date.length === 7 ? m.evidence_date + "-01" : m.evidence_date)) / 864e5 : null;
    if (age != null && age > 365) { dropped.push(m.name + ": the reason to write is over a year old"); continue; }
    if (age != null && age > 183 && /\b(new|just (opened|launched)|recently|congrat)/i.test(m.hello)) m.hello_flag = "Says it's new, but the page is from " + m.evidence_date;
    const k = finderKey(m);
    if (seen.has(k)) continue;
    seen.add(k);
    const v = await finderVerify(env, m, vctx).catch(() => ({ notes: [] }));
    if (v.drop) { dropped.push(m.name + ": " + v.drop); continue; }
    if (v.known) { known.push(m.name + ": " + v.known); f.suppressed.push(k); continue; }
    m.checks = v.notes && v.notes.length ? v.notes : ["page checked"].concat(m.email ? ["email seen on their page"] : []);
    if (m.best_channel === "email" && !m.email) m.best_channel = m.linkedin ? "linkedin" : m.instagram ? "instagram" : m.facebook ? "facebook" : m.phone ? "phone" : "website_form";
    const probs = finderProblems(m).concat(m.hello_flag ? ["calls old news new"] : []);
    delete m.hello_flag;
    added.push({ id: crypto.randomUUID().slice(0, 10), ...m, problems: probs, status: probs.length ? "needs_edit" : "new", found_at: now, by });
  }
  added.sort((a, b) => b.score - a.score);
  f.items.push(...added);
  f.runs.push({ at: now, by, asked: n, added: added.length, dropped: dropped.length, known: known.length });
  await finderSave(env, f);
  return { added: added.length, items: added, dropped: dropped.length, known: known.length, known_names: known.slice(0, 10), dropped_names: dropped.slice(0, 10) };
}
// Weekly (Monday morning, Brisbane time): a fresh batch for the owner to look over, if they've switched it on.
async function finderWeekly(env) {
  const i = await instGet(env).catch(() => ({}));
  if (!(i.modules && i.modules.finder)) return CRON_NOT_DUE;
  const t = brisbaneNow();
  if (t.dow !== 1 || t.hour < 7 || t.hour > 10) return CRON_NOT_DUE;
  const f = await finderLoad(env);
  if (!f.profile || !f.weekly) return CRON_NOT_DUE;
  const today = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 10);
  if (f.last_weekly === today) return CRON_NOT_DUE;
  await secPut(env, "finder", { ...(await secGet(env, "finder").catch(() => null) || {}), last_weekly: today });
  const r = await finderRun(env, { count: Math.max(5, Math.min(15, +f.profile.count || 10)), by: "Weekly" });
  if (r.added) await notify(env, "🎯 <b>" + r.added + " new ideal client" + (r.added === 1 ? "" : "s") + " found</b>\n" + r.items.slice(0, 5).map((x) => "• " + String(x.name).replace(/[<>&]/g, "") + (x.organisation ? " (" + String(x.organisation).replace(/[<>&]/g, "") + ")" : "") + ", fit " + x.score).join("\n") + "\nEach one has a personal hello ready. Have a look in Ideal clients. Nothing is sent without you.").catch(() => {});
  return { added: r.added };
}
async function finderRoute(p, m, body, env, request) {
  const seg = p.split("/").filter(Boolean);
  if (seg[0] !== "finder") return null;
  const i = await instGet(env).catch(() => ({}));
  if (!(i.modules && i.modules.finder)) return json({ ok: false, error: "The ideal-client finder is switched off. Turn it on in Settings › Brand & features." }, 404);
  const actor = decodeURIComponent((request.headers.get("x-sf-member") || "").split("|")[2] || "") || i.owner_first || "Owner";
  const f = await finderLoad(env);
  if (p === "/finder" && m === "GET") {
    const order = { new: 0, needs_edit: 1, approved: 2, contacted: 3, replied: 4, skipped: 5 };
    return json({ ok: true, profile: f.profile, weekly: f.weekly, runs: f.runs.slice(-5), items: f.items.slice().sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || b.score - a.score).slice(0, 200), counts: f.items.reduce((a, x) => (a[x.status] = (a[x.status] || 0) + 1, a), {}) });
  }
  if (p === "/finder/profile" && m === "POST") {
    const s = (v, n) => String(v == null ? "" : v).replace(/[\r\n]+/g, " ").trim().slice(0, n);
    const pr = { who: s(body.who, 500), where: s(body.where, 200), signals: s(body.signals, 400), avoid: s(body.avoid, 300), count: Math.max(5, Math.min(15, Math.round(+body.count || 10))) };
    if (pr.who.length < 10) return json({ ok: false, error: "Describe your ideal client in a sentence or two (who they are and what they need)." }, 400);
    const cur = (await secGet(env, "finder").catch(() => null)) || {};
    await secPut(env, "finder", { ...cur, profile: pr, weekly: body.weekly == null ? cur.weekly !== false : !!body.weekly });
    return json({ ok: true, profile: pr });
  }
  if (p === "/finder/suggest" && m === "POST") {
    const brief = (i.custom ? await instBrief(env, i).catch(() => "") : BUSINESS_BRIEF);
    const u = wsdUsage();
    const TOOL = { name: "save_profile", description: "Save the suggested ideal client.", input_schema: { type: "object", properties: { who: { type: "string" }, where: { type: "string" }, signals: { type: "string" }, avoid: { type: "string" } }, required: ["who", "where", "signals", "avoid"] } };
    const out = await wsdAsk(env, u, "fast", { max_tokens: 800, system: "You help a small business owner describe their ideal client clearly, so research can find real people who fit. Plain words, specific, no jargon.", tools: [TOOL], messages: [{ role: "user", content: "From this business, suggest the ideal client: who they are (role, kind of organisation or person, size), where (region), good signs to look for in public (what they post, run or publish), and who to avoid. One or two sentences each.\n\n" + String(brief).slice(0, 4000) }] }, "save_profile");
    await wsdLog(env, u, "finder_suggest").catch(() => {});
    return json({ ok: true, suggestion: { who: String(out.who || "").slice(0, 500), where: String(out.where || "").slice(0, 200), signals: String(out.signals || "").slice(0, 400), avoid: String(out.avoid || "").slice(0, 300) } });
  }
  if (p === "/finder/run" && m === "POST") {
    if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "The AI isn't connected yet." }, 503);
    if (!f.profile || !f.profile.who) return json({ ok: false, error: "Describe your ideal client first." }, 400);
    if (await aiBackgroundPaused(env).catch(() => false)) return json({ ok: false, error: "The AI team's background work is paused right now (plan limit or trial), so research can't run. Talk to Studio Flow." }, 409);
    const r = await finderRun(env, { count: body.count, by: actor });
    await audit(env, { actor, action: "finder_run", target_type: "finder", target_id: "", summary: `Ideal-client finder: ${r.added} new match${r.added === 1 ? "" : "es"} found` }).catch(() => {});
    return json({ ok: true, ...r });
  }
  const it = f.items.find((x) => x.id === seg[1]);
  if (!it) return json({ ok: false, error: "Not found." }, 404);
  if (seg[2] === "edit" && m === "POST") {
    const before156 = it.hello;
    if (body.hello != null) it.hello = String(body.hello).trim().slice(0, 900);
    // learn from the owner's own wording (only real edits, not a re-save)
    if (before156 && it.hello && before156 !== it.hello && it.hello.length > 30) await exSave(env, { kind: "edited", type: "finder", scope: "finder", dept: "head_of_sales", title: "Ideal-client hello to " + it.name, before: before156, after: it.hello }).catch(() => {});
    if (body.subject != null) it.subject = String(body.subject).trim().slice(0, 120);
    it.problems = finderProblems(it);
    if (["new", "needs_edit"].includes(it.status)) it.status = it.problems.length ? "needs_edit" : "new";
    it.updated_at = new Date().toISOString();
    await finderSave(env, f);
    return json({ ok: true, item: it });
  }
  if (seg[2] === "status" && m === "POST") {
    const st = String(body.status || "");
    if (!["contacted", "replied", "skipped", "dnc", "new"].includes(st)) return json({ ok: false, error: "Unknown status." }, 400);
    if (st === "dnc") { it.status = "skipped"; it.dnc = true; f.suppressed.push(finderKey(it)); if (it.email) f.suppressed.push("email:" + it.email); }
    else it.status = st;
    if (st === "replied" && it.hello) await exSave(env, { kind: "worked", type: "finder", scope: "finder", dept: "head_of_sales", title: "Ideal-client hello to " + it.name + (it.organisation ? " (" + it.organisation + ")" : "") + " got a reply", text: it.hello, note: [it.best_channel, it.role, String(it.why || "").slice(0, 120)].filter(Boolean).join(", ") }).catch(() => {});
    if (st === "contacted") it.contacted_at = new Date().toISOString();
    it.updated_at = new Date().toISOString();
    await finderSave(env, f);
    return json({ ok: true, item: it });
  }
  if (seg[2] === "email" && m === "POST") {
    if (!it.email) return json({ ok: false, error: "They haven't published an email, so this one is a message you send yourself." }, 400);
    if (it.dnc || f.suppressed.includes("email:" + it.email)) return json({ ok: false, error: "They asked not to be contacted." }, 400);
    const subject = String(body.subject ?? it.subject ?? "").trim().slice(0, 120), hello = String(body.hello ?? it.hello ?? "").trim().slice(0, 1500);
    const probs = finderProblems({ ...it, hello, subject, best_channel: "email" });
    if (subject.length < 3 || probs.length) return json({ ok: false, error: subject.length < 3 ? "Add a short subject." : "Fix this first: " + probs.join(", ") + "." }, 400);
    const pend = await select(env, "team_actions", "type=eq.finder_email&status=eq.pending&select=params&limit=200").catch(() => null);
    if (!pend) return json({ ok: false, error: "Couldn't check what's already waiting. Try again in a minute." }, 503);
    if (pend.some((a) => a.params && a.params.finder_id === it.id)) return json({ ok: false, error: "This email is already waiting for approval." }, 400);
    const [row] = await insert(env, "team_actions", [{ department: "head_of_sales", type: "finder_email", title: ("Email " + it.name + (it.organisation ? " (" + it.organisation + ")" : "")).slice(0, 200), reason: ("Ideal-client finder, fit " + it.score + ": " + it.why).slice(0, 500), params: { finder_id: it.id, email: it.email, first_name: it.kind === "person" ? String(it.name).split(" ")[0] : "", org: it.organisation || it.name, subject, body: hello, source_url: it.email_source_url || it.evidence_url }, status: "pending" }]);
    it.status = "approved"; it.subject = subject; it.hello = hello; it.action_id = row && row.id; it.updated_at = new Date().toISOString();
    await finderSave(env, f);
    await notify(env, "📨 <b>Email ready for your OK</b>\nTo " + String(it.name).replace(/[<>&]/g, "") + (it.organisation ? " (" + String(it.organisation).replace(/[<>&]/g, "") + ")" : "") + "\nSubject: " + subject.replace(/[<>&]/g, "") + "\n\n" + hello.replace(/[<>&]/g, "") + "\n\nApprove it in Approvals (or tap below when the approvals list comes through).").catch(() => {});
    return json({ ok: true, action_id: row && row.id, item: it });
  }
  return null;
}
// Runs when the owner approves a finder email: add them to their GoHighLevel (tagged), then send from it.
async function finderSendEmail(env, p) {
  await instGet(env).catch(() => null); // makes sure the email is built in the client's own name
  const f = await finderLoad(env);
  if (f.suppressed.includes("email:" + p.email)) throw new Error("They asked not to be contacted.");
  const existing = await findByEmail(env, p.email).catch(() => null);
  const id = existing?.id || existing?.contacts?.[0]?.id || await upsertContact(env, { email: p.email, firstName: p.first_name || undefined, tags: ["ideal-client-finder"], source: "Ideal-client finder" });
  if (!id) throw new Error("Couldn't add them to GoHighLevel. Is GoHighLevel connected?");
  if (existing) await addTags(env, id, ["ideal-client-finder"]).catch(() => {});
  await addNote(env, id, "Ideal-client finder: emailed after the owner approved it. Published email source: " + (p.source_url || "n/a")).catch(() => {});
  const r = await sendEmail(env, id, p.subject, brandedEmail({ body: p.body, origin: env.STUDIO_PUBLIC_ORIGIN, cold: true, businessName: p.org || "" }));
  const ff = await finderLoad(env);
  const it = ff.items.find((x) => x.id === p.finder_id);
  if (it) { it.status = "contacted"; it.contacted_at = new Date().toISOString(); it.ghl_contact_id = id; await finderSave(env, ff); }
  return r;
}
