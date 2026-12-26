// v498 (SHOULD 123) On the light look (Ivory, and every client whose brand is light), the words that tell the owner why
// something didn't go were pale pink on cream: the reason under a card in Past decisions, what's left on a card GoHighLevel
// didn't confirm, and the same pale words elsewhere (sign-in errors, "Command earned you about $...", the missed-call number).
// This runs the app's own Approvals code on a stand-in page, works out each line's colour from the CSS the app ships, and
// measures its contrast on the light and the dark look (4.5 to 1, the usual minimum for small text). Then it goes through the
// whole app, the client's and Studio's: no pale colour written straight onto a line, and none in the CSS without a dark one
// for the light look. Everything mocked, no browser. Fails on v497.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
globalThis.fetch = async () => Response.json([]);
const env = { STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "x", PUBLIC_ORIGIN: "https://a.test" }, ctx = { waitUntil() {}, passThroughOnException() {} };
const load = async (path) => { const w = (await import(path)).default, get = async (p) => { const r = await w.fetch(new Request("https://a.test" + p), env, ctx); return r.text(); }; return { js: await get("/app/app.js"), css: await get("/app/app.css") }; };

// Colour sums: how readable is this text on this background?
const lum = (h) => { h = h.replace("#", ""); if (h.length < 6) h = [...h].map((x) => x + x).join(""); const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const PAPER = "#f4f1ea", NIGHT = "#0c1c36"; // the light look's own background, and a card on the usual dark look
assert(Math.abs(contrast("#ffffff", "#000000") - 21) < 0.01 && contrast("#fecdd3", PAPER) < 1.5, "the sums are right, and the old pink can't be read on the light look (" + contrast("#fecdd3", PAPER).toFixed(1) + " to 1)");
const HEX = "#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])", COLOR = new RegExp("(?:^|;)\\s*color:\\s*(" + HEX + ")", "i");
const rulesOf = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "").split("}").map((r) => r.split("{")).filter((r) => r.length === 2).map(([a, b]) => ({ sels: a.split(",").map((x) => x.trim()), body: b }));
const IVORY = /^html\[data-theme=ivory\]\s+/;

for (const [name, path] of [["a client's Command", WC], ["Studio's Command", W]]) {
  const { js, css } = await load(path), rules = rulesOf(css);
  assert(js.length > 1e5 && css.length > 1e4 && css.includes("html[data-theme=ivory]{") && css.includes("--bg:" + PAPER), name + ": the app, with its light look");
  // The colour a one-line <p> ends up with: written on it, or by its classes (the light look's own rule wins).
  const colourOf = (tag, light) => {
    const inline = ((tag.match(/style="([^"]*)"/) || [])[1] || "").match(COLOR); if (inline) return inline[1];
    const cls = ((tag.match(/class="([^"]*)"/) || [])[1] || "").split(/\s+/); let hit = null, lit = null;
    for (const r of rules) for (const s of r.sels) for (const c of cls) { const m = r.body.match(COLOR); if (!m) continue; if (s === "." + c) hit = m[1]; if (IVORY.test(s) && s.replace(IVORY, "") === "." + c) lit = m[1]; }
    return light ? lit || hit : hit; };
  const readable = (html, words, label) => {
    const at = html.indexOf(words), tag = at < 0 ? "" : html.slice(html.lastIndexOf("<p", at), html.indexOf(">", html.lastIndexOf("<p", at)) + 1);
    const l = tag && colourOf(tag, true), d = tag && colourOf(tag, false);
    assert(!!l && !!d && contrast(l, PAPER) >= 4.5 && contrast(l, "#ffffff") >= 4.5 && contrast(d, NIGHT) >= 4.5, name + ": " + label + " can be read on the light look (" + (l ? contrast(l, PAPER).toFixed(1) : "no line") + ") and the dark one (" + (d ? contrast(d, NIGHT).toFixed(1) : "no line") + ")"); };

  // 1. The Approvals screen itself: Past decisions, and what is waiting
  const from = js.indexOf("const FIELDS = { ghl_reply"), to = js.indexOf("// \u2500\u2500 Growth");
  assert(from > 0 && to > from, name + ": the Approvals screen is there");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const card = (id, status, result) => ({ id, type: "ghl_reply", status, title: "Reply to " + id, created_at: new Date().toISOString(), params: { message: "Hi" }, result });
  const past = [card("ann", "failed", { error: "Not sent: they opted out.", put_back: true }), card("ben", "skipped", { error: "Ask how it went first is switched off, so that question wasn't sent." }), card("cal", "running", { error: "This went, but Command couldn't save that just now." })];
  const waiting = [card("dee", "pending", { held: "too busy just now." }), card("eli", "pending", { held: "x", approved: true })];
  const page = (history, team, extra) => { const box = { innerHTML: "" }, node = () => ({ dataset: {}, classList: { toggle() {} }, style: {} });
    const $ = (s, root) => (extra && s === ".acts" && root === extra.item ? extra.acts : s === "#aList" ? box : node());
    const app = new Function("VIEWS", "$", "$$", "sk", "team", "D", "bust", "still", "BY", "esc", "ic", "ago", "cmoney", "render", "modal", "toast", "refreshBadges", "phLabel",
      js.slice(from, to).replace("let apprFilter = \"all\", apprHistory = false", "let apprFilter = \"all\", apprHistory = " + history) + "\nreturn { VIEWS, decide };")({}, $, () => [], () => "", team, { pending: async () => waiting }, () => {}, () => true, {}, esc, () => "", () => "now", String, () => {}, async () => null, () => {}, () => {}, () => "");
    return { app, box }; };
  let p = page(true, async () => ({ actions: past })); await p.app.VIEWS.approvals({ set innerHTML(v) {} });
  readable(p.box.innerHTML, "Not sent: they opted out", "why a message didn't go, in Past decisions,");
  readable(p.box.innerHTML, "that question wasn't sent", "why a question wasn't sent");
  readable(p.box.innerHTML, "couldn't save that just now", "a card that couldn't be saved");
  p = page(false, async () => ({})); await p.app.VIEWS.approvals({ set innerHTML(v) {} });
  readable(p.box.innerHTML, "Held back: too busy", "why a waiting card was held back");
  readable(p.box.innerHTML, "Approved. Waiting for room", "\"Approved. Waiting for room\"");

  // 2. The words left on a card straight after a tap GoHighLevel didn't confirm
  const item = { style: {}, remove() {} }, acts = { set outerHTML(h) { item.html = h; } };
  p = page(false, async () => { throw Object.assign(new Error("GoHighLevel didn't confirm this went. Look in Conversations before sending it again."), { data: { put_back: "ann" } }); }, { item, acts });
  await p.app.decide(item, "ann", "approve", {});
  readable(item.html || "", "didn't confirm this went", "what's left on a card GoHighLevel didn't confirm");
  assert(/data-putback="ann"/.test(item.html || ""), name + ": ...with its put back button still there");

  // 3. The whole app: no pale colour straight on a line of words (it can't change with the look), unless it sits on its own colour
  const pale = [...js.matchAll(new RegExp("(?<![-\\w])color ?[:=] ?[\"']?(" + HEX + ")", "gi"))].filter((m) => contrast(m[1], PAPER) < 4.5 && !/\.btn\.pri\{$/.test(js.slice(0, m.index).slice(-12)));
  assert(!pale.length, name + ": no pale words written straight into a screen" + (pale.length ? " (" + pale.length + ", first: " + js.slice(pale[0].index - 60, pale[0].index + 40).replace(/\s+/g, " ") + ")" : ""));
  const either = [...js.matchAll(/style="color:' \+ \([^)]*'(#[0-9a-f]{6})'/gi)];
  assert(!either.length, name + ": ...nor one of two colours picked as it's drawn" + (either.length ? " (" + either[0][0] + ")" : ""));

  assert(!/<[a-z]+ class="[^"]*" class="/.test(js), name + ": no line with two class lists (the second is ignored)");

  // 4. ...and every pale colour in the CSS has a dark one for the light look, unless the words sit on their own solid colour
  const inked = new Set(rules.flatMap((r) => (/(^|;)\s*color:/.test(r.body) ? r.sels.filter((s) => IVORY.test(s)).map((s) => s.replace(IVORY, "")) : [])));
  const covered = (s) => inked.has(s) || /^\.v49-grade\./.test(s) && inked.has(".v49-grade"); // the light look's .v49-grade outranks .v49-grade.g-A
  const solid = (r) => /background:\s*(var\(--|linear-gradient)/.test(r.body);
  const open = rules.filter((r) => { const m = r.body.match(COLOR); return m && contrast(m[1], PAPER) < 4.5 && !solid(r); }).flatMap((r) => r.sels).filter((s) => !/data-theme/.test(s) && !covered(s));
  assert(!open.length, name + ": every pale colour in the CSS has a dark one for the light look" + (open.length ? " (not: " + open.join(", ") + ")" : ""));
  const inks = rules.filter((r) => r.sels.some((s) => /^html\[data-theme=ivory\]/.test(s))).flatMap((r) => [(r.body.match(COLOR) || [])[1], (r.body.match(/--good:\s*(#[0-9a-f]{6})/i) || [])[1]]).filter(Boolean);
  const weak = inks.filter((c) => contrast(c, PAPER) < 4.5);
  assert(inks.length >= 6 && !weak.length, name + ": ...and each of those can be read" + (weak.length ? " (not: " + weak.join(", ") + ")" : ""));
  assert(!/var\(--good\b/.test(js + css) || /html\[data-theme=ivory\]\{--good:#166534\}/.test(css) && !/var\(--good\)/.test(js + css), name + ": the green on the money figures has its dark green too, and keeps its own green on the dark looks");
}
console.log(bad ? bad + " FAILED, " + n + " passed" : n + " passed, 0 failed");
process.exit(bad ? 1 : 0);
