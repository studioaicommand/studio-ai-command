// v298 Lead import (adapted harness from v171 Claude bridge): when a lead opens their pack, Command researches and queues the page for Ty's Claude session;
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

const lead = { iss: good.iss, aud: good.aud, exp: good.exp, repository: good.repository, workflow_ref: "studioaicommand/studio-ai-command/.github/workflows/lead-import.yml@refs/heads/main" };
const before = DB.agent_prospects.length;
const sample = { batch: "salons-test", leads: [
  { business_name: "Glow Hair Studio", phone: "0412 345 678", website: "glowhair.test", email: "hello@glowhair.test", email_source_url: "https://glowhair.test/contact", location: "Newtown NSW", niche: "salon", leak: "No online booking" },
  { business_name: "Fade Barbers", phone: "(02) 9555 1234", email: "owner@fade.test", location: "Marrickville" },
  { business_name: "Draft Physio", website: "https://draftphysio.test/" },
  { business_name: "No Contact Co" },
  { business_name: "glow hair studio", phone: "0400 000 000" },
] };
let r = await bridge("/leads", jwt(good), sample);
assert(r.s === 401, "The studio-bridge workflow's token can't import leads (each workflow has its own door)");
assert(DB.agent_prospects.length === before, "Nothing saved with the wrong workflow");
r = await bridge("/leads", jwt({ ...lead, repository: "someone/else" }), sample);
assert(r.s === 401, "A token from another repository is refused");
r = await bridge("/leads", "not-a-token", sample);
assert(r.s === 401, "A missing or fake token is refused");
r = await bridge("/queue", jwt(lead));
assert(r.s === 401, "The lead-import token can't reach the build queue");
r = await bridge("/leads", jwt(lead), sample);
const j = r.j;
assert(r.s === 200 && j.ok === true, "The lead-import workflow's token is accepted");
assert(j.added === 2 && j.duplicates === 2 && j.skipped === 1, "Two new leads saved; the existing Draft Physio and the repeated Glow Hair are skipped; a lead with no phone or website is skipped (" + JSON.stringify(j) + ")");
const glow = DB.agent_prospects.find((p) => p.business_name === "Glow Hair Studio");
const fade = DB.agent_prospects.find((p) => p.business_name === "Fade Barbers");
assert(glow && glow.email === "hello@glowhair.test" && /glowhair\.test\/contact/.test(glow.consent_basis || "") && glow.status === "to_send" && glow.source === "lead_research", "An email with the page it was published on is kept, with its consent note, ready for the usual rules");
assert(fade && fade.email == null && fade.phone, "An email without the page it was published on is dropped: that lead is call-only");
assert(j.with_email === 1 && j.call_only === 1, "The result says how many have an email and how many are call-only");
assert(tg.some((t) => /2 new leads from lead research/.test(t)), "Ty gets one Telegram line about the batch");
r = await bridge("/leads", jwt(lead), sample);
const j2 = r.j;
assert(j2.ok && j2.added === 0 && j2.duplicates === 4, "Sending the same file again adds nothing");
r = await bridge("/leads", jwt(lead), { leads: Array.from({ length: 101 }, (_, i) => ({ business_name: "B" + i, phone: "04000000" + String(i).padStart(2, "0") })) });
assert(r.j.ok === false, "More than 100 leads in one file is refused");
const keep = DB.agent_prospects, n0 = keep.length;
DB.agent_prospects = { filter() { throw new Error("database down"); }, push() { throw new Error("database down"); } };
r = await bridge("/leads", jwt(lead), { batch: "down", leads: [{ business_name: "New One", phone: "0499 111 222" }] });
DB.agent_prospects = keep;
assert(r.s === 503 && r.j.ok === false && keep.length === n0, "If the prospect list can't be read, nothing is saved and the workflow is told to try again (the file stays in the inbox)");
