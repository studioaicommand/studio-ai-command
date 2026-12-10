// v179 runtime: 40 a day set in the cloud, automatic replies un-marked, refused enrolments retried with clean emails,
// and one follow-up for a concept email nobody answered.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const now = () => new Date().toISOString();
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
const DB = {
  team_settings: [{ key: "outreach_daily", value: { on: true, target: 10, start: "2026-11-11T00:00:00Z" } }, { key: "campaign", value: { per_domain_cap: 100, sending_domains: ["outreach.studioflowandsystems.com"] } }],
  agent_prospects: [
    { id: "pa", business_name: "Auto Dental", status: "replied", ghl_contact_id: "c-auto", updated_at: ago(30) },
    { id: "pr", business_name: "Real Physio", status: "replied", ghl_contact_id: "c-real", updated_at: ago(30) },
    { id: "pq", business_name: "Lawyer Co", status: "queued", email: "law@mlynch.com.au\\", vertical: "legal", updated_at: ago(2) },
    { id: "pc", business_name: "Cold Plumbing", status: "sent", email: "hi@cold.test", updated_at: ago(6) }
  ],
  team_actions: [
    { id: "f1", type: "campaign_enrol", status: "failed", title: "Campaign: Lawyer Co", created_at: ago(1), params: { prospect_id: "pq", email: "law@mlynch.com.au\\", phone: "+61 7 3221 4300", business_name: "Lawyer Co", vertical: "legal", subject: "Quick one", body: "x".repeat(80) }, result: { error: "Not enrolled: law@mlynch.com.au\\ isn't published on mlynch.com.au" } },
    { id: "e1", type: "ghl_email", status: "done", created_at: ago(5), params: { source: "studio_cold", contact_id: "c-cold", prospect_id: "pc", subject: "A new homepage for Cold Plumbing", body: "Hi Sam,\n\nhttps://studioflowandsystems.app/demo/abc/pack\n\nTy", email: "hi@cold.test", auto: true } }
  ]
};
const tg = [], sent = [], untag = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { let m = v.match(/^eq\.(.*)$/); if (m) return String(r[k] ?? "") === m[1]; m = v.match(/^gte\.(.*)$/); if (m) return String(r[k] ?? "") >= m[1]; if (v === "not.is.null") return r[k] != null; if (v === "is.null") return r[k] == null; return true; });
const J = (o) => Response.json(o);
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return J(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return J(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return J(rows); }
    return J([]); }
  if (u.includes("/conversations/search") && u.includes("contactId=c-auto")) return J({ conversations: [{ id: "ca" }] });
  if (u.includes("/conversations/search") && u.includes("contactId=c-real")) return J({ conversations: [{ id: "cr" }] });
  if (u.includes("/conversations/ca/messages")) return J({ messages: { messages: [{ direction: "outbound", body: "our email" }, { direction: "inbound", body: "Thanks for your email. Our practice will be closed over the Christmas break and we reopen on 6 January." }] } });
  if (u.includes("/conversations/cr/messages")) return J({ messages: { messages: [{ direction: "inbound", body: "Yes keen, can you call me Thursday?" }] } });
  if (u.includes("/contacts/") && u.includes("/tags") && m === "DELETE") { untag.push(u); return J({ tags: [] }); }
  if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return J({ messageId: "m" + sent.length }); }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return J({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return J({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return J({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { OPENAI_API_KEY: "o", COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", PUBLIC_ORIGIN: "https://studioflowandsystems.app", COMMAND_QUEUE: { send: async () => {} } };
const jobs = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.parse("2026-12-09T01:00:00Z") }, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs);
const set = (k) => DB.team_settings.find((s) => s.key === k)?.value || {};
assert(set("outreach_daily").target === 40, "Daily cold-email target set to 40 in the cloud");
assert(set("campaign").per_domain_cap === 40, "Hard limit from the outreach address is 40 a day");
const P = Object.fromEntries(DB.agent_prospects.map((p) => [p.id, p]));
assert(P.pa.status === "sent" && untag.some((u) => u.includes("c-auto")), "A holiday auto-reply is no longer counted as a reply (back to sent, replied tag removed)");
assert(P.pr.status === "replied", "A real reply stays a reply");
assert(P.pq.email === "law@mlynch.com.au", "Stored email cleaned of the stray backslash");
const retry = DB.team_actions.find((a) => a.type === "campaign_enrol" && a.params?.retry_of === "f1");
assert(retry && retry.params.email === "law@mlynch.com.au" && retry.params.phone === "+61732214300", "Refused enrolment retried with the clean email and phone");
const fup = DB.team_actions.find((a) => a.params?.source === "studio_fup");
assert(fup && /^Hi Sam,/.test(fup.params.body) && fup.params.body.includes("/demo/abc/pack") && fup.params.subject === "Re: A new homepage for Cold Plumbing", "One follow-up written for the unanswered concept email");
assert(sent.some((s) => s.contactId === "c-cold" || s.contact_id === "c-cold" || JSON.stringify(s).includes("c-cold")), "and sent from the outreach address");
assert(!/—|–/.test(fup.params.body), "No dashes in the follow-up");
const jobs2 = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.parse("2026-12-09T02:00:00Z") }, env, { waitUntil(p) { jobs2.push(p); } }); await Promise.all(jobs2);
assert(DB.team_actions.filter((a) => a.params?.source === "studio_fup").length === 1, "Never a second follow-up");
console.log("v179 outreach run: all passed");
