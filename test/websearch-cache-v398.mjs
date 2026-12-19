// v398 Cheaper web search calls, same answers. The website demo's reviews search (the costliest job under half cached:
// template_demo on the fast model, 9% cache hit) sent short instructions and one question with no cache mark at all,
// so every search round inside the call paid full price for what came before. Now one cache mark sits on the fixed
// part (the last tool), with this business's question after it, so the rounds reuse it. What the AI is told is unchanged.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const src = (await import("node:fs")).readFileSync(W, "utf8");
const cut = (a, z) => { const i = src.indexOf(a), j = src.indexOf(z, i + a.length); if (i < 0 || j < 0) { console.error("FAIL: can't find", a); process.exit(1); } return src.slice(i, j); };
const code = cut("var API3 =", "// ── v86 results") + cut("function cacheMore(", "var LEAN_HAIKU_SOURCES") + cut("async function wsdAsk(", "\n}\n") + "\n}\n" + cut("var WSD_REVIEWS_TOOL", "// ── The Web Design Director");
const sent = [];
let reply = () => ({ content: [{ type: "tool_use", id: "t1", name: "save_reviews", input: { rating: 4.8, count: 120, source: "Google", items: [{ quote: "Lovely people, booked me in the same day.", name: "Sam", stars: 5, source: "Google" }] } }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } });
const deps = {
  fetch: async (u, init) => { const b = JSON.parse(init.body); sent.push(b); return Response.json(reply(b)); },
  instPrompt: async (e, b) => b, addUsage: () => {}, AI_SLOW_MSG: "slow", AI_CAP_RE: /x^/, aiCapped: async () => "capped",
  reqErr: (m) => new Error(m), freeAsk: async () => null, WSD_FAST: () => "claude-haiku-5-5", WSD_SMART: () => "claude-sonnet-5-5", MODEL: "claude-sonnet-5-5"
};
const F = new Function(...Object.keys(deps), code + "\nreturn { cacheMore, wsdAsk, wsdReviews, WSD_REVIEWS_TOOL };")(...Object.values(deps));
const u = { fast: {}, smart: {} };
const bps = (b) => (JSON.stringify(b).match(/"cache_control"/g) || []).length;

// 1. The real reviews search, as the demo studio makes it.
const r = await F.wsdReviews({}, u, "Healthwise Osteopathy", "https://healthwise.example", "Sydney");
assert(r.rating === 4.8 && r.items.length === 1, "Reviews are found and saved as before");
const b = sent[0];
assert(b && b.tools.some((t) => t.type === "web_search_20250305"), "The call to Anthropic is the reviews web search");
const q = b.messages[0].content;
assert(b.tools.at(-1).name === "save_reviews" && b.tools.at(-1).cache_control?.type === "ephemeral", "The fixed part (tools) ends with a cache mark, so the search rounds inside the call reuse it");
const { cache_control, ...bare } = b.tools.at(-1);
assert(JSON.stringify(bare) === JSON.stringify(F.WSD_REVIEWS_TOOL) && b.tools[0].type === "web_search_20250305" && !b.tools[0].cache_control && b.tools.length === 2, "Tools are word for word the same, only marked");
assert(typeof q === "string" && /^Business: Healthwise Osteopathy\nWebsite: https:\/\/healthwise\.example\nArea: Sydney\n/.test(q), "The changing part (this business's question) comes after the mark, word for word as before");
assert(typeof b.system === "string" && /^You find a local Australian business's public customer reviews\./.test(b.system), "The instructions are word for word the same");
assert(bps(b) === 1, "One cache mark, well inside the limit of 4");

// 2. A web search call that already has its own marks is left alone.
const own = { system: [{ type: "text", text: "x".repeat(5000), cache_control: { type: "ephemeral" } }], tools: [{ type: "web_search_20250305", name: "web_search" }], messages: [{ role: "user", content: "hi" }] };
assert(JSON.stringify(F.cacheMore(own)) === JSON.stringify(own), "A call that is already cached keeps its marks unchanged");
// 3. A call without web search is unchanged (a short one-off question isn't worth a cache write).
const plain = { system: "short", tools: [{ name: "save_x", input_schema: { type: "object" } }], messages: [{ role: "user", content: "hi" }] };
assert(JSON.stringify(F.cacheMore(plain)) === JSON.stringify(plain), "A short call with no web search gets no cache mark");
// 4. After a pause in the search, the AI's half-finished turn is sent back untouched and the mark is still on the tools.
const paused = { system: "short", tools: [{ type: "web_search_20250305", name: "web_search" }], messages: [{ role: "user", content: "find it" }, { role: "assistant", content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "q" } }] }] };
const p2 = F.cacheMore(paused);
assert(p2.tools[0].cache_control && JSON.stringify(p2.messages) === JSON.stringify(paused.messages), "On a paused search the conversation is untouched and the mark stays on the tools");
assert(!JSON.stringify(paused).includes("cache_control"), "The caller's own request is never changed in place");
console.log("websearch-cache-v398 OK");
