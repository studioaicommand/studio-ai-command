// v171 Claude bridge: when a lead opens their pack, Command researches and queues the page for Ty's Claude session;
// the GitHub workflow (proved by GitHub's signed token) pulls the job and delivers the page; Command finishes it.
// Anything not delivered in time is built by Command itself.
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const T1 = "a".repeat(40), T2 = "b".repeat(40), T3 = "c".repeat(40);
const now = () => new Date().toISOString();
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const b64u = (b) => Buffer.from(b).toString("base64url");
const jwt = (claims) => { const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" })), p = b64u(JSON.stringify(claims)); return h + "." + p + "." + b64u(crypto.sign("sha256", Buffer.from(h + "." + p), privateKey)); };
const good = { iss: "https://token.actions.githubusercontent.com", aud: "studio-command", exp: Math.floor(Date.now() / 1e3) + 600, repository: "studioaicommand/studio-ai-command", workflow_ref: "studioaicommand/studio-ai-command/.github/workflows/studio-bridge.yml@refs/heads/main" };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }, { key: "wsd_index", value: { items: [{ token: T3, name: "Draft Physio", status: "draft" }] } }], team_actions: [], team_audit: [], team_usage: [],
  agent_demos: [{ token: T3, prospect_id: "p3", business_name: "Draft Physio", website: "https://draftphysio.test", vertical: "other", quality: "good", kb: { clinic_name: "Draft Physio" } }, { token: T1, prospect_id: "p1", business_name: "Glow Salon", website: "https://glow.test", vertical: "other", quality: "good", kb: { clinic_name: "Glow Salon", clinic_type: "hair salon" } }, { token: T2, prospect_id: "p2", business_name: "Late Barbers", website: "https://late.test", vertical: "other", quality: "good", kb: { clinic_name: "Late Barbers" } }],
  agent_prospects: [{ id: "p3", business_name: "Draft Physio", website: "https://draftphysio.test", email: "amy@draftphysio.test", decision_maker: "Amy Chen", status: "to_send", demo_token: T3, leak_report: { checks: [{ confidence: "confirmed", finding: "We rang at 6:10pm on Tuesday as a test and it went to voicemail." }] } }, { id: "p1", business_name: "Glow Salon", website: "https://glow.test", email: "sarah@glow.test", decision_maker: "Sarah Lee", phone: "02 9111 1111", status: "sent", demo_token: T1 }, { id: "p2", business_name: "Late Barbers", website: "https://late.test", email: "x@late.test", status: "sent", demo_token: T2 }] };
const tg = [], q = [], sent = [], designer = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^eq\.(.*)$/); return !m || String(r[k] ?? "") === m[1]; });
const J = (o, s = 200) => Response.json(o, { status: s });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return J(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return J(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return J(rows); }
    return J([]); }
  if (u === "https://token.actions.githubusercontent.com/.well-known/jwks") return J({ keys: [jwk] });
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body.system || "");
    const tool = (name, input) => J({ content: [{ type: "tool_use", id: "x" + (++seq), name, input }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 10 } });
    if (/senior web designer/.test(sys)) { designer.push(1); return J({ content: [{ type: "text", text: "<!doctype html><html><body><h1>API backup page</h1>" + "x".repeat(5000) + "</body></html>" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } }); }
    if (/photo editor/.test(sys)) return tool("pick_photos", { photos: [], concept_shots: [] });
    if (/Find web pages that show REAL photos/.test(sys)) return tool("save_pages", { pages: [] });
    if (/tough design and conversion critic/.test(sys)) return tool("fixes", { edits: [] });
    const tc = body.tool_choice?.name || (body.tools || []).find((t) => t.input_schema)?.name;
    if (tc) return tool(tc, tc === "save_reviews" ? { items: [] } : {});
    return J({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 9, output_tokens: 9 } });
  }
  if (u.includes("api.openai.com/v1/images")) return J({ data: [{ b64_json: Buffer.from("img").toString("base64") }] });
  if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return J({ messageId: "m" }); }
  if (u.includes("/contacts/search/duplicate")) return J({ contact: { id: "c-1" } });
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return J({ ok: true, result: { message_id: 1 } }); }
  if (/\.test/.test(u)) return new Response("<html><title>Biz</title><body>Hi</body></html>", { headers: { "content-type": "text/html" } });
  return new Response("", { status: 404 }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { OPENAI_API_KEY: "o", COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", PUBLIC_ORIGIN: O, COMMAND_QUEUE: { send: async (m) => q.push(m) } };
const UA = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" };
const open = async (t) => { const jobs = []; const r = await w.fetch(new Request(O + "/demo/" + t + "/pack", { headers: UA }), env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs); return r; };
const press = async (t) => { const jobs = []; const r = await w.fetch(new Request(O + "/demo/" + t + "/pack/build", { method: "POST", headers: UA }), env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs); return r; };
const runQueue = async () => { const msgs = q.splice(0).map((body) => ({ body, ack() {}, retry() {} })); await w.queue({ messages: msgs }, env, { waitUntil() {} }); };
const bridge = (path, tok, b) => w.fetch(new Request(O + "/api/v1/bridge" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));

await open(T1); await press(T1); await runQueue();
const st = DB.team_settings.find((s) => s.key === "packbuild:" + T1)?.value;
assert(st && st.status === "waiting_claude" && st.slug && designer.length === 0, "On open, Command researches and queues the page for Claude instead of paying for the API build");
assert(tg.some((t) => /queued for Claude to build/.test(t)), "Ty is told it's queued (and to call)");
const pack = await (await open(T1)).text();
assert(/ready later today/.test(pack), "Their pack says the concept is coming later today");
let r = await bridge("/queue", "nope");
assert(r.s === 401, "Without GitHub's signed token, nothing comes out");
r = await bridge("/queue", jwt({ ...good, repository: "someone/else" }));
assert(r.s === 401, "A token from another repository is refused");
r = await bridge("/queue", jwt({ ...good, workflow_ref: "studioaicommand/studio-ai-command/.github/workflows/other.yml@refs/heads/main" }));
assert(r.s === 401, "A token from another workflow is refused");
r = await bridge("/queue", jwt(good));
assert(r.s === 200 && r.j.jobs.length === 1 && /BUSINESS: Glow Salon/.test(r.j.jobs[0].brief) && /senior web designer/.test(r.j.rules) && r.j.reference_html.length > 1000, "The workflow gets the job: the brief, the rules and the Playball page to match");
r = await bridge("/deliver", jwt(good), { slug: r.j.jobs[0].slug, html: "<!doctype html><html><body><h1>Claude page</h1>" + "y".repeat(5000) + "</body></html>", summary: "Checked at 390 and 1440 wide." });
assert(r.j.ok && r.j.url === O + "/demo/" + st.slug, "Claude's page is delivered and saved");
const page = await (await w.fetch(new Request(O + "/demo/" + st.slug + "?preview=1"), env, { waitUntil() {} })).text();
assert(/Claude page/.test(page) && /\/w\/demo-/.test(page), "It's live with the AI receptionist");
const st2 = DB.team_settings.find((s) => s.key === "packbuild:" + T1)?.value;
assert(st2.status === "done" && st2.by === "Claude" && sent.length === 1 && /concept is ready/.test(sent[0].subject || JSON.stringify(sent[0])), "Their pack links to it and the concept-ready email goes out");
r = await bridge("/deliver", jwt(good), { slug: st.slug, html: "<!doctype html><html><body>" + "z".repeat(5000) + "</body></html>" });
assert(!r.j.ok && /waiting/.test(r.j.error), "The same job can't be delivered twice");

// Backup: a job Claude doesn't deliver in time is built by Command itself.
await open(T2); await press(T2); await runQueue();
const qv = DB.team_settings.find((s) => s.key === "sb_claude_queue").value;
qv.items.forEach((x) => (x.at = new Date(Date.now() - 2 * 36e5).toISOString()));
const jobs = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs);
const st3 = DB.team_settings.find((s) => s.key === "packbuild:" + T2)?.value;
assert(st3 && st3.status === "done" && st3.by === "Command (backup)" && designer.length === 1, "After the backup window, Command builds it itself so no lead waits");
// v174 Upgrading drafts with "send them out": Claude builds each, then the business gets a cold intro.
const up = await w.fetch(new Request(O + "/api/v1/team/studio-builds/upgrade-drafts", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: JSON.stringify({ send: true }) }), env, { waitUntil() {} }).then((r) => r.json());
assert(up.queued === 1 && /Claude/.test(up.via), "Drafts are queued for Claude, with sending switched on");
await runQueue();
const qj = await bridge("/queue", jwt(good));
const job = qj.j.jobs.find((j) => /Draft Physio/.test(j.brief));
assert(job, "The draft's brief reaches the Claude builder");
const n0 = sent.length;
await bridge("/deliver", jwt(good), { slug: job.slug, html: "<!doctype html><html><body><h1>Draft Physio</h1>" + "q".repeat(5000) + "</body></html>" });
const cold = sent.slice(n0).find((x) => /A new homepage for Draft Physio/.test(x.subject || ""));
assert(cold && cold.emailFrom === "Ty Brazel <ty@outreach.studioflowandsystems.com>" && /Hi Amy,/.test(cold.html) && /\/demo\/c{40}\/pack/.test(cold.html) && /went to voicemail/.test(cold.html), "Once built, the business gets a cold intro from the outreach address, with their pack link and a real finding");
assert(DB.agent_prospects.find((x) => x.id === "p3").status === "sent", "They're marked as contacted so nothing else emails them twice");
assert(tg.some((t) => /Upgraded Draft Physio/.test(t) && /Cold intro sent to amy@draftphysio.test/.test(t)), "Ty sees it was built and sent");
const src = (await import("fs")).readFileSync(new URL("../.github/workflows/studio-bridge.yml", import.meta.url), "utf8");
assert(/id-token: write/.test(src) && /audience=studio-command/.test(src) && !/secrets\./.test(src), "The workflow uses GitHub's signed token, with no stored secret");
console.log("v171 Claude bridge: all passed");
process.exit(0);
