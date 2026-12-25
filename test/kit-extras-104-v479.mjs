// v479 (SHOULD 104) (a) "Update all clients" keeps every kind of Cloudflare binding on a client: a job queue, Cloudflare
// AI or browser added by hand used to be dropped, because an upload drops each kind not named in keep_bindings.
// (b) The setup kit offers those extras as its last question, off unless answered yes, and never lets a "no" from
// Cloudflare stop the setup. The stand-in Cloudflare here drops what isn't kept, as the real one is documented to.
// Nothing here touches a real account.
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
let pass = 0, fail = 0; const assert = (c, m) => { if (c) { pass++; console.log("✓ " + m); } else { fail++; console.log("FAIL: " + m); } };
const apply = (prev, meta) => { const given = meta.bindings || [], keep = meta.keep_bindings || []; return [...(prev || []).filter((b) => keep.includes(b.type) && !given.some((g) => g.name === b.name)), ...given]; };
const names = (b) => (b || []).map((x) => x.name).sort().join(",");

// ---------- (a) Update all clients ----------
const { run } = await import(new URL("../scripts/update-clients.mjs", import.meta.url));
const OLD = "x".repeat(600000) + '\nvar APP = { "v": "aaaaaaaaaa" };', NEW = "y".repeat(600000) + '\nvar APP = { "v": "bbbbbbbbbb" };';
const KEYS = [{ type: "secret_text", name: "SEAL_KEY" }, { type: "plain_text", name: "PUBLIC_ORIGIN", text: "https://a" }];
const EXTRA = [{ type: "queue", name: "COMMAND_QUEUE", queue_name: "q" }, { type: "ai", name: "AI" }, { type: "browser", name: "BROWSER" }, { type: "vectorize", name: "MEMORY_INDEX", index_name: "m" }, { type: "json", name: "FLAGS", json: {} }, { type: "some_new_kind", name: "LATER" }];
let W, metas, settingsDown, stubborn, broken, lines; const realFetch = globalThis.fetch;
const reset = () => { W = { "command-test-academy": { code: OLD, b: [...KEYS] }, "command-harbour-physio": { code: OLD, b: [...KEYS, ...EXTRA] }, "command-zen": { code: OLD, b: [...KEYS] } }; metas = []; settingsDown = false; stubborn = ""; broken = ""; lines = []; };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase();
  if (u.startsWith("https://cf.test")) {
    const p = u.slice(15);
    if (p.endsWith("/workers/scripts")) return Response.json({ result: Object.keys(W).map((id) => ({ id })) });
    if (p.endsWith("/workers/domains")) return Response.json({ result: Object.keys(W).map((n) => ({ service: n, hostname: n.replace("command-", "") + ".test" })) });
    let mm = p.match(/\/scripts\/([^/]+)\/content\/v2$/); if (mm) return new Response(W[mm[1]].code);
    mm = p.match(/\/scripts\/([^/]+)\/settings$/); if (mm) return settingsDown ? Response.json({ success: false }, { status: 500 }) : Response.json({ success: true, result: { bindings: W[mm[1]].b } });
    mm = p.match(/\/scripts\/([^/]+)\/schedules$/); if (mm) return Response.json({ success: true, result: { schedules: [] } });
    mm = p.match(/\/scripts\/([^/]+)$/); if (mm && m === "PUT") { const meta = JSON.parse(await init.body.get("metadata").text()); metas.push([mm[1], meta]); const w = W[mm[1]]; w.code = await init.body.get("worker.mjs").text(); w.b = apply(w.b, meta).filter((x) => !(stubborn && mm[1] === stubborn && x.name === "COMMAND_QUEUE")); return Response.json({ success: true }); }
  }
  const hm = u.match(/^https:\/\/h\.test\/([^/]+)\.test\//);
  if (hm) { const n = "command-" + hm[1], v = W[n].code.match(/"v": "([0-9a-f]+)"/)[1], ok = !(broken === n && v === "bbbbbbbbbb"); return Response.json({ ok, db: ok, version: v }); }
  return new Response("", { status: 404 }); };
const opts = (x) => ({ api: "https://cf.test", token: "t", account: "acc", code: NEW, hostOverride: "https://h.test", pollMs: 0, tries: 2, minSize: 1000, sbToken: "", log: (l) => lines.push(l), backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "bk-")), ...x });
const HP = "command-harbour-physio", ALL = names([...KEYS, ...EXTRA]);
reset(); const o1 = opts(); let r = await run(o1);
assert(!r.failed && r.updated.length === 3 && W[HP].code === NEW, "Every client is updated");
assert(names(W[HP].b) === ALL, "A job queue, Cloudflare AI, browser and anything else added by hand stay on after Update all clients (has: " + names(W[HP].b) + ")");
assert(names(W["command-zen"].b) === names(KEYS), "A client with no extras is as it was");
assert(metas.every(([, m]) => !JSON.stringify(m).includes("https://a") && !m.bindings), "The update sends no key or value back, only the kinds to keep");
await run({ ...o1, rollback: HP });
assert(W[HP].code === OLD && names(W[HP].b) === ALL, "Putting a client back on its last backup keeps them too");
reset(); broken = HP; r = await run(opts());
assert(r.failed === HP && W[HP].code === OLD && names(W[HP].b) === ALL, "So does the automatic put-back after a failed health check");
reset(); settingsDown = true; r = await run(opts());
assert(!r.failed && ["COMMAND_QUEUE", "AI", "BROWSER", "MEMORY_INDEX", "FLAGS"].every((n) => W[HP].b.some((b) => b.name === n)) && lines.some((l) => /couldn't read what's attached/.test(l)), "If Cloudflare won't say what's attached, every known kind is kept and that's said");
reset(); stubborn = HP; r = await run(opts());
assert(r.failed === HP && (r.lost || []).join() === "COMMAND_QUEUE" && W["command-zen"].code === OLD && lines.some((l) => /dropped COMMAND_QUEUE/.test(l)), "If one is dropped anyway, the update names it and stops before the next client");
globalThis.fetch = realFetch;

// ---------- (b) the setup kit ----------
const LIVE = 'var APP = { "v": "abcdef1234" };\n' + "x".repeat(600000) + "\nexport default {};";
let st;
const fresh = (x = {}) => { st = { worker: null, metas: [], queues: [], consumers: [], events: [], setups: 0, projects: [], settingsCode: 200, ...x }; };
const metaOf = (b) => JSON.parse(b.slice(b.indexOf("{", b.indexOf('name="metadata"')), b.indexOf("\r\n--", b.indexOf('name="metadata"'))));
const srv = http.createServer(async (q, r) => {
  let b = ""; for await (const c of q) b += c;
  const u = new URL(q.url, "http://x"), p = u.pathname, J = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); }, no = (m) => J({ success: false, errors: [{ message: m }] }, 403);
  if (p === "/sb/v1/organizations") return J([{ slug: "org" }]);
  if (p === "/sb/v1/projects" && q.method === "POST") { st.projects.push({ name: JSON.parse(b).name, id: "ref1" }); return J({ id: "ref1" }); }
  if (p === "/sb/v1/projects") return J(st.projects);
  if (p === "/sb/v1/projects/ref1") return J({ status: "ACTIVE_HEALTHY" });
  if (p === "/sb/v1/projects/ref1/database/query") return J([]);
  if (p === "/sb/v1/projects/ref1/api-keys") return J([{ name: "service_role", api_key: "svc" }]);
  if (p === "/cf/accounts") return J({ success: true, result: [{ id: "acc" }] });
  if (p.endsWith("/studio-intelligence-core-cb9c/content/v2")) { r.writeHead(200); return r.end(LIVE); }
  if (p.endsWith("/schedules")) return J({ success: true });
  if (p.endsWith("/scripts/command-harbour-physio/settings")) return !st.worker ? J({ success: false }, 404) : st.settingsCode !== 200 ? J({ success: false }, st.settingsCode) : J({ success: true, result: { bindings: st.worker } });
  if (p.endsWith("/scripts/command-harbour-physio") && q.method === "PUT") {
    const meta = metaOf(b); if (st.refuseExtras && (meta.bindings || []).some((x) => x.type === "ai")) return no("AI is not available on this account");
    st.metas.push(meta); st.worker = apply(st.worker, meta); st.events.push("upload:" + (meta.bindings || []).filter((x) => /^(queue|ai|browser)$/.test(x.type)).map((x) => x.name).join("+")); return J({ success: true });
  }
  if (p === "/cf/accounts/acc/queues" && q.method === "GET") return J({ success: true, result: st.queues });
  if (p === "/cf/accounts/acc/queues") { if (st.refuseQueue) return no("Authentication error"); const n = JSON.parse(b).queue_name; st.queues.push({ queue_id: "qid1", queue_name: n }); st.events.push("queue"); return J({ success: true, result: { queue_id: "qid1", queue_name: n } }); }
  if (p === "/cf/accounts/acc/queues/qid1/consumers" && q.method === "GET") return J({ success: true, result: st.consumers });
  if (p === "/cf/accounts/acc/queues/qid1/consumers") { if (st.refuseConsumer) return no("consumer refused"); st.consumers.push(JSON.parse(b)); st.events.push("consumer"); return J({ success: true, result: {} }); }
  if (p === "/cf/zones") return J({ success: true, result: [{ id: "z" }] });
  if (p === "/cf/accounts/acc/workers/domains") return J({ success: true, result: {} });
  if (p === "/client/health") return J({ ok: true });
  if (p === "/client/api/v1/setup") return st.setups++ ? J({ ok: false, error: "This Command is already set up." }, 409) : J({ ok: true, invites: [{ name: "Sam Lee", role: "owner", link: "https://harbour-physio.studioflowandsystems.app/command-next#invite=t" }] });
  J({ error: "unknown " + p }, 404);
});
await new Promise((ok) => srv.listen(0, ok));
const base = "http://127.0.0.1:" + srv.address().port, roots = [];
const mkRoot = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit104-")), kit = path.join(root, "Client setup kit"); roots.push(root); fs.mkdirSync(kit); for (const f of ["New client Command.command", "install.sql"]) fs.copyFileSync(path.join("kit", f), path.join(kit, f)); return root; };
const kitRun = (root, extras, openai = "") => new Promise((ok) => {
  const a = ["Harbour Physio", "", "Sam Lee", "", "allied_health", "physiotherapy clinic", "", "", "Noosa QLD", "Australia/Brisbane", "", "", "", "", "growth", "Physio clinic.", "", "sbtok", "cftok", "anth", openai, "", "", ""].concat(extras === null ? [] : [extras]).join("\n") + "\n";
  const c = spawn("bash", [path.join(root, "Client setup kit", "New client Command.command")], { env: { ...process.env, SB_API: base + "/sb", CF_API: base + "/cf", CLIENT_URL_BASE: base + "/client", POLL_SECONDS: "0", NO_OPEN: "1" } });
  let o = ""; c.stdout.on("data", (d) => o += d); c.stderr.on("data", (d) => o += d); const t = setTimeout(() => c.kill(), 60000); c.on("close", (code) => { clearTimeout(t); ok({ status: code, out: o }); }); c.stdin.end(a); });
const has = (n) => (st.worker || []).some((x) => x.name === n), priv = (root) => { try { return fs.readFileSync(path.join(root, "Client setups", "harbour-physio (KEEP PRIVATE).txt"), "utf8"); } catch { return ""; } };
const tail = (x) => (x.status ? "\n" + x.out.slice(-500) : "");

for (const [a, what] of [["", "Enter"], ["no", "no"], ["maybe", "anything that isn't yes"]]) {
  fresh(); const x = await kitRun(mkRoot(), a);
  assert(x.status === 0 && st.metas.length === 1 && !st.queues.length && !has("AI") && !has("BROWSER") && !has("COMMAND_QUEUE"), "Extras stay off on " + what + tail(x));
  if (!a) assert(/Studio's Cloudflare account, so Studio pays/.test(x.out) && /US\$0\.40/.test(x.out) && /hourly run, 2 an hour/.test(x.out), "The question says what each extra does, who pays and what it costs");
}
fresh(); let root = mkRoot(), x = await kitRun(root, "YES", "openai-1");
assert(x.status === 0 && has("COMMAND_QUEUE") && has("AI") && has("BROWSER") && /Extras on: Cloudflare AI, browser, job queue/.test(x.out), "Yes puts the job queue, Cloudflare AI and browser on" + tail(x));
assert(st.worker.find((b) => b.name === "COMMAND_QUEUE")?.queue_name === "command-harbour-physio-jobs" && st.consumers.length === 1 && st.consumers[0].script_name === "command-harbour-physio" && st.consumers[0].type === "worker" && st.consumers[0].settings.batch_size === 1, "Their own queue, read by their own Command, one job at a time");
assert(st.events.join(" ") === "upload: queue consumer upload:AI+BROWSER+COMMAND_QUEUE", "The queue is attached only once something reads it (" + st.events.join(" ") + ")");
assert(has("SEAL_KEY") && has("STUDIO_TEST_KEY") && has("PUBLIC_ORIGIN") && has("OPENAI_API_KEY"), "Their keys are all still there after the extras go on");
assert(/Cloudflare extras:  Cloudflare AI, browser, job queue/.test(priv(root)), "The private details say which extras are on");
st.worker.push({ type: "vectorize", name: "MEMORY_INDEX" });
x = await kitRun(root, "");
assert(x.status === 0 && has("COMMAND_QUEUE") && has("AI") && has("BROWSER") && has("MEMORY_INDEX") && /Kept the extras already on their Command/.test(x.out), "Running the kit again and answering no keeps the extras that are there" + tail(x));
assert(has("OPENAI_API_KEY"), "...and an optional key left empty the second time");
x = await kitRun(root, "yes");
assert(x.status === 0 && st.queues.length === 1 && st.consumers.length === 1 && st.worker.filter((b) => b.name === "COMMAND_QUEUE").length === 1, "Running it again with yes makes no second queue" + tail(x));
const before = st.metas.length; st.settingsCode = 500; x = await kitRun(root, "");
assert(x.status !== 0 && st.metas.length === before && /nothing was changed there/.test(x.out), "If Cloudflare won't say what's there on a run again, nothing is replaced");

fresh({ refuseQueue: true }); x = await kitRun(mkRoot(), "yes");
assert(x.status === 0 && !has("COMMAND_QUEUE") && has("AI") && has("BROWSER") && /No job queue: Cloudflare said "Authentication error"/.test(x.out) && /Queues > Edit/.test(x.out), "A refused queue: says why and which permission to add, the rest goes on" + tail(x));
fresh({ refuseConsumer: true }); x = await kitRun(mkRoot(), "yes");
assert(x.status === 0 && st.queues.length === 1 && !has("COMMAND_QUEUE") && has("AI"), "A queue nothing can read is never attached (jobs would sit in it for good)" + tail(x));
fresh({ refuseExtras: true }); root = mkRoot(); x = await kitRun(root, "yes");
assert(x.status === 0 && has("SEAL_KEY") && !has("AI") && /The extras aren't on: Cloudflare said "AI is not available/.test(x.out) && /has their own Command/.test(x.out) && /Cloudflare extras:  none/.test(priv(root)), "All extras refused: the setup still finishes and says so" + tail(x));
srv.close(); for (const d of roots) fs.rmSync(d, { recursive: true, force: true });
const how = fs.readFileSync("kit/HOW TO SET UP A CLIENT.txt", "utf8");
assert(/Optional extras/.test(how) && /COMMAND_QUEUE/.test(how) && /US\$0\.09 a browser hour/.test(how), "The set-up guide covers the extras, their cost and adding them later");
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
