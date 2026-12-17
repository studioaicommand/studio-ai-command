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
  for (let i = 0; i < 5; i++) {
    const force = toolName && (i >= 2 || !(body.tools || []).some((t) => t.type && String(t.type).startsWith("web_search")));
    const data = await callClaude(env, { ...body, model: model2, messages: convo, ...(force ? { tool_choice: { type: "tool", name: toolName } } : {}) });
    addUsage(u[tier], data.usage);
    const call2 = (data.content || []).find((b) => b.type === "tool_use" && b.name === toolName);
    if (call2) return call2.input || {};
    const last = convo[convo.length - 1];
    if (last.role === "assistant") last.content = [...last.content, ...(data.content || [])];
    else convo.push({ role: "assistant", content: data.content || [] });
    if (data.stop_reason === "pause_turn") continue;
    convo.push({ role: "user", content: [{ type: "text", text: nudge || `Now call ${toolName} with what you have.` }] });
  }
  throw reqErr("The AI didn't return a result. Try again.", 502);
}
