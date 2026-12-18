// v364 (58b8b19) Studio's own import review, moved out of shared code into this Studio-only module: the head of sales'
// IMPORT REVIEW playbook (Ty's own CSV lists in GoHighLevel, tagged sf-au-manual-*) from 005-team-departments and the
// "Review my imported lists" shift from 008-team-settings. A client's build leaves this module out, so a client's sales
// head is never taught Ty's import lists and the shift is not in a client's shift list at all (it was already hidden, v329).
var STUDIO_IMPORT_REVIEW = {
  playbook: `IMPORT REVIEW (Ty's own CSV lists in GHL, tagged sf-au-manual-*)
Run manual_imports. For each contact: confirm the business fits the ideal client (skip businesses outside the industries Ty has switched on and say why), leak_scan the website,
and check the email is published on the business's own site or listing (Spam Act: if you can't find it published, don't enrol; list it
for Ty). Then save_prospect with ghl_contact_id and source "manual_import", and propose_campaign_enrol with the same 3 emails as a hunt.
Finish with: reviewed, queued, skipped (with reasons).

`,
  shift: {
    id: "import_review",
    department: "head_of_sales",
    label: "Review my imported lists (sf-au-manual)",
    days: [1, 2, 3, 4, 5],
    hour: 11,
    enabled: true,
    prompt: "Run IMPORT REVIEW (see your playbook): manual_imports, then research up to 12 of them: fit check, leak_scan, verify the email is published by the business, save_prospect with ghl_contact_id and source manual_import, and propose_campaign_enrol the ones that pass with all 3 emails. If there's nothing waiting, say so in one line and stop."
  }
};
