// v275 Client-screen scanner. Loads every screen of a client's Command (the real client build, Test Academy) in a
// real browser, on desktop and phone, and fails if a client could see anything of Studio Flow's own business
// (prices, payment links, client names, demos, Ty), raw errors, "undefined"/"NaN", a crashed screen or a phone
// screen that scrolls sideways. Every future version has to pass it.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
execFileSync("node", [path.join(ROOT, "scripts/client-build.mjs"), path.join(ROOT, "worker.mjs"), path.join(ROOT, "worker-client.mjs")], { cwd: ROOT, stdio: "ignore" });
const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
let chromium; try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch (e) {}
let b; try { b = await chromium.launch(); } catch (e) { console.log("SKIP: no Playwright Chromium here (runs in the cloud workspace)"); process.exit(0); }
const VIEWS = ["home","today","approvals","calls","value","goals","reports","records","outreach","finder","copilot","dms","growth","business","demos","clients","rankings","fleet","money","studio","chrome","team","jobs","knowledge","performance","setup","connections","autopilot","offers","brand","security","history","calendar","inbox","sources","locations","winback","updates","upgrades","trust","brain","memory","systems"];
const BAD = [/\bTy\b/, /Brazel/i, /clinic enrol/i, /Growth Pack/i, /Leak Report/i, /Lost Revenue Report/i, /buy\.stripe\.com/i, /\$1,500\b/, /\$697\b/, /\$2,?197\b/, /\$2,?997\b/, /\$4,?997\b/,
  /Moonmane|LeakStop|Karinya|Playball|Pure Life Force|Lady in Red|Tom Cronin/i, /studioflowandsystems\.app/i, /Website demos/i, /Client Commands/i, /Receptionist plans/i, /outreach waiting/i,
  /\bundefined\b/, /\bNaN\b/, /\[object Object\]/, /Cannot (set|read) properties/i, /is not a function/i, /is not defined/i, /Unexpected token/i, /\bin Cloudflare\b/i, /\b[A-Z][A-Z0-9]+_(API_KEY|TOKEN|SECRET|KEY|LOGIN|PASSWORD)\b/, /Studio AI team/i, /prospect hunt/i, /industry we hunt/i, /sf-au-manual/i, /Replica method/i, /AI Front Desk demo/i];
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const fails = [];
// v277 the sign-in page as first served (before branding loads) never shows Studio wording
{ const http = await import("node:http"); const h = await new Promise((ok, no) => http.get(S.origin + "/command-next", (r) => { let d = ""; r.on("data", (c) => (d += c)); r.on("end", () => ok(d)); }).on("error", no)); for (const re of [/Studio key/i, /Studio access key/i, /Unlock your intelligence/i, /Unlock Studio AI/i]) if (re.test(h)) fails.push("sign-in page (first paint): " + re.source); }
try {
  for (const vp of [{ name: "desktop", width: 1280, height: 900 }, { name: "phone", width: 390, height: 844 }]) {
    const p = await b.newPage({ viewport: { width: vp.width, height: vp.height } });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(S.origin + "/command-next"); await p.fill("#gKey", "academy-key"); await p.click("#gBtn"); await p.waitForTimeout(2500);
    if (errs.length) fails.push(vp.name + " sign-in: " + errs[0]);
    for (const v of VIEWS) {
      errs.length = 0;
      await p.evaluate((v) => { location.hash = "#/" + v; }, v); await p.waitForTimeout(1200);
      const info = await p.evaluate(() => ({ text: (document.querySelector("#app") || document.body).innerText, overflow: document.documentElement.scrollWidth > innerWidth + 2 }));
      for (const re of BAD) { const m = info.text.match(new RegExp(".{0,40}" + re.source + ".{0,40}", re.flags)); if (m) fails.push(vp.name + " #/" + v + ": " + m[0].replace(/\s+/g, " ")); }
      if (errs.length) fails.push(vp.name + " #/" + v + ": page error " + errs[0]);
      if (info.overflow && vp.name === "phone") fails.push("phone #/" + v + ": screen scrolls sideways");
    }
    await p.close();
  }
} finally { await b.close(); await S.close(); }
if (fails.length) { process.stderr.write("FAIL client screens:\n  " + [...new Set(fails)].join("\n  ") + "\n"); process.exit(1); }
console.log("1 passed, 0 failed (" + VIEWS.length + " screens x desktop + phone)");
