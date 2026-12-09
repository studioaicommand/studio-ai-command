#!/usr/bin/env bash
# Test Academy: runs every client journey test (test/academy-*.mjs) against a freshly built worker, as a fake
# client called "Test Academy". Used by the QA run and before any client update. Exit code = number of failures.
set -u
cd "$(dirname "$0")/.."
python3 build.py >/dev/null || { echo "build failed"; exit 1; }
[ -f /tmp/claude-0/cols.txt ] || python3 scripts/schema-cols.py >/dev/null 2>&1 || true
fail=0; n=0
for t in test/academy-*.mjs; do
  n=$((n+1))
  if timeout 600 node --import ./schema/strict.mjs --import ./test/noon.mjs "$t" > /tmp/academy-$$.log 2>&1; then echo "✔ $t"; else echo "✖ $t"; grep -m1 "FAIL" /tmp/academy-$$.log; fail=$((fail+1)); fi
done
rm -f /tmp/academy-$$.log
echo "Test Academy: $((n-fail))/$n journeys passed"
exit $fail
