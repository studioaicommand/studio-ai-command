// v515 (NICE 126) On a client's Telegram, a customer called Ty Lane was shown under the owner's first name ("Reply to Tess Lane",
// "Hi Tess, ..."), because every message was swept for the word Ty on its way out. Now a Ty in a card, an alert or an answer stays
// Ty, as in Approvals, and Command's own words name the owner where they are written. A client's Command (owner Tess) and
// Studio's own, side by side. Everything mocked in memory. Fails on v514.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname, WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); };
globalThis.caches = undefined;

const DRAFT = "Hi Ty, Thursday at 3pm is free. Shall I put you down for it? Thanks Ty!", ANSWER = "Two things:\n- Ty Lane is booked for Thursday 3pm\n- Ty's invoice is paid, so there's nothing to chase";
const C = {};
for (const [i, id] of ["tess", "quiet", "studio"].entries()) C[id] = { id, chat: 81 + i, studio: id === "studio", out: [], ai: [], tools: [], says: "Can I come Thursday?", draft: DRAFT, contact: { firstName: "Ty", lastName: "Lane", phone: "+61400000101", email: "ty@cust.test" },
  db: { team_settings: [{ key: "telegram", value: { chat_id: 81 + i } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [], team_audit: [], team_memory: [], team_reports: [], agent_prospects: [] } };
C.quiet.draft = DRAFT.replace(/Ty/g, "Cust1"); C.quiet.contact = { firstName: "Cust1", lastName: "Lane", phone: "+61400000102" };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const jm = k.match(/^(params|value|result)->>(.+)$/), val = String((jm ? (r[jm[1]] || {})[jm[2]] : r[k]) ?? ""), m = v.match(/^(eq|neq|gte|lte|like|in|lt)\.(.*)$/s); if (!m) return true;
  return m[1] === "in" ? m[2].replace(/^\(|\)$/g, "").split(",").includes(val) : m[1] === "eq" ? val === m[2] : m[1] === "neq" ? val !== m[2] : m[1] === "like" ? val.startsWith(m[2].replace(/\*$/, "")) : m[1] === "lt" ? val < m[2] : m[1] === "lte" ? val <= m[2] : val >= m[2]; });
const oops = (s) => new Response(JSON.stringify({ message: "no" }), { status: s });
const say = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const url = new URL(u), c = C[(url.hostname.match(/^sb-([a-z]+)\.test$/) || [])[1]];
  if (c) { const db = c.db, ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})), [path, qs = ""] = u.split("/rest/v1/")[1].split("?"), t = db[path] || (db[path] = []);
    if (m === "GET") return Response.json(structuredClone(t.filter((r) => match(r, qs))));
    if (m === "POST") { const out = []; for (const b of [].concat(body)) { const r = { id: "id" + (++seq), created_at: new Date().toISOString(), ...b }, k = path === "team_settings" ? "key" : "id", at = t.findIndex((x) => x[k] === r[k]); if (at >= 0) { if (ignore) continue; t[at] = { ...t[at], ...r }; } else t.push(r); out.push(r); } return Response.json(structuredClone(out)); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qs)); rows.forEach((r) => Object.assign(r, body)); return Response.json(structuredClone(rows)); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qs)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (url.hostname === "services.leadconnectorhq.com") { const g = C[String(init.headers?.Authorization || "").replace("Bearer pit-", "")], p = url.pathname; if (!g) return oops(401);
    if (p === "/contacts/ct1/tags") return Response.json({ tags: [] });
    if (p === "/contacts/ct1") return Response.json({ contact: { id: "ct1", tags: [], ...g.contact } });
    if (p === "/conversations/messages" && m === "POST") { g.sent = body; return Response.json({ messageId: "out1", conversationId: "conv1" }); }
    if (p === "/conversations/search") return Response.json({ conversations: [{ id: "conv1", contactId: "ct1", contactName: g.contact.firstName + " Lane", lastMessageDate: Date.now() - 6e4, lastMessageDirection: "inbound" }] });
    if (p === "/conversations/conv1/messages") return Response.json({ messages: { messages: [{ id: g.sent ? "out1" : "in1", direction: g.sent ? "outbound" : "inbound", messageType: "TYPE_SMS", body: g.sent ? g.sent.message : g.says, dateAdded: new Date(Date.now() - 6e4).toISOString() }] } });
    return Response.json({}); }
  if (url.hostname === "api.telegram.org") { const g = Object.values(C).find((x) => u.includes("/bot12345678:" + x.id + "/")); if (g) g.out.push({ m: u.split("/").pop(), text: body?.text || "", keys: body?.reply_markup }); return Response.json({ ok: true, result: { message_id: 100 + (++seq) } }); }
  if (url.hostname === "api.anthropic.com") { const g = Object.values(C).find((x) => (init.headers?.["x-api-key"] || new Headers(init.headers).get("x-api-key")) === "fake-" + x.id); if (!g) return say("{}"); g.ai.push(body);
    if (g.chat1) { const did = JSON.stringify(body.messages).split('"tool_result"').length - 1, next = g.tools[did]; return next ? Response.json({ content: [{ type: "tool_use", id: "t" + (++seq), name: next[0], input: next[1] }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }) : say(g.answer || ANSWER); }
    const tl = body.tool_choice?.name && body.tools?.find((x) => x.name === body.tool_choice.name);
    if (tl) { const inp = {}, P = tl.input_schema?.properties || {}; for (const k of tl.input_schema?.required || []) inp[k] = P[k]?.type === "boolean" ? false : P[k]?.enum ? P[k].enum[0] : "ok"; if (P.reply) inp.reply = g.draft; if (P.handoff) inp.handoff = false; return Response.json({ content: [{ type: "tool_use", id: "t" + (++seq), name: tl.name, input: inp }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }); }
    return say(JSON.stringify({ reply: g.draft, handoff: false, reason: "ok" })); }
  return Response.json({}); };

const waits = [], ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const drain = async () => { for (let i = 0; i < 40 && waits.length; i++) await Promise.all(waits.splice(0)); };
for (const c of Object.values(C)) {
  c.env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-" + c.id + ".test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-" + c.id, BRAIN_QA: "off", PHONE_NO_RETRY: "1", STUDIO_TEST_KEY: c.id + "-key", GHL_TOKEN: "pit-" + c.id, GHL_LOCATION_ID: "loc" + c.id, TELEGRAM_BOT_TOKEN: "12345678:" + c.id,
    PUBLIC_ORIGIN: c.studio ? "https://studioflowandsystems.app" : "https://" + c.id + ".test", ...(c.studio ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
  c.w = (await import((c.studio ? W : WC) + "?" + c.id)).default;
  c.go = async (path, b, h) => { const r = await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + c.env.STUDIO_TEST_KEY, "Content-Type": "application/json", ...h }, body: b ? JSON.stringify(b) : undefined }), c.env, ctx); await drain(); return r; };
  if (!c.studio) { await c.go("/api/v1/team/instance", { business_name: "Lane St Pottery", product_name: "Pottery Command", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes.", modules: {} }); await setPlan(c.w, c.env, c.env.PUBLIC_ORIGIN, "growth"); await drain(); }
  c.hook = crypto.createHash("sha256").update(c.env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
  c.tg = (update) => c.go("/api/v1/telegram/hook", { update_id: 1000 + (++seq), ...update }, { "X-Telegram-Bot-Api-Secret-Token": c.hook });
  c.text = (t) => c.tg({ message: { message_id: ++seq, chat: { id: c.chat }, from: { username: "studioflowandsystems" }, text: t } });
  c.tap = (data, text) => c.tg({ callback_query: { id: "q" + (++seq), data, from: { username: "studioflowandsystems" }, message: { message_id: 77, chat: { id: c.chat }, text } } });
  c.inbound = (says) => { c.says = says; return c.go("/api/v1/inbox/ghl/" + crypto.createHash("sha256").update("inbox:" + c.env.STUDIO_TEST_KEY).digest("hex").slice(0, 28), { contact_id: "ct1", full_name: c.contact.firstName + " Lane", first_name: c.contact.firstName, type: "SMS", message: { body: says, type: "SMS" } }); };
  c.out.length = c.ai.length = 0; }
const code0 = fs.readFileSync(WC, "utf8");
const T = C.tess, Q = C.quiet, S = C.studio, flat = (t) => String(t || "nothing").replace(/\s+/g, " ").slice(0, 260), said = (c) => c.out.map((x) => x.text).join("\n~\n");
const plain = (t) => String(t).replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// 1. A customer called Ty Lane writes in: the card on Telegram
await T.inbound("Can I come Thursday?");
const row = T.db.team_actions.find((a) => a.type === "ghl_reply" && a.status === "pending") || {}, card = T.out.find((x) => x.keys)?.text || "";
assert(/Ty Lane/.test(row.title) && row.params?.message === DRAFT, "a reply to Ty Lane waits in Approvals (" + flat(row.title) + ")");
assert(plain(card).includes(row.title) && plain(card).includes(DRAFT), "the card on Telegram has the same title and words as in Approvals (" + flat(plain(card)) + ")");
assert(card && !/Tess/.test(card), "...and the owner's name is nowhere on it");
// 2. /approvals, Change it and Approve
T.out.length = 0; await T.text("/approvals");
assert(said(T).includes(row.title) && said(T).includes(DRAFT) && !/Tess/.test(said(T)), "/approvals lists it the same way (" + flat(said(T)) + ")");
T.out.length = 0; await T.tap("rn:" + row.id, plain(card));
assert(/What should change/.test(said(T)) && plain(said(T)).includes(row.title), "Change it asks about Ty Lane's card (" + flat(plain(said(T))) + ")");
T.out.length = 0; await T.tap("ap:" + row.id, plain(card));
const edited = T.out.filter((x) => x.m === "editMessageText").at(-1)?.text || "";
assert(edited.includes("Approved: " + row.title) && edited.includes(DRAFT) && !/Tess/.test(edited), "after Approve the card still reads Ty Lane (" + flat(edited) + ")");
assert(T.sent?.message === DRAFT, "...and the customer gets those same words, Thanks Ty and all (" + flat(T.sent?.message) + ")");
// 3. An alert that names a customer
T.out.length = 0; T.sent = null; await T.inbound("Please stop texting me");
assert(/<b>Ty Lane asked not to be contacted<\/b>/.test(said(T)), "the owner is told Ty Lane asked to stop (" + flat(said(T)) + ")");
// 4. An answer in Telegram chat
T.out.length = 0; T.chat1 = true; T.tools = []; await T.text("Anything on Thursday?");
assert(/Ty Lane is booked/.test(said(T)) && /Ty's invoice is paid/.test(said(T)) && !/Tess/.test(said(T)), "Command's answer names the customer, not the owner (" + flat(said(T)) + ")");

// 5. Command's own words still name the owner. Nothing about this business has a Ty in it, so the AI must never read one.
Q.db.studio_command_records = [{ id: "r1", source: "audit", external_key: "a1", role: "system", actor: "Ty (Telegram)", content: "approved: Reply to Cust1 Lane", occurred_at: new Date().toISOString(), created_at: new Date().toISOString() }]; Q.db.team_audit.push({ id: "au1", actor: "Ty (Telegram)", action: "approved", summary: "Reply to Cust1 Lane", created_at: new Date().toISOString() });
Q.db.team_memory.push({ id: "m1", category: "preference", fact: "Ty rejected \"Reply to Cust1 Lane\" (ghl_reply, from Head of Sales). His reason: too long", created_at: new Date().toISOString() });
await Q.inbound("Can I come Thursday?"); const q = Q.db.team_actions.find((a) => a.type === "ghl_reply" && a.status === "pending") || {};
Q.ai.length = Q.out.length = 0; Q.chat1 = true; Q.answer = "Read it back: shall I send it?";
Q.tools = [["decide_approval", { id: q.id, decision: "approve" }], ["search_records", { query: "Cust1" }], ["system_check", { page: "tab_usage" }], ["team_control", { action: "shift_off", shift_id: "sales_am" }], ["clear_approvals", { type: "ghl_reply" }]];
await Q.text("Send that reply please");
const read = JSON.stringify(Q.ai.map((b) => [b.system, b.messages])), tys = [...read.matchAll(/.{0,60}\bTy\b.{0,40}/g)].map((x) => x[0]);
assert(Q.ai.length >= 3, "the owner's question runs with Command's tools (" + Q.ai.length + " calls)");
assert(!tys.length, "nothing Command tells its AI calls the owner Ty" + (tys.length ? " (" + tys.length + ": " + [...new Set(tys)].slice(0, 8).join(" ~ ") + ")" : ""));
assert(/Read all of this back to Tess/.test(read) && /actor[\\":]+Tess \(Telegram\)/.test(read), "...the read-back and the activity record name Tess");
Q.out.length = 0; Q.chat1 = false; await Q.text("/today");
assert(/Good morning, Tess/.test(said(Q)) && !/\bTy\b|Studio/.test(said(Q)), "the morning message greets Tess (" + flat(said(Q)) + ")");
Q.out.length = 0; await Q.text("/help");
assert(/Pottery Command/.test(said(Q)) && !/Studio AI|\bTy\b/.test(said(Q)), "Command still goes by the client's own name (" + flat(said(Q)) + ")");
const bill = code0.match(/function billDraft\([\s\S]*?\n\}/)[0];
assert(!/\bTy`/.test(bill) && /\$\{owner\}`/.test(bill), "a payment reminder is signed by the business's own owner when it is written, not swapped later");
// a sign-off is still the owner's, whoever wrote it; words to a customer called Ty are left alone
const outFn = new Function("STUDIO_OWNER_RE", code0.match(/function instRewriteOut\(t, i\) \{[\s\S]*?\n\}/)[0] + "\nreturn instRewriteOut;")(/(?!)/g), I = { business_name: "Lane St Pottery", product_name: "Pottery Command", owner_name: "Tess Tester", owner_first: "Tess" };
for (const [t, want] of [["Hi Sam, see you Tuesday. Cheers, Ty", "Hi Sam, see you Tuesday. Cheers, Tess"], ["Hi Sam,\nSee you then.\nCheers,\nTy", "Hi Sam,\nSee you then.\nCheers,\nTess"], ["Hi Sam, it's Ty from Studio Flow & Systems", "Hi Sam, it's Tess from Lane St Pottery"], ["Hi Ty, all booked. Thanks, Ty", "Hi Ty, all booked. Thanks, Ty"], ["All booked, thanks Ty! The parcel from Ty Lane is here.\nTy Lane can collect it.", "All booked, thanks Ty! The parcel from Ty Lane is here.\nTy Lane can collect it."]])
  assert(outFn(t, I) === want, "going out: " + flat(want) + (outFn(t, I) === want ? "" : " (got " + flat(outFn(t, I)) + ")"));
// 6. Studio's own Command is as before
S.out.length = 0; await S.text("/today");
assert(/Good morning, Ty\./.test(said(S)), "Studio's own morning message still greets Ty");
S.ai.length = 0; S.chat1 = true; S.tools = [["clear_approvals", { type: "ghl_reply" }]]; S.db.team_actions.push({ id: "s1", type: "ghl_reply", status: "pending", title: "Reply to Cust1", params: { message: "Hi" }, created_at: new Date().toISOString() }); await S.text("Clear those");
assert(/Read the count and a few titles to Ty\./.test(JSON.stringify(S.ai)), "...and its AI still reads things back to Ty");
// 7. Nothing sent to a client's Telegram may be written with Studio's owner in it
const code = code0.split("\n").filter((l) => /\b(?:notify|notifyTelegram|tg|askTy)\(/.test(l)).map((l) => l.replace(/(?:^|[\s;}])\/\/.*$/, "").replace(/\/\*.*?\*\//g, "").replace(/actor: ?["'`]Ty[^"'`]*["'`]/g, ""));
const lit = code.filter((l) => /(["'`])(?:(?!\1).)*\bTy\b(?:(?!\1).)*\1/.test(l));
assert(!lit.length, "no message Command writes for Telegram on a client copy has Ty in its own words" + (lit.length ? " (" + lit.map((l) => (l.match(/.{0,50}\bTy\b.{0,30}/) || [""])[0]).join(" ~ ") + ")" : ""));
console.log(bad ? "FAILED: " + bad + " of " + (n + bad) : "ALL " + n + " PASSED"); process.exit(bad ? 1 : 0);
