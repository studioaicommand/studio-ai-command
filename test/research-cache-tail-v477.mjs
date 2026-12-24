// v477 Cheaper research asks, same answers. The costliest job under half cached (lead_finding on the fast model, 23% cache
// hit; the owner finder the same) runs wsdAsk: a web search round, then a forced "now save it" call. That last call put a
// cache mark on the end of the conversation, so every search result was written to the cache at a quarter more than the
// normal price, and nothing ever read it (the tool call ends the ask for that business). Now the forced call has no mark
// on the conversation; the mark sits on the fixed part (the tools) with the business's question and results after it.
// What the AI is told is word for word the same.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const src = (await import("node:fs")).readFileSync(W, "utf8");
const cut = (a, z) => { const i = src.indexOf(a), j = src.indexOf(z, i + a.length); if (i < 0 || j < 0) { console.error("FAIL: can't find", a); process.exit(1); } return src.slice(i, j); };
const code = cut("var API3 =", "// ── v86 results") + cut("function cacheMore(", "var LEAN_HAIKU_SOURCES") + cut("async function wsdAsk(", "\n}\n") + "\n}\n" + cut("var OWNER_TOOL", "async function ownerFind(");
const sent = [];
const searchTurn = { content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "Bright Smiles Dental owner" } }, { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: "https://brightsmiles.example/about", title: "About us", encrypted_content: "x".repeat(3000) }] }, { type: "text", text: "Dr Jane Citizen is the principal dentist." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } };
const saveTurn = { content: [{ type: "tool_use", id: "t1", name: "save_owner", input: { found: true, name: "Jane Citizen", role: "Principal", source: "their website" } }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } };
const deps = {
  fetch: async (u, init) => { const b = JSON.parse(init.body); sent.push(b); return Response.json(sent.length === 1 ? searchTurn : saveTurn); },
  instPrompt: async (e, b) => b, addUsage: () => {}, AI_SLOW_MSG: "slow", AI_CAP_RE: /x^/, aiCapped: async () => "capped",
  reqErr: (m) => new Error(m), freeAsk: async () => null, WSD_FAST: () => "claude-haiku-5-5", WSD_SMART: () => "claude-sonnet-5-5", MODEL: "claude-sonnet-5-5"
};
const F = new Function(...Object.keys(deps), code + "\nreturn { cacheMore, wsdAsk, OWNER_TOOL };")(...Object.values(deps));
const u = { fast: {}, smart: {} };
const SYSTEM = "You find the owner of a small Australian business.";
const QUESTION = "Business: Bright Smiles Dental\nWebsite: https://brightsmiles.example\nArea: Brisbane\nWho owns or runs it?";
const body = { max_tokens: 1200, system: SYSTEM, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }, F.OWNER_TOOL], messages: [{ role: "user", content: QUESTION }] };
const before = JSON.stringify(body);
const out = await F.wsdAsk({}, u, "fast", body, "save_owner");
assert(out.found === true && out.name === "Jane Citizen", "The owner is found and saved as before");
assert(sent.length === 2, "Two calls: the search, then the forced save");
const last = sent[1];
assert(last.tool_choice?.name === "save_owner", "The second call is the forced save");
assert(!("cache_tail" in last) && !("cache_tail" in sent[0]), "The internal cache_tail switch is never sent to Anthropic");
// The bug: the forced call marked its last message, writing the whole conversation (every search result) to the cache.
assert(!JSON.stringify(last.messages).includes("cache_control"), "The forced save writes no conversation to the cache (it would never be read)");
assert(last.tools.at(-1).cache_control?.type === "ephemeral" && last.tools.at(-1).name === "save_owner", "The fixed part (the tools) carries the cache mark instead");
const { cache_control, ...bare } = last.tools.at(-1);
assert(JSON.stringify(bare) === JSON.stringify(F.OWNER_TOOL) && !last.tools[0].cache_control, "Tools are word for word the same, only marked");
assert(last.messages[0].content === QUESTION && last.messages[0].role === "user", "The changing part (this business's question) comes after the mark, word for word");
assert(last.messages[1].role === "assistant" && JSON.stringify(last.messages[1].content) === JSON.stringify(searchTurn.content), "The search results follow, untouched");
assert(last.messages[2].role === "user" && last.messages[2].content[0].text === "Now call save_owner with what you have.", "The nudge is word for word the same");
assert(last.system === SYSTEM && sent[0].system === SYSTEM, "The instructions are word for word the same");
assert(sent[0].tools.at(-1).cache_control?.type === "ephemeral" && !JSON.stringify(sent[0].messages).includes("cache_control"), "The first search call is cached as before (mark on the tools)");
assert(JSON.stringify(body) === before, "The caller's own request is never changed in place");

// Other callers keep their conversation-end mark (a long chat still reuses what came before).
const chat = { system: "short", messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }] };
const c2 = F.cacheMore(chat);
assert(c2.messages[2].content[0].cache_control?.type === "ephemeral", "A multi-turn call without the switch still marks its last message");
const c3 = F.cacheMore({ ...chat, cache_tail: false });
assert(!("cache_tail" in c3) && !JSON.stringify(c3).includes("cache_control"), "With cache_tail: false the end is not marked and the switch is stripped");
console.log("research-cache-tail-v477 OK");
