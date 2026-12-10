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
KIT="$(cd "$(dirname "$0")" && pwd)"
# On the Mac the kit folder holds everything (update-clients.mjs, install.sql, "Command live version.mjs");
# in the code repo it runs from the repo root.
if [ -f "$KIT/update-clients.mjs" ]; then cd "$KIT"; SCRIPT="$KIT/update-clients.mjs"; export SQL_FILE="$KIT/install.sql"; WORKER="$KIT/Command live version.mjs"; export BACKUP_DIR="$KIT/../Client setups/backups"
else cd "$KIT/.."; SCRIPT="scripts/update-clients.mjs"; WORKER="worker.mjs"; fi
command -v node >/dev/null || { echo "Node isn't installed. Install it from nodejs.org, then run this again."; exit 1; }
read -r -s -p "  Cloudflare API token: " CLOUDFLARE_API_TOKEN; echo
export CLOUDFLARE_API_TOKEN
read -r -s -p "  Supabase access token (updates each client's database too; Enter to skip): " SUPABASE_ACCESS_TOKEN; echo
export SUPABASE_ACCESS_TOKEN
CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-$(curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" https://api.cloudflare.com/client/v4/accounts | sed -n 's/.*"id":"\([0-9a-f]\{32\}\)".*/\1/p' | head -1)}"
[ -n "$CLOUDFLARE_ACCOUNT_ID" ] || { echo "Cloudflare didn't accept that token."; exit 1; }
export CLOUDFLARE_ACCOUNT_ID
if [ "${1:-}" = "--rollback" ]; then node "$SCRIPT" --rollback "${2:?name the client, e.g. command-zen-academy}"; exit $?; fi
[ -f "$WORKER" ] || { [ -f build.py ] && python3 build.py; } || true
[ -f "$WORKER" ] || { echo "No Command build found (Command live version.mjs). Ask Claude to put the newest one in the kit."; exit 1; }
if [ -z "${CANARY:-}" ]; then read -r -p "  Which client goes first? (Enter for command-test-academy) " CANARY; CANARY="${CANARY:-command-test-academy}"; fi
export CANARY
node "$SCRIPT" "$WORKER"
