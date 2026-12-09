#!/bin/bash
# Makes "Test Academy" (command-test-academy): Studio's own fake client, a meditation school. Every client update
# goes to it first. It asks only for the keys (Supabase, Cloudflare, Anthropic); everything else is filled in.
# Leave GoHighLevel empty for now, or paste a GHL TEST sub-account's key (never Studio's own or a real client's).
cd "$(dirname "$0")"
# A copy of the live Command sits next to this file, so the kit never falls back to an old version.
if [ -f "./Command live version.mjs" ]; then export WORKER_FILE="$PWD/Command live version.mjs"; fi
TEST_ACADEMY=1 exec "./New client Command.command"
