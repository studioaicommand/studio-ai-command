// v333 (BLOCKER 58b4) The quick structured AI ask that Studio's website demo studio (023) shares with code a client's
// Command also runs (the ideal-client finder, the writing voice, the team runner and librarian, the agent, the inbox
// and Telegram screens): the model picks (WSD_FAST, WSD_SMART), the usage counter (wsdUsage, wsdAud, wsdLog), the
// ask-until-the-tool-is-called loop (wsdAsk) and two small helpers (wsdNow, wsdId). They live here so 023 itself can
// be left out of a client's build (scripts/client-build.mjs STUDIO_MODULES) while every caller still finds them real.
var WSD_FAST = (env) => env.DEMO_MODEL || "claude-haiku-5-5";
var WSD_SMART = (env) => env.DESIGN_MODEL || env.TEAM_MODEL || MODEL;
var wsdNow = () => new Date().toISOString();
var wsdId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);
function wsdUsage() { return { fast: emptyUsage(), smart: emptyUsage() }; }
function wsdAud(u, settings) {
  const pr = pricing(settings || {});
  const cheap = { ...pr, input_per_m: pr.input_per_m / 3, output_per_m: pr.output_per_m / 3, cache_write_per_m: pr.cache_write_per_m / 3, cache_read_per_m: pr.cache_read_per_m / 3 };
  return round(costOf(u.fast, cheap).aud + costOf(u.smart, pr).aud, 4);
}
async function wsdLog(env, u, source) {
  const settings = await getSettings(env).catch(() => ({}));
  for (const [k, m] of [["fast", WSD_FAST(env)], ["smart", WSD_SMART(env)]]) if (u[k].calls) await logUsage(env, settings, { department: "head_of_sales", source, model: m, usage: u[k] }).catch(() => {});
  return wsdAud(u, settings);
}
async function wsdAsk(env, u, tier, body, toolName, nudge) {
  if (body.free) { const { free, ...rest } = body; body = rest; const f = await freeAsk(env, body, toolName); if (f) return f; }
  const model2 = tier === "smart" ? WSD_SMART(env) : WSD_FAST(env);
  const convo = [...body.messages];
  const search = (body.tools || []).some((t) => t.type && String(t.type).startsWith("web_search"));
  // v453 (SHOULD 95) a research ask (web search) sends its fixed part first (tools and instructions, the same for every
  // business; callClaude's cacheMore marks the tools for caching, v398) and only the business in the question. Once the
  // AI has finished its searches without saving, the next call makes it save from what it found, instead of a whole
  // extra round of searching that re-sent every result before it (the old code only forced it on the third call).
  let nudged = false;
  for (let i = 0; i < 5; i++) {
    const force = toolName && (i >= 2 || nudged || !search);
    // v477 the forced call is the last one for this business, so its conversation (every search result) is not written
    // to the cache, which cost a quarter more and was never read; the mark goes back on the fixed part (the tools).
    const data = await callClaude(env, { ...body, model: model2, messages: convo, ...(force ? { tool_choice: { type: "tool", name: toolName }, cache_tail: false } : {}) });
    addUsage(u[tier], data.usage);
    const call2 = (data.content || []).find((b) => b.type === "tool_use" && b.name === toolName);
    if (call2) return call2.input || {};
    const last = convo[convo.length - 1];
    if (last.role === "assistant") last.content = [...last.content, ...(data.content || [])];
    else convo.push({ role: "assistant", content: data.content || [] });
    if (data.stop_reason === "pause_turn") continue;
    convo.push({ role: "user", content: [{ type: "text", text: nudge || `Now call ${toolName} with what you have.` }] });
    nudged = true;
  }
  throw reqErr("The AI didn't return a result. Try again.", 502);
}
// v453 (SHOULD 95) Research memory: a business the outreach research already looked at in the last 30 days, and then
// left out (already ranking well, a modern website after all, too quiet), is not researched again; each kind ("hunt"
// by website, "nosite" by name and phone) keeps up to 3000 dated keys in team_settings research_seen.
var RESEARCH_DAYS = 30;
var researchFresh = (at) => Date.now() - Date.parse(at || 0) < RESEARCH_DAYS * 864e5;
async function researchAll(env) { return (await select(env, "team_settings", "key=eq.research_seen&select=value&limit=1").catch(() => []))?.[0]?.value || {}; }
async function researchSeen(env, kind) { return new Set(Object.entries((await researchAll(env))[kind] || {}).filter(([, at]) => researchFresh(at)).map(([k]) => k)); }
async function researchNote(env, kind, keys) {
  keys = [...new Set((keys || []).map((k) => String(k || "")).filter((k) => k.length > 2))];
  if (!keys.length) return;
  const all = await researchAll(env), at = new Date().toISOString();
  const m = Object.fromEntries(Object.entries(all[kind] || {}).filter(([, t]) => researchFresh(t)));
  for (const k of keys) m[k] = at;
  await saveSetting(env, "research_seen", { ...all, [kind]: Object.fromEntries(Object.entries(m).sort((a, b) => a[1] < b[1] ? 1 : -1).slice(0, 3000)) });
}
