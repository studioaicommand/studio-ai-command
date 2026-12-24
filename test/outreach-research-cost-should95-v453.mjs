// v453 (SHOULD 95) outreach research costs less for the same output: a research ask (web search) sends its fixed
// part first with its cache mark, so two businesses in a row send the same cacheable prefix and only
// the business goes in the question; once the AI has searched without saving, the next call makes it save (no extra
// round of searching); a business looked at and left out in the last 30 days isn't researched again (hunt and
// no-website finder), and a re-scan reuses a Google search check saved in the last 30 days.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
let seq = 0;
const DB = {
  team_settings: [{ key: "nosite", value: { preset_v176: true, min_reviews: 10, min_rating: 0, brand_checks: 0, exclude: [] } }, { key: "studio_build_budget", value: { on_interest: false, monthly_aud: 50, spent: {} } }],
  team_actions: [], agent_prospects: [], team_memory: [], team_usage: [], team_reports: [], audit_log: []
};
const val = (r, k) => r[k] == null ? "" : String(r[k]);
const one = (r, part) => { const i = part.indexOf("="); if (i < 0) return true; const k = part.slice(0, i), v = part.slice(i + 1); if (["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)) return true; let m;
  if ((m = v.match(/^eq\.(.*)$/))) return val(r, k) === m[1]; if ((m = v.match(/^in\.\((.*)\)$/))) return m[1].split(",").includes(val(r, k)); if (v === "is.null") return r[k] == null; if (v === "not.is.null") return r[k] != null; if ((m = v.match(/^gte\.(.*)$/))) return val(r, k) >= m[1]; return true; };
const places = [
  { id: "pl1", displayName: { text: "Modern Barber Co" }, nationalPhoneNumber: "0400 111 222", businessStatus: "OPERATIONAL", formattedAddress: "1 Main St, Noosa" },
  { id: "pl2", displayName: { text: "Quiet Trims" }, nationalPhoneNumber: "0400 333 444", businessStatus: "OPERATIONAL", formattedAddress: "2 Main St, Noosa" }
];
const contact = { "Modern Barber Co": { email: null, email_source_url: null, website: "https://modernbarber.test", about: "Barber." }, "Quiet Trims": { email: null, email_source_url: null, website: null, google_reviews: 2, google_rating: 4, about: "Barber." } };
const MODERN = '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="x"></head><body><h1>Modern Barber</h1>© 2026 <a>Book now</a></body></html>';
const SITE = '<!doctype html><html><head><title>Clinic</title><meta name="viewport" content="width=device-width"></head><body><h1>Caring physio</h1><p>Call 07 5443 1111. Email <a href="mailto:hello@clinic.test">hello@clinic.test</a>.</p><p>&copy; 2019</p></body></html>';
let anth = [], cands = [];
const J = (o, s = 200) => Response.json(o, { status: s });
const use = (name, input) => J({ content: [{ type: "tool_use", id: "t" + (++seq), name, input }], stop_reason: "tool_use", usage: { input_tokens: 900, output_tokens: 100 } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = JSON.parse(init.body); } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const parts = decodeURIComponent(qs).split("&"); const ok = (r) => parts.every((p) => one(r, p));
    if (m === "GET") return J(t.filter(ok));
    if (m === "POST") { const up = /on_conflict=website/.test(qs); const rows = [].concat(body || []).map((r) => { const ex = up && t.find((x) => x.website === r.website); if (ex) { Object.assign(ex, r); return ex; } const n = { id: "id" + (++seq), created_at: new Date().toISOString(), ...r }; if (path === "team_settings") { const i = t.findIndex((x) => x.key === n.key); if (i >= 0) t[i] = n; else t.push(n); } else t.push(n); return n; }); return J(rows); }
    if (m === "PATCH") { const hit = t.filter(ok); for (const r of hit) Object.assign(r, body); return J(hit); }
    return J([]); }
  if (u.startsWith("https://places.googleapis.com/v1/places:searchText")) return J({ places });
  if (u.includes("api.anthropic.com")) {
    anth.push(body);
    const names = (body.tools || []).map((t) => t.name), text = JSON.stringify(body.messages);
    if (names.includes("submit_candidates")) return use("submit_candidates", { clinics: cands });
    if (names.includes("save_search")) return use("save_search", { query: "physio Noosa", position: 7, ahead: ["Coast Physio"], ai_mention: false, notes: "Page one, low down." });
    if (names.includes("save_contact")) {
      // the AI searches first and finishes without saving; it only saves when it is made to
      if (!body.tool_choice) return J({ content: [{ type: "text", text: "I searched their listings." }], stop_reason: "end_turn", usage: { input_tokens: 4000, output_tokens: 50, server_tool_use: { web_search_requests: 2 } } });
      const name = Object.keys(contact).find((n) => text.includes(n));
      return use("save_contact", contact[name] || { email: null, email_source_url: null, website: null, about: "A barber." });
    }
    if (names.includes("write_outreach")) return use("write_outreach", { clinics: [] });
    return J({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  }
  if (/modernbarber\.test/.test(u)) return new Response(MODERN, { status: 200, headers: { "content-type": "text/html" } });
  if (/(clinic|fresh|stale)\.test/.test(u)) return new Response(SITE, { status: 200, headers: { "content-type": "text/html" } });
  if (u.includes("cloudflare-dns.com")) return J({ Status: 0, Answer: [{ type: 15, data: "10 mx.example.com." }] });
  if (u.includes("api.telegram.org")) return J({ ok: true, result: { message_id: 1 } });
  return J({ ok: true }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", PUBLIC_ORIGIN: O, GOOGLE_PLACES_KEY: "gp" };
const call = async (path, b) => { const r = await w.fetch(new Request(O + "/api/v1/team" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer k", "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const asksFor = (tool, name) => anth.filter((b) => (b.tools || []).some((t) => t.name === tool) && (!name || JSON.stringify(b.messages).includes(name)));
const seen = () => DB.team_settings.find((r) => r.key === "research_seen")?.value || {};

// 1. No-website finder: the contact lookup for two businesses
let x = await call("/nosite/run", { vertical: "beauty", city: "Noosa", count: 8 });
assert(x.j.ok && x.j.round.had_site === 1 && x.j.round.saved === 0, "The no-website finder looks both up: one has a modern website after all, one is too quiet");
const a1 = asksFor("save_contact", "Modern Barber Co"), b1 = asksFor("save_contact", "Quiet Trims");
assert(a1.length === 2 && b1.length === 2, "Each lookup takes 2 AI calls, not 3: after searching without saving, the next call makes it save (" + a1.length + ", " + b1.length + ")");
assert(!a1[0].tool_choice && a1[1].tool_choice && a1[1].tool_choice.name === "save_contact", "The first call is free to search, the second is made to save what it found");
const sys = (b) => JSON.stringify(b.system), tools = (b) => JSON.stringify(b.tools);
// v477 the second (forced, last) call used to mark the conversation for caching too; that cache was never read (the save
// ends the ask), so it only cost a quarter more. Now both calls carry the mark on the fixed part and the last one writes none.
assert(a1[0].tools.at(-1).cache_control?.type === "ephemeral" && a1[1].tools.at(-1).cache_control?.type === "ephemeral" && !/cache_control/.test(JSON.stringify(a1[1].messages)) && /public contact details/.test(sys(a1[0])), "The fixed part is sent first with its cache mark on both calls, and the last (forced) call writes no conversation to the cache");
assert(sys(a1[0]) === sys(b1[0]) && tools(a1[0]) === tools(b1[0]) && !/Modern Barber|Quiet Trims/.test(sys(a1[0]) + tools(a1[0])), "Two businesses in a row send the same cacheable prefix; only the business is in the question");
const ns = seen().nosite || {};
assert(Object.keys(ns).includes("modernbarberco") && Object.keys(ns).includes("quiettrims") && Object.keys(ns).includes("0400333444"), "Both are remembered as looked at and left out (by name and phone)");
const before = anth.length;
x = await call("/nosite/run", { vertical: "beauty", city: "Noosa", count: 8 });
assert(x.j.ok && !asksFor("save_contact").slice(0).some((b) => anth.indexOf(b) >= before), "Run again: neither business is looked up again within 30 days");
// after 30 days they can be looked at again
DB.team_settings.find((r) => r.key === "research_seen").value.nosite = Object.fromEntries(Object.keys(ns).map((k) => [k, ago(31)]));
const before2 = anth.length;
x = await call("/nosite/run", { vertical: "beauty", city: "Noosa", count: 8 });
assert(anth.slice(before2).some((b) => (b.tools || []).some((t) => t.name === "save_contact")), "After 30 days a business can be looked up again");

// 2. Hunt: a website researched and left out last week is skipped before any research; one from 40 days ago isn't
DB.team_settings.find((r) => r.key === "research_seen").value.hunt = { "https://seenlastweek.test": ago(7), "https://seenlongago.test": ago(40) };
cands = [{ business_name: "Seen Last Week Physio", website: "https://seenlastweek.test", vertical: "allied", location: "Noosa", phone: "07 5000 0001" },
  { business_name: "Seen Long Ago Physio", website: "https://seenlongago.test", vertical: "allied", location: "Noosa", phone: "07 5000 0002" }];
x = await call("/hunt/start", { vertical: "allied", city: "Noosa", count: 5 });
const hunt = x.j.hunt;
assert(x.j.ok && hunt && hunt.candidates.length === 1 && /Seen Long Ago/.test(hunt.candidates[0].name), "A hunt skips a business researched and left out in the last 30 days, and keeps one from 40 days ago");
assert((hunt.results?.skipped || []).some((s) => /Seen Last Week/.test(s.name) && /researched in the last 30 days/.test(s.why)), "The skip says why: researched in the last 30 days");

// 3. Re-scan: a Google search check saved last week is reused, one from 40 days ago is run again
const fresh = { query: "physio Noosa Heads", position: 4, ahead: ["Coast Physio"], ai_mention: false, notes: "Page one.", at: ago(7) };
DB.agent_prospects.push(
  { id: "pf", business_name: "Fresh Physio", website: "fresh.test", vertical: "allied", location: "Noosa", status: "to_send", leak_report: { scan_version: "old", search: fresh } },
  { id: "ps", business_name: "Stale Physio", website: "stale.test", vertical: "allied", location: "Noosa", status: "to_send", leak_report: { scan_version: "old", search: { ...fresh, at: ago(40) } } });
x = await call("/rescan", { limit: 5 });
assert(x.j.ok && x.j.hunt && x.j.hunt.candidates.length === 2, "A re-scan of two existing prospects starts");
const before3 = anth.length;
for (let i = 0; i < 3; i++) await call("/hunt/step", { id: x.j.hunt.id });
const searches = anth.slice(before3).filter((b) => (b.tools || []).some((t) => t.name === "save_search"));
assert(searches.length === 1 && JSON.stringify(searches[0].messages).includes("Stale Physio"), "Only the prospect whose search check is 40 days old is searched again (" + searches.length + " search asks)");
const pf = DB.agent_prospects.find((p) => p.id === "pf");
assert(pf.leak_report.search && pf.leak_report.search.at === fresh.at && pf.leak_report.search.position === 4, "The fresh one keeps last week's search result, with its date");
console.log("outreach research cost (SHOULD 95) v453: all passed");
