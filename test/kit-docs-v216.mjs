// v216 The client setup guide matches the code: table count, Get set up step count, and the update's test client.
import { strict as assert } from "node:assert"; import fs from "node:fs";
const R = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const doc = R("kit/HOW TO SET UP A CLIENT.txt"), sql = R("kit/install.sql"), api = R("src/041-team-api.mjs"), upd = R("scripts/update-clients.mjs");
const tables = (sql.match(/^create table if not exists /gm) || []).length;
assert.ok(doc.includes(tables + " tables"), "guide says " + tables + " tables");
const block = api.slice(api.indexOf("v132 Get set up"), api.indexOf("total: steps.length"));
const steps = new Set(block.match(/\bid: "[a-z_]+"/g) || []).size;
assert.ok(steps >= 10 && doc.includes(steps + " steps, each checked live"), "guide says " + steps + " Get set up steps");
assert.ok(/command-test-academy/.test(upd) && doc.includes("command-test-academy") && !/any client with "test"/.test(doc), "guide names the same test client the update script uses");
console.log("  ✓ Guide matches the code: " + tables + " tables, " + steps + " steps, Test Academy first\n1 passed, 0 failed");
