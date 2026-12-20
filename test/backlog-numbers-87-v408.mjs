// v408 (SHOULD 87, QA 20 Dec): no backlog number is used twice in one section of build-status.md, so a claim
// or a "SHOULD 82" in a commit can only point at one item. Before v408 the SHOULD section had two 74s, two 82s
// and two 83s. The second 74 (OpenAI credit, v389), 82 (pipeline deals, v390) and 83 (real replies, v391) are now
// 89, 90 and 91; 74 (Gmail stale, v380), 82 (voice yes codes, v392) and 83 (Ask Ty, v405) keep their numbers,
// which the code comments and the claim at 8c04281 use. Fails on v407: 74, 82 and 83 are each used twice.
import fs from "node:fs";
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const lines = fs.readFileSync(ROOT + "build-status.md", "utf8").split("\n");
const start = lines.findIndex((l) => l.startsWith("## Client readiness backlog"));
const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
assert(start >= 0 && end > start, "build-status.md has the Client readiness backlog");
const sections = {}; let sec = null;
for (let i = start; i < end; i++) {
  const l = lines[i];
  if (l.startsWith("### ")) { sec = l.slice(4).trim(); sections[sec] = sections[sec] || {}; continue; }
  const m = sec && l.match(/^([A-Z]*\d+[a-z0-9]*)\. /);
  if (m) (sections[sec][m[1]] = sections[sec][m[1]] || []).push({ line: i + 1, text: l });
}
const twice = [];
for (const [s, nums] of Object.entries(sections)) for (const [n, at] of Object.entries(nums)) if (at.length > 1) twice.push(`${s} ${n} (lines ${at.map((a) => a.line).join(", ")})`);
assert(twice.length === 0, "no backlog number is used twice in one section" + (twice.length ? ": " + twice.join("; ") : ""));
const should = sections["SHOULD"] || {};
const holds = (n, v) => (should[n] || []).length === 1 && should[n][0].text.includes(v);
assert(holds("74", "v380") && holds("82", "v392") && holds("83", "v405"), "74, 82 and 83 are still Gmail stale (v380), voice yes codes (v392) and Ask Ty (v405)");
assert(holds("89", "v389") && holds("90", "v390") && holds("91", "v391"), "89, 90 and 91 are OpenAI credit (v389), pipeline deals (v390) and real replies (v391)");
for (const [n, old] of [["89", "74"], ["90", "82"], ["91", "83"]]) assert(should[n][0].text.includes(`numbered ${old} until v408`), `${n} says it was numbered ${old}`);
console.log("PASS backlog-numbers-87-v408");
