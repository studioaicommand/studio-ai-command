// v373 (SHOULD R31b) Three shifts a client copy runs (brand_radar, authority_content, email_nurture) get the client's own
// prompt: brand radar audits the client's own website (never www.studioflowandsystems.com or "our public Studio AI page"),
// authority content calls readers to the client's own booking link in the owner's own voice (never "the free 30-min call"
// or "from Ty's point of view"), and email marketing plans a newsletter for the business's own contacts. Studio's own
// Command keeps its prompts unchanged.
// Client build (worker-client.mjs, fake client "Test Academy"), then Studio build (worker.mjs); everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));

const SHIFTS = ["brand_radar", "authority_content", "email_nurture"];
const STUDIO = /studioflowandsystems|Studio AI page|30-min call|\bTy\b|Ty's|our GHL contacts|prospect hunts?|Studio Flow/i;
let reqs = [];
hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com")) {
    const body = JSON.parse(init.body);
    reqs.push(body);
    return Response.json({ content: [{ type: "text", text: "Saved the deliverable." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 3 } });
  }
  return null;
};
const shiftMsg = (body) => {
  const first = (body.messages || [])[0];
  const c = first && (typeof first.content === "string" ? first.content : (first.content || []).map((x) => x.text || "").join(" "));
  return /\[Scheduled shift:/.test(c || "") ? c : "";
};
const runOn = async (S, id) => {
  reqs = [];
  const r = await S.call("/api/v1/team/shifts/" + id + "/run", {});
  const msg = reqs.map(shiftMsg).find(Boolean) || "";
  return { r, msg, all: JSON.stringify(reqs) };
};

try {
  const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
  for (const id of SHIFTS) {
    const { r, msg, all } = await runOn(S, id);
    ok(r && r.ok && msg, id + " runs on the client build and asks the AI (" + JSON.stringify(r).slice(0, 80) + ")");
    ok(!STUDIO.test(msg), id + ": the shift's request names nothing of Studio's (" + ((msg.match(STUDIO) || [])[0] || "clean") + ")");
    ok(/Test Academy/.test(msg), id + ": the request names the client's own business");
    ok(!/studioflowandsystems|30-min call|Studio AI page/i.test(all), id + ": nothing in the whole AI request names Studio's site, page or call offer");
    if (id === "brand_radar") ok(/https:\/\/academy\.test/.test(msg), "brand_radar audits the client's own website (" + msg.slice(0, 160) + ")");
    if (id === "authority_content") ok(/academy\.test\/book/.test(msg) && /Tess/.test(msg), "authority_content calls readers to the client's own booking link, in Tess's voice");
    if (id === "email_nurture") ok(/Test Academy's own contacts|contacts of Test Academy/.test(msg) && /Tess/.test(msg), "email_nurture plans a newsletter for the business's own contacts, for Tess to load");
  }
  // a client with no website saved yet: brand radar says so instead of auditing someone else's site
  const inst = S.DB.team_settings.find((x) => x.key === "instance");
  if (inst && inst.value) {
    const keep = inst.value.website; inst.value.website = "";
    await S.call("/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" }); // re-reads the profile
    const { msg } = await runOn(S, "brand_radar");
    ok(msg && !STUDIO.test(msg) && !/analyse_website/.test(msg) && /no website/i.test(msg), "brand_radar with no website saved says so and audits nobody else's site (" + msg.slice(0, 160) + ")");
    inst.value.website = keep;
  } else fails.push("couldn't find the saved instance profile in the mock database");
  await S.close();
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); }

// Studio's own Command keeps its prompts
try {
  const T = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  // make it Studio's own Command (as test/academy-claude-link-stream-v317.mjs does); the asset save re-reads the profile
  const inst = T.DB.team_settings.find((x) => x.key === "instance"); if (inst) inst.value = { is_studio: true, modules: inst.value.modules };
  await T.call("/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
  const br = await runOn(T, "brand_radar");
  ok(/www\.studioflowandsystems\.com/.test(br.msg) && /Studio AI page/.test(br.msg), "Studio's own brand radar still audits www.studioflowandsystems.com and its Studio AI page");
  const ac = await runOn(T, "authority_content");
  ok(/free 30-min call/.test(ac.msg) && /Ty's point of view/.test(ac.msg), "Studio's own authority content still calls to the free 30-min call in Ty's voice");
  const en = await runOn(T, "email_nurture");
  ok(/our GHL contacts/.test(en.msg), "Studio's own email marketing is unchanged");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\n- ")); process.exit(1); }
console.log("\nr31b-client-shift-prompts-v373: all passed");
process.exit(0);
