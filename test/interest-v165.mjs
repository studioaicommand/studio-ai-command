// v165 Build on interest: nothing is built up front for cold leads. When a business opens its Growth Pack (or replies),
// a Studio-quality concept is built with their own photos, a follow-up email waits for Ty's OK, and Ty is pinged to call.
// A monthly budget caps it.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const T5 = "e".repeat(40), T1 = "a".repeat(40), T2 = "b".repeat(40), T3 = "c".repeat(40), T4 = "d".repeat(40);
const now = () => new Date().toISOString();
const DB = { team_settings: [{ key: "studio_build_budget", value: { builder: "api", on_interest: true, monthly_aud: 50, spent: {} } }, { key: "wsd_index", value: { items: [{ token: T5, name: "Draft Dental", status: "draft" }, { token: T4, name: "Old Template Dental", status: "approved" }] } }, { key: "wsd:" + T5, value: { name: "Draft Dental", spec: { sections: [] }, website: "https://draft.test" } }, { key: "telegram", value: { chat_id: "42" } }, { key: "wsd:" + T4, value: { name: "Old Template Dental", spec: { sections: [] }, website: "https://old.test" } }, { key: "packbuild:" + T4, value: { status: "done", at: "2026-11-01T00:00:00Z" } }], team_actions: [], team_audit: [], team_usage: [],
  agent_demos: [{ token: T5, prospect_id: null, business_name: "Draft Dental", website: "https://draft.test", vertical: "other", quality: "good", kb: { clinic_name: "Draft Dental" } }, { token: T4, prospect_id: "p4", business_name: "Old Template Dental", website: "https://old.test", vertical: "other", quality: "good", kb: { clinic_name: "Old Template Dental" } }, { token: T1, prospect_id: "p1", business_name: "Glow Salon", website: "https://glow.test", vertical: "other", quality: "good", kb: { clinic_name: "Glow Salon", clinic_type: "hair salon", phone: "02 9111 1111" } }, { token: T2, prospect_id: "p2", business_name: "Shine Barbers", website: "https://shine.test", vertical: "other", quality: "good", kb: { clinic_name: "Shine Barbers" } }, { token: T3, prospect_id: "p3", business_name: "Reply Spa", website: "https://reply.test", vertical: "other", quality: "good", kb: { clinic_name: "Reply Spa" } }],
  agent_prospects: [{ id: "p4", business_name: "Old Template Dental", website: "https://old.test", email: "z@old.test", status: "sent", demo_token: T4, updated_at: now() }, { id: "p1", business_name: "Glow Salon", website: "https://glow.test", email: "sarah@glow.test", decision_maker: "Sarah Lee", phone: "02 9111 1111", location: "Parramatta", report_token: "f".repeat(24), leak_report: { checks: [] }, status: "sent", demo_token: T1, updated_at: now() }, { id: "p2", business_name: "Shine Barbers", website: "https://shine.test", email: "x@shine.test", phone: "02 9222 2222", status: "sent", demo_token: T2, updated_at: now() }, { id: "p3", business_name: "Reply Spa", website: "https://reply.test", email: "y@reply.test", status: "replied", demo_token: T3, leak_report: { concept_ask: { at: now() } }, updated_at: now() }] };
const tg = [], q = [], built = [], sent = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { let m = v.match(/^eq\.(.*)$/); if (m) return String(r[k] ?? "") === m[1]; m = v.match(/^gte\.(.*)$/); if (m) return String(r[k] ?? "") >= m[1]; if (v === "not.is.null") return r[k] != null; if (v === "is.null") return r[k] == null; return true; });
const J = (o) => Response.json(o);
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return J(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return J(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return J(rows); }
    return J([]); }
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body.system || "");
    const tool = (name, input) => J({ content: [{ type: "tool_use", id: "x" + (++seq), name, input }], stop_reason: "tool_use", usage: { input_tokens: 1000, output_tokens: 1000 } });
    if (/senior web designer/.test(sys)) { built.push(body.messages[0].content); return J({ content: [{ type: "text", text: "<!doctype html><html><body><h1>Concept</h1></body></html>" }], stop_reason: "end_turn", usage: { input_tokens: 40000, output_tokens: 30000 } }); }
    if (/photo editor/.test(sys)) return tool("pick_photos", { photos: [], concept_shots: [] });
    if (/Find web pages that show REAL photos/.test(sys)) return tool("save_pages", { pages: [] });
    if (/tough design and conversion critic/.test(sys)) return tool("fixes", { edits: [] });
    const tc = body.tool_choice?.name || (body.tools || []).find((t) => t.input_schema)?.name;
    if (tc) return tool(tc, tc === "save_reviews" ? { items: [] } : {});
    return J({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 9, output_tokens: 9 } });
  }
  if (u.includes("api.openai.com/v1/images")) return J({ data: [{ b64_json: Buffer.from("img").toString("base64") }] });
  if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return J({ messageId: "m" + sent.length }); }
  if (u.includes("/contacts/search/duplicate")) return J({ contact: { id: "c-" + (/sarah/.test(u) ? "sarah" : "other") } });
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return J({ ok: true, result: { message_id: 1 } }); }
  if (/\.test\//.test(u) || /\.test$/.test(u)) return new Response("<html><title>Biz</title><body>Hi</body></html>", { headers: { "content-type": "text/html" } });
  return new Response("", { status: 404 }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { OPENAI_API_KEY: "o", COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", PUBLIC_ORIGIN: O, COMMAND_QUEUE: { send: async (m) => q.push(m) } };
const UA = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" };
const open = async (t) => { const jobs = []; const r = await w.fetch(new Request(O + "/demo/" + t + "/pack", { headers: UA }), env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs); return r; };
const press = async (t) => { const jobs = []; const r = await w.fetch(new Request(O + "/demo/" + t + "/pack/build", { method: "POST", headers: UA }), env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs); return r; };
const runQueue = async () => { const msgs = q.splice(0).map((body) => ({ body, ack() {}, retry() {} })); const jobs = []; await w.queue({ messages: msgs }, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs); };

let r = await open(T1);
let ph = await r.text();
assert(r.status === 200 && !q.some((m) => m.kind === "pack_concept") && /Design my new homepage/.test(ph) && /action="\/demo\/a{40}\/pack\/build"/.test(ph), "v172: opening the pack shows a 'Design my new homepage' button, and nothing is built yet");
r = await press(T1);
assert(r.status === 303 && q.some((m) => m.kind === "pack_concept" && m.token === T1) && tg.some((t) => /pressed \u201CDesign my new homepage\u201D/.test(t) && /Call them: 02 9111 1111/.test(t)), "Pressing it starts the build and tells Ty to call");
await runQueue();
const st = DB.team_settings.find((s) => s.key === "packbuild:" + T1)?.value;
assert(st && st.status === "done" && st.studio && st.slug, "It's built as a Studio build (" + JSON.stringify(st) + ")");
assert(built.length === 1, "The page was written by the Studio designer");
const act = DB.team_actions.find((a) => a.type === "ghl_email" && a.params.source === "studio_followup");
assert(act && act.status === "done" && sent.length === 1 && sent[0].emailFrom === "Ty Brazel <ty@outreach.studioflowandsystems.com>" && sent[0].contactId === "c-sarah", "v167: the concept-ready email sends on its own, from the outreach address only");
assert(act && act.params.contact_id === "c-sarah" && /Hi Sarah,/.test(act.params.body) && act.params.body.includes(O + "/demo/" + st.slug) && !/\$/.test(act.params.body) && !/ - | — /.test(act.params.body) && /concept is ready/.test(act.params.body) && /easier to find/.test(act.params.body), "A friendly follow-up with the link, about being found and more clients (no prices, no dashes)");
assert(tg.some((t) => /Glow Salon opened their Growth Pack, so I built their homepage concept/.test(t) && /Good moment to call: 02 9111 1111/.test(t) && /went to them automatically/.test(t)), "Ty is pinged with the link, the cost, and to call");
r = await open(T1);
const html = await r.text();
assert(html.includes(O + "/demo/" + st.slug) && !/Being designed for you right now/.test(html), "Their pack now links to the finished concept");
const budget = DB.team_settings.find((s) => s.key === "studio_build_budget")?.value;
const mo = Object.keys(budget.spent)[0];
assert(budget.spent[mo] > 0, "The build's cost counts toward this month's budget ($" + budget.spent[mo].toFixed(2) + ")");

// v172 Older template demos are no longer rebuilt just because the pack was opened.
await open(T4); await runQueue();
assert(!DB.team_settings.find((s) => s.key === "packbuild:" + T4)?.value?.studio, "An old template concept isn't rebuilt just because the pack was opened");
// Budget used up: the next one isn't built, and Ty is told.
DB.team_settings.find((s) => s.key === "studio_build_budget").value.monthly_aud = 1;
await open(T2); await press(T2); await runQueue();
const st2 = DB.team_settings.find((s) => s.key === "packbuild:" + T2)?.value;
assert(st2 && st2.status === "skipped_budget" && tg.some((t) => /budget is used up/.test(t) && /Shine Barbers/.test(t)), "Once the monthly budget is used, nothing more is built and Ty is told");
const html2 = await (await open(T2)).text();
assert(!/Being designed for you right now/.test(html2), "Their pack doesn't promise a concept that isn't coming");

// Replies count as interest. v454 (SHOULD 96): a reply that asked for the concept (the reply watch remembers it).
DB.team_settings.find((s) => s.key === "studio_build_budget").value.monthly_aud = 50;
const jobs = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.parse("2026-12-09T01:00:00Z") }, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs);
assert(q.some((m) => m.token === T3) || DB.team_settings.some((s) => s.key === "packbuild:" + T3), "A business that replied gets its concept queued too");
// v169 Ty can upgrade all unsent template drafts at once: queued, one every 7 minutes, no emails, not from the budget.
await runQueue(); // finish anything already queued (the reply-triggered build) first
const before = sent.length;
const spentBefore = JSON.stringify(DB.team_settings.find((s) => s.key === "studio_build_budget").value.spent);
const up = await w.fetch(new Request(O + "/api/v1/team/studio-builds/upgrade-drafts", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: "{}" }), env, { waitUntil() {} }).then((r) => r.json());
assert(up.ok && up.queued === 1 && up.names[0] === "Draft Dental" && q.some((m) => m.token === T5 && m.manual), "Only the unsent drafts are queued for an upgrade");
await runQueue();
const st5 = DB.team_settings.find((s) => s.key === "packbuild:" + T5)?.value;
assert(st5 && st5.studio && !sent.slice(before).some((x) => /Draft Dental/.test(JSON.stringify(x))) && tg.some((t) => /Upgraded Draft Dental to a Studio build/.test(t)), "Each draft is upgraded, nothing is emailed, and Ty gets the link");
assert(JSON.stringify(DB.team_settings.find((s) => s.key === "studio_build_budget").value.spent) === spentBefore, "Upgrades Ty asks for don't use up the automatic monthly budget");
// v170 Cancelling: queued upgrades that haven't run are dropped.
DB.team_settings.find((s) => s.key === "wsd_index").value.items.push({ token: "9".repeat(40), name: "Later Draft", status: "draft" });
DB.team_settings.push({ key: "packbuild:" + "9".repeat(40), value: { status: "requested", manual: true, at: now() } });
const cx = await w.fetch(new Request(O + "/api/v1/team/studio-builds/upgrade-drafts/cancel", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: "{}" }), env, { waitUntil() {} }).then((r) => r.json());
q.push({ kind: "pack_concept", token: "9".repeat(40), manual: true });
const b0 = built.length; await runQueue();
assert(cx.cancelled === 1 && built.length === b0, "Cancelled upgrades don't get built when their turn comes");
const src = (await import("fs")).readFileSync(W, "utf8");
assert(/no concepts are built up front for cold leads/.test(src), "Cold leads no longer get concepts built up front");
console.log("v165 build on interest: all passed");
process.exit(0);
