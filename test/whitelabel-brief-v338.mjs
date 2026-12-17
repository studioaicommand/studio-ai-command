// v338 (58b8a) Studio's own company brief (its funnel, sending addresses, price list, Founding offer and product names)
// is left out of a client's build: it lives in 006b-studio-business, which the client build replaces with an empty stub.
// On a client copy BUSINESS_BRIEF is a placeholder that every AI prompt swaps for the client's own brief, so Command chat and
// the department heads still get the business's own brief and never Studio's or the placeholder. Studio's own Command
// keeps its full brief. Client build (worker-client.mjs, fake client "Test Academy"), then Studio build; everything mocked.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
// lines only Studio's own brief has
// (Studio's sending addresses and the Founding offer wording still sit in other shared modules too: 58b8b.)
const MARKS = ["premium price list agreed 17 Nov 2026", "Studio Flow & Systems (owner: Ty Brazel)", "PRODUCT NAMES (use exactly these", "EMAIL SENDERS (never mix them)", "Comment keywords (ONLY these two)", "OUTBOUND RULES (Australian Spam Act 2003)", "White-Label Command (add-on, for agencies and coaches)"];

// 1. the client build carries none of Studio's brief; Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok([...MARKS, "Founding offer for our first 3 businesses", "ty@outreach.studioflowandsystems.com"].every((m) => STU.includes(m)), "Studio's own build still has its whole company brief");
ok(C.includes("// 006b-studio-business: Studio Flow's own module, not part of a client's Command."), "006b-studio-business is a stub in the client build");

const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const raw = (srv, method, p, body, headers = { authorization: "Bearer academy-key" }) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
// the mocked AI: Command chat's first request asks one department head, every other request answers in words
const systems = []; let PLAN = [];
const sysText = (b) => typeof b.system === "string" ? b.system : Array.isArray(b.system) ? b.system.map((x) => x?.text || "").join("\n") : "";
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (!u.includes("api.anthropic.com")) return null;
  const body = JSON.parse(init.body); const s = sysText(body); systems.push(s);
  const names = (body.tools || []).map((t) => t.name);
  const last = body.messages[body.messages.length - 1];
  const back = Array.isArray(last?.content) && last.content.some((x) => x.type === "tool_result");
  if (names.includes("command_status") && !back && PLAN.length) return Response.json({ content: PLAN.map((p, i) => ({ type: "tool_use", id: "b338_" + i, name: p.name, input: p.input })), stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } });
  return Response.json({ content: [{ type: "text", text: "All good." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 2 } });
};
const STUDIO_BITS = /premium price list|ty@outreach|Founding offer for our first 3|\$697 a month|Leak Report & Systems Audit \(\$497/;
const SLOT = /\[\[BUSINESS BRIEF/;

// 2. client copy: Command chat and the department head it asks get the client's own brief, never Studio's or the placeholder
try {
  const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
  PLAN = [{ name: "ask_department", input: { department: "head_of_marketing", request: "Draft one Instagram post idea." } }];
  const r = await raw(S, "POST", "/api/v1/operator/chat", { message: "what should we post this week?" });
  ok(r.s === 200, "The client's Command chat answers (" + r.s + ")");
  const chat = systems.find((s) => /BUSINESS BRIEF:/.test(s)) || "";
  ok(chat && /A meditation school in Sydney\./.test(chat), "Command chat's prompt carries the client's own brief");
  const head = systems.find((s) => /=== COMPANY BRIEF ===/.test(s)) || "";
  ok(head && /A meditation school in Sydney\./.test(head), "The department head's prompt carries the client's own brief");
  ok(systems.length >= 2 && systems.every((s) => !SLOT.test(s)), "No AI prompt on the client copy shows the brief placeholder");
  ok(systems.every((s) => !STUDIO_BITS.test(s)), "No AI prompt on the client copy has Studio's prices or sending addresses");
  await S.close();
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); }

// 3. Studio's own Command: its chat still gets Studio's full brief
try {
  systems.length = 0; PLAN = [];
  const T = await startClient(SPATH, 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  // make this copy Studio's own Command (as the cloud-browser tests do), then bust the profile cache
  const rows = T.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { is_studio: true, modules: cur.modules } });
  await raw(T, "POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
  const r = await raw(T, "POST", "/api/v1/operator/chat", { message: "what's going on" });
  const chat = systems.find((s) => /BUSINESS BRIEF:/.test(s)) || "";
  ok(r.s === 200 && /Studio Flow & Systems \(owner: Ty Brazel\)/.test(chat) && /HOW CLIENTS FIND US \(THE FUNNEL\)/.test(chat), "Studio's own Command chat still gets Studio's company brief");
  ok(!SLOT.test(chat), "Studio's own Command never shows the placeholder");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\n- ")); process.exit(1); }
console.log("\nwhitelabel brief v338: all passed");
