#!/bin/bash
# Verification gate for the submachines station.
# Success contract: exit 0 and the final output line is exactly ALL GATES PASS.
# Unix shape: small checks, each does one job, verdicts flow as exit codes.
set -u
STATION="$(cd "$(dirname "$0")/.." && pwd)"
cd "$STATION/tree" || { echo "GATE FAIL: no tree"; exit 1; }

echo "--- syntax ---"
for f in src/*.js qa/*.mjs; do
  [ -e "$f" ] || continue
  if ! node --check "$f"; then
    echo "GATE FAIL: syntax $f"
    exit 1
  fi
done

if [ -f qa/unit.mjs ]; then
  echo "--- unit ---"
  if ! node qa/unit.mjs; then
    echo "GATE FAIL: unit tests"
    exit 1
  fi
fi

echo "--- e2e: deploy, close, tow, unhook ---"
if ! node qa/e2e.mjs; then
  echo "GATE FAIL: e2e"
  exit 1
fi

echo "ALL GATES PASS"
