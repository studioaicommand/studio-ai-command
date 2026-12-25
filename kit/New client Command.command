#!/bin/bash
# Studio Flow & Systems: set up a new client's own copy of Command (white-label).
# Creates: a Sydney database (Supabase), their Command (Cloudflare Worker) at <name>.studioflowandsystems.app,
# their brand, industry template and features, and a Face ID sign-in link for the owner.
# Your API tokens are typed here and sent only to Supabase and Cloudflare. Nothing is sent to Claude.
set -euo pipefail
cd "$(dirname "$0")"
KIT="$(pwd)"
ROOT="$(cd .. && pwd)"
SB_API="${SB_API:-https://api.supabase.com}"
CF_API="${CF_API:-https://api.cloudflare.com/client/v4}"
ZONE_NAME="${ZONE_NAME:-studioflowandsystems.app}"
say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die() { printf '\n\033[1;31m✗ %s\033[0m\n\nFix that and run this again (a run again keeps the same keys).\n' "$*"; exit 1; }
ask() { local v; read -r -p "  $1: " v; printf '%s' "$v"; }
asks() { local v; read -r -s -p "  $1: " v; echo >&2; printf '%s' "$v"; }
for t in curl jq openssl; do command -v "$t" >/dev/null || die "$t is missing. Update macOS (Sequoia includes jq) or run: brew install $t"; done
STUDIO_WORKER="${STUDIO_WORKER:-studio-intelligence-core-cb9c}"
[ -f "$KIT/install.sql" ] || die "install.sql is missing from the setup kit folder."
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT; chmod 700 "$TMP"

say "New client Command"
echo "  Every client gets their OWN separate Command: own database, own keys, own web address."
echo "  It starts on exactly the version your own Command is running now."
if [ "${TEST_ACADEMY:-}" = "1" ]; then
  # v194 Test Academy: Studio's own test client (fake meditation school). Every client update goes here first.
  say "Test Academy (your test client): only the keys are asked for"
  BUSINESS="Test Academy"; SLUG="test-academy"; OWNER="Tess Tester"; PRODUCT="Test Academy Command"; TEMPLATE="courses_coaching"
  INDUSTRY="online meditation school (test client)"; WEBSITE=""; BOOKING=""; LOCATION="Sydney NSW"; CTZ="${ACADEMY_TZ:-Australia/Sydney}"; COLOUR="#0f766e"; TARGET=""; STAFF=""; PLAN="core"; TIER=core; PORTFOLIO=false
  BRIEF="TEST CLIENT, not a real business. Test Academy runs a 6-week Beginners Meditation course for \$390, a Vedic meditation retreat in Bali each May, and corporate workshops. It helps busy over-50s learn to meditate."
  AEMAIL="$(ask 'Email for Test Academy alerts when Telegram is down (optional, e.g. yours)')"
else
BUSINESS="$(ask 'Business name (e.g. Harbour Physio)')"; [ -n "$BUSINESS" ] || die "Business name is needed."
SUGGEST="$(printf '%s' "$BUSINESS" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-|-$//g' | cut -c1-30)"
SLUG="$(ask "Web name [$SUGGEST]")"; SLUG="${SLUG:-$SUGGEST}"
[[ "$SLUG" =~ ^[a-z0-9][a-z0-9-]{1,30}$ ]] || die "Web name can only use a-z, 0-9 and dashes."
OWNER="$(ask 'Owner full name')"; [ -n "$OWNER" ] || die "Owner name is needed."
PRODUCT="$(ask "What they call their AI [$BUSINESS Command]")"; PRODUCT="${PRODUCT:-$BUSINESS Command}"
echo "  Industry templates: allied_health, dental, aesthetics_beauty, property_management, trades, childcare_education, fitness_wellness, professional_services, hospitality, courses_coaching, other"
TEMPLATE="$(ask 'Industry template [other]')"; TEMPLATE="${TEMPLATE:-other}"
INDUSTRY="$(ask 'Industry in their words (e.g. physiotherapy clinic)')"
WEBSITE="$(ask 'Their website (https://...)')"
BOOKING="$(ask 'Booking link (optional)')"
LOCATION="$(ask 'Location (e.g. Noosa QLD)')"
echo "  Time zones: Australia/Sydney (NSW, VIC, ACT, TAS), Australia/Brisbane (QLD), Australia/Adelaide (SA), Australia/Darwin (NT), Australia/Perth (WA), Pacific/Auckland (NZ)"
CTZ="$(ask 'Their time zone, for the 7am morning brief [Australia/Sydney]')"
COLOUR="$(ask 'Main brand colour hex (optional, e.g. #1f7a8c)')"
LOGO="$(ask 'Their logo (optional: drag the PNG or JPG file into this window, then Enter)')"; LOGO="${LOGO%\ }"; LOGO="${LOGO//\\ / }"; LOGO="${LOGO#\'}"; LOGO="${LOGO%\'}"
TARGET="$(ask 'Monthly revenue goal in AUD (optional)')"
STAFF="$(ask 'Staff to invite now, as Name:role, comma separated (optional, e.g. Jess:manager,Tom:staff)')"
PLAN="$(ask 'Plan: core, growth or multi (Multi-location) [core]')"; PLAN="$(printf '%s' "${PLAN:-core}" | tr '[:upper:]' '[:lower:]')"
case "$PLAN" in core) TIER=core ;; growth|company|full) TIER=growth ;; multi|multi-location) TIER=multi ;; *) die "Plan must be core, growth or multi." ;; esac
# v394 (SHOULD 70a2) a Multi-location client can be a portfolio Command: no business of its own, it oversees the businesses connected to it
PORTFOLIO=false
if [ "$TIER" = multi ]; then
  PF="$(ask 'Is this a portfolio Command (no business of its own)? yes or no [no]')"; PF="$(printf '%s' "${PF:-no}" | tr '[:upper:]' '[:lower:]')"
  case "$PF" in y|yes) PORTFOLIO=true ;; n|no) PORTFOLIO=false ;; *) die "Answer yes or no." ;; esac
fi
# add-ons are set later in Clients › Client Commands (or ADDONS="phone,winback" before running the kit)
ADDONS="$(printf '%s' "${ADDONS:-}" | tr -d ' ' | tr '[:upper:]' '[:lower:]')"
BRIEF="$(ask 'What the business does, in one or two sentences (services, prices, who they help)')"
AEMAIL="$(ask "Owner's email for urgent alerts when Telegram is down (optional)")"
fi
# v253: the client's own time zone (morning brief at 7am their time, autopilot's quiet hours). Default Australia/Sydney.
CTZ="$(printf '%s' "${CTZ:-}" | tr -d '[:space:]')"; CTZ="${CTZ:-Australia/Sydney}"
TZ_RE='^[A-Za-z_]+(/[A-Za-z0-9_+-]+){1,2}$'
{ [[ "$CTZ" =~ $TZ_RE ]] && { [ ! -d /usr/share/zoneinfo ] || [ -f "/usr/share/zoneinfo/$CTZ" ]; }; } || die "\"$CTZ\" isn't a time zone name. Use one like Australia/Sydney or Australia/Perth (or leave it empty for Australia/Sydney)."
# v202: ALERT_EMAIL on the new worker. Only this answer is used (never this Mac's or Studio's own ALERT_EMAIL).
AEMAIL="$(printf '%s' "$AEMAIL" | tr -d '[:space:]')"
AE_RE='^[^@<>,;]+@[^@<>,;]+\.[A-Za-z]{2,}$'
[ -z "$AEMAIL" ] || [[ "$AEMAIL" =~ $AE_RE ]] || die "\"$AEMAIL\" doesn't look like an email address. Leave it empty to skip it."

say "Keys (typed here, hidden, never saved in this window)"
SBT="$(asks 'Supabase access token (Account > Access Tokens)')"; [ -n "$SBT" ] || die "Supabase token is needed."
CFT="$(asks 'Cloudflare API token (Workers Scripts: Edit, Workers Routes: Edit, DNS: Edit, Zone: Read)')"; [ -n "$CFT" ] || die "Cloudflare token is needed."
ANTH="$(asks 'Anthropic API key for their AI team')"; [ -n "$ANTH" ] || die "Anthropic key is needed."
OPENAI="$(asks 'OpenAI key for voice (optional, Enter to skip)')"
TG="$(asks 'Their Telegram bot token (optional)')"
GHL="$(asks 'Their GHL sub-account private token (optional)')"
GHL_LOC=""; [ -n "$GHL" ] && GHL_LOC="$(ask 'Their GHL location ID')"
STRIPE="$(asks 'Their Stripe restricted read key (optional)')"

# v479 (SHOULD 104) optional Cloudflare extras, off unless the answer is yes. Asked last; Command works without them.
say "Optional extras (Enter for no)"
echo "  Three Cloudflare extras for this client. Their Command works without them:"
echo "    Job queue: jobs the owner hands the team start straight away (without it they wait for the hourly run, 2 an hour)"
echo "    Cloudflare AI: extra voices, and a cheaper model for short jobs"
echo "    Browser: reads websites that only show their words once loaded, when learning about the business"
echo "  They run on Studio's Cloudflare account, so Studio pays. Cloudflare's paid Workers plan includes, across everything on"
echo "  the account: 1 million queue steps and 10 browser hours a month, and 10,000 AI units a day. Past that (Dec 2026 prices):"
echo "  US\$0.40 a million queue steps, US\$0.09 a browser hour, US\$0.011 per 1,000 AI units."
EXTRAS="$(ask 'Add the extras? yes or no [no]' | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
case "$EXTRAS" in y|yes) EXTRAS=yes ;; *) EXTRAS=no ;; esac

sb() { curl -sS -f -H "Authorization: Bearer $SBT" -H "Content-Type: application/json" "$@"; }
cf() { curl -sS -H "Authorization: Bearer $CFT" "$@"; }
cfwhy() { echo "$1" | jq -r '[.errors[]?.message] | join("; ") | if . == "" then "no reason given" else . end' 2>/dev/null || echo "no answer"; }
cfyes() { echo "$1" | jq -e '.success == true' >/dev/null 2>&1; }
cfok() { echo "$1" | jq -e '.success == true' >/dev/null || die "Cloudflare said: $(echo "$1" | jq -r '[.errors[]?.message] | join("; ")' 2>/dev/null)"; }

say "Your live Command version"
ACC="$(cf "$CF_API/accounts" | jq -r '.result[0].id // empty')"; [ -n "$ACC" ] || die "Cloudflare didn't accept that token."
if [ -n "${WORKER_FILE:-}" ]; then WORKER="$WORKER_FILE"
else
  WORKER="$TMP/live.mjs"
  cf "$CF_API/accounts/$ACC/workers/scripts/$STUDIO_WORKER/content/v2" -o "$WORKER" || true
  if ! { [ -s "$WORKER" ] && tail -c 5 "$WORKER" | grep -q '};' && [ "$(wc -c < "$WORKER")" -gt 500000 ]; }; then
    WORKER="$(ls -t "$ROOT/1 Deploy Now"/worker-*.js 2>/dev/null | head -1 || true)"
    [ -f "$WORKER" ] || die "Couldn't copy your live Command from Cloudflare (does the token have Workers Scripts: Edit?)."
    printf '  \033[33m!\033[0m Could not copy your live Command, so using %s from 1 Deploy Now (it may be older).\n' "$(basename "$WORKER")"
  fi
fi
tail -c 5 "$WORKER" | grep -q '};' || die "The Command file looks incomplete (it should end with };)."
# v241: a client always gets the client build (Studio's showcases, other clients' demos, Studio's calendars and
# ideal-client notes taken out). "Command live version.mjs" from Claude already is one; a copy of Studio's live
# Command is converted here, and if that can't be done the setup stops rather than hand a client Studio's data.
CB="$(cd "$(dirname "$0")" && pwd)/client-build.mjs"; [ -f "$CB" ] || CB="$(cd "$(dirname "$0")/.." && pwd)/scripts/client-build.mjs"
if [ -f "$CB" ] && command -v node >/dev/null; then
  node "$CB" "$WORKER" "$TMP/client.mjs" >/dev/null || die "Couldn't make the client version of Command. Ask Claude for the newest kit."
  WORKER="$TMP/client.mjs"; ok "Client version ready (Studio's own data taken out)"
elif grep -q -e '^var COMMAND_SHOWCASES = {"' -e '^var SITE_DEMOS = {"' "$WORKER"; then
  die "This Command copy still holds Studio's own data and this Mac can't convert it (needs Node and client-build.mjs in the kit). Ask Claude for the newest kit."
fi
LIVEV="$(grep -o 'var APP = { "v": "[0-9a-f]*"' "$WORKER" | head -1 | grep -o '[0-9a-f]\{10\}"$' | tr -d '"' || true)"
ok "Copying version ${LIVEV:-unknown} (the same one you run)"

# v386 (SHOULD 73) a run again for the same web name keeps the keys from the first run. New keys on a run again
# would leave everything the first run sealed or signed unreadable: the security log's first entry ("Command set up
# for ...") then shows as changed after it was written, saved keys in the vault can't be opened and the connect
# code stops working. The keys are saved (only on this Mac, private) before anything is made, and read back here.
mkdir -p "$ROOT/Client setups"
KEYS_FILE="$ROOT/Client setups/$SLUG keys (KEEP PRIVATE).txt"
keyline() { sed -n "s/^$1=//p" "$KEYS_FILE" | head -1 | tr -d '[:space:]'; }
RERUN=""
if [ -f "$KEYS_FILE" ]; then
  RERUN=1
  KEY="$(keyline KEY)"; SEAL="$(keyline SEAL_KEY)"; SETUP="$(keyline SETUP_TOKEN)"; FLEET="$(keyline FLEET_TOKEN)"; DBPASS="$(keyline DB_PASSWORD)"
  for v in "$KEY" "$SEAL" "$SETUP" "$FLEET"; do [[ "$v" =~ ^[0-9a-f]{48,64}$ ]] || die "The saved keys in \"Client setups/$SLUG keys (KEEP PRIVATE).txt\" can't be read. Don't delete it: ask Claude to look at it."; done
  [[ "$DBPASS" =~ ^[A-Za-z0-9]{16,64}$ ]] || DBPASS="$(openssl rand -base64 30 | tr -d '/+=' | cut -c1-32)"
  ok "Run again for $SLUG: keeping the keys from the first run"
else
  # No saved keys but their Command is already on Cloudflare (made on another Mac or by an older kit): new keys
  # would replace the ones it was set up with, so stop instead.
  EXISTS="$(curl -sS -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $CFT" "$CF_API/accounts/$ACC/workers/scripts/command-$SLUG/settings" 2>/dev/null || true)"
  [ "$EXISTS" = "200" ] && die "command-$SLUG is already on Cloudflare and this Mac doesn't have its keys, so running this again would replace them (its security log and saved keys would stop working). Use a new web name. If the earlier run stopped before step 4/5 (Brand, industry template and invites), you can delete the Worker command-$SLUG in Cloudflare and run this again."
  KEY="$(openssl rand -hex 24)"; SEAL="$(openssl rand -hex 32)"; SETUP="$(openssl rand -hex 24)"; FLEET="$(openssl rand -hex 24)"
  DBPASS="$(openssl rand -base64 30 | tr -d '/+=' | cut -c1-32)"
  ( umask 077; { echo "Keys for command-$SLUG, saved before anything was made. The setup kit reads this file if you run it"
    echo "again for $SLUG, so a run again keeps the same keys. Keep it private; delete it once the keys are in Apple Passwords."
    echo "KEY=$KEY"; echo "SEAL_KEY=$SEAL"; echo "SETUP_TOKEN=$SETUP"; echo "FLEET_TOKEN=$FLEET"; echo "DB_PASSWORD=$DBPASS"; } > "$KEYS_FILE" )
  chmod 600 "$KEYS_FILE"
fi

say "1/5 Database in Sydney"
ORG="$(sb "$SB_API/v1/organizations" | jq -r '.[0].slug // .[0].id // empty')" || die "Supabase didn't accept that token."
[ -n "$ORG" ] || die "No Supabase organisation found."
# No paid size is asked for, so this works on Supabase's free plan too (free allows 2 active projects).
PROJ="$(jq -n --arg n "command-$SLUG" --arg o "$ORG" --arg p "$DBPASS" '{name:$n, organization_slug:$o, db_pass:$p, region:"ap-southeast-2"}')"
# A run that stopped part-way left its database behind: pick it up again instead of making a second one.
REF="$(sb "$SB_API/v1/projects" | jq -r --arg n "command-$SLUG" '[.[] | select(.name == $n)][0] | (.id // .ref // empty)' 2>/dev/null || true)"
if [ -n "$REF" ]; then ok "Picking up the existing project command-$SLUG ($REF)"
else
  PRES="$(curl -sS -H "Authorization: Bearer $SBT" -H "Content-Type: application/json" -X POST "$SB_API/v1/projects" -d "$PROJ" || true)"
  REF="$(echo "$PRES" | jq -r '.id // .ref // empty' 2>/dev/null || true)"
  [ -n "$REF" ] || die "Supabase couldn't create the project: $(echo "$PRES" | jq -r '.message // .error // .' 2>/dev/null | head -c 300)"
  ok "Project command-$SLUG created ($REF), waiting for it to start"
fi
for i in $(seq 1 60); do
  ST="$(sb "$SB_API/v1/projects/$REF" | jq -r '.status // empty' || true)"
  [ "$ST" = "ACTIVE_HEALTHY" ] && break
  sleep "${POLL_SECONDS:-5}"
done
[ "$ST" = "ACTIVE_HEALTHY" ] || die "The database took too long to start. Check Supabase, then run this again with a new web name."
sb -X POST "$SB_API/v1/projects/$REF/database/query" -d "$(jq -n --rawfile q "$KIT/install.sql" '{query:$q}')" >/dev/null || die "Couldn't create the tables."
ok "22 tables created and locked (row-level security on)"
KEYS="$(sb "$SB_API/v1/projects/$REF/api-keys?reveal=true")"
SVC="$(echo "$KEYS" | jq -r '([.[] | select(.name=="service_role")][0].api_key) // ([.[] | select(.type=="secret")][0].api_key) // empty')"
[ -n "$SVC" ] || die "Couldn't read the database's server key."
SB_URL="${SB_URL_OVERRIDE:-https://$REF.supabase.co}"

say "2/5 Their Command"
HOST="$SLUG.$ZONE_NAME"; BASE="${CLIENT_URL_BASE:-https://$HOST}"
# A brand-new web address can take a while to reach this Mac's DNS, so ask Cloudflare's DNS directly.
DOH=(); [ -z "${CLIENT_URL_BASE:-}" ] && DOH=(--doh-url https://cloudflare-dns.com/dns-query)
# v479 (SHOULD 104) an upload drops every kind of binding it doesn't name, so a run again reads what their Command has
# and keeps it: the extras (job queue, Cloudflare AI, browser or anything else added by hand) whatever was answered above,
# and an optional key left empty this time. A key typed this time replaces the one that was there.
HAVE='[]'; KEEPK='[]'
if [ -n "$RERUN" ]; then
  HC="$(cf -o "$TMP/settings.json" -w '%{http_code}' "$CF_API/accounts/$ACC/workers/scripts/command-$SLUG/settings" 2>/dev/null || true)"
  case "$HC" in
    200) HAVE="$(jq -c '[.result.bindings[]? | select(.type != "secret_text" and .type != "plain_text") | {type, name}]' "$TMP/settings.json" 2>/dev/null)" && KEEPK="$(echo "$HAVE" | jq -c '["plain_text","secret_text"] + map(.type) | unique')" || die "Couldn't read what's already on command-$SLUG in Cloudflare, so nothing was changed there. Try again in a minute." ;;
    404) ;;
    *) die "Couldn't read what's already on command-$SLUG in Cloudflare (${HC:-no answer}), so nothing was changed there. Try again in a minute." ;;
  esac
fi
META="$(jq -n --argjson keep "$KEEPK" --arg o "https://$HOST" --arg k "$KEY" --arg s "$SEAL" --arg st "$SETUP" --arg u "$SB_URL" --arg sv "$SVC" --arg a "$ANTH" --arg oa "$OPENAI" --arg tg "$TG" --arg g "$GHL" --arg gl "$GHL_LOC" --arg sr "$STRIPE" --arg fl "$FLEET" --arg ae "$AEMAIL" --arg ta "${TEST_ACADEMY:-}" '
  def sec($n; $v): if $v == "" then empty else {type:"secret_text", name:$n, text:$v} end;
  {main_module:"worker.mjs", compatibility_date:"2026-11-01",
   bindings: [ {type:"plain_text", name:"PUBLIC_ORIGIN", text:$o}, sec("STUDIO_TEST_KEY";$k), sec("SEAL_KEY";$s), sec("SETUP_TOKEN";$st), sec("FLEET_TOKEN";$fl), sec("SUPABASE_URL";$u), sec("SUPABASE_SECRET_KEY";$sv), sec("ANTHROPIC_API_KEY";$a), sec("OPENAI_API_KEY";$oa), sec("TELEGRAM_BOT_TOKEN";$tg), sec("GHL_TOKEN";$g), (if $gl == "" then empty else {type:"plain_text", name:"GHL_LOCATION_ID", text:$gl} end), sec("STRIPE_READ_KEY";$sr), sec("ALERT_EMAIL";$ae), (if $ta == "1" then {type:"plain_text", name:"COMMAND_2FA", text:"off"} else empty end) ] }
  + (if ($keep|length) > 0 then {keep_bindings:$keep} else {} end)')"
printf '%s' "$META" > "$TMP/metadata.json"; cp "$WORKER" "$TMP/worker.mjs"
R="$(cf -X PUT "$CF_API/accounts/$ACC/workers/scripts/command-$SLUG" -F "metadata=@$TMP/metadata.json;type=application/json" -F "worker.mjs=@$TMP/worker.mjs;type=application/javascript+module")"; cfok "$R"
ok "Command uploaded as command-$SLUG with its own keys"
R="$(cf -X PUT "$CF_API/accounts/$ACC/workers/scripts/command-$SLUG/schedules" -H "Content-Type: application/json" -d '[{"cron":"0 * * * *"},{"cron":"5,10,15,20,25,30,35,40,45,50,55 * * * *"}]')"; cfok "$R"
ok "Hourly team schedule on, plus the 5-minute voice call check"
# v479 (SHOULD 104) the extras go on in their own step, after their Command is up without them, so a "no" from Cloudflare
# never stops the setup. The queue is only attached once something reads it: a queue nobody reads would hold jobs for good.
has_extra() { echo "$HAVE" | jq -e --arg n "$1" 'any(.[]; .name == $n)' >/dev/null; }
queue_on() {
  local q="command-$SLUG-jobs" id r
  r="$(cf "$CF_API/accounts/$ACC/queues?name=$q" || true)"
  id="$(echo "$r" | jq -r --arg q "$q" '[.result[]? | select(.queue_name == $q)][0].queue_id // empty' 2>/dev/null || true)"
  if [ -z "$id" ]; then
    r="$(cf -X POST "$CF_API/accounts/$ACC/queues" -H "Content-Type: application/json" -d "$(jq -n --arg q "$q" '{queue_name:$q}')" || true)"
    id="$(echo "$r" | jq -r 'select(.success == true) | .result.queue_id // empty' 2>/dev/null || true)"
    [ -n "$id" ] || { WHY="$(cfwhy "$r")"; return 1; }
  fi
  r="$(cf "$CF_API/accounts/$ACC/queues/$id/consumers" || true)"
  echo "$r" | jq -e --arg s "command-$SLUG" 'any(.result[]?; (.script_name // .script // .service) == $s)' >/dev/null 2>&1 && return 0
  r="$(cf -X POST "$CF_API/accounts/$ACC/queues/$id/consumers" -H "Content-Type: application/json" -d "$(jq -n --arg s "command-$SLUG" '{type:"worker", script_name:$s, settings:{batch_size:1, max_retries:3}}')" || true)"
  cfyes "$r" || { WHY="$(cfwhy "$r")"; return 1; }
}
EXTRAS_ON="$(echo "$HAVE" | jq -r '[.[] | select(.type == "queue" or .type == "ai" or .type == "browser") | if .type == "queue" then "job queue" elif .type == "ai" then "Cloudflare AI" else "browser" end] | unique | join(", ")')"
[ -n "$EXTRAS_ON" ] && ok "Kept the extras already on their Command: $EXTRAS_ON"
if [ "$EXTRAS" = yes ]; then
  ADD='[]'; WHY=""
  has_extra AI || ADD="$(echo "$ADD" | jq -c '. + [{type:"ai", name:"AI"}]')"
  has_extra BROWSER || ADD="$(echo "$ADD" | jq -c '. + [{type:"browser", name:"BROWSER"}]')"
  if ! has_extra COMMAND_QUEUE; then
    if queue_on; then ADD="$(echo "$ADD" | jq -c --arg q "command-$SLUG-jobs" '. + [{type:"queue", name:"COMMAND_QUEUE", queue_name:$q}]')"
    else warn "No job queue: Cloudflare said \"$WHY\". Jobs wait for the hourly run instead. If it's about permission, add Account > Queues > Edit to your Cloudflare token, then run this again."; fi
  fi
  if [ "$ADD" != '[]' ]; then
    jq -n --argjson have "$HAVE" --argjson add "$ADD" '{main_module:"worker.mjs", compatibility_date:"2026-11-01", keep_bindings:((["secret_text","plain_text"] + ($have|map(.type)))|unique), bindings:$add}' > "$TMP/extras.json"
    R="$(cf -X PUT "$CF_API/accounts/$ACC/workers/scripts/command-$SLUG" -F "metadata=@$TMP/extras.json;type=application/json" -F "worker.mjs=@$TMP/worker.mjs;type=application/javascript+module" || true)"
    if cfyes "$R"; then
      EXTRAS_ON="$(jq -rn --argjson b "$(echo "$HAVE" | jq -c --argjson add "$ADD" '. + $add')" '[$b[] | if .type == "queue" then "job queue" elif .type == "ai" then "Cloudflare AI" elif .type == "browser" then "browser" else empty end] | unique | join(", ")')"
      ok "Extras on: $EXTRAS_ON"
    else warn "The extras aren't on: Cloudflare said \"$(cfwhy "$R")\". Their Command works without them; run this again to try once more."; fi
  fi
fi

say "3/5 Web address"
ZONE="$(cf "$CF_API/zones?name=$ZONE_NAME" | jq -r '.result[0].id // empty')"; [ -n "$ZONE" ] || die "Couldn't find $ZONE_NAME in your Cloudflare account."
R="$(cf -X PUT "$CF_API/accounts/$ACC/workers/domains" -H "Content-Type: application/json" -d "$(jq -n --arg h "$HOST" --arg s "command-$SLUG" --arg z "$ZONE" '{hostname:$h, service:$s, zone_id:$z, environment:"production"}')")"; cfok "$R"
ok "https://$HOST (SSL is automatic)"
UP=""; for i in $(seq 1 60); do curl -sS ${DOH[@]+"${DOH[@]}"} -o /dev/null -w '%{http_code}' "$BASE/health" 2>/dev/null | grep -q 200 && { UP=1; break; }; sleep "${POLL_SECONDS:-5}"; done
[ -n "$UP" ] || die "https://$HOST isn't answering yet. Wait 5 minutes and run this again: it picks up where it stopped."

say "4/5 Brand, industry template and invites"
INV="$(printf '%s' "$STAFF" | jq -Rs 'split(",") | map(select(length>0) | split(":") | {name:(.[0]|gsub("^ +| +$";"")), role:((.[1] // "staff")|gsub(" ";""))})')"
BODY="$(jq -n --arg b "$BUSINESS" --arg p "$PRODUCT" --arg o "$OWNER" --arg t "$TEMPLATE" --arg i "$INDUSTRY" --arg w "$WEBSITE" --arg bk "$BOOKING" --arg l "$LOCATION" --arg c "$COLOUR" --arg tg "${TARGET//[^0-9]/}" --arg br "$BRIEF" --arg tz "$CTZ" --arg tier "$TIER" --argjson pf "${PORTFOLIO:-false}" --arg addons "${ADDONS:-}" --argjson inv "$INV" '
  {tier:$tier, portfolio:$pf, addons:($addons|split(",")|map(select(length>0))), instance:{business_name:$b, product_name:$p, owner_name:$o, owner_first:($o|split(" ")[0]), template:$t, industry:$i, website:$w, booking_link:$bk, location:$l, timezone:$tz, brief:$br,
    colours:{primary:(if ($c|test("^#[0-9a-fA-F]{6}$")) then $c else null end)}, mission_target:(($tg|tonumber?) // 0), apply_template:true, learn_website:($w != ""),
    modules:{outreach:false, social_outreach:false, receptionist_product:false, offers_page:false, site_assistant:false}},
   owner:{name:$o}, invites:$inv}')"
R="$(curl -sS ${DOH[@]+"${DOH[@]}"} -X POST "$BASE/api/v1/setup" -H "Authorization: Bearer $SETUP" -H "Content-Type: application/json" -d "$BODY")"
if echo "$R" | jq -r '.error // ""' 2>/dev/null | grep -qi "already set up"; then
  # A run that stopped part-way had already branded it: keep that, and carry on to the connect code.
  ok "Already branded on an earlier run, keeping it (invite links: sign in with the backup access key below)"
  R='{"ok":true,"invites":[]}'
else
  echo "$R" | jq -e '.ok == true' >/dev/null || die "Setup call failed: $(echo "$R" | jq -r '.error // .' 2>/dev/null | head -c 300)"
  ok "Branded as $BUSINESS, $TEMPLATE template applied"
fi
LEARNED="$(echo "$R" | jq -r 'if .learned then "Learned \(.learned.services) services and \(.learned.faqs) FAQs from their website" elif .learn_error then "Website not read: \(.learn_error)" else "" end')"
[ -n "$LEARNED" ] && ok "$LEARNED"
# v219 their logo goes straight onto their Command (PNG, JPG or WebP under 400 KB)
if [ -n "${LOGO:-}" ]; then
  if [ -f "$LOGO" ] && [ "$(wc -c < "$LOGO")" -lt 400000 ]; then
    case "$(echo "$LOGO" | tr '[:upper:]' '[:lower:]')" in *.png) LT=image/png;; *.jpg|*.jpeg) LT=image/jpeg;; *.webp) LT=image/webp;; *) LT="";; esac
    if [ -n "$LT" ]; then
      LR="$(jq -n --arg t "$LT" --rawfile b <(base64 < "$LOGO" | tr -d '\n') '{kind:"logo", type:$t, b64:$b}' | curl -sS ${DOH[@]+"${DOH[@]}"} -X POST "$BASE/api/v1/team/instance/asset" -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" --data-binary @- || true)"
      echo "$LR" | jq -e '.ok == true' >/dev/null 2>&1 && ok "Their logo is on their Command" || warn "Couldn't add the logo (add it in their Settings › Brand & features)"
    else warn "The logo needs to be a PNG, JPG or WebP (add it later in Settings › Brand & features)"; fi
  else warn "Couldn't use that logo file (missing, or over 400 KB). Add it later in Settings › Brand & features"; fi
fi

CONNECT="SFC1.$(jq -cn --arg h "https://$HOST" --arg t "$FLEET" --arg b "$BUSINESS" '{h:$h,t:$t,b:$b}' | openssl base64 -A | tr '+/' '-_' | tr -d '=')"
# v246 (SHOULD 47) the location code: a read-only key (HMAC of the fleet key, status totals only) the owner may have
# for Value › All locations. Never give the owner the connect code above: it is Studio's admin key for this Command.
LOCKEY="$(printf '%s' 'sf-location-read-v1' | openssl dgst -sha256 -hmac "$FLEET" | awk '{print $NF}')"
LOCCODE="SFL1.$(jq -cn --arg h "https://$HOST" --arg k "$LOCKEY" --arg b "$BUSINESS" '{h:$h,k:$k,b:$b}' | openssl base64 -A | tr '+/' '-_' | tr -d '=')"
say "5/5 Hourly outside watch and the private details"
# v206 (SHOULD 2f): add this client's web address to the CLIENT_ORIGINS variable the hourly GitHub "Health watch"
# reads (v205), so Ty hears if the client is down from day one. Uses this Mac's own GitHub CLI sign-in (gh); no
# token is asked for or saved. It only ever ADDS to the list: if the current list can't be read for sure, it changes
# nothing and prints the exact step instead. A run against test servers (CF_API changed) never touches real GitHub
# unless a GH_BIN is given. It never stops the kit.
ORIGIN="https://$HOST"; WATCH_REPO="${WATCH_REPO:-studioaicommand/studio-ai-command}"
GH="${GH_BIN:-}"; [ -z "$GH" ] && [ "$CF_API" = "https://api.cloudflare.com/client/v4" ] && GH=gh
has_origin() { printf '%s' "$1" | tr ', \t\r' '\n\n\n\n' | sed -E 's#/+$##' | grep -ixF -e "$ORIGIN" -e "$HOST" >/dev/null; }
add_watch() {
  [ -n "$GH" ] && command -v "$GH" >/dev/null 2>&1 || return 1
  "$GH" auth status >/dev/null 2>&1 || return 1
  local names cur new
  names="$("$GH" variable list -R "$WATCH_REPO" --json name -q '.[].name' 2>/dev/null)" || return 1
  if printf '%s\n' "$names" | grep -x CLIENT_ORIGINS >/dev/null; then cur="$("$GH" variable get CLIENT_ORIGINS -R "$WATCH_REPO" 2>/dev/null)" || return 1; else cur=""; fi
  if has_origin "$cur"; then WATCH_NOTE="already on the hourly outside watch"; return 0; fi
  cur="$(printf '%s' "$cur" | sed -E 's/^[[:space:],]+|[[:space:],]+$//g')"
  new="${cur:+$cur,}$ORIGIN"
  "$GH" variable set CLIENT_ORIGINS -R "$WATCH_REPO" --body "$new" >/dev/null 2>&1 || return 1
  cur="$("$GH" variable get CLIENT_ORIGINS -R "$WATCH_REPO" 2>/dev/null)" && has_origin "$cur" || return 1
  WATCH_NOTE="added to the hourly outside watch (CLIENT_ORIGINS)"; return 0
}
WATCH_NOTE=""
if add_watch; then ok "$ORIGIN $WATCH_NOTE"; WATCHED=1
else
  WATCHED=""; WATCH_NOTE="NOT YET: add $ORIGIN to CLIENT_ORIGINS (GitHub > studio-ai-command > Settings > Secrets and variables > Actions > Variables > CLIENT_ORIGINS > edit: add a comma, then $ORIGIN; or New repository variable CLIENT_ORIGINS if it isn't there)"
  printf '  \033[33m!\033[0m Couldn'"'"'t add %s to the hourly outside watch by itself (GitHub CLI "gh" not installed or not signed in).\n' "$ORIGIN"
fi
OUT="$ROOT/Client setups/$SLUG (KEEP PRIVATE).txt"
{
  echo "$BUSINESS: Command copy (set up $(date '+%d %b %Y %H:%M'))"
  echo
  echo "Command:            https://$HOST/command-next"
  echo "Cloudflare Worker:  command-$SLUG (version ${LIVEV:-unknown})"
  echo "Plan:               $( case "$TIER" in growth) echo Growth ;; multi) echo Multi-location ;; *) echo Core ;; esac )$( [ "${PORTFOLIO:-false}" = true ] && echo " (portfolio)" )${ADDONS:+ + add-ons: $ADDONS}"
  echo "Supabase project:   command-$SLUG ($REF, Sydney)"
  echo "Alert email:        ${AEMAIL:-none (alerts go to their Telegram only; add ALERT_EMAIL in Cloudflare later)}"
  echo "Time zone:          $CTZ (morning brief at 7am their time; change it in their Settings › Brand & features)"
  echo "Outside watch:      $WATCH_NOTE"
  echo "Cloudflare extras:  ${EXTRAS_ON:-none (HOW TO SET UP A CLIENT.txt says how to add them later)}"
  echo
  echo "Sign-in links (Face ID / passkey, each works once, 7 days):"
  echo "$R" | jq -r '.invites[] | "  \(.name) (\(.role)): \(.link)"'
  echo
  echo "Connect code (STUDIO ONLY, never give it to the client; paste into your Command > Clients > Client Commands):"
  echo "  $CONNECT"
  echo
  echo "Location code (safe to give the owner, only for Value > All locations on their other sites; reads totals only):"
  echo "  $LOCCODE"
  echo
  echo "Backup access key (Studio key, needs their Telegram for codes): $KEY"
  echo "SEAL_KEY (vault, never change):                                  $SEAL"
  echo "Database password:                                               $DBPASS"
  echo
  echo "Save these in Apple Passwords, then you can delete this file and \"$SLUG keys (KEEP PRIVATE).txt\"."
} > "$OUT"
chmod 600 "$OUT"
ok "Saved to: Client setups/$SLUG (KEEP PRIVATE).txt"

say "Done. $BUSINESS has their own Command."
echo "  Send the owner their sign-in link (privately):"
echo "$R" | jq -r '.invites[] | select(.role=="owner") | "  \(.link)"'
echo
echo "  Open it on the owner's phone in Safari, set up Face ID, then Share > Add to Home Screen."
echo
echo "  To see them in your Studio console: your Command > Clients > Client Commands > paste this connect code:"
echo "  $CONNECT"
if [ -z "$WATCHED" ]; then
  echo
  echo "  One more step so you hear if $BUSINESS's Command goes down (2 minutes):"
  echo "  GitHub > studio-ai-command > Settings > Secrets and variables > Actions > Variables tab > CLIENT_ORIGINS > edit,"
  echo "  add a comma and then:  $ORIGIN"
  echo "  (No CLIENT_ORIGINS yet? New repository variable, name CLIENT_ORIGINS, value $ORIGIN.)"
fi
[ -n "${NO_OPEN:-}" ] || open "https://$HOST/command-next" 2>/dev/null || true
