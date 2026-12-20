// v414 (PREMIUM 2b) The monthly "do AI assistants recommend you?" check (v413) on the screens and in the monthly value
// report. Test Academy (a real client build, worker-client.mjs, Sydney time, Paddington) was named in 1 of 3 answers in
// November and 2 of 3 in December. GET /value/ai-seen gives a summary "Named in 2 of 3 AI answers (up from 1)" with one
// plain tip from what the answers showed (it wasn't named for wheel throwing class), who was named instead and each
// question. The value report on the 1st (Telegram, the saved report and the owner's email) carries the line and the tip,
// and the email points to Value (Money is off on client copies). The Value screen shows the card to the owner, never to
// a manager or in an embedded view; Studio's own Money shows it too. With no check yet the report has no line and the
// card says it hasn't been checked. Nothing asks the AI again. Everything mocked in memory.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const Q = (term, named, rank, comp) => ({ q: "Who's the best place for " + term + " in Paddington?", named, rank, competitors: comp, excerpt: "x", at: "2026-12-01T20:00:00.000Z" });
const SEEN = { months: {
  "2026-11": { at: "2026-11-01T20:00:00.000Z", place: "Paddington", done: true, asked: 3, named: 1, cost_usd: 0.1, questions: [Q("beginner pottery course", true, 2, ["Clay Corner"]), Q("wheel throwing class", false, null, ["Clay Corner", "Paddington Pottery"]), Q("kids clay club", false, null, ["Mud Studio"])] },
  "2026-12": { at: "2026-12-01T20:00:00.000Z", place: "Paddington", done: true, asked: 3, named: 2, cost_usd: 0.1, questions: [Q("beginner pottery course", true, 2, ["Clay Corner", "Mud Studio"]), Q("wheel throwing class", false, null, ["Clay Corner", "Paddington Pottery"]), Q("kids clay club", true, 1, [])] }
}, tries: {} };
const DBS = { "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 77 } }, { key: "ai_seen", value: SEEN }], team_actions: [], team_usage: [], team_reports: [] } };
let seq = 0;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const tgs = [], ais = [], mails = [];
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const errs = []; console.error = ((ce) => (...a) => { errs.push(a.join(" ")); if (/^FAIL:/.test(String(a[0]))) ce(...a); })(console.error);
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (/\/conversations\/messages/.test(u) && m === "POST") { mails.push(body || {}); return Response.json({ messageId: "m" + mails.length }); }
    return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [], pipelines: [] }); }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tgs.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: tgs.length } }); }
  if (u.includes("api.anthropic.com")) { ais.push(body); return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;

const acad = (await import(WC + "?seen414")).default;
const envA = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "ghl", SEAL_KEY: "a".repeat(64), STUDIO_TEST_KEY: "acad-key", SETUP_TOKEN: "setup-acad", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", PUBLIC_ORIGIN: "https://test-academy.test", TELEGRAM_BOT_TOKEN: "tg-acad", GHL_LOCATION_ID: "loc-acad", ALERT_EMAIL: "tess@testacademy.test" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

NOW = Z("2026-12-10T01:00:00Z");
let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, location: "Paddington", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time, Paddington)");
// some finished work in December so the report on the 1st isn't empty
DBS["sb-acad.test"].team_actions.push({ id: "a1", type: "ghl_reply", status: "done", title: "Replied to Jo", params: {}, decided_at: "2026-12-12T02:00:00.000Z", created_at: "2026-12-12T01:00:00.000Z" });

// 1. The summary for the screens
r = await call(envA, "/value/ai-seen");
const S = r.j && r.j.summary;
assert(r.s === 200 && S && S.month === "2026-12" && S.named === 2 && S.asked === 3, "GET /value/ai-seen gives December's summary: named in 2 of 3 (" + JSON.stringify(S).slice(0, 120) + ")");
assert(S && S.line === "Named in 2 of 3 AI answers (up from 1)", "...as one plain line compared with November (" + (S && S.line) + ")");
assert(S && /wheel throwing class/.test(S.tip) && /Paddington/.test(S.tip) && !/Studio Flow|\bTy\b/.test(S.tip), "...with one plain tip about what it wasn't named for, in its own place (" + (S && S.tip) + ")");
assert(S && S.named_instead[0] === "Clay Corner" && S.named_instead.length <= 3 && S.questions.length === 3 && S.questions[2].rank === 1, "...who was named instead most often, and each question");
assert(S && S.prev && S.prev.month === "2026-11" && S.prev.named === 1, "...and last month's result it compares with");
assert(!ais.length, "Reading the result asks the AI nothing");

// 2. The monthly value report on the 1st carries the line and the tip
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
r = await call(envA, "/value/report", {});
const rep = tgs.find((t) => /What Command did for you in December 2026/.test(t));
assert(rep && /AI assistants: Named in 2 of 3 AI answers \(up from 1\)/.test(rep) && /Tip: You weren't named when someone asked about wheel throwing class/.test(rep), "December's value report on Telegram says named in 2 of 3 AI answers (up from 1), with the tip");
const saved = (DBS["sb-acad.test"].team_reports || []).find((x) => x.subkind === "value_report");
assert(saved && /Named in 2 of 3 AI answers \(up from 1\)/.test(saved.body), "...and the saved report says the same");
const mail = mails.find((x) => /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /AI assistants: Named in 2 of 3 AI answers \(up from 1\)/.test(html) && /Tip: You weren(&#39;|'|&#x27;|’)t named/.test(html), "Tess's monthly email has the line and the tip (" + (mail ? "sent" : "no email") + ")");
assert(mail && /under Value/.test(html) && !/under Money/.test(html), "...and points her to Value, the screen her Command has (Money is off on a client copy)");
assert(!/Studio Flow|\bTy\b/.test(html) && !ais.length, "...with no Studio words, and nothing asked of the AI");

// 3. A report with no check yet has no AI line
DBS["sb-acad.test"].team_settings = DBS["sb-acad.test"].team_settings.filter((x) => x.key !== "ai_seen" && x.key !== "value_ledger");
const t0 = tgs.length;
r = await call(envA, "/value/report", {});
const rep2 = tgs.slice(t0).find((t) => /What Command did for you in December 2026/.test(t));
assert(rep2 && !/AI assistants/.test(rep2), "With no check yet the report is sent without an AI line");
r = await call(envA, "/value/ai-seen");
assert(r.s === 200 && r.j.summary === null, "...and the summary is empty");
DBS["sb-acad.test"].team_settings.push({ key: "ai_seen", value: SEEN });

// 4. The Value screen card
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), envA, ctx)).text();
const a = js.indexOf("// v414 ai seen start"), b = js.indexOf("// v414 ai seen end");
assert(a > 0 && b > a, "A client's app ships the AI assistant card");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const mk = (embed) => { const kids = []; return { dataset: embed ? { embed: "1" } : {}, style: {}, className: "", innerHTML: "", isConnected: true, children: kids, appendChild: (x) => kids.push(x), prepend: (x) => kids.unshift(x) }; };
const doc = { createElement: () => mk() };
const run = async (view, { inst = { custom: true }, me = { role: "owner" }, embed = false, data, pfo = false } = {}) => {
  const VIEWS = { value: async () => {}, money: async () => {} };
  const team = async (p) => { if (p !== "/value/ai-seen") throw new Error("unexpected " + p); return data || (await call(envA, p)).j; };
  const f = new Function("VIEWS", "INST", "ME", "still", "pfoCheck", "team", "esc", "document", "APP_TZ_V", js.slice(a, b) + "\nreturn VIEWS;")(VIEWS, inst, me, () => true, async () => pfo, team, esc, doc, "Australia/Sydney");
  const el = mk(embed); await f[view](el);
  return el.children[0] || null;
};
let box = await run("value");
const H = (box && box.innerHTML) || "";
assert(box && /DO AI ASSISTANTS RECOMMEND YOU\?/.test(H) && H.includes(esc("Named in 2 of 3 AI answers (up from 1)")), "Tess's Value screen shows the card: named in 2 of 3 AI answers (up from 1)");
assert(/<b>Tip:<\/b>/.test(H) && H.includes(esc(S.tip)), "...with the tip");
assert(/You were named first/.test(H) && /Named instead: Clay Corner, Paddington Pottery/.test(H) && /Checked 2 Dec for Paddington/.test(H), "...each question with where she came or who was named instead, and when it was checked");
assert(!/Studio Flow|\bTy\b/.test(H) && !/<button/.test(H), "...no Studio words, and no button that would ask the AI again");
assert(!(await run("value", { me: { role: "manager" } })), "A manager's Value has no card (the check is the owner's)");
assert(!(await run("value", { embed: true })), "An embedded Value has no card");
assert(!(await run("value", { pfo: true })), "A portfolio Command's Value has no card (it has no business of its own to check)");
box = await run("value", { data: { ok: true, latest: null, summary: null, history: [] } });
assert(box && /Not checked yet/.test(box.innerHTML), "With no check yet the card says so plainly");
box = await run("money", { inst: { custom: false } });
assert(box && /DO AI ASSISTANTS RECOMMEND YOU\?/.test(box.innerHTML), "Studio's own Money shows the card too");
assert(!(await run("money", { inst: { custom: true } })), "A client copy's Money (switched off there) adds no card");
assert(!ais.length, "Nothing on these screens asks the AI");

console.log(`\n${n} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
