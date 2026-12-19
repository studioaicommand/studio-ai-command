// v390 (SHOULD 82, Ty 18 Dec: "push to all") Real deals in the GoHighLevel pipeline. When a person genuinely writes
// back (never an automatic reply, an opt-out or a pack open) or a booking is made for them, Command creates a deal
// (a GoHighLevel opportunity) for that contact in the location's main pipeline, or moves their open deal forward:
// a reply puts it at the "Contacted" stage, a booking at "Booked" (or "Qualified"). It works the same on Studio's own
// Command (prospects who reply to outreach) and on a client's Command (their customers' enquiries), always through
// that Command's own GoHighLevel. A deal is never made twice for one person and never moved backwards:
// - each contact has one claim row (team_settings key deal:<contact id>, saved with an insert that does nothing when
//   the row is already there) that is saved before the deal is created and then keeps the deal's id, so two messages
//   handled at the same moment make one deal, and a deal GoHighLevel's search hasn't caught up with yet is still found;
// - a person who already has an open deal anywhere in GoHighLevel gets no new one; it is only moved when it is in the
//   main pipeline and the new stage is further along; a deal that is won, lost or closed is left alone.
// Nothing here ever throws into the inbox or a booking: a GoHighLevel failure (or a key without the opportunities
// scope) is logged and the message is handled as before. Settings key "deals": { on: false } switches it off;
// { pipeline_id } picks the pipeline (otherwise one named like sales or leads, else the first one).
var DEAL_KEY = "deal:";
var DEAL_STAGE_RE = {
  replied: /contact|repl|respond|engag|conversation|talking|in progress|follow/i,
  booked: /book|appoint|schedul|qualif|trial|consult|call set|meeting set/i
};
var DEAL_CLOSED_STAGE = /\b(won|lost|closed|abandon(ed)?|dead|cancel+ed|no[- ]show)\b/i;
var DEAL_ID = /^[A-Za-z0-9_-]{2,64}$/;
function dealStages(pipe) {
  const st = (pipe && Array.isArray(pipe.stages) ? pipe.stages : []).filter((s) => s && DEAL_ID.test(String(s.id || "")));
  return st.map((s, i) => ({ id: s.id, name: String(s.name || ""), pos: Number.isFinite(+s.position) ? +s.position : i, i })).sort((a, b) => a.pos - b.pos || a.i - b.i);
}
// The stage a reply or a booking puts a deal at, from the pipeline's own stage names (never a won or lost stage)
function dealTarget(stages, kind) {
  const open = stages.filter((s) => !DEAL_CLOSED_STAGE.test(s.name));
  if (!open.length) return null;
  const replied = open.find((s, i) => i > 0 && DEAL_STAGE_RE.replied.test(s.name)) || open[0];
  if (kind !== "booked") return replied;
  return open.find((s) => DEAL_STAGE_RE.booked.test(s.name)) || replied;
}
async function dealPipeline(env, settings) {
  const d = await listPipelines(env);
  const pipes = (d && Array.isArray(d.pipelines) ? d.pipelines : []).filter((p) => p && DEAL_ID.test(String(p.id || "")) && dealStages(p).length);
  if (!pipes.length) return null;
  const want = settings && settings.deals && settings.deals.pipeline_id;
  return pipes.find((p) => p.id === want) || pipes.find((p) => /sales|lead|enquir|inquir|prospect|new business|main/i.test(String(p.name || ""))) || pipes[0];
}
async function dealClaimRead(env, contactId) {
  const rows = await select(env, "team_settings", "key=eq." + encodeURIComponent(DEAL_KEY + contactId) + "&select=key,value&limit=1");
  return rows && rows[0] ? rows[0].value || {} : null;
}
function dealOpp(d) { const o = d && (d.opportunity || d); return o && DEAL_ID.test(String(o.id || "")) ? o : null; }
function dealIsOpen(o) { return !o.status || String(o.status).toLowerCase() === "open"; }
// Move an open deal in the main pipeline to the target stage only when that is further along
async function dealMaybeMove(env, o, pipe, stages, target, kind) {
  if (!dealIsOpen(o)) return { skipped: "deal is " + o.status, opportunity_id: o.id };
  if (o.pipelineId && o.pipelineId !== pipe.id) return { skipped: "open deal in another pipeline", opportunity_id: o.id };
  const cur = stages.findIndex((s) => s.id === o.pipelineStageId), to = stages.findIndex((s) => s.id === target.id);
  if (cur < 0 || to <= cur) return { skipped: cur < 0 ? "deal's stage not in this pipeline" : "already at or past " + target.name, opportunity_id: o.id };
  await req(env, "PUT", "/opportunities/" + encodeURIComponent(o.id), { pipelineId: pipe.id, pipelineStageId: target.id });
  await audit(env, { actor: "command", action: "ghl_opportunity_moved", target_type: "ghl_opportunity", target_id: o.id, summary: "Moved a deal to " + target.name + " (" + (kind === "booked" ? "a booking" : "they replied") + ")" }).catch(() => {});
  return { ok: true, moved: true, opportunity_id: o.id, stage: target.name };
}
async function dealFor(env, contactId, { kind = "replied", source = "", value = 0, settings = null } = {}) {
  if (!DEAL_ID.test(String(contactId || ""))) return { skipped: "no contact" };
  if (typeof enabled === "function" && !enabled(env)) return { skipped: "ghl not connected" };
  settings = settings || (await getSettings(env).catch(() => ({})));
  if (settings && settings.deals && settings.deals.on === false) return { skipped: "deals off" };
  const pipe = await dealPipeline(env, settings);
  if (!pipe) return { skipped: "no pipeline" };
  const stages = dealStages(pipe), target = dealTarget(stages, kind);
  if (!target) return { skipped: "no open stage" };
  // 1. the deal this Command made (or found) for this person before
  const claim = await dealClaimRead(env, contactId);
  if (claim && claim.opportunity_id) {
    const o = dealOpp(await req(env, "GET", "/opportunities/" + encodeURIComponent(claim.opportunity_id)).catch(() => null));
    if (o) return dealMaybeMove(env, o, pipe, stages, target, kind);
    // GoHighLevel can't read it (deleted by hand?): never make a second one for the same person
    return { skipped: "deal already made", opportunity_id: claim.opportunity_id };
  }
  if (claim && Date.now() - (Date.parse(claim.at || 0) || 0) < 10 * 6e4) return { skipped: "deal being made" };
  // 2. an open deal they already have (made by hand or before this version)
  const found = await req(env, "GET", "/opportunities/search?" + q({ location_id: env.GHL_LOCATION_ID, contact_id: contactId, status: "open", limit: 20 }));
  const mine = ((found && found.opportunities) || []).map(dealOpp).filter((o) => o && (o.contactId || (o.contact && o.contact.id)) === contactId && dealIsOpen(o));
  if (mine.length) {
    const o = mine.find((x) => x.pipelineId === pipe.id) || mine[0];
    await upsert(env, "team_settings", [{ key: DEAL_KEY + contactId, value: { at: new Date().toISOString(), opportunity_id: o.id, found: true } }], "key").catch(() => {});
    return dealMaybeMove(env, o, pipe, stages, target, kind);
  }
  // 3. a new deal: claim it first, so two messages at once make one deal
  const rec = { at: new Date().toISOString(), kind };
  if (claim) { await upsert(env, "team_settings", [{ key: DEAL_KEY + contactId, value: rec }], "key"); }
  else {
    const saved = await insertIgnore(env, "team_settings", [{ key: DEAL_KEY + contactId, value: rec }], "key");
    if (!Array.isArray(saved) || !saved.length) return { skipped: "deal being made" };
  }
  let c = {};
  try { c = (await getContact(env, contactId))?.contact || {}; } catch {}
  const who = String(c.contactName || [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName || c.email || "New enquiry").replace(/\s+/g, " ").trim().slice(0, 80);
  const how = String(source || (kind === "booked" ? "Booking" : "Reply")).replace(/[\r\n<>]/g, " ").slice(0, 60);
  const body = { locationId: env.GHL_LOCATION_ID, pipelineId: pipe.id, pipelineStageId: target.id, contactId, name: (who + " (" + how + ")").slice(0, 120), status: "open", source: ("Command: " + how).slice(0, 80) };
  if (+value > 0) body.monetaryValue = Math.round(+value);
  let o;
  try { o = dealOpp(await req(env, "POST", "/opportunities/", body)); }
  catch (e) { await remove(env, "team_settings", "key=eq." + encodeURIComponent(DEAL_KEY + contactId)).catch(() => {}); throw e; }
  if (!o) { await remove(env, "team_settings", "key=eq." + encodeURIComponent(DEAL_KEY + contactId)).catch(() => {}); return { error: "GoHighLevel didn't confirm the deal" }; }
  await upsert(env, "team_settings", [{ key: DEAL_KEY + contactId, value: { ...rec, opportunity_id: o.id } }], "key").catch(() => {});
  await audit(env, { actor: "command", action: "ghl_opportunity_created", target_type: "ghl_opportunity", target_id: o.id, summary: "Created a deal at " + target.name + " (" + how + ")" }).catch(() => {});
  return { ok: true, created: true, opportunity_id: o.id, stage: target.name };
}
// Safe wrappers for the inbox, the reply watch and bookings: they never throw and never hold up a message.
async function dealOnReply(env, contactId, opts = {}) {
  try { return await dealFor(env, contactId, { ...opts, kind: "replied" }); }
  catch (e) { const m = String((e && e.message) || e).slice(0, 160); console.error("deal (reply):", m); return { error: m }; }
}
async function dealOnBooking(env, contactId, opts = {}) {
  try { return await dealFor(env, contactId, { ...opts, kind: "booked" }); }
  catch (e) { const m = String((e && e.message) || e).slice(0, 160); console.error("deal (booking):", m); return { error: m }; }
}
