// Safe update of every client Command (Workers named command-<name>) to a new build.
// 1) A canary first: the client named in CANARY, or "command-test-academy". It never picks a real client by itself.
// 2) Each client: backup downloaded first (stops that client if it can't), code-only upload (keys, settings and extras like a job queue stay),
//    then a real health check: the new version is live AND /api/v1/instance/health says the database answers.
// 3) A client that fails is put straight back on its backup, and the rollout stops so no one else is touched.
// 4) Every backup is kept in BACKUP_DIR, and `--rollback <name>` puts a client back on its newest backup any time later.
// Needs CLOUDFLARE_API_TOKEN (Workers Scripts: Edit) and CLOUDFLARE_ACCOUNT_ID. Exit code 0 only when all passed.
import fs from "node:fs";
import path from "node:path";

export async function run(o = {}) {
  const API = o.api || process.env.CF_API || "https://api.cloudflare.com/client/v4";
  const TOKEN = o.token || process.env.CLOUDFLARE_API_TOKEN, ACC = o.account || process.env.CLOUDFLARE_ACCOUNT_ID;
  const log = o.log || ((m) => console.log(m));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const POLL = o.pollMs ?? 5000, TRIES = o.tries ?? 24;
  const BK = o.backupDir || process.env.BACKUP_DIR || path.join("Client setups", "backups");
  const H = { Authorization: "Bearer " + TOKEN };
  if (!TOKEN || !ACC) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed.");
  const hostBase = (h) => (o.hostOverride ? o.hostOverride + "/" + h : "https://" + h);
  const cf = async (p, init = {}) => { const r = await fetch(API + p, { ...init, headers: { ...H, ...(init.headers || {}) } }); return r; };
  // v479 (SHOULD 104) an upload drops every kind of binding it doesn't name in keep_bindings, so what a client has is read
  // first and every kind of it is named: extras added by the kit or by hand (job queue, Cloudflare AI, browser, storage)
  // stay. If it can't be read, every kind Cloudflare lists is named. Reading never shows a key's value.
  const KEEP = ["secret_text", "plain_text", "secret_key", "json"];
  const ALL_KINDS = [...KEEP, "queue", "ai", "browser", "vectorize", "kv_namespace", "r2_bucket", "d1", "hyperdrive", "analytics_engine", "durable_object_namespace", "service", "version_metadata"];
  const attached = async (name) => { try { const r = await cf(`/accounts/${ACC}/workers/scripts/${name}/settings`); const j = await r.json(); return r.ok && j.success !== false && Array.isArray(j.result?.bindings) ? j.result.bindings.filter((b) => b && b.name && b.type) : null; } catch { return null; } };
  const upload = async (name, src) => {
    const had = await attached(name), keep = had ? [...new Set([...KEEP, ...had.map((b) => b.type)])] : ALL_KINDS;
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify({ main_module: "worker.mjs", compatibility_date: "2026-11-01", keep_bindings: keep })], { type: "application/json" }));
    form.append("worker.mjs", new Blob([src], { type: "application/javascript+module" }), "worker.mjs");
    const j = await (await cf(`/accounts/${ACC}/workers/scripts/${name}`, { method: "PUT", body: form })).json().catch(() => ({}));
    if (!j.success) throw new Error("Cloudflare refused it: " + ((j.errors || []).map((e) => e.message).join("; ") || "no reason given"));
    return had;
  };
  // What a client had before the upload and doesn't have after it (names only). Empty when either can't be read.
  const lost = async (name, had) => { const now = had && await attached(name); return now ? had.filter((b) => !now.some((x) => x.name === b.name)).map((b) => b.name) : []; };
  const download = async (name) => {
    const r = await cf(`/accounts/${ACC}/workers/scripts/${name}/content/v2`);
    let t = "";
    if ((r.headers.get("content-type") || "").includes("multipart")) { const fd = await r.formData(); for (const [, v] of fd) if (typeof v !== "string") { t = await v.text(); break; } } else t = await r.text();
    return r.ok && t.trimEnd().endsWith("};") && t.length > (o.minSize ?? 500000) ? t : "";
  };
  // v218 database changes: before a client gets the new code, kit/install.sql (safe to run more than once) is run on
  // their own database, found by name (the project is called the same as the worker, command-<name>). Needs a
  // Supabase access token; without one the databases are left alone and that's said plainly.
  const SB = o.sbApi || process.env.SB_API || "https://api.supabase.com", SBT = o.sbToken ?? process.env.SUPABASE_ACCESS_TOKEN ?? "";
  const SQLF = o.sqlFile || process.env.SQL_FILE || "kit/install.sql";
  const SQL = o.sql ?? (fs.existsSync(SQLF) ? fs.readFileSync(SQLF, "utf8") : "");
  let projects = null;
  const migrate = async (name) => {
    if (!SBT || !SQL) return { skipped: true };
    if (!projects) { const r = await fetch(SB + "/v1/projects", { headers: { Authorization: "Bearer " + SBT } }); if (!r.ok) throw new Error("Supabase didn't accept the access token (" + r.status + ")"); projects = await r.json(); }
    const p = (projects || []).find((x) => x.name === name);
    if (!p) return { missing: true };
    const r = await fetch(SB + "/v1/projects/" + (p.id || p.ref) + "/database/query", { method: "POST", headers: { Authorization: "Bearer " + SBT, "Content-Type": "application/json" }, body: JSON.stringify({ query: SQL }) });
    if (!r.ok) throw new Error("the database update failed (" + r.status + "): " + (await r.text()).slice(0, 200));
    return { ok: true };
  };
  const health = async (h) => { try { const r = await fetch(hostBase(h) + "/api/v1/instance/health", { headers: { "cache-control": "no-cache" } }); const j = await r.json(); return { ok: r.ok && j.ok === true && j.db === true, version: j.version || "" }; } catch { return { ok: false, version: "" }; } };
  // v306 (red team R12c) each client also gets the 5-minute voice call check (a second cron trigger that only ends and
  // bills voice calls left running). Its other triggers are kept. A failure here never stops the rollout; it's said plainly.
  const VOICE_CRON = "5,10,15,20,25,30,35,40,45,50,55 * * * *";
  const voiceCron = async (name) => {
    try {
      const r = await cf(`/accounts/${ACC}/workers/scripts/${name}/schedules`);
      const j = await r.json().catch(() => ({}));
      const have = r.ok && j.success !== false && j.result && Array.isArray(j.result.schedules) ? j.result.schedules.map((x) => x && x.cron).filter((c) => typeof c === "string") : null;
      if (!have) throw new Error("couldn't read its schedule");
      if (have.includes(VOICE_CRON)) return "had";
      const w = await (await cf(`/accounts/${ACC}/workers/scripts/${name}/schedules`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify([...have, VOICE_CRON].map((cron) => ({ cron }))) })).json().catch(() => ({}));
      if (!w.success) throw new Error("Cloudflare refused the new schedule");
      return "added";
    } catch (e) { log("! " + name + ": " + e.message + ", so the 5-minute voice call check isn't on. Add a cron trigger \"" + VOICE_CRON + "\" in Cloudflare › Workers › " + name + " › Settings › Triggers."); return "failed"; }
  };
  const newest = (name) => { try { return fs.readdirSync(BK, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(BK, d.name, name + ".mjs")).filter((f) => fs.existsSync(f)).sort().pop() || ""; } catch { return ""; } };

  const names = ((await (await cf(`/accounts/${ACC}/workers/scripts`)).json()).result || []).map((x) => x.id).filter((n) => /^command-/.test(n));
  const domains = ((await (await cf(`/accounts/${ACC}/workers/domains`)).json()).result || []);
  const hostOf = (n) => (domains.find((d) => d.service === n) || {}).hostname || "";

  if (o.rollback) {
    const f = newest(o.rollback);
    if (!f) throw new Error("No backup found for " + o.rollback + " in " + BK);
    await upload(o.rollback, fs.readFileSync(f, "utf8"));
    const h = hostOf(o.rollback), hc = h ? await health(h) : { ok: true };
    log((hc.ok ? "✔ " : "! ") + o.rollback + " restored from " + f + (hc.ok ? " and healthy" : ", but its health check fails: look now"));
    return { rolled_back: o.rollback, healthy: hc.ok };
  }

  // v241: clients always get the client build (Studio's own data taken out), whichever file was given.
  const { clientStrip } = await import(new URL("./client-build.mjs", import.meta.url).href).catch(() => { throw new Error("client-build.mjs is missing next to update-clients.mjs, so no client was updated. Ask Claude for the newest kit."); });
  const code = clientStrip(o.code ?? fs.readFileSync(o.file || "worker.mjs", "utf8")).code;
  const NEWV = (code.match(/var APP = \{ "v": "([0-9a-f]+)"/) || [])[1];
  if (!NEWV || !code.trimEnd().endsWith("};")) throw new Error("The built worker looks incomplete.");
  if (!names.length) throw new Error("No client Commands found (Workers named command-<name>).");
  const canary = o.canary || process.env.CANARY || (names.includes("command-test-academy") ? "command-test-academy" : "");
  if (!canary || !names.includes(canary)) throw new Error("Pick the first client to update with CANARY=<worker name> (or create command-test-academy). A real client is never picked automatically.");
  const order = [canary, ...names.filter((n) => n !== canary)];
  const stamp = o.stamp || new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
  const dir = path.join(BK, stamp); fs.mkdirSync(dir, { recursive: true });
  const out = { version: NEWV, updated: [], skipped: [], failed: null, rolled_back: [], migrated: [] };
  if (!SBT) log("! No Supabase access token, so client databases aren't updated this time (only their code). Add one to bring databases up to date too.");
  for (const [i, n] of order.entries()) {
    const h = hostOf(n);
    if (h && (await health(h)).version === NEWV) { out.skipped.push(n); log("✔ " + n + " already on " + NEWV); if ((await voiceCron(n)) === "added") (out.voice_cron = out.voice_cron || []).push(n); continue; }
    const backup = await download(n);
    if (!backup) { out.failed = n; log("✖ " + n + ": couldn't download a backup, so it wasn't touched. Stopping."); break; }
    fs.writeFileSync(path.join(dir, n + ".mjs"), backup);
    try { const mg = await migrate(n); if (mg.ok) { out.migrated.push(n); log("✔ " + n + ": database brought up to date"); } else if (mg.missing) log("! " + n + ": no Supabase project called " + n + ", so its database wasn't updated"); }
    catch (e) { out.failed = n; log("✖ " + n + ": " + e.message + ". It wasn't touched. Stopping."); break; }
    let had = null;
    try { had = await upload(n, code); } catch (e) { out.failed = n; log("✖ " + n + ": " + e.message + ". Stopping."); break; }
    let ok = !h;
    for (let t = 0; t < TRIES && !ok; t++) { if (t) await sleep(POLL); const hc = await health(h); ok = hc.ok && hc.version === NEWV; }
    if (ok) { out.updated.push(n); log("✔ " + n + " updated and healthy" + (h ? "" : " (no web address to check)")); if ((await voiceCron(n)) === "added") (out.voice_cron = out.voice_cron || []).push(n);
      if (!had) log("! " + n + ": couldn't read what's attached to it in Cloudflare, so every kind was kept but that couldn't be checked");
      const gone = await lost(n, had);
      if (gone.length) { out.failed = n; out.lost = gone; log("✖ " + n + " is updated and working, but Cloudflare dropped " + gone.join(", ") + " from it. Add " + (gone.length > 1 ? "them" : "it") + " back in Cloudflare › Workers › " + n + " › Settings › Bindings. Stopping, so no one else is touched."); break; }
    }
    else {
      out.failed = n; log("✖ " + n + " failed its health check after updating. Putting it back.");
      try { await upload(n, backup); out.rolled_back.push(n); log("✔ " + n + " restored to its previous version."); } catch (e) { log("✖ " + n + ": restore failed (" + e.message + "). Upload " + path.join(dir, n + ".mjs") + " in Cloudflare now."); }
      break;
    }
    if (i === 0 && order.length > 1 && o.confirm && !(await o.confirm(n, order.length - 1))) { log("Stopped after " + n + " as asked. The others stay as they are."); break; }
  }
  out.backups = dir;
  return out;
}

if (process.argv[1] && import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2);
  const rb = a.indexOf("--rollback");
  const ask = async (n, rest) => { if (process.env.YES === "1") return true; const rl = (await import("node:readline")).createInterface({ input: process.stdin, output: process.stdout }); const ans = await new Promise((r) => rl.question(`  ${n} is healthy. Update the other ${rest} now? (y/n) `, r)); rl.close(); return /^y/i.test(ans); };
  run({ rollback: rb >= 0 ? a[rb + 1] : "", file: a.find((x) => x.endsWith(".mjs") || x.endsWith(".js")), confirm: ask })
    .then((r) => { console.log(JSON.stringify(r)); process.exit(r.failed ? 1 : 0); })
    .catch((e) => { console.error("✖ " + e.message); process.exit(1); });
}
