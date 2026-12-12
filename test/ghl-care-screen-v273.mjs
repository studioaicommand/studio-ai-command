// v273 (15b) The client's Settings page lists every GoHighLevel change Command made, with an Undo button each that
// asks first and calls the real undo route; Studio's own Command doesn't show the card. Checks the shipped app code.
import fs from "node:fs";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const src = fs.readFileSync(new URL("../worker.mjs", import.meta.url), "utf8");
assert(src.includes(`(studio ? '' : '<section class="wf-glass" id="ib-gc">`), "The card is only on a client's Command (not Studio's own)");
const i = src.indexOf("// v273 GoHighLevel care: every change Command made"), block = src.slice(i, i + 4000);
assert(i > 0 && block.includes("team('/ghl-care')"), "It loads the list from /team/ghl-care");
assert(/modal\(\{ title: 'Undo this change\?'/.test(block), "Undo asks the owner first");
assert(block.includes("team('/ghl-care/' + b.dataset.gcUndo + '/undo', { method: 'POST'"), "Undo calls the real undo route for that change");
assert(/Undone' \+ \(c\.skipped/.test(block) && /changed since/.test(block), "Undone changes say so, including anything left because it changed since");
assert(/Pages and funnels are looked after by Studio Flow/.test(block), "It says plainly that pages and funnels are Studio's job");
console.log("ghl-care-screen-v273 OK");
