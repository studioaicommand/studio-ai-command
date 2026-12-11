// v245 (SHOULD 48) "Was this already sent?" checks fail closed: when the database can't say, Command makes nothing
// rather than a twin. Covers the automatic outreach limit, phone call-back cards, inbox replies, monthly invoices,
// the finder's emails and rescans.
import fs from "node:fs";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const src = fs.readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
const fn = (name) => { const m = src.match(new RegExp("async function " + name + "\\([\\s\\S]*?\\n}")); if (!m) throw new Error("no " + name); return m[0]; };
const down = async () => { throw new Error("Supabase 503 upstream connect error"); };

// 1. Automatic outreach: today's count can't be read -> ask Ty, never past the daily limit.
const decide = new Function("getSettings", "commandOn", "INTERNAL", "outCfg", "enrolOkForCommand", "select", "URGENT", fn("decide") + ";return decide")(
  async () => ({}), () => true, new Set(), async () => ({ target: 40 }), async () => null, down, new Set());
let r = await decide({}, { type: "campaign_enrol", params: {} }, { settings: { limits: { auto_enrol_per_day: 40 } } });
assert(r.route === "ask" && /couldn't check/.test(r.why), "Outreach: if today's automatic sends can't be counted, it asks Ty (" + r.why + ")");
const ok = new Function("getSettings", "commandOn", "INTERNAL", "outCfg", "enrolOkForCommand", "select", "URGENT", fn("decide") + ";return decide")(
  async () => ({}), () => true, new Set(), async () => ({ target: 40 }), async () => null, async () => [], new Set());
r = await ok({}, { type: "campaign_enrol", params: {} }, { settings: { limits: { auto_enrol_per_day: 40 } } });
assert(r.route === "auto", "...and still sends automatically when the count reads fine");

// 2. Phone call-back card: the duplicate check can't be read -> no card (the caller rings the owner instead).
const inserted = [];
const pf = new Function("instGet", "select", "insert", "inboxWrite", "PHONE_FU_STOP", "INBOX_LIMITS", "notify", "esc", "route", fn("phoneFollowup") + ";return phoneFollowup")(
  async () => ({ custom: true, business_name: "Test Academy" }), down, async (env, t, rows) => { inserted.push(rows); return rows; }, async () => ({ reply: "hi" }), [], { perDay: 50 }, async () => {}, (s) => s, async () => {});
let threw = false; try { await pf({}, { log: { id: "c1", contactId: "k1", fromNumber: "+61400000000" }, c: { phone: "+61400000000", tags: [] }, who: "Sam", summary: "", booked: false }); } catch { threw = true; }
assert(threw && !inserted.length, "Phone: with the duplicate check unreadable, no call-back card is made (never a twin)");
assert(/phoneFollowup\(env, \{ log, c, who, summary, transcript, booked, urgent, settings \}\)\.catch\(async \(e\) => \{[\s\S]{0,400}Ring back/.test(src), "...and the owner is told on Telegram to ring them back instead");

// 3. Inbox replies, invoices, rescans and the finder: the guarding reads no longer swallow errors.
const inbox = fn("inboxHandle");
assert(/'type=eq\.ghl_reply&params->>message_id=eq\.' \+ encodeURIComponent\(msgId\) \+ '&select=id&limit=1'\);/.test(inbox), "Inbox: 'already answered?' fails closed (the sweep keeps the message and retries)");
assert(/'type=eq\.ghl_reply&created_at=gte\.' \+ encodeURIComponent\(dayStart\) \+ '&select=id,params'\);/.test(inbox), "Inbox: today's reply count fails closed");
assert(/'&select=id,params&limit=5'\);/.test(inbox), "Inbox: 'already waiting on Ty?' fails closed");
assert(/"type=eq\.ghl_invoice&params->>period=eq\." \+ mk \+ "&select=id,params&limit=300"\);/.test(src), "Invoices: this month's drafts fail closed (never a second invoice)");
assert(/finder_email&status=eq\.pending&select=params&limit=200"\)\.catch\(\(\) => null\);\s*if \(!pend\) return json\(\{ ok: false/.test(src), "Finder: an email can't be queued twice when the check fails");
assert(/campaign_enrol&status=eq\.pending&select=id,params&limit=500"\); \/\/ v245/.test(src), "Rescans: stale queued emails are always cleared first");
console.log("dupe guards: all passed");
