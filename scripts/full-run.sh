#!/bin/bash
# Full run for the buoy loop stop condition: every W/U micro-probe,
# fast-suite, browser suite, gate, then tight-outer (tight plus t10
# plus o6).
# Usage: bash scripts/full-run.sh [seed]  (no seed means each probe
# uses its default; a seed is passed to the 17 probes that take one,
# W2/W3/W4 run as-is). First failure stops and names the stage.
# Success contract: exit 0 and final line FULL RUN PASS.
set -u
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY
STATION="$(cd "$(dirname "$0")/.." && pwd)"
cd "$STATION" || { echo "FULL RUN FAIL: setup"; exit 1; }
SEED="${1:-}"
TOTAL_START=$(date +%s)
echo "FULL RUN seed: ${SEED:-default} load: $(uptime | sed 's/.*load average: //')"

run_probe() {
  local file="$1"
  local start rc
  start=$(date +%s)
  if [ -n "$SEED" ]; then
    case "$file" in
      *w2-bob*|*w3-wake*|*w4-ripples*) node "tree/qa/$file" ;;
      *) node "tree/qa/$file" "$SEED" ;;
    esac
  else
    node "tree/qa/$file"
  fi
  rc=$?
  if [ "$rc" -eq 0 ]; then
    echo "FULL RUN probe $file: PASS in $(( $(date +%s) - start ))s"
  else
    echo "FULL RUN probe $file: FAIL in $(( $(date +%s) - start ))s (exit $rc)"
    echo "FULL RUN FAIL: $file"
    exit "$rc"
  fi
}

for p in probe-water-w1-drag.mjs probe-water-w2-bob.mjs probe-water-w3-wake.mjs probe-water-w4-ripples.mjs probe-buoy-u1-deploy.mjs probe-buoy-u2-spacing.mjs probe-buoy-u3-collision.mjs probe-buoy-u4-layspring.mjs probe-buoy-u5-radius.mjs probe-buoy-u6-center.mjs probe-buoy-u7-threshold.mjs probe-buoy-u8-close.mjs probe-buoy-u9-settle.mjs probe-buoy-u10-hook.mjs probe-buoy-u11-tow.mjs probe-buoy-u12-unhook.mjs probe-buoy-u13-drift.mjs probe-buoy-u14-drag.mjs probe-buoy-b1-buoyancy.mjs probe-buoy-p1-propulsion.mjs; do
  run_probe "$p"
done

run_stage() {
  local name="$1"; shift
  local start rc
  start=$(date +%s)
  "$@"
  rc=$?
  if [ "$rc" -eq 0 ]; then
    echo "FULL RUN stage $name: PASS in $(( $(date +%s) - start ))s"
  else
    echo "FULL RUN stage $name: FAIL in $(( $(date +%s) - start ))s (exit $rc)"
    echo "FULL RUN FAIL: $name"
    exit "$rc"
  fi
}

run_stage "fast-suite" node scripts/fast-suite.mjs
run_stage "browser-suite" node tree/qa/suite-browser.mjs
run_stage "gate" bash scripts/check.sh
run_stage "tight-outer" bash scripts/tight-outer.sh

echo "FULL RUN total: $(( $(date +%s) - TOTAL_START ))s"
echo "FULL RUN PASS"
