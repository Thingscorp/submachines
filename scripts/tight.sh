#!/bin/bash
# Tight loop for the submachines station: fast-suite, then
# browser suite, then check.sh as the outer gate, back-to-back
# in one command. First failure stops the chain and names the
# stage. Success contract: exit 0 and final line TIGHT PASS.
set -u
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY
STATION="$(cd "$(dirname "$0")/.." && pwd)"
cd "$STATION" || { echo "TIGHT FAIL: setup"; exit 1; }

TOTAL_START=$(date +%s)

run_stage() {
  local name="$1"
  shift
  local start end elapsed rc
  start=$(date +%s)
  "$@"
  rc=$?
  end=$(date +%s)
  elapsed=$((end - start))
  if [ "$rc" -eq 0 ]; then
    echo "TIGHT stage $name: PASS in ${elapsed}s"
  else
    echo "TIGHT stage $name: FAIL in ${elapsed}s (exit $rc)"
    echo "TIGHT FAIL: $name"
    exit "$rc"
  fi
}

run_stage "fast-suite" node scripts/fast-suite.mjs
run_stage "browser-suite" node tree/qa/suite-browser.mjs
run_stage "gate" bash scripts/check.sh

TOTAL_END=$(date +%s)
echo "TIGHT total: $((TOTAL_END - TOTAL_START))s"
echo "TIGHT PASS"
