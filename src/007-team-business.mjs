// src/team/business.js
// v338 (58b8a) Studio's own company brief lives in 006b-studio-business, which is left out of a client's build. There
// BUSINESS_BRIEF is a placeholder that instSwapBrief (045) replaces with the client's own brief in every AI prompt, so a
// client's Command carries none of Studio's funnel, prices or sending addresses, and its AI still gets the client's brief.
var CLIENT_BRIEF_SLOT = "[[BUSINESS BRIEF: this business's own brief, read from its Settings.]]";
var BUSINESS_BRIEF = typeof STUDIO_BUSINESS_BRIEF === "string" && STUDIO_BUSINESS_BRIEF ? STUDIO_BUSINESS_BRIEF : CLIENT_BRIEF_SLOT;
// v130 shared so a client copy can swap Studio's brief for the client's own (modules are bundled in separate scopes)
globalThis.__SF_BUSINESS_BRIEF = BUSINESS_BRIEF;
