// v156: Ideal-client finder on a client's own Command. Research and drafts only; emails go out only after the owner says yes,
// only to published addresses, through their own GoHighLevel; never suggest anyone marked don't contact.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [] };
const tg = [], asks = [], ghl = [];
let seq = 0, MATCHES = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|neq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : m[1] === "neq" ? String(r[k] ?? "") !== m[2] : String(r[k] ?? "") >= m[2]; });
const ctx = { waitUntil() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("leadconnectorhq.com")) { ghl.push({ m, u, body }); if (u.includes("/contacts/search/duplicate")) return Response.json({ contact: null }); if (u.includes("/contacts/upsert")) return Response.json({ contact: { id: "c-new" } }); return Response.json({ messageId: "msg1", conversationId: "cv1" }); }
  if (u.includes("api.anthropic.com")) { asks.push(body); const names = (body.tools || []).map((t) => t.name);
    if (names.includes("save_matches")) return Response.json({ content: [{ type: "tool_use", id: "t1", name: "save_matches", input: { matches: MATCHES } }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 10 } });
    if (names.includes("save_profile")) return Response.json({ content: [{ type: "tool_use", id: "t2", name: "save_profile", input: { who: "HR and wellbeing leads at mid-size companies", where: "Sydney", signals: "Run staff wellbeing programs", avoid: "Sole traders" } }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
    if (names.includes("qa_check") || names.includes("check_message")) return Response.json({ content: [{ type: "tool_use", id: "t3", name: names[0], input: { ok: true, pass: true, score: 9, problems: [], issues: [] } }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  if (u.startsWith("https://acme.example/contact")) return new Response("<p>Email us: wellbeing&#64;acme.example</p>", { headers: { "content-type": "text/html" } });
  if (u.startsWith("https://gone.example")) return new Response("Not found", { status: 404 });
  if (u.startsWith("https://fake.example")) return new Response("<p>Contact form only</p>", { headers: { "content-type": "text/html" } });
  if (/\.example\//.test(u)) return new Response("<p>About us</p>", { headers: { "content-type": "text/html" } });
  return Response.json({}); };
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc1", PUBLIC_ORIGIN: "https://client.test" };
const call = async (path, b) => { const r = await w.fetch(new Request("https://client.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };

await call("/api/v1/team/instance", { business_name: "Zen Academy", owner_name: "Tom Cronin", template: "fitness_wellness", apply_template: true, modules: {}, brief: "Meditation teacher training, Vedic meditation weekends, retreats and corporate meditation programs." });
let x = await call("/api/v1/team/instance");
assert(x.j.computed.modules.finder === true && x.j.computed.modules.outreach === false, "A client copy gets the ideal-client finder on, Studio's outreach stays off");
x = await call("/api/v1/team/finder");
assert(x.j.ok && x.j.profile === null && x.j.items.length === 0, "The finder starts empty");
DB.agent_prospects = [{ id: "p1", email: "", website: "known.example" }];
x = await call("/api/v1/team/finder/run", { count: 5 });
assert(x.s >= 400 && /ideal client first/.test(x.j.error), "It asks for the ideal client before researching");
x = await call("/api/v1/team/finder/suggest", {});
assert(x.j.ok && /wellbeing/.test(x.j.suggestion.who) && /Meditation teacher training/.test(JSON.stringify(asks.at(-1))), "Suggest it for me drafts the ideal client from their own business");
x = await call("/api/v1/team/finder/profile", { who: "HR and wellbeing leads at mid-size Australian companies", where: "Sydney and Melbourne", signals: "Staff wellbeing programs, burnout posts", avoid: "Sole traders", weekly: true });
assert(x.j.ok, "The owner saves their ideal client");

MATCHES = [
  { name: "Sarah Lee", organisation: "Acme Insurance", role: "Head of Wellbeing", kind: "person", location: "Sydney", why: "Acme runs a staff burnout program and Sarah posted about it last week.", evidence_url: "https://acme.example/wellbeing", score: 88, email: "wellbeing@acme.example", email_source_url: "https://acme.example/contact", linkedin: "https://linkedin.com/in/sarahlee", best_channel: "email", hello: "Hi Sarah, I saw Acme's burnout program on your wellbeing page and loved that it's run by your own people. I'm Tom from Zen Academy, we teach meditation to teams. Would a short session for your managers be useful? No worries if not.", subject: "Your team's burnout program" },
  { name: "Mark Chen", organisation: "Bright Co", role: "People Lead", kind: "person", why: "Bright Co is hiring a wellbeing coordinator.", evidence_url: "https://bright.example/jobs", score: 76, linkedin: "https://linkedin.com/in/markchen", best_channel: "email", hello: "Hi Mark, saw Bright Co is hiring a wellbeing coordinator. I'm Tom from Zen Academy, we run meditation for teams. Is staff calm something you're building into that role? No worries if not." },
  { name: "Pushy Pete", organisation: "Spam Ltd", kind: "person", why: "Big company.", evidence_url: "https://spam.example", score: 70, best_channel: "linkedin", linkedin: "https://linkedin.com/in/pete", hello: "Hope this finds you well — our program is only $499 per month, check https://zen.example now!" },
  { name: "No Source", kind: "organisation", why: "Seemed good", evidence_url: "", score: 90, best_channel: "linkedin", hello: "Hi there, I'm Tom from Zen Academy and I'd love to show you what we do for teams. No worries if not." },
  { name: "Made Up Mail", organisation: "Fake Co", kind: "person", why: "Fake Co runs a staff wellbeing week every spring.", evidence_url: "https://fake.example/wellbeing", website: "https://fake.example", score: 70, email: "boss@fake.example", email_source_url: "https://fake.example/about", best_channel: "email", subject: "Your wellbeing week", hello: "Hi there, I saw Fake Co runs a staff wellbeing week every spring. I'm Tom from Zen Academy. Is stress something your team talks about much? No worries if not." },
  { name: "Old News", organisation: "Gone Co", kind: "organisation", why: "Gone Co had a wellbeing program page.", evidence_url: "https://gone.example/program", score: 80, best_channel: "linkedin", linkedin: "https://linkedin.com/company/gone", hello: "Hi there, I saw Gone Co had a wellbeing program for staff. I'm Tom from Zen Academy. How did your team find it? No worries if not." },
  { name: "Known Lead", organisation: "Known Co", kind: "organisation", why: "Known Co is hiring a wellbeing coordinator.", evidence_url: "https://known.example/jobs", website: "https://www.known.example", score: 78, best_channel: "linkedin", linkedin: "https://linkedin.com/company/known", hello: "Hi there, I saw Known Co is hiring a wellbeing coordinator. I'm Tom from Zen Academy. What's prompting the new role? No worries if not." },
  { name: "Stale Hub", organisation: "Old Pilates", kind: "organisation", why: "Old Pilates opened a wellness hub.", evidence_url: "https://stale.example/hub", evidence_date: "2025-09-20", score: 82, best_channel: "linkedin", linkedin: "https://linkedin.com/company/old", hello: "Hi there, congrats on opening the wellness hub. I'm Tom from Zen Academy. How's the first stretch been? No worries if not." },
  { name: "Weak Fit", kind: "organisation", why: "Maybe", evidence_url: "https://weak.example", score: 20, best_channel: "linkedin", hello: "Hi there, I'm Tom from Zen Academy. Would you like to hear about our programs? No worries if not." }
];
x = await call("/api/v1/team/finder/run", { count: 5 });
assert(x.j.ok && x.j.added === 4 && x.j.dropped >= 3, "Research keeps real, sourced, decent fits and drops the unsourced and weak ones");
const sys = JSON.stringify(asks.at(-1).system);
assert(/Never invent a person/.test(sys) && /Never a personal email/.test(sys) && /No dashes/.test(sys) && /Meditation teacher training/.test(sys) && asks.at(-1).tools.some((t) => t.type === "web_search_20250305"), "The researcher works from the web, from their own business, with the no-made-up-people and tone rules");
x = await call("/api/v1/team/finder");
const sarah = x.j.items.find((i) => i.name === "Sarah Lee"), mark = x.j.items.find((i) => i.name === "Mark Chen"), pete = x.j.items.find((i) => i.name === "Pushy Pete");
assert(x.j.items[0].name === "Sarah Lee" && sarah.status === "new" && sarah.score === 88 && sarah.email === "wellbeing@acme.example", "Best fit first, with the reason, source and published email");
{ const all = DB.team_settings.find((r) => r.key === "finder").value.items; const fake = all.find((i) => i.name === "Made Up Mail");
  assert(fake && !fake.email && fake.best_channel !== "email" && /email not found/.test(fake.checks.join(" ")), "v158 An email the AI reported but that isn't on their pages is removed (never emailed)");
  assert(!all.some((i) => i.name === "Old News"), "v158 A lead whose page is gone (404) is dropped");
  assert(!all.some((i) => i.name === "Stale Hub"), "v158 A reason to write that's over a year old is dropped (no congratulating old news)");
  assert(/last 6 months/.test(JSON.stringify(asks.find((a) => (a.tools || []).some((t) => t.name === "save_matches")).system)), "v158 The researcher is told to use fresh, dated reasons");
  assert(!all.some((i) => i.name === "Known Lead") && DB.team_settings.find((r) => r.key === "finder").value.runs.at(-1).known === 1, "v158 Someone already in the outreach list isn't suggested again");
  assert(/email seen on their page/.test(sarah.checks.join(" ")) && sarah.email_source_url === "https://acme.example/contact", "v158 A real published email is confirmed on the page it came from");
  assert(asks.find((a) => (a.tools || []).some((t) => t.name === "save_matches")).tools[0].max_uses >= 10, "v158 Enough web searches for the batch"); }
assert(mark.best_channel === "linkedin" && !mark.email, "No published email means no email: it becomes a LinkedIn message to send by hand");
assert(pete.status === "needs_edit" && /price/.test(pete.problems.join()) && /link/.test(pete.problems.join()) && /dash/.test(pete.problems.join()) && /template/.test(pete.problems.join()), "A pushy, linky, dashed message is flagged to tweak");
x = await call("/api/v1/team/finder/" + pete.id + "/email", {});
assert(x.s === 400, "No email without a published address");
x = await call("/api/v1/team/finder/" + pete.id + "/edit", { hello: "Hi Pete, saw Spam Ltd's new team page. I'm Tom from Zen Academy and we teach meditation to busy teams. Is that on your radar this year? No worries if not." });
assert(x.j.item.status === "new" && !x.j.item.problems.length, "Once tweaked, it's ready");

// Nothing sends on its own.
const before = ghl.filter((g) => g.m === "POST").length;
x = await call("/api/v1/team/finder/" + sarah.id + "/email", { subject: "Your team's burnout program", hello: sarah.hello });
assert(x.j.ok && x.j.action_id, "Email for my OK makes an approval");
assert(ghl.filter((g) => g.m === "POST").length === before, "Nothing goes to GoHighLevel until the owner approves");
assert(tg.some((t) => /Email ready for your OK/.test(t) && /To Sarah Lee/.test(t) && /burnout program on your wellbeing page/.test(t)), "The owner sees the exact words on Telegram before saying yes");
x = await call("/api/v1/team/finder/" + sarah.id + "/email", {});
assert(x.s === 400, "The same email can't be queued twice");
const act = DB.team_actions.find((a) => a.type === "finder_email");
assert(act && act.status === "pending" && act.params.email === "wellbeing@acme.example", "The approval holds the published address");
tg.length = 0;
await call("/api/v1/telegram/webhook", { message: { chat: { id: 7 }, text: "/approvals" } }).catch(() => {});
x = await call("/api/v1/team/actions/" + act.id + "/approve", {});
assert(x.j.ok !== false, "The owner approves it");
const up = ghl.find((g) => g.u.includes("/contacts/upsert")), mail = ghl.find((g) => g.u.includes("/conversations/messages") && g.body && g.body.type === "Email");
assert(up && up.body.email === "wellbeing@acme.example" && up.body.tags.includes("ideal-client-finder"), "On approval they're added to the owner's GoHighLevel, tagged");
assert(mail && mail.body.contactId === "c-new" && /burnout program/.test(mail.body.subject) && /Not for you\? Just reply|no thanks/i.test(mail.body.html), "The email goes from their GoHighLevel with an easy way to say no");
x = await call("/api/v1/team/finder");
assert(x.j.items.find((i) => i.id === sarah.id).status === "contacted", "Sent emails show as contacted");
assert(!/Studio Flow|studioflowandsystems/i.test(mail.body.html + mail.body.subject) && /Zen Academy/.test(mail.body.html), "The email is in the client's name, never Studio Flow's");

// Don't contact: never suggested again.
x = await call("/api/v1/team/finder/" + mark.id + "/status", { status: "dnc" });
assert(x.j.ok && x.j.item.status === "skipped", "The owner marks someone don't contact");
MATCHES = [{ ...MATCHES[1] }, { name: "New Person", organisation: "Fresh Pty", kind: "person", why: "Runs a mindfulness week at Fresh.", evidence_url: "https://fresh.example", score: 81, best_channel: "linkedin", linkedin: "https://linkedin.com/in/new", hello: "Hi there, saw Fresh's mindfulness week. I'm Tom from Zen Academy, we teach meditation to teams. Would a guided session suit next year's week? No worries if not." }];
x = await call("/api/v1/team/finder/run", { count: 5 });
assert(x.j.added === 1 && x.j.items[0].name === "New Person", "Don't contact and people already on the list are never suggested again");
assert(/Mark Chen/.test(JSON.stringify(asks.at(-1).messages)), "The researcher is told who's already on the list");

// Learning: a hello that got a reply, and the owner's own edits, shape the next batch.
x = await call("/api/v1/team/finder");
const np = x.j.items.find((i) => i.name === "New Person");
await call("/api/v1/team/finder/" + np.id + "/status", { status: "contacted" });
x = await call("/api/v1/team/finder/" + np.id + "/status", { status: "replied" });
assert(x.j.item.status === "replied", "The owner marks that they replied");
MATCHES = [];
await call("/api/v1/team/finder/run", { count: 5 });
const sys2 = JSON.stringify(asks.at(-1).system);
assert(/GOT A REPLY/.test(sys2) && /Fresh's mindfulness week/.test(sys2) && /EDITED/.test(sys2) && /Spam Ltd's new team page/.test(sys2), "The next batch learns from what got a reply and from the owner's edits");

// Weekly batch (Monday morning Brisbane) with a heads-up.
tg.length = 0;
MATCHES = [{ name: "Monday Find", organisation: "Week Co", kind: "person", why: "Week Co posted about staff stress.", evidence_url: "https://week.example", score: 79, best_channel: "linkedin", linkedin: "https://linkedin.com/in/mon", hello: "Hi there, saw Week Co's post on staff stress. I'm Tom from Zen Academy, we teach meditation to teams. Is that something you're working on? No worries if not." }];
const RealDate = Date; const mon = RealDate.UTC(2026, 11, 6, 22, 30); // Mon 7 Dec 8:30am Brisbane
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [mon])); } static now() { return mon; } };
const waits = []; await w.scheduled({ scheduledTime: mon }, env, { waitUntil(p) { waits.push(p); } }); await Promise.all(waits);
globalThis.Date = RealDate;
assert(tg.some((t) => /1 new ideal client found/.test(t) && /Monday Find/.test(t) && /Nothing is sent without you/.test(t)), "Monday morning: a fresh batch and a heads-up");

const app = await (await w.fetch(new Request("https://client.test/app/app.js"), env, ctx)).text();
assert(/VIEWS\.finder/.test(app) && /Email for my OK/.test(app) && /finder: \['finder'\]/.test(app), "The app has the Ideal clients view");
new Function(app);
console.log("v156 ideal-client finder: all passed");
process.exit(0);
