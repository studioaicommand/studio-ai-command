// v238 (backlog 35): the logo given to the kit really lands on the new client's Command.
// 1. The kit uploads the dragged-in file (path with spaces and drag-escaping) as kind "logo", right type, exact bytes.
// 2. The client's Command stores it and serves it back at /app/logo.webp (their brand, not Studio's or the placeholder).
// 3. A missing file or wrong type: the kit warns and still finishes, nothing is uploaded.
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
let pass = 0, fail = 0; const assert = (c, m) => { if (c) { pass++; console.log("✓ " + m); } else { fail++; console.log("FAIL: " + m); } };
const LIVE = 'var APP = { "v": "abcdef1234" };\n' + "x".repeat(600000) + "\nexport default {};";
const uploads = [];
const srv = http.createServer(async (q, r) => {
  let b = ""; for await (const c of q) b += c;
  const p = new URL(q.url, "http://x").pathname, J = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (p === "/sb/v1/organizations") return J([{ slug: "org" }]);
  if (p === "/sb/v1/projects" && q.method === "POST") return J({ id: "ref1" });
  if (p === "/sb/v1/projects") return J([]);
  if (p === "/sb/v1/projects/ref1") return J({ status: "ACTIVE_HEALTHY" });
  if (p === "/sb/v1/projects/ref1/database/query") return J([]);
  if (p === "/sb/v1/projects/ref1/api-keys") return J([{ name: "service_role", api_key: "fake-svc" }]);
  if (p === "/cf/accounts") return J({ success: true, result: [{ id: "acc" }] });
  if (p === "/cf/accounts/acc/workers/scripts/studio-intelligence-core-cb9c/content/v2") { r.writeHead(200); return r.end(LIVE); }
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+(\/schedules)?$/.test(p)) return J({ success: true });
  if (p === "/cf/zones") return J({ success: true, result: [{ id: "z" }] });
  if (p === "/cf/accounts/acc/workers/domains") return J({ success: true, result: {} });
  if (p === "/client/api/v1/team/instance/asset" && q.method === "POST") { uploads.push(JSON.parse(b)); return J({ ok: true }); }
  if (p === "/client/health") return J({ ok: true });
  if (p === "/client/api/v1/setup") return J({ ok: true, invites: [{ name: "Owner", role: "owner", link: "https://example.test/command-next#invite=t" }] });
  J({ error: "unknown " + p }, 404);
});
await new Promise((ok) => srv.listen(0, ok));
const base = "http://127.0.0.1:" + srv.address().port;

const work = fs.mkdtempSync(path.join(os.tmpdir(), "logo-"));
const runKit = async (answers) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-")), kit = path.join(root, "Client setup kit");
  fs.mkdirSync(kit); for (const f of ["New client Command.command", "install.sql"]) fs.copyFileSync(path.join("kit", f), path.join(kit, f));
  const run = await new Promise((ok) => { const c = spawn("bash", [path.join(kit, "New client Command.command")], { env: { ...process.env, SB_API: base + "/sb", CF_API: base + "/cf", CLIENT_URL_BASE: base + "/client", POLL_SECONDS: "0", NO_OPEN: "1", GH_BIN: path.join(work, "no-gh") } }); let out = ""; c.stdout.on("data", (d) => out += d); c.stderr.on("data", (d) => out += d); c.stdin.end(answers.join("\n") + "\n"); c.on("close", (status) => ok({ status, out })); });
  fs.rmSync(root, { recursive: true, force: true });
  return run;
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const dir = path.join(work, "Brand Files"); fs.mkdirSync(dir); const logo = path.join(dir, "Harbour Logo.png"); fs.writeFileSync(logo, PNG);
const ans = (lg) => ["Harbour Physio", "", "Sam Lee", "", "allied_health", "physiotherapy clinic", "", "", "Noosa QLD", "", "", lg, "", "", "core", "Physio clinic.", "", "fake-sbtok-777", "fake-cftok-888", "fake-anth-999", "", "", "", ""];
const r1 = await runKit(ans(logo.replace(/ /g, "\\ ") + " "));
assert(r1.status === 0, "Kit finishes with a logo (exit " + r1.status + ")" + (r1.status ? "\n" + r1.out.slice(-500) : ""));
assert(uploads.length === 1 && uploads[0].kind === "logo" && uploads[0].type === "image/png" && uploads[0].b64 === PNG.toString("base64"), "The dragged-in logo (spaces in the path) is uploaded as their logo, exact bytes");
assert(/Their logo is on their Command/.test(r1.out), "The kit says the logo is on their Command");
// 2. The worker stores it and serves it as their logo.
const DB = { team_settings: [{ key: "instance", value: { custom: true, business_name: "Harbour Physio", product_name: "Harbour Command", owner_name: "Sam Lee", owner_first: "Sam" } }] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); const body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined;
  if (u.includes("sb.test/rest/v1/")) { const [pth, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[pth] || (DB[pth] = []);
    if (m === "GET") { const k = (decodeURIComponent(qs).match(/key=eq\.([a-z_]+)/) || [])[1]; return Response.json(k ? t.filter((x) => x.key === k) : t); }
    if (m === "POST") { for (const r of [].concat(body)) { const i = t.findIndex((x) => r.key && x.key === r.key); if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } return Response.json([].concat(body)); }
    return Response.json([]); }
  return Response.json({}); };
const w = (await import(process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", INSTANCE_MODE: "client" };
const O = "https://harbour-physio.studioflowandsystems.app";
const up = await w.fetch(new Request(O + "/api/v1/team/instance/asset", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: JSON.stringify(uploads[0]) }), env, { waitUntil() {} });
const uj = await up.json().catch(() => ({}));
assert(uj.ok === true, "Their Command accepts the kit's upload (" + up.status + " " + JSON.stringify(uj).slice(0, 120) + ")");
const g = await w.fetch(new Request(O + "/app/logo.webp"), env, { waitUntil() {} });
const bytes = Buffer.from(await g.arrayBuffer());
assert(g.status === 200 && /image\/png/.test(g.headers.get("content-type") || "") && bytes.equals(PNG), "Their Command serves exactly that logo at /app/logo.webp (not the initials placeholder)");
globalThis.fetch = realFetch;
// 3. Missing file / wrong type: warned, nothing uploaded, kit still finishes.
uploads.length = 0;
const r3 = await runKit(ans(path.join(dir, "nope.png")));
assert(r3.status === 0 && uploads.length === 0 && /Couldn't use that logo file/.test(r3.out), "Missing logo file: warned, nothing uploaded, kit finishes");
const gif = path.join(dir, "logo.gif"); fs.writeFileSync(gif, "GIF89a");
const r4 = await runKit(ans(gif));
assert(r4.status === 0 && uploads.length === 0 && /needs to be a PNG, JPG or WebP/.test(r4.out), "Wrong type: warned, nothing uploaded, kit finishes");
srv.close(); fs.rmSync(work, { recursive: true, force: true });
console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
