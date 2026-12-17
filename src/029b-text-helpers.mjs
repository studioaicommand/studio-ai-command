// src/team/text-helpers.js
// v336 (BLOCKER 58b7) small text helpers a client's Command shares with Studio's campaign module (030), which no longer
// ships to clients: norm tidies a name for matching (receptionist, site, tools, inbox), demoContactName cleans a contact
// name and demoPersonaliseGreeting puts "Hi <name>," on an email card (propose_action for ghl_email and outreach emails).
var norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
function demoContactName(value) {
  return String(value || "").replace(/[\r\n<>]+/g, " ").trim().slice(0, 100);
}
function demoPersonaliseGreeting(name, text) {
  if (!name) return text;
  // Remove leading greeting-only paragraphs (including duplicate greetings) and keep prose.
  let rest = text;
  for (let i = 0; i < 3; i++) {
    const m = rest.match(/^\s*(?:hi|hey|hello|dear)\b[^,\r\n]{0,100}(?:,|\r?\n|$)\s*/i);
    if (!m) break;
    rest = rest.slice(m[0].length);
  }
  return "Hi " + name + ",\n\n" + rest.trim();
}
