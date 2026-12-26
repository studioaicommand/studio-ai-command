// Preload for test/autopilot-v92.mjs (node --import): starts the stand-in Mac helper in place of the real one, which needs Chromium.
import cp from "node:child_process"; import { syncBuiltinESMExports } from "node:module"; import { fileURLToPath } from "node:url";
const real = cp.spawn, helper = fileURLToPath(new URL("./mac-helper-stand-in.mjs", import.meta.url));
cp.spawn = (cmd, args, o) => (/agent4\.mjs$/.test(args?.[0] || "") ? real(cmd, [helper], o) : real(cmd, args, o));
syncBuiltinESMExports();
