#!/bin/bash
# Outer cadence for the submachines station (owner order 2026-11-28):
# the every-cycle tight loop, then probe t10 alone, the full
# gameplay course (about 103s of real-time play), then probe-o6
# alone, the render frame budget (panel verdict 2026-11-28,
# q_20261128_submachines_o6_signal: outer mean 0.518). First
# failure stops and names the stage. Success contract: exit 0
# and final line TIGHT OUTER PASS.
set -u
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY
STATION="$(cd "$(dirname "$0")/.." && pwd)"
cd "$STATION" || { echo "TIGHT OUTER FAIL: setup"; exit 1; }

TOTAL_START=$(date +%s)

if ! bash scripts/tight.sh; then
  echo "TIGHT OUTER FAIL: tight"
  exit 1
fi

start=$(date +%s)
if ! SUBMACHINES_T10=only node tree/qa/suite-browser.mjs; then
  echo "TIGHT OUTER FAIL: t10"
  exit 1
fi
echo "TIGHT OUTER stage t10: PASS in $(( $(date +%s) - start ))s"

start=$(date +%s)
if ! node tree/qa/probe-o6.mjs; then
  echo "TIGHT OUTER FAIL: o6"
  exit 1
fi
echo "TIGHT OUTER stage o6: PASS in $(( $(date +%s) - start ))s"

TOTAL_END=$(date +%s)
echo "TIGHT OUTER total: $((TOTAL_END - TOTAL_START))s"
echo "TIGHT OUTER PASS"
