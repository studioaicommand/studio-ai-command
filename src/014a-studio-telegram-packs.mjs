// v363 (58b8b18) Studio's own one-tap Telegram button "approve every Growth Pack email waiting" (v121), moved out of
// 014-team-telegram into this Studio-only module. Only Studio's cold email campaign (030) ever sends that button, and a
// client's build leaves this module out: there the button approves nothing and answers "Not part of this Command.".
async function tgApprovePacks(env, deps) {
  const rows = await select(env, "team_actions", "status=eq.pending&type=eq.outreach_email&params->>source=eq.growth_pack&select=id,title&order=created_at.asc&limit=20").catch(() => []);
  let ok = 0, held = 0;
  for (const r of rows) { try { await deps.approveAction(env, r.id); ok++; } catch (e) { held++; } }
  const note = rows.length ? "\u2705 Approved " + ok + " Growth Pack email" + (ok === 1 ? "" : "s") + (held ? " (" + held + " held back by the safety checks)" : "") : "Nothing waiting.";
  await audit(env, { actor: "Ty (Telegram)", action: "approved", target_type: "outreach_email", summary: "Approved all Growth Pack emails (" + ok + ")" });
  return note;
}
