// v162: Command works more like Claude. Reads web pages and runs code (with a safe fallback), reads attached files,
// checks its own numbers, and (owner only) works in the background, schedules jobs, researches in parallel, keeps
// playbooks and publishes private report pages.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }], team_actions: [], team_audit: [], team_memory: [], team_threads: [], team_messages: [], team_usage: [], team_reports: [], team_jobs: [] };
const reqs = [], heads = [], tg = [], research = [], checks = [];
let script = [], refuseBeta = false, checkSays = "OK";
const text = (t, stop = "end_turn") => Response.json({ content: [{ type: "text", text: t }], stop_reason: stop, usage: { input_tokens: 5, output_tokens: 5 } });
const use = (name, input) => Response.json({ content: [{ type: "tool_use", id: "t" + (++seq), name, input }], stop_reason: "tool_use", usage: { input_tokens: 5, output_tokens: 5 } });
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq)\.(.*)$/); return !m || String(r[k] ?? "") === m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body.system || "");
    if (/You check an assistant's reply/.test(sys)) { checks.push(body); return text(checkSays); }
    if (/careful researcher/.test(sys)) { research.push(body.messages[0].content); return text("Answer to: " + body.messages[0].content + "\nSources: https://example.com"); }
    const names = (body.tools || []).map((t) => t.name);
    if (!names.includes("team_jobs")) return text(JSON.stringify({ learn: [], forget: [] }));
    const h = init.headers || {}; heads.push(h["anthropic-beta"] || "");
    if (refuseBeta && names.includes("web_fetch")) return Response.json({ type: "error", error: { type: "invalid_request_error", message: "tools.5: Input tag 'web_fetch_20250910' found using 'type' does not match any of the expected tags" } }, { status: 400 });
    reqs.push(body);
    const step = script.shift();
    return step ? step(body) : text("Done.");
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", PUBLIC_ORIGIN: O };
const chat = (b) => w.fetch(new Request(O + "/api/v1/operator/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: JSON.stringify(b) }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));
const b64 = (s) => Buffer.from(s).toString("base64");

// 1. Files, web reading, code, the plan line and the owner's tools.
script = [() => text("Plan: 1) read the file 2) total it. The total is 42.")];
let r = await chat({ message: "Total this up", files: [{ name: "sales.csv", type: "text/csv", data: b64("day,amount\nmon,20\ntue,22") }, { name: "shot.png", type: "image/png", data: b64("png") }] });
let q = reqs.at(-1), last = q.messages.at(-1), names = q.tools.map((t) => t.name);
assert(r.s === 200 && /42/.test(r.j.reply), "Chat answers with files attached");
assert(Array.isArray(last.content) && last.content.some((c) => c.type === "image") && last.content.some((c) => c.type === "text" && /sales\.csv[\s\S]*tue,22/.test(c.text)), "A photo goes to Claude as an image, and a CSV is read in as text");
assert(names.includes("web_fetch") && names.includes("code_execution") && q.tools.find((t) => t.name === "web_search").max_uses === 6, "Command can read whole web pages, run code, and search more");
assert(/web-fetch/.test(heads.at(-1)) && /code-execution/.test(heads.at(-1)), "The API is told about web reading and code running");
assert(["work_in_background", "schedule_task", "research_in_parallel", "use_playbook", "publish_report"].every((n) => names.includes(n)), "The owner gets background work, scheduling, parallel research, playbooks and report pages");
assert(/one-line plan/.test(JSON.stringify(q.system)) && /code_execution for any sum/.test(JSON.stringify(q.system)), "It's told to plan multi-step jobs and to do sums with code");

// 2. If the API refuses the new tools, it carries on without them.
refuseBeta = true; script = [() => text("Still fine.")];
r = await chat({ message: "Hello" });
assert(r.s === 200 && /Still fine/.test(r.j.reply) && !reqs.at(-1).tools.some((t) => t.name === "web_fetch"), "If web reading or code is refused, the chat still works without them");
refuseBeta = false;

// 3. Self-check: a wrong number is caught and fixed before Ty sees it.
script = [() => use("team_jobs", {}), () => text("You have 7 bookings this week from the outreach campaign, which is up 40% on last week, and 2 people are waiting on a reply from you right now."), () => text("You have 3 bookings this week from the outreach campaign. I couldn't see last week's number to compare.")];
checkSays = "ISSUES: The reply says 7 bookings but the tool result shows 3.";
r = await chat({ message: "How many bookings this week?" });
assert(checks.length >= 1 && /TOOL RESULTS/.test(checks.at(-1).messages[0].content), "The answer is read back against the raw tool results");
assert(/3 bookings/.test(r.j.reply) && !/7 bookings/.test(r.j.reply), "The wrong number is corrected before it reaches Ty (" + r.j.reply.slice(0, 50) + ")");
checkSays = "OK";

// 4. Parallel research, playbooks, and a private report page.
script = [() => use("research_in_parallel", { questions: ["Salon booking apps in Sydney", "Average salon no-show rate"] }), () => text("Both answered.")];
r = await chat({ message: "Research these two things" });
assert(research.length === 2 && research.includes("Average salon no-show rate"), "Two questions are researched at the same time, one researcher each");
script = [() => use("use_playbook", { name: "salon prospect audit" }), (b) => text(/Book button/.test(JSON.stringify(b.messages.at(-1))) ? "Following the audit steps." : "No playbook."), ];
r = await chat({ message: "Audit Mes Cheveux" });
assert(/Following the audit steps/.test(r.j.reply), "A built-in playbook is found by name and its steps are read");
script = [() => use("save_playbook", { name: "Tom nudge", when: "Following up Tom", steps: "1. Be brief. 2. No prices." }), () => use("list_playbooks", {}), (b) => text(/Tom nudge/.test(JSON.stringify(b.messages.at(-1))) ? "Saved." : "Missing.")];
r = await chat({ message: "Remember how I follow up Tom" });
assert(/Saved/.test(r.j.reply), "Ty's own playbook is saved and listed");
let url = "";
script = [() => use("publish_report", { title: "Sydney salons <script>", markdown: "# Top picks\n\n- **Mes Cheveux**: no book button\n\n| Salon | Issue |\n|---|---|\n| Hair Valley | old site |\n\n[Source](https://example.com)\n\n<script>alert(1)</script>" }), (b) => { url = (JSON.stringify(b.messages.at(-1)).match(/https?:[^"\\]+\/r\/[a-z0-9]+/) || [""])[0]; return text("Here's the link: " + url); }];
r = await chat({ message: "Put that in a report" });
assert(url.startsWith(O + "/r/"), "A report gets its own private link");
let page = await w.fetch(new Request(url), env, { waitUntil() {} });
let html = await page.text();
assert(page.status === 200 && /<h2>Top picks<\/h2>/.test(html) && /<b>Mes Cheveux<\/b>/.test(html) && /<td>Hair Valley<\/td>/.test(html) && /href="https:\/\/example.com"/.test(html), "The report page shows headings, bold, tables and links");
assert(!/<script>alert/.test(html) && /&lt;script&gt;/.test(html) && /noindex/.test(page.headers.get("X-Robots-Tag") || ""), "Nothing in a report can run code, and search engines are kept out");
page = await w.fetch(new Request(O + "/r/notarealtokenatall123"), env, { waitUntil() {} });
assert(page.status === 404, "A wrong link shows nothing");

// 5. Background and scheduled jobs run on the hourly run and report to Telegram.
script = [() => use("work_in_background", { goal: "Find 10 busy barbers in Parramatta with no website" }), () => use("schedule_task", { task: "Check for new enquiries", first_run: "2020-01-01T08:00", repeat: "daily" }), () => use("list_scheduled_tasks", {}), (b) => text(/Parramatta/.test(JSON.stringify(b.messages.at(-1))) && /new enquiries/.test(JSON.stringify(b.messages.at(-1))) ? "Both are lined up." : "Missing jobs.")];
r = await chat({ message: "Do that in the background and check enquiries every morning" });
assert(/Both are lined up/.test(r.j.reply), "A background job and a daily job are saved and listed");
const before = reqs.length;
script = [() => text("Found 10 barbers."), () => text("2 new enquiries.")];
const jobs = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs);
const ran = reqs.slice(before).filter((b) => /Background job|Scheduled job/.test(JSON.stringify(b.messages[0])));
assert(ran.length === 2 && /Ty isn't watching/.test(JSON.stringify(ran[0].messages[0])), "Both jobs run on the hourly run, told Ty isn't watching");
assert(tg.some((t) => /Background job done/.test(t)) && tg.some((t) => /Scheduled: <\/b>Check for new enquiries/.test(t)), "The background result goes to Telegram");
const sched = DB.team_settings.find((s) => s.key === "cmd_schedules");
assert(sched && JSON.stringify(sched.value).includes("Check for new enquiries"), "The schedule is stored");
console.log("v162 Command like Claude: all passed");
process.exit(0);
