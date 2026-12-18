// v366 (58b8b21) Studio Flow's own identity, read only when the copy isn't a client's:
// - STUDIO_OWNER_NAME is the owner of Studio's own Command (instGet's owner_name when the copy isn't a client's);
// - STUDIO_OWNER_RE finds Studio's owner by name in a prompt or message, which a custom copy swaps for its own owner;
// - STUDIO_OFFER_RE finds a line quoting a price for Studio's own audit offer, which a client's AI team never sees.
// On a client build this module is a stub (scripts/client-build.mjs): the name is "" and both patterns match nothing,
// so a client's worker no longer names Studio's owner or the offer. Nothing in a client build's own text names either.
var STUDIO_OWNER_NAME = "Ty Brazel";
var STUDIO_OWNER_RE = /Ty Brazel/g;
var STUDIO_OFFER_RE = /Leak Report[^\n]{0,240}\$\s?\d|\$\s?\d[\d,]*[^\n]{0,160}Leak Report/i;
