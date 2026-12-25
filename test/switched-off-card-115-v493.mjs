// v493 (SHOULD 115) A card waiting in Approvals whose feature is switched off says so on the card, before the owner taps
// Approve, for every switch Approve goes by (test/switched-off-111-v488.mjs), and says nothing once it's on. It only tells:
// opening Approvals changes no card and sends nothing, and Approve and Reject do what they did. Settings that can't be read:
// no line. A 1 to 5 question that gives way to the plain review request (v492) says that instead. The words an earlier tap left
// on the card go once the line says it, or once they're no longer true. Same line on the "could have been money" follow-ups.
// Client Command (Test Academy, Sydney) and Studio's own; everything mocked. Fails on v492: no card said anything.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, iso = (t) => new Date(t).toISOString();
const SPOT = Math.ceil(Date.now() / H) * H + 5 * H, QUIET = iso(Date.now() - 6 * D);
let DB, seq = 0, settingsDown = false, reads = 0, writes = 0;
const fresh = () => { DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: {} }], team_actions: [] }; };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {}, sent = [], tagged = [], tg = [];
const person = (id, first) => (CONTACTS[id] = { id, firstName: first, lastName: "Lane", phone: "+61400000" + String(100 + Object.keys(CONTACTS).length), email: first.toLowerCase() + "@example.com", tags: [] });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (path === "team_settings" && m === "GET" && /key=eq\.inbox|winback_cfg/.test(qq)) reads++;
    if (m === "PATCH" || m === "POST") writes++;
    if (settingsDown && path === "team_settings" && m === "GET" && /key=eq\.inbox|winback_cfg/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: iso(Date.now()), ...r })); for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = r; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { const url = new URL(u), at = url.pathname;
    const tm = at.match(/^\/contacts\/(\w+)\/tags$/); if (tm && m === "POST") { tagged.push({ id: tm[1], tags: body.tags }); return Response.json({ tags: body.tags }); }
    if (/^\/contacts\/\w+\/appointments$/.test(at)) return Response.json({ events: [] });
    if (at === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = at.match(/^\/contacts\/(\w+)$/); if (cm) return Response.json({ contact: CONTACTS[cm[1]] });
    if (/^\/opportunities\/\w+$/.test(at)) return Response.json({ opportunity: { id: at.split("/")[2], status: "open", pipelineId: "pipe1", pipelineStageId: "stage1", lastStageChangeAt: QUIET, updatedAt: QUIET, createdAt: QUIET } });
    if (/^\/invoices\/\w+$/.test(at)) return Response.json({ _id: at.split("/")[2], status: "sent", invoiceNumber: "7", total: 120, amountDue: 120, currency: "AUD", dueDate: iso(Date.now() - 8 * D), contactDetails: { id: "ctinvoice", name: "Ivy Lane" } });
    if (/free-slots$/.test(at)) return Response.json({ _dates_: { slots: [iso(SPOT)] } });
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [] }); }
  if (u.includes("api.telegram.org")) { tg.push({ at: u.split("/").pop(), ...body }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); };
const envFor = (key, origin) => ({ COMMAND_2FA: "off", STUDIO_TEST_KEY: key, FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TIMEOUT_MS: "500", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", GHL_CALENDAR_ID: "cal1", PUBLIC_ORIGIN: origin, BRAIN_QA: "off", PHONE_NO_RETRY: "1" });
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const caller = (w, env) => async (p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j: j || {} }; };

fresh();
const acad = (await import(WC + "?note115")).default, env = envFor("acad-key", "https://test-academy.test"), call = caller(acad, env);
let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Bathroom and shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const setting = (key) => { let x = DB.team_settings.find((y) => y.key === key); if (!x) DB.team_settings.push(x = { key, value: {} }); return x; };
const ON = { sms_live: true, sms: "approve", reviews: "approve", followup: "approve", review_first: "on", rebook: "on", spots: "on", due: "on", quotes: "on", quote_pipeline: "pipe1", quote_stage: "stage1", invoices: "on" };
const inbox = (v) => { setting("inbox").value = { ...ON, ...v }; };
const put = (id, first, type, params) => { person("ct" + id, first); const a = { id: "card" + id, department: "head_of_sales", type, title: "Text to " + first, reason: "why", status: "pending", created_at: iso(Date.now() - D), params: { contact_id: "ct" + id, contact_name: first + " Lane", channel: "sms", send_type: "SMS", subject: "", message: "Hi " + first + ", a message.", drafted_at: iso(Date.now() - D), ...params } }; DB.team_actions.push(a); return a; };
const went = (id) => sent.filter((x) => x.contactId === "ct" + id).length + tagged.filter((x) => x.id === "ct" + id && x.tags.includes("ask-for-review")).length;
const approve = (a) => call("/actions/" + a.id + "/approve", {});
const M = "Settings › Autopilot", B = "Settings › Brand & features";

// 1. Every kind of card with a switch: the line while it's off, nothing while it's on
const KINDS = [
  ["review", "Ava", "ghl_followup", { kind: "review" }, { reviews: "off" }, "Google review requests are"],
  ["ask", "Ben", "ghl_followup", { kind: "review", ask_first: true }, { review_first: "off", review_flow: "command" }, "Ask how it went first is"], // v492 no review link set, so no plain request can take its place (test/plain-review-114-v492.mjs has when one can)
  ["askr", "Cleo", "ghl_followup", { kind: "review", ask_first: true }, { reviews: "off" }, "Google review requests are"],
  ["tag", "Dev", "ghl_tags", { kind: "review_tag", add: ["ask-for-review"] }, { reviews: "off" }, "Google review requests are"],
  ["link", "Eve", "ghl_followup", { kind: "review_link", answered: true }, { reviews: "off" }, "Google review requests are"],
  ["nudge", "Fay", "ghl_followup", { kind: "review_chase" }, { reviews: "off" }, "Google review requests are"],
  ["spot", "Gus", "ghl_followup", { kind: "spot", source: "spot_fill", calendar_id: "cal1", start: iso(SPOT) }, { spots: "off" }, "Fill freed spots is"],
  ["due", "Hal", "ghl_followup", { kind: "due", source: "due_visits", last_visit_at: iso(Date.now() - 60 * D) }, { due: "off" }, "Next-visit nudges are"],
  ["rebook", "Jo", "ghl_followup", { kind: "rebook", source: "rebook", missed_at: iso(Date.now() - 2 * D) }, { rebook: "off" }, "Rebook missed appointments is"],
  ["quote", "Kit", "ghl_followup", { kind: "quote", source: "quote_followups", opportunity_id: "opp1", pipeline_id: "pipe1", stage_id: "stage1", quiet_since: QUIET }, { quotes: "off" }, "Quote follow-ups are"],
  ["invoice", "Ivy", "ghl_followup", { kind: "invoice", source: "invoice_reminders", invoice_id: "inv7", amount_due: 120 }, { invoices: "off" }, "Invoice reminders are"],
  ["fu", "Lou", "ghl_followup", { kind: "followup", step: 1 }, { followup: "off" }, "Follow-ups are"],
  ["money", "Max", "ghl_followup", { kind: "followup", source: "money_list", step: 1 }, { followup: "off" }, "Follow-ups are"]
];
const list = async (c = call) => (await c("/actions?status=pending")).j.actions || [];
const line = async (id, c) => ((await list(c)).find((x) => x.id === "card" + id) || {}).switched_off;
for (const [id, first, type, params, off, words] of KINDS) {
  const what = id + " card (" + words.replace(/ (is|are)$/, "") + ")", many = / are$/.test(words);
  const a = put(id, first, type, params);
  inbox({}); assert((await list()).some((x) => x.id === a.id) && await line(id) === undefined, what + ": switched on, the card says nothing about it");
  inbox(off); const before = JSON.stringify(a), w0 = writes, said = await line(id);
  assert(said === words + " switched off: this won't send until " + (many ? "they're" : "it's") + " back on (" + M + ").", "...switched off, it says so (" + said + ")");
  assert(!/\bGHL\b|Studio|\bTy\b|\u2014|\u2013/.test(String(said)) && JSON.stringify(a) === before && writes === w0 && went(id) === 0, "...opening Approvals changes nothing on the card and sends nothing");
  let x = await approve(a);
  const held = (await list()).find((y) => y.id === a.id);
  assert(x.s !== 200 && went(id) === 0 && a.status === "pending" && String(x.j.error).startsWith(words + " switched off, so nothing was sent."), "...Approve still sends nothing and says why");
  assert(held && held.switched_off === said && !(held.result && held.result.held), "...then the card says it once, not twice");
  settingsDown = true; const dn = (await list()).find((y) => y.id === a.id); settingsDown = false;
  assert(dn && dn.switched_off === undefined, "...settings that can't be read: the card is still listed, with no guess");
  inbox({}); const on = (await list()).find((y) => y.id === a.id);
  assert(on && on.switched_off === undefined && !(on.result && on.result.held), "...switched back on, neither the line nor the earlier tap's words are left");
  x = await approve(a); assert(x.s === 200 && went(id) === 1 && a.status === "done", "...and Approve sends it, once (" + (x.j.error || "sent") + ")");
}
// only its own switch counts, and a card with no switch never says anything
const OFF = { sms: "off", reviews: "off", spots: "off", due: "off", rebook: "off", quotes: "off", invoices: "off", followup: "off", review_first: "off" };
put("own", "Ned", "ghl_followup", { kind: "rebook", source: "rebook" }); inbox({ ...OFF, rebook: "on" });
assert(await line("own") === undefined, "a rebooking text says nothing when every switch but its own is off");
DB.team_actions = []; inbox(OFF);
put("rep", "Quin", "ghl_reply", { inbound: "Are you open Friday?" }); put("mir", "Rae", "ghl_followup", { kind: "make_it_right" }); put("gone", "Uma", "ghl_followup", { kind: "spot_gone", source: "spot_fill" });
DB.team_actions.push({ id: "cardtask", type: "owner_task", status: "pending", title: "Ring Mia", created_at: iso(Date.now()), params: null }, { id: "cardput", type: "ghl_reply", status: "pending", title: "Reply", created_at: iso(Date.now()), params: {}, result: { held: "you put this back after looking in Conversations." } });
reads = 0; r = await list();
assert(r.length === 5 && r.every((x) => x.switched_off === undefined) && r.find((x) => x.id === "cardput").result.held && reads === 0, "replies, make-it-right messages, \"that spot has gone\" and to-dos say nothing with everything off, other held words stay, and no settings are read for them");
put("d1", "Ann", "ghl_followup", { kind: "due" }); put("d2", "Bea", "ghl_followup", { kind: "quote" }); put("d3", "Cal", "ghl_followup", { kind: "spot" });
reads = 0; r = await list(); assert(r.filter((x) => x.switched_off).length === 3 && reads === 1, "several cards, one read of the settings (" + reads + ")");
r = (await call("/actions?status=history")).j.actions; assert(r.every((x) => x.switched_off === undefined), "Past decisions never says it");

// 2. The 1 to 5 question with only its own switch off: approving gives them the plain review request (v492), so it says that
DB.team_actions = []; put("q", "Ben", "ghl_followup", { kind: "review", ask_first: true });
const LINK = "https://g.page/r/test-academy/review", Q = "Ask how it went first is switched off, so this question won't go. Approve ";
for (const [cfg, end] of [
  [{ review_flow: "command", review_link: LINK }, "puts your plain Google review request here instead, for your OK."],
  [{ review_flow: "ghl" }, "puts your plain Google review request here instead, for your OK."],
  [{ review_flow: "command", review_link: LINK, reviews: "auto" }, "sends them your plain Google review request instead."]
]) { inbox({ review_first: "off", ...cfg }); const s = await line("q"); assert(s === Q + end, "a 1 to 5 question (" + JSON.stringify(cfg).replace(/"/g, "") + "): " + s); }
inbox({ review_first: "off", review_flow: "command", review_link: LINK });
let x = await approve(DB.team_actions[0]); r = await list();
assert(x.s === 200 && went("q") === 0 && r.length === 1 && r[0].params.kind === "review_link" && r[0].switched_off === undefined, "...and that's what Approve does: the question isn't sent, the plain request is waiting and says nothing");

// 3. Win back past customers
const wbCard = { id: "cardwb", department: "head_of_sales", type: "winback_campaign", title: "Win back 1 past customer", status: "pending", created_at: iso(Date.now() - D), params: { campaign_id: "wb1", subject: "Hi", message: "Hi {first_name}", people: [] } };
DB.team_actions = [wbCard]; setting("winback").value = { sent: {}, campaigns: [] };
await call("/winback/settings", { on: false });
assert(await line("wb") === "Win back past customers is switched off: this won't send until it's back on (" + B + ").", "a win-back list says win-back is switched off (" + await line("wb") + ")");
settingsDown = true; assert((await list()).length === 1 && await line("wb") === undefined, "...no guess when it can't be read"); settingsDown = false;
await call("/winback/settings", { on: true }); assert(await line("wb") === undefined, "...nothing once it's on");

// 4. What the owner sees: the app's own Approvals screen, and the older panel
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), env, ctx)).text();
const from = js.indexOf("const FIELDS = { ghl_reply"), to = js.indexOf("async function decide(item");
assert(from > 0 && to > from, "the client's app ships the Approvals screen");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const screen = async (history) => {
  const box = { innerHTML: "" }, node = () => ({ dataset: {}, classList: { toggle() {} }, style: {} });
  const $ = (sel) => sel === "#aList" ? box : node(), $$ = () => [];
  const team = async (p) => (await call(p)).j;
  await new Function("VIEWS", "$", "$$", "sk", "team", "D", "bust", "still", "BY", "esc", "ic", "ago", "cmoney", "render", "modal", "toast", "refreshBadges", "phLabel", js.slice(from, to).replace("apprHistory = false", "apprHistory = " + !!history) + "\nreturn VIEWS;")({}, $, $$, () => "", team, { pending: async () => (await team("/actions?status=pending")).actions }, () => {}, () => true, {}, esc, () => "", () => "1d", String, () => {}, null, null, null, () => "").approvals({ innerHTML: "" });
  return box.innerHTML; };
DB.team_actions = []; put("ui", "Hal", "ghl_followup", { kind: "due", last_visit_at: iso(Date.now() - 60 * D) }); put("ui2", "Quin", "ghl_reply", { inbound: "Hi" });
inbox({ due: "off" }); let html = await screen(false), one = (id) => html.split('data-id="').find((s) => s.startsWith("card" + id)) || "";
const SAID = esc("Next-visit nudges are switched off: this won't send until they're back on (" + M + ").");
assert(one("ui").includes(SAID) && one("ui").indexOf(SAID) > one("ui").indexOf("Hi Hal, a message.") && one("ui").indexOf(SAID) < one("ui").indexOf('data-do="approve"') && /data-do="reject"/.test(one("ui")), "on the card, between the words and the Approve and Reject buttons, which are both still there");
assert(one("ui2") && !/switched off/.test(one("ui2")), "...and not on the reply beside it");
await approve(DB.team_actions[0]); html = await screen(false); assert(one("ui").split("switched off").length === 2 && !/Held back/.test(one("ui")), "...once, also after a tap");
inbox({}); html = await screen(false); assert(one("ui") && !/switched off|Held back/.test(one("ui")), "...gone when it's switched back on");
inbox({ due: "off" }); await call("/actions/cardui/reject", {}); html = await screen(true); assert(/cardui/.test(html) && !/switched off:/.test(html), "...and not in Past decisions");
assert((await (await import("node:fs")).promises.readFile(WC, "utf8")).split("data-switched-off").length >= 4, "the older panel and the money list show the line too");

const css = await (await acad.fetch(new Request("https://test-academy.test/app/app.css"), env, ctx)).text();
assert(/\n\.offnote\{color:#fde68a\}html\[data-theme=ivory\] \.offnote\{color:#92400e\}/.test(css) && html.length && /class="sm offnote"/.test(js), "...in a colour that can be read on the dark and the light look");

// 5. A follow-up on the "could have been money" list, approved from Today or Overview
DB.team_actions = [{ id: "r-gus", type: "ghl_reply", status: "done", created_at: iso(Date.now() - 2 * D), title: "Reply to Gus", params: { contact_id: "ctgus", contact_name: "Gus", channel: "sms", send_type: "SMS", message: "Thanks!", message_id: "m1", inbound: "How much?", label: { type: "price_check", word: "Price check", mood: "neutral", money: true, service: "Leak repair", channel: "sms", from: "draft" } } }];
put("gus", "Gus", "ghl_followup", { kind: "followup", source: "money_list", step: 1 }); DB.studio_command_records = [];
const gus = async () => (((await call("/phone/money?days=7")).j.messages || [])[0] || {}).text_back || {};
inbox({ followup: "off" }); let g = await gus(); assert(g.id === "cardgus" && g.switched_off === "Follow-ups are switched off: this won't send until they're back on (" + M + ").", "a waiting money follow-up says follow-ups are switched off (" + g.switched_off + ")");
settingsDown = true; g = await gus(); settingsDown = false; assert(g.id === "cardgus" && g.switched_off === undefined, "...no guess when settings can't be read");
inbox({}); g = await gus(); assert(g.id === "cardgus" && g.switched_off === undefined, "...and nothing once they're on");

// 6. Studio's own Command
fresh(); const own = (await import(W + "?note115s")).default, senv = envFor("studio-key", "https://studio.test"), scall = caller(own, senv);
inbox({ reviews: "off", review_first: "off" }); put("st", "Wes", "ghl_followup", { kind: "review_chase" });
assert(await line("st", scall) === "Google review requests are switched off: this won't send until they're back on (" + M + ").", "Studio's own review nudge says it too");
inbox({}); assert(await line("st", scall) === undefined, "...and nothing once they're on");
console.log(bad ? bad + " FAILED, " + n + " passed" : n + " passed, 0 failed");
process.exit(bad ? 1 : 0);
