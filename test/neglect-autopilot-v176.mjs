// v176 (1) Busy-but-neglected finder: busy businesses (good reviews) with no website or weak branding, scored and
// ranked; quiet ones and ruled-out niches left out; branding judged from a real screenshot; no concept up front.
// (2) Autopilot levels: 10 approvals in a row unchanged → that kind sends on its own after a delay; an edit puts it
// back. Decision list: non-urgent approvals gathered into one Telegram message.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const now = () => new Date().toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }], team_actions: [], team_audit: [], team_usage: [], team_memory: [], agent_prospects: [] };
const tg = [], sentMsgs = [], brand = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { let m = v.match(/^eq\.(.*)$/); if (m) return String(r[k] ?? "") === m[1]; m = v.match(/^in\.\((.*)\)$/); if (m) return m[1].split(",").includes(String(r[k] ?? "")); m = v.match(/^lte\.(.*)$/); if (m && k.includes("->>")) { const [c, f] = k.split("->>"); return r[c] && r[c][f] && String(r[c][f]) <= m[1]; } if (k.includes("->>")) { const [c, f] = k.split("->>"); const mm = v.match(/^eq\.(.*)$/); return !mm || String((r[c] || {})[f] ?? "") === mm[1]; } return true; });
const J = (o, s = 200) => Response.json(o, { status: s });
const PLACES = [
  { id: "A", displayName: { text: "Busy Cuts" }, formattedAddress: "1 George St, Sydney", nationalPhoneNumber: "02 9000 0001", rating: 4.8, userRatingCount: 220, businessStatus: "OPERATIONAL", googleMapsUri: "https://maps.test/A" },
  { id: "B", displayName: { text: "Quiet Hair" }, formattedAddress: "2 Pitt St, Sydney", nationalPhoneNumber: "02 9000 0002", rating: 4.9, userRatingCount: 6, businessStatus: "OPERATIONAL" },
  { id: "C", displayName: { text: "Pure Low Tox Hair" }, formattedAddress: "3 King St, Sydney", nationalPhoneNumber: "02 9000 0003", rating: 4.9, userRatingCount: 300, businessStatus: "OPERATIONAL" },
  { id: "D", displayName: { text: "Fade Masters" }, formattedAddress: "4 Oxford St, Sydney", nationalPhoneNumber: "02 9000 0004", rating: 4.9, userRatingCount: 410, businessStatus: "OPERATIONAL", websiteUri: "https://fademasters.test" },
  { id: "E", displayName: { text: "Polished Salon" }, formattedAddress: "5 Crown St, Sydney", nationalPhoneNumber: "02 9000 0005", rating: 4.7, userRatingCount: 150, businessStatus: "OPERATIONAL", websiteUri: "https://polished.test" }
];
const MODERN = '<html><head><meta name="viewport" content="width=device-width"><title>x</title></head><body>© 2026 <a href="/book">Book now</a></body></html>';
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return J(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return J(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return J(rows); }
    return J([]); }
  if (u.includes("places.googleapis.com")) return J({ places: PLACES });
  if (u.includes("api.anthropic.com")) {
    const sys = JSON.stringify(body.system || ""), tool = body.tool_choice?.name || (body.tools || []).find((t) => t.input_schema)?.name;
    const use = (name, input) => J({ content: [{ type: "tool_use", id: "t" + (++seq), name, input }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 10 } });
    if (tool === "brand_check") { const who = JSON.stringify(body.messages[0].content[0].text); brand.push(who); return use("brand_check", /Fade Masters/.test(who) ? { score: 4, problems: ["the logo looks dated and pixelated", "stock photos instead of their own work"], strength: "410 five-star reviews" } : { score: 8, problems: [] }); }
    if (tool === "save_contact") return use("save_contact", {});
    if (tool) return use(tool, {});
    return J({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 9, output_tokens: 9 } });
  }
  if (u.includes("/conversations/messages") && m === "POST") { sentMsgs.push(body); return J({ messageId: "m" + sentMsgs.length }); }
  if (u.includes("api.telegram.org")) { tg.push({ text: body?.text || "", buttons: body?.reply_markup }); return J({ ok: true, result: { message_id: tg.length } }); }
  if (/fademasters\.test|polished\.test/.test(u)) return new Response(MODERN, { headers: { "content-type": "text/html" } });
  return new Response("", { status: 404 }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", GOOGLE_PLACES_KEY: "p", PUBLIC_ORIGIN: O, BROWSER: { quickAction: async () => new Uint8Array(80000).fill(9).buffer } };
const call = async (path, b) => { const jobs = []; const r = await w.fetch(new Request(O + "/api/v1/team" + path, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil(p) { jobs.push(p); } }); const j = await r.json().catch(() => ({})); await Promise.all(jobs); return j; };

// (1) The finder
let st = await call("/nosite");
assert(st.cfg.cities.join() === "Sydney" && st.cfg.terms.join() === "hair salon,barber" && st.cfg.min_reviews === 30, "Pointed at busy Sydney hair salons and barbers (30+ reviews), as Ty asked");
const r = await call("/nosite/run", { count: 8 });
const names = DB.agent_prospects.map((p) => p.business_name);
assert(names.includes("Busy Cuts") && !names.includes("Quiet Hair") && !names.includes("Pure Low Tox Hair"), "Quiet businesses and low-tox salons are left out (" + names.join(", ") + ")");
assert(brand.length === 2 && !names.includes("Polished Salon"), "Busy businesses with a modern site get a designer's look at a real screenshot; good branding is left alone");
const fm = DB.agent_prospects.find((p) => p.business_name === "Fade Masters");
assert(fm && fm.source === "weak_branding" && fm.leak_report.nosite.kind === "branding" && /logo looks dated/.test(fm.leak) && fm.leak_report.nosite.score > 0, "Weak branding is kept, with the problems actually seen and a score");
st = await call("/nosite");
assert(st.items.length === 2 && st.items[0].score >= st.items[1].score && st.items.some((x) => x.kind === "branding" && x.brand.length), "The list is ranked by the busy-but-neglected score and labelled with each gap");
assert(r.round.too_quiet_or_excluded === 2 && r.round.weak_branding === 1, "The run reports what it left out and why");

// (2) Autopilot: 10 unchanged approvals of the same kind
for (let i = 0; i < 10; i++) {
  DB.team_actions.push({ id: "f" + i, type: "ghl_followup", department: "head_of_sales", title: "Thank-you to client " + i, params: { kind: "review", contact_id: "c" + i, message: "Thanks so much!", send_type: "SMS" }, status: "pending", created_at: now() });
  await call("/actions/f" + i + "/approve", {});
}
let ap = DB.team_settings.find((s) => s.key === "autopilot")?.value;
const k = "ghl_followup:review";
assert(ap && ap.kinds[k] && ap.kinds[k].level === "auto" && ap.kinds[k].streak === 10, "After 10 approved without changes, that kind of message goes on autopilot");
assert(tg.some((t) => /Autopilot: Follow-up \(review\)/.test(t.text) && /send on their own/.test(t.text)), "Ty is told, with how to stop it");
// A due autopilot item is sent by the hourly run
DB.team_actions.push({ id: "auto1", type: "ghl_followup", department: "head_of_sales", title: "Thank-you to client X", params: { kind: "review", contact_id: "cx", message: "Thanks!", send_type: "SMS" }, status: "pending", result: { auto_at: new Date(Date.now() - 6e4).toISOString(), autopilot: k }, created_at: now() });
const n0 = sentMsgs.length;
const jobs = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs);
assert(DB.team_actions.find((a) => a.id === "auto1").status === "done" && DB.team_actions.find((a) => a.id === "auto1").auto === true && sentMsgs.length > n0, "When its time comes, the hourly run sends it on Ty's behalf");
// An edit puts it back to asking
DB.team_actions.push({ id: "e1", type: "ghl_followup", department: "head_of_sales", title: "Thank-you to client Y", params: { kind: "review", contact_id: "cy", message: "Thanks heaps!", send_type: "SMS" }, status: "pending", created_at: now() });
await call("/actions/e1/approve", { params: { message: "Thanks so much, it was a pleasure!" } });
ap = DB.team_settings.find((s) => s.key === "autopilot").value;
assert(ap.kinds[k].level === "ask" && ap.kinds[k].streak === 0 && tg.some((t) => /Autopilot off/.test(t.text)), "One edit puts that kind back to waiting for Ty's OK, and he's told");
// Decision list (the test clock is 12pm Brisbane, one of the list times)
DB.team_actions.push({ id: "d1", type: "ghl_note", department: "chief_of_staff", title: "Note for Sarah", params: { note: "x" }, status: "pending", created_at: now() }, { id: "d2", type: "ghl_tags", department: "chief_of_staff", title: "Tag Tom as hot", params: { add: ["hot"] }, status: "pending", created_at: now() });
delete DB.team_settings.find((s) => s.key === "autopilot").value.last_list; // a new list slot
const t0 = tg.length;
const jobs2 = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, { waitUntil(p) { jobs2.push(p); } }); await Promise.all(jobs2);
const list = tg.slice(t0).find((t) => /need you/.test(t.text));
assert(list && /Note for Sarah/.test(list.text) && /Tag Tom as hot/.test(list.text) && JSON.stringify(list.buttons).includes("da:list"), "The decision list gathers what needs Ty into one message with Approve all");
const src = (await import("fs")).readFileSync(W, "utf8");
assert(/\/autopilot: see what sends on its own/.test(src) && /AP_COLD = \/cold\|finder/.test(src), "First contact with new people is never automatic, and /autopilot shows and stops it");
console.log("v176 busy-but-neglected finder and autopilot: all passed");
process.exit(0);
