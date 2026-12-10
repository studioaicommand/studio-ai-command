// v224 Second outreach stream. The lost-leads offer ("revenue_recovery") sends from its own address,
// ty@outreach.studioflowandsystems.com.au, through its own GHL workflow (tag sf-au-campaign03-2026), so Ty can
// reach 80 businesses a day without either address going over 40. The new address warms up: 10 a day in week 1,
// 20 in week 2, 30 in week 3, then 40. Off until Ty (or Studio) switches it on, once the domain is verified in GHL.
var S2_DEFAULT = { on: false, entry_tag: "sf-au-campaign03-2026", workflow_name: "SFS | Australia | Campaign 03 (.com.au sender)", sender: "ty@outreach.studioflowandsystems.com.au", start: null };
var S2_RAMP = [[0, 10], [7, 20], [14, 30], [21, 40]];
function s2Cfg(settings) { return { ...S2_DEFAULT, ...settings?.campaign?.stream2 || {} }; }
function s2Cap(s2, at = Date.now()) {
  if (!s2.on || !s2.start) return 0;
  const d = Math.max(0, Math.floor((at - Date.parse(s2.start)) / 864e5));
  let cap = S2_RAMP[0][1];
  for (const [day, n] of S2_RAMP) if (d >= day) cap = n;
  return Math.min(40, cap);
}
async function s2Today(env, s2) {
  if (!s2.on) return 0;
  const since = new Date(Date.now() - 864e5).toISOString();
  // v227 fail closed: if the count can't be read, the new address's warm-up limit holds (retried later)
  const rows = await select(env, "agent_prospects", `campaign=eq.${enc(s2.entry_tag)}&enrolled_at=gte.${enc(since)}&select=id&limit=200`).catch((e) => { throw Object.assign(new Error("Couldn't check today's count for the second address, so nothing was sent from it. It tries again shortly."), { retryable: true, cause: e }); });
  return rows.length;
}
// Which stream a prospect goes to: the lost-leads offer goes to stream 2 when it's on, everything else stays on stream 1.
async function s2Route(env, settings, p) {
  const s2 = s2Cfg(settings);
  if (!s2.on) return null;
  let pitch = p.pitch || null;
  if (!pitch && p.prospect_id) {
    const [r] = await select(env, "agent_prospects", `id=eq.${enc(p.prospect_id)}&select=pitch:leak_report->>pitch&limit=1`).catch(() => []);
    pitch = r?.pitch || null;
  }
  if (pitch !== "revenue_recovery") return null;
  return { stream: 2, tag: s2.entry_tag, cap: s2Cap(s2), today: await s2Today(env, s2), sender: s2.sender };
}
async function s2Set(env, on) {
  const st = await getSettings(env);
  const cc = { ...st.campaign || {} };
  const cur = s2Cfg(st);
  const next = { ...cur, on: !!on };
  if (next.on && !cur.start) next.start = new Date().toISOString();
  cc.stream2 = { on: next.on, start: next.start, entry_tag: next.entry_tag, workflow_name: next.workflow_name, sender: next.sender };
  await saveSetting(env, "campaign", cc);
  return { ...next, cap: s2Cap(next) };
}
