// Preload for tests (node --import): every Telegram call takes 400 ms, like a slower runner, whatever fetch the test puts in.
// Shows a test that looks for a Telegram message without waiting for it (Command saves first, then sends).
const wait = Number(process.env.SLOW_TELEGRAM_MS || 400);
const d = Object.getOwnPropertyDescriptor(globalThis, "fetch") || {};
const slow = (f) => async (u, init) => { if (/api\.telegram\.org/.test(String(u?.url || u))) await new Promise((r) => setTimeout(r, wait)); return f(u, init); };
let own = slow(globalThis.fetch);
// schema/strict.mjs, loaded first, checks each call: keep going through it
Object.defineProperty(globalThis, "fetch", { configurable: true, get: d.get || (() => own), set: d.set ? (f) => d.set(slow(f)) : (f) => { own = slow(f); } });
