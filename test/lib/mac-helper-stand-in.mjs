// Stands in for the Mac helper (Command Link) where there's no Chromium, for test/autopilot-v92.mjs only. It talks to Command
// exactly as the helper does (/api/v1/link/next, then /api/v1/link/pb job by job) and works out each job's answer from that
// test's own mock pages, read as text. It doesn't click or type: the real helper in a real Chromium still does that on GitHub.
const { SF_T: T, SF_O: O } = process.env;
const H = { Authorization: "Bearer " + T, "X-SF-Agent": "8", "X-SF-OS": "darwin", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (path, body) => (await fetch(O + path, { method: body ? "POST" : "GET", headers: H, body: body ? JSON.stringify(body) : undefined })).json();
const page = async (url) => (await fetch(url)).text();
const beacon = (ev) => fetch(O + "/site/beacon?ev=" + encodeURIComponent(ev));
const isThem = (op, name) => op.names.some((n) => String(name || "").includes(n));
const rowsOf = (html) => [...html.matchAll(/<div role="row">([\s\S]*?)<\/div>/g)].map((m) => m[1]);
async function send(op) {
  let html = await page(op.url), rows, name, left = "";
  if (op.via === "thread") { name = html.match(/<h2>([^<]*)<\/h2>/)?.[1]; rows = rowsOf(html); } else {
    if (!isThem(op, html.match(/<h1>([^<]*)<\/h1>/)?.[1])) return { status: "profile_mismatch" };
    if (/chat\('Old Chat Person'/.test(html)) await beacon("closed|Old Chat Person");
    const click = html.match(/onclick="([^"]*)"[^>]*>Message</)?.[1] || "", to = click.match(/location\.href='([^']+)'/)?.[1];
    if (to) { html = await page(O + to); name = html.match(/<h2>([^<]*)<\/h2>/)?.[1]; rows = rowsOf(html); } else {
      const opens = /^open/.test(click) ? html.match(/const j = (chat\([^)]*\))/)[1] : click;
      name = opens.match(/chat\('([^']+)'/)?.[1]; left = opens.match(/prefill: '([^']*)'/)?.[1] || "";
      rows = [...(opens.match(/history: \[(.*?)\]/)?.[1] || "").matchAll(/'([^']*)'/g)].map((m) => m[1]);
    }
  }
  if (!isThem(op, name)) return { status: "wrong_person" };
  if (op.op === "read") return { status: "read", rows };
  if (op.check_history && rows.length) return { status: "has_thread", rows };
  if (left) return { status: "composer_not_empty", seen: left };
  await beacon("sent|" + name + "|" + op.text);
  return { status: "sent" };
}
async function connect(op) {
  const name = (await page(op.url)).match(/aria-label="Invite ([^"]+) to connect"/)?.[1];
  if (!isThem(op, name)) return { status: "wrong_person" };
  await beacon("connect|" + name);
  return { status: "sent" };
}
async function inbox(op) {
  const html = await page(op.url);
  return { status: "inbox", items: [...html.matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)].map((m) => ({ href: O + m[1], text: m[2].replace(/<[^>]+>/g, "").trim(), bold: /font-weight:700/.test(m[2]), unread: false })) };
}
while (true) {
  const task = (await api("/api/v1/link/next").catch(() => ({}))).task;
  if (!task) { await sleep(300); continue; }
  for (let last = null; ;) {
    const op = (await api("/api/v1/link/pb", { task_id: task.id, last })).op || { op: "finish" };
    last = null;
    if (op.op === "finish") break;
    if (op.op === "wait") { await sleep(Math.min(Number(op.ms) || 1000, 1000)); continue; }
    await sleep(1500); // a real page takes this long at least, so Ty's Approve lands while the batch is still going
    last = { n: op.n, url: op.url, ...(await (op.op === "connect" ? connect(op) : op.op === "inbox" ? inbox(op) : send(op))) };
  }
}
