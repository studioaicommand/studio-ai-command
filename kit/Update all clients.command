#!/bin/bash
# Studio Flow & Systems: update every client's Command to the newest version, safely (v191).
# Runs scripts/update-clients.mjs (tested in test/update-clients-v191.mjs):
#  - your test client first (CANARY, or command-test-academy). A real client is never picked to go first by itself.
#  - a backup of each client before it's touched, kept in "Client setups/backups" (never committed to git).
#  - a real health check after each update (new version live AND its database answers).
#  - a client that fails is put straight back, and nobody after it is touched.
#  - put any client back later:  ./"Update all clients.command" --rollback command-<name>
# Your Cloudflare token is typed here and never saved. Needs Node 18+ (already on your Mac for Command Link).
set -euo pipefail
cd "$(dirname "$0")/.."
command -v node >/dev/null || { echo "Node isn't installed. Install it from nodejs.org, then run this again."; exit 1; }
read -r -s -p "  Cloudflare API token: " CLOUDFLARE_API_TOKEN; echo
export CLOUDFLARE_API_TOKEN
read -r -s -p "  Supabase access token (updates each client's database too; Enter to skip): " SUPABASE_ACCESS_TOKEN; echo
export SUPABASE_ACCESS_TOKEN
CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-$(curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" https://api.cloudflare.com/client/v4/accounts | sed -n 's/.*"id":"\([0-9a-f]\{32\}\)".*/\1/p' | head -1)}"
[ -n "$CLOUDFLARE_ACCOUNT_ID" ] || { echo "Cloudflare didn't accept that token."; exit 1; }
export CLOUDFLARE_ACCOUNT_ID
if [ "${1:-}" = "--rollback" ]; then node scripts/update-clients.mjs --rollback "${2:?name the client, e.g. command-zen-academy}"; exit $?; fi
[ -f worker.mjs ] || python3 build.py
if [ -z "${CANARY:-}" ]; then read -r -p "  Which client goes first? (Enter for command-test-academy) " CANARY; CANARY="${CANARY:-command-test-academy}"; fi
export CANARY
node scripts/update-clients.mjs worker.mjs
