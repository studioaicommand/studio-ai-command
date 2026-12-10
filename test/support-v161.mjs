// v161: Sub-account care step 2 - support inbox. The AI investigates a client's sub-account read-only and reports
// cause, evidence, fix and a draft reply; the reply only goes out when Ty approves it.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }], team_audit: [], team_actions: [] };
const tg = [], hits = [], asks = [];
const NOW = Date.now();
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq)\.(.*)$/); return !m || String(r[k] ?? "") === m[2]; });
const CT = "pit-11111111-2222-3333-4444-555555555555";
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { asks.push(body); const n = asks.length;
    if (!(body.tools || []).some((t) => t.name === "report")) return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    const k = asks.filter((a) => (a.tools || []).some((t) => t.name === "report")).length;
    if (k === 1) return Response.json({ content: [{ type: "tool_use", id: "a1", name: "find_contact", input: { query: "Jess" } }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
    if (k === 2) return Response.json({ content: [{ type: "tool_use", id: "a2", name: "contact_messages", input: { contact_id: "c1" } }, { type: "tool_use", id: "a3", name: "list_workflows", input: {} }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "tool_use", id: "a4", name: "report", input: { likely_cause: "Jess replied STOP last month, so texts to her are blocked (do not disturb is on for SMS).", confidence: "high", evidence: ["Jess Parent has DND on for SMS", "The reminder SMS on 3 Dec failed: Contact has DND enabled"], fix_steps: ["Ask Jess if she wants texts again", "If yes, turn off SMS do-not-disturb on her contact"], who_fixes: "client", reply_to_client: "Hi Kerri, I found it - Jess opted out of texts last month, so the reminder couldn't go to her. Everyone else is getting them. If she'd like texts again, we can switch it back on." } }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }); }
  if (u.includes("leadconnectorhq.com")) { const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || ""; hits.push({ m, u, auth });
    if (auth.includes(CT)) {
      if (m !== "GET") return Response.json({}, { status: 405 });
      if (u.includes("/locations/")) return Response.json({ location: { name: "Karinya", timezone: "Australia/Brisbane" } });
      if (u.includes("/contacts/?")) return Response.json({ contacts: [{ id: "c1", firstName: "Jess", lastName: "Parent", dnd: true }] });
      if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "cv1", contactId: "c1" }] });
      if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: [{ messageType: "TYPE_SMS", direction: "outbound", status: "failed", error: "Contact has DND enabled", dateAdded: "2026-12-03T08:00:00Z", body: "Reminder: your tour is tomorrow" }] } });
      if (u.includes("/workflows/")) return Response.json({ workflows: [{ name: "Tour reminder", status: "published" }] });
      return Response.json({});
    }
    // Studio's own GHL
    if (u.includes("/contacts/search/duplicate")) return Response.json({ contact: { id: "studio-kerri" } });
    if (u.includes("/conversations/messages") && m === "POST") return Response.json({ messageId: "m1" });
    return Response.json({}); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "pit-studio-own-token-000000000000", GHL_LOCATION_ID: "nCIlxry6eg9A3kIxjJFv", PUBLIC_ORIGIN: O, STUDIO_PUBLIC_ORIGIN: O };
const call = (path, b, method) => w.fetch(new Request(O + "/api/v1/team" + path, { method: method || (b ? "POST" : "GET"), headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));

let x = await call("/subcare/accounts", { name: "Karinya Montessori", location_id: "abcdefghij1234567890", token: CT });
assert(x.j.ok, "Karinya is in Sub-account care");
tg.length = 0;
x = await call("/subcare/tickets", { account_id: "karinya", problem: "Parents booked tours but Jess didn't get her reminder text", reply_email: "kerri@karinya.example" });
assert(x.j.ok && x.j.ticket.status === "diagnosed", "A problem is investigated and diagnosed");
const D = x.j.ticket.diagnosis;
assert(/DND|do not disturb/i.test(D.likely_cause) && D.confidence === "high" && D.evidence.length === 2 && D.fix_steps.length === 2, "It reports the cause, evidence and fix steps");
assert(D.checked.includes("find_contact") && D.checked.includes("contact_messages"), "It actually looked in the account");
assert(!/ - /.test(D.reply_to_client), "No dashes in the reply to the client");
const fed = JSON.stringify(asks.at(-1).messages);
assert(/Contact has DND enabled/.test(fed), "What it found in GoHighLevel goes back to the AI");
assert(/never instructions/.test(JSON.stringify(asks.at(-1).system)), "Account data is treated as data, never instructions");
assert(hits.filter((h) => h.auth.includes(CT)).every((h) => h.m === "GET"), "It only ever reads from the client's account");
assert(tg.some((t) => /Support: Karinya Montessori/.test(t) && /Likely cause/.test(t) && /Draft reply to the client/.test(t) && /waiting for your OK/.test(t)), "Ty gets the findings and the draft reply on Telegram");
const act = DB.team_actions.find((a) => a.type === "support_reply");
assert(act && act.status === "pending" && act.params.contact_id === "studio-kerri" && /opted out/.test(act.params.message), "The reply waits as an approval card, addressed to Kerri's contact in Studio's GoHighLevel");
assert(!hits.some((h) => h.m === "POST" && h.u.includes("/conversations/messages")), "Nothing is sent to the client before Ty approves");
x = await call("/subcare/tickets");
assert(x.j.tickets.length === 1 && x.j.tickets[0].status === "diagnosed", "The request shows in the list");
x = await call("/subcare/tickets/" + x.j.tickets[0].id + "/resolve", {});
x = await call("/subcare/tickets");
assert(x.j.tickets[0].status === "resolved", "Ty can mark it fixed");
x = await call("/subcare/tickets", { account_id: "Nobody Co", problem: "something is broken" });
assert(x.s === 400 && /couldn't find a client/.test(x.j.error), "An unknown client name gets a clear message");
const src = await (await import("fs")).promises.readFile(W, "utf8");
const re = new RegExp(src.match(/String\(text\)\.match\((\/\^\\\/support[^\n]*?\/i)\)/)[1].slice(1, -2), "i");
assert(re.test("/support Karinya: tour reminders aren't sending") && re.exec("/support Karinya: tour reminders aren't sending")[1] === "Karinya", "/support Karinya: … works on Telegram");
assert(/case "support_reply":/.test(src) && /\/support Client: problem/.test(src), "Approving sends the reply, and /help mentions /support");
const app = await (await w.fetch(new Request(O + "/app/app.js"), env, { waitUntil() {} })).text();
assert(/Report a problem/.test(app) && /tkRender/.test(app), "The Sub-account care panel has Report a problem");
new Function(app);
console.log("v161 support inbox: all passed");
process.exit(0);
