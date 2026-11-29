# Submachines handoff

Branch `ralph/perfect-submachines`, station state at local head `4abedb3`,
snapshot 2026-11-28 ~21:40 ET. Main is untouched; this branch is the loop's
working state for takeover.

## Layout

The game code lives under `tree/`, not the branch root:

- Game: `tree/src/game.js`, `tree/src/geometry.js`, `tree/index.html`
- Loop plan: `.ralph/buoy-perfect-plan.md`
- Progress log: `.ralph/progress.md`
- Probes and QA harness: `tree/qa/` (fast suite `scripts/fast-suite.mjs`,
  full run `scripts/full-run.sh`, gate `scripts/check.sh`)
- Transcript intent and sweep state: `.ralph/intent.md`,
  `.ralph/sweep-state.json`

Warning: the branch root also carries `src/game.js`, `src/geometry.js`,
`index.html`, `README.md`, `archive/`, `assets/` from the main base tree.
Those are main's stale copies. Do not use them. The current code is under
`tree/`.

## Done, panel-passed

- U15 iso skirt probe, hullOutline pure function, fast-suite 11/11
  (commit `6c3dd2a`)
- B1 buoyancy, vertical spring state (commit `a730709`)
- P1 double-sided propulsion, sign-split thrusters (commit `4abedb3`)
- Byte total 114,865 of the 115,000 cap

## Still queued, in order

1. W1 wing-flap measurement: tow the closed ring, report segment stretch,
   ring radius deviation, heading error. Panel judges whether flaps are
   needed before they are built or skipped. Worker was cancelled when the
   loop stopped for this handoff; the measurement has not run.
2. U16 rope render fix (visual phase, after the physics units): the rope is
   a 2px line through buoy centers, 1.1 screen px in iso, invisible at
   390px, and it never meets the link arms. Worker was cancelled; the fix
   has not run.
3. Two consecutive full runs with fresh seeds, then the stop verdict under
   Section 6 of the directive plus the Rocket League quality bar,
   panel-judged.

## Standing rules

- Panel babysits the loop: every unit and every stop verdict goes to the
  five-judge panel (`~/workspace/panel/ask.py`) with a full brief before it
  counts as done. No unit done and no stop called on the agent's own
  judgment.
- Unix granularity, infrastructure first, visuals swept afterward, Occam on
  code quantity. One unit per cycle, one measured number each, sim time
  only. Byte cap 115,000, cut, never raise.
- Station only. Never push to main without Russ's explicit go-ahead.

## Note

The transcript loop (hourly ChatGPT refresh) still runs on Hunter's VM and
appends to `.ralph/progress.md` and `.ralph/sweep-state.json` there. The
branch snapshot is current as of this file. Sweep 284, zero new gaps, is
the latest entry.
