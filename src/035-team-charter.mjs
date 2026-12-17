// src/team/charter.js
// v349 (58b8b9) Studio's own charter lives in 035a-studio-charter, which is left out of a client's build. There
// DEFAULT_CHARTER is a placeholder that instSwapCharter (045) replaces with the client's own charter in every AI prompt and in
// Settings › Charter, so a client's Command carries none of Studio's mission, prices or outreach rules.
var CLIENT_CHARTER_SLOT = "[[CHARTER: this business's own charter, built from its Settings.]]";
var DEFAULT_CHARTER = typeof STUDIO_CHARTER === "string" && STUDIO_CHARTER ? STUDIO_CHARTER : CLIENT_CHARTER_SLOT;
// v130 shared so a client copy never runs on Studio's charter (swapped for the client's own in instPrompt)
var __sfDC = (globalThis.__SF_DEFAULT_CHARTER = DEFAULT_CHARTER);
var charterOf = (settings) => typeof settings?.charter === "string" && settings.charter.trim().length > 200 ? settings.charter : DEFAULT_CHARTER;

