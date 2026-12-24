// v473 (SHOULD 99, QA 25 Dec): the client guide tells an owner about every message Command writes to their customers:
// what is sent, where to switch it off, and that nothing goes without their OK. Before this the guide had no word on
// invoice reminders, win-back, unhappy customers, review replies, rebooking, freed spots, next-visit nudges, quote
// check-ins or the 1 to 5 question.
// The guide is held to the product: each switch it names is in the shipped client app, each default it states is what
// a new client Command really does, each switch it says stops something saves "off", the cards it calls one-at-a-time
// really are kept out of Approve all, and a new kind of customer card (added to the never-in-bulk rule in
// src/063-autopilot.mjs) fails here until the guide has a line for it.
// Client build (worker-client.mjs, Test Academy, everything mocked). Fails on v472: the guide has none of it.
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const guide = fs.readFileSync(ROOT + "kit/CLIENT GUIDE - your Command.md", "utf8");
const start = guide.indexOf("## Messages Command writes to your customers");
assert(start > 0, "the guide has a section on the messages Command writes to the owner's customers");
const sec = guide.slice(start, guide.indexOf("\n## ", start + 5));
const every = sec.slice(sec.indexOf("### On every plan"), sec.indexOf("### On Growth and Multi-location"));
const growth = sec.slice(sec.indexOf("### On Growth and Multi-location"));
const line = (part, head) => (part.split("\n").find((l) => l.startsWith("- **" + head)) || "");

let DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|neq)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  return m[1] === "eq" ? val === m[2] : m[1] === "neq" ? val !== m[2] : val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r }));
      for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = r; else t.push(r); }
      return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [{ id: "pipe-1", name: "Sales", stages: [{ id: "st-quote", name: "Quote sent", position: 0 }] }], total: 0 });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(ROOT + "worker-client.mjs?guide99")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", GHL_CALENDAR_ID: "cal-1", PUBLIC_ORIGIN: "https://academy.test", GHL_TIMEOUT_MS: "500", BRAIN_QA: "off" };
const go = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits.splice(0)); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j: j || {}, t }; };
const r0 = await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, modules: {} });
assert(r0.s === 200, "Test Academy client copy is set up");
await setPlan(w, env, env.PUBLIC_ORIGIN, "growth");
const js = (await go("/app/app.js")).t;

// the promise at the top
assert(/Nothing goes until you tap Approve\./.test(sec) && /Tap \*\*Reject\*\* and it isn't sent\./.test(sec), "the section opens with: nothing goes until Approve, Reject and it isn't sent");
assert(/never in an Approve all/.test(sec) && /asked not to be contacted/.test(sec), "...says the cards are never in an Approve all, and people who opted out are left alone");
assert(/\*\*Follow-ups until they book\*\* and the score question below go without your tap only if you choose \*\*Auto-send\*\*/.test(sec) && sec.includes("**Save replies**"), "...and says which kinds can go without a tap, and only on Auto-send or Autopilot");

// every switch the guide names is in the app the client opens
const M = "**Settings › Autopilot › Message replies**", B = "**Settings › Brand & features › ";
for (const [head, part, wants] of [
  ["How did we go?", every, ["**Ask how it went first**", "**Google review requests**", M, "only sends it once you tap **Approve**", "**Auto-send** and both go without a card"]],
  ["Unhappy customers", every, ["at any hour", "score of 1 to 3", "never sent on its own, even with Auto-send on", "no switch"]],
  ["Google review replies", every, ["never posts it", "**Copy reply**", "**Reply on Google**", "**Send private message**"]],
  ["Urgent words", every, [B + "Urgent words**", "sends nothing to the customer"]],
  ["Missed appointments", growth, ["**Rebook missed appointments**", M]],
  ["Freed spots", growth, ["up to 5 people", "nothing is booked until you approve", "**Fill freed spots**", M]],
  ["Due for their next visit", growth, ["**Usual gap**", B + "Offers and prices**", "Write **none**", "**Next-visit nudges**", M]],
  ["Quote follow-ups", growth, ["Off until you switch it on", "**Quote follow-ups**", M, "2, 5 and 10 days", "never changes the price"]],
  ["Invoice reminders", growth, ["Off until you switch it on", "**Invoice reminders**", M, "1, 7 and 14 days", "paid by the time you approve, nothing goes"]],
  ["Win back past customers", growth, ["On from the start", "Monday at 10am", "**Turn off win-back**", B + "Win back past customers**", "3 to 12 months ago"]],
  ["Calls and messages that could have been money", growth, ["for you to approve", "**Follow-ups until they book**"]]
]) { const l = line(part, head); assert(l, "the guide has a line on: " + head); for (const t of wants) assert(l.includes(t), "  ...it says " + t); }
for (const t of ["Ask how it went first", "Google review requests", "Follow-ups until they book", "Auto-send", "Save replies", "Copy reply", "Reply on Google", "Send private message", "URGENT WORDS", "Rebook missed appointments", "Fill freed spots", "Next-visit nudges", "Usual gap", "Offers and prices", "Quote follow-ups", "Invoice reminders", "Turn off win-back", "WIN BACK PAST CUSTOMERS"]) assert(js.includes(t), "the client's app has what the guide names: " + t);

// the defaults it states are what a new client Command does, and each switch really saves off
const wb = await go("/api/v1/team/winback");
assert(wb.s === 200 && wb.j.settings.on === true && wb.j.settings.months === 3, "win-back is on from the start at 3 months, as the guide says (" + JSON.stringify(wb.j.settings) + ")");
const off = await go("/api/v1/team/winback/settings", { on: false });
assert(off.s === 200 && (await go("/api/v1/team/winback")).j.settings.on === false, "...and Turn off win-back turns it off");
const src = (f) => fs.readFileSync(ROOT + "src/" + f, "utf8");
const inbox = async () => (((await go("/api/v1/team/settings")).j.settings || {}).inbox) || {};
const hub = src("044-team-hub.mjs"), a = hub.indexOf("function inboxSettings("), fnEnd = hub.indexOf("\n}", a) + 2;
const inboxSettings = new Function("INBOX_DEFAULT", "INBOX_MODE_KEYS", hub.slice(a, fnEnd) + "\nreturn inboxSettings;")({}, ["sms", "ig", "fb", "chat", "email", "followup", "reviews"]);
const d = inboxSettings({ inbox: await inbox() });
assert(d.rebook === "on" && d.spots === "on" && d.due === "on" && d.review_first === "on" && d.quotes === "off" && d.invoices === "off" && d.invoice_days.join() === "1,7,14" && d.followup === "approve" && d.reviews === "approve", "a new client starts as the guide says: rebooking, freed spots, next-visit nudges and the 1 to 5 question on, quotes and invoices off, reminders at 1, 7 and 14, follow-ups and reviews waiting for approval");
const sv = await go("/api/v1/team/settings", { inbox: { rebook: "off", spots: "off", due: "off", review_first: "off", followup: "off", reviews: "off" } });
const n = inboxSettings({ inbox: await inbox() });
assert(sv.s === 200 && n.rebook === "off" && n.spots === "off" && n.due === "off" && n.review_first === "off" && n.followup === "off" && n.reviews === "off", "...and the switches it names save off (" + JSON.stringify(n) + ")");

// the cards it calls one-at-a-time really are, and a new kind of customer card needs a line in the guide
const ap = src("063-autopilot.mjs"), rule = ap.slice(ap.indexOf("function apNeverBulk("), ap.indexOf("\n", ap.indexOf("function apNeverBulk(")));
const KINDS = { review_tag: "How did we go?", make_it_right: "Unhappy customers", unhappy: "Unhappy customers", review_rescue: "Google review replies", rebook: "Missed appointments", spot_fill: "Freed spots", spot: "Freed spots", due_visits: "Due for their next visit", quote_followups: "Quote follow-ups", quote_reply: "Quote follow-ups", invoice_reminders: "Invoice reminders", money_list: "Calls and messages that could have been money" };
const inRule = [...rule.matchAll(/a\.params\.(source|kind|hold) === "([a-z_]+)"/g)].map((x) => [x[1], x[2]]).filter(([, v]) => v !== "claude_link"); // Claude's drafts have their own section, Connect Claude
assert(inRule.length >= 11, "read the never-in-an-Approve-all rule (" + inRule.map((x) => x[1]).join(", ") + ")");
for (const [, v] of inRule) assert(KINDS[v] && line(sec, KINDS[v]), "customer card \"" + v + "\" is in the guide" + (KINDS[v] ? " under " + KINDS[v] : ": add a line to kit/CLIENT GUIDE - your Command.md saying what is sent and how to stop it"));
const neverBulk = new Function("AP_NEVER_BULK", rule + "\nreturn apNeverBulk;")(new Set());
for (const [k, v] of [["kind", "make_it_right"], ["kind", "review_rescue"], ["source", "rebook"], ["source", "spot_fill"], ["source", "due_visits"], ["source", "quote_followups"], ["source", "invoice_reminders"], ["source", "money_list"]]) assert(neverBulk({ type: "ghl_followup", params: { [k]: v } }) === true, "a " + v + " card is kept out of Approve all");
assert(!/—|–/.test(sec) && !/\bGHL\b|webhook|\bcron\b|A\$|\bTy\b/.test(sec), "the section is in plain words: no dashes, jargon, prices or Studio's own names");
console.log("1 passed, 0 failed");
