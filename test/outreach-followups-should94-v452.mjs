// v452 (SHOULD 94) every cold email, whether Command sent it or the GoHighLevel campaign workflow did after an
// enrolment, gets up to 2 short follow-ups (day 3+ and day 8+), stopping on a reply, an opt-out, a booked call or
// follow-ups the workflow already sent; a failed send is tried again, never marked done; nothing goes out while the
// daily cold emails are paused; the scoreboard counts follow-ups from both routes.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const now = () => new Date().toISOString();
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
const P = (id, name, extra = {}) => ({ id, business_name: name, status: "sent", email: id + "@biz.test", updated_at: ago(10), ...extra });
const enrol = (id, pid, name, age, contact, extra = {}) => ({ id, type: "campaign_enrol", status: "done", title: "Campaign: " + name, created_at: ago(age), decided_at: ago(age), params: { prospect_id: pid, email: pid + "@biz.test", business_name: name, subject: "Quick question, " + name, body: "Hi there,\n\n" + "x".repeat(60) }, result: { ok: true, contact_id: contact, stream: 1, follow_ups: [] , ...extra } });
const fresh = () => ({
  team_settings: [{ key: "outreach_daily", value: { on: true, target: 40, start: "2026-10-01T00:00:00Z" } }, { key: "campaign", value: { per_domain_cap: 40, sending_domains: ["outreach.studioflowandsystems.com"] } }],
  agent_prospects: [
    P("p1", "Cold Plumbing", { decision_maker: "Sam Jones" }), P("p2", "Bright Dental", { decision_maker: "Dr Amy Lee" }), P("p3", "Reply Physio"),
    P("p4", "Booked Clinic", { call_status: "booked" }), P("p5", "Second Step", { leak_report: { last_mail_at: ago(5) } }), P("p6", "Workflow Co"),
    P("p7", "Fail Co"), P("p8", "Too Fresh"), P("p9", "Opted Out Co"), P("p10", "Personal Workflow")
  ],
  team_actions: [
    { id: "e1", type: "ghl_email", status: "done", created_at: ago(5), params: { source: "studio_cold", contact_id: "c1", prospect_id: "p1", subject: "A new homepage for Cold Plumbing", body: "Hi Sam,\n\nA short note.\n\nTy", email: "p1@biz.test", auto: true } },
    enrol("en2", "p2", "Bright Dental", 4, "c2"),
    enrol("en3", "p3", "Reply Physio", 4, "c3"),
    enrol("en4", "p4", "Booked Clinic", 4, "c4"),
    { id: "e5", type: "ghl_email", status: "done", created_at: ago(9.2), params: { source: "studio_cold", contact_id: "c5", prospect_id: "p5", subject: "A new homepage for Second Step", body: "Hi Jo,\n\nA short note.\n\nTy", email: "p5@biz.test", auto: true } },
    { id: "f5", type: "ghl_email", status: "done", created_at: ago(5), params: { source: "studio_fup", follow_up_of: "e5", fup_n: 1, contact_id: "c5", prospect_id: "p5", subject: "Re: A new homepage for Second Step", body: "Hi Jo, just checking" }, result: { sent_at: ago(5) } },
    enrol("en6", "p6", "Workflow Co", 9.5, "c6"),
    enrol("en7", "p7", "Fail Co", 3.5, "c7"),
    enrol("en8", "p8", "Too Fresh", 1, "c8"),
    enrol("en9", "p9", "Opted Out Co", 4, "c9"),
    enrol("en10", "p10", "Personal Workflow", 4, "c10", { follow_ups: ["follow_up_1"] })
  ]
});
let DB = fresh();
const sent = [];
let failC7 = true;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { let m = v.match(/^eq\.(.*)$/); if (m) return String(r[k] ?? "") === m[1]; m = v.match(/^gte\.(.*)$/); if (m) return String(r[k] ?? "") >= m[1]; if (v === "not.is.null") return r[k] != null; if (v === "is.null") return r[k] == null; return true; });
const J = (o, s = 200) => Response.json(o, { status: s });
const msgs = {
  c3: [{ direction: "outbound", messageType: "TYPE_EMAIL", dateAdded: ago(4), body: "our email" }, { direction: "inbound", messageType: "TYPE_EMAIL", dateAdded: ago(2), body: "Yes, interested. Can you call me Thursday?" }],
  c6: [1, 2, 3].map((i) => ({ direction: "outbound", messageType: "TYPE_EMAIL", dateAdded: ago(10 - i * 3), body: "workflow email " + i }))
};
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return J(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return J(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return J(rows); }
    return J([]); }
  const cs = u.match(/\/conversations\/search\?.*contactId=(c\d+)/);
  if (cs) return J({ conversations: msgs[cs[1]] ? [{ id: "cv-" + cs[1] }] : [] });
  const cm = u.match(/\/conversations\/cv-(c\d+)\/messages/);
  if (cm) return J({ messages: { messages: msgs[cm[1]] || [] } });
  const ct = u.match(/\/contacts\/(c\d+)(\?|$)/);
  if (ct && m === "GET") return J({ contact: { id: ct[1], tags: ct[1] === "c9" ? ["outreach-opted-out"] : [] } });
  if (u.includes("/conversations/messages") && m === "POST") { if (body?.contactId === "c7" && failC7) return J({ message: "Email sending failed" }, 400); sent.push(body); return J({ messageId: "m" + sent.length }); }
  if (u.includes("api.telegram.org")) return J({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return J({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return J({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const env = { OPENAI_API_KEY: "o", COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", PUBLIC_ORIGIN: "https://studioflowandsystems.app", COMMAND_QUEUE: { send: async () => {} } };
const tick = async () => { const jobs = []; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs); };
const fupsOf = (id) => DB.team_actions.filter((a) => a.params?.source === "studio_fup" && a.params?.follow_up_of === id);
const to = (c) => sent.filter((s) => s.contactId === c);
const first = (id) => DB.team_actions.find((a) => a.id === id);

await tick();
const f1 = fupsOf("e1")[0];
assert(f1 && f1.status === "done" && to("c1").length === 1, "A cold email Command sent 5 days ago with no reply gets follow-up 1");
assert(f1.params.fup_n === 1 && /^Hi Sam,/.test(f1.params.body) && f1.params.subject === "Re: A new homepage for Cold Plumbing", "It greets them by name and answers the first email's subject");
assert(!/homepage concept I made|concept I made/i.test(f1.params.body) && /Cold Plumbing/.test(f1.params.body) && !/—|–/.test(f1.params.body) && !/\$\s?\d/.test(f1.params.body), "It no longer claims a concept was made, names the business, no dashes, no prices");
const f2 = fupsOf("en2")[0];
assert(f2 && f2.status === "done" && to("c2").length === 1, "A cold email the campaign workflow sent after an enrolment gets follow-up 1 too");
assert(/^Hi Amy,/.test(f2.params.body) && f2.params.subject === "Re: Quick question, Bright Dental" && /outreach\.studioflowandsystems\.com/.test(to("c2")[0].emailFrom || ""), "...greeting the decision maker, on the first email's subject, from the outreach address");
assert(!fupsOf("en3").length && !to("c3").length && /wrote back/.test(first("en3").params.fup_stop || ""), "Someone who wrote back (seen in GoHighLevel) gets none, and their follow-ups stop");
assert(!fupsOf("en4").length && !to("c4").length && /booked/.test(first("en4").params.fup_stop || ""), "A booked call gets none");
assert(!fupsOf("en9").length && !to("c9").length && first("en9").params.fup_stop, "An opted-out contact gets none");
const f5 = fupsOf("e5").filter((a) => a.params.fup_n === 2)[0];
assert(f5 && f5.status === "done" && to("c5").length === 1 && /^Hi Jo,\n\nLast note from me/.test(f5.params.body), "Day 9 with follow-up 1 sent 5 days ago: follow-up 2, the last one");
assert(!fupsOf("en6").length && !to("c6").length && first("en6").params.fup_stop, "A contact the workflow already sent 3 emails gets none from Command");
assert(!fupsOf("en8").length && !to("c8").length, "A cold email only a day old gets none yet");
assert(!fupsOf("en10").length && !to("c10").length, "An enrolment whose workflow sends its own personalised follow-ups gets none from Command");
const f7 = fupsOf("en7");
assert(f7.length === 1 && f7[0].status === "failed" && !to("c7").length && !first("en7").params.fup_stop && !first("en7").params.fup_done, "A follow-up that fails to send is kept as failed, not marked done");

failC7 = false;
await tick();
const f7b = fupsOf("en7");
assert(f7b.length === 2 && f7b.some((a) => a.status === "done") && to("c7").length === 1, "...and is tried again on the next run and sent");
assert(to("c1").length === 1 && to("c2").length === 1 && to("c5").length === 1, "Nobody gets a second email the same day, and follow-up 2 waits until day 8");
assert(/two follow-ups/.test(first("e5").params.fup_stop || ""), "After 2 follow-ups, it stops for good");

const sb = await (await w.fetch(new Request("https://studioflowandsystems.app/api/v1/team/outreach-scoreboard", { headers: { Authorization: "Bearer k" } }), env, { waitUntil() {} })).json();
assert(sb.week && sb.week.follow_ups >= 4, "The scoreboard counts follow-ups from both routes (" + (sb.week && sb.week.follow_ups) + ")");

// paused: the daily cold emails are off, so no follow-ups either
DB = fresh(); sent.length = 0; failC7 = false;
DB.team_settings[0].value.on = false;
DB.team_settings.push({ key: "out_limits_v179", value: { at: ago(30), target: 40 } }); // the one-off 40-a-day switch ran long ago
await tick();
assert(DB.team_settings[0].value.on === false && !sent.length && !DB.team_actions.some((a) => a.params?.source === "studio_fup" && a.id.startsWith("id")), "With the daily cold emails paused, no follow-up goes out");
console.log("v452 cold email follow-ups: all passed");
