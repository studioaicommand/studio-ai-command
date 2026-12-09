#!/bin/bash
# Makes "Test Academy" (command-test-academy): Studio's own fake client, a meditation school. Every client update
# goes to it first. It asks only for the keys (Supabase, Cloudflare, Anthropic); everything else is filled in.
# Leave GoHighLevel empty for now, or paste a GHL TEST sub-account's key (never Studio's own or a real client's).
cd "$(dirname "$0")"
TEST_ACADEMY=1 exec "./New client Command.command"
