# Plan: Perfect Submachines (ralph/perfect-submachines)

## Objective

Take the Submachines boat game from working to faithful and finished:
implement the full design from Russ's ChatGPT session "Boat Buoy Chain
Logic" (Jun 3, 2025) with Unix discipline. One module, one job. One item,
one iteration. Every claim of done is a gate run.

## Source of intent

- Russ's spec (Jun 3, 2025 session): Space releases buoys; each buoy is
  programmatically coded to create an interconnected circle chain using
  thrusters in the top and bottom of the buoy; the boat dips under the
  chain and automatically hooks to tow when exiting the circle; Space
  again while towing unhooks.
- Same session, boat design: front mini-cannon firing ball bearings,
  glass ammo chamber showing the bearing count, garage-door slider
  hatch where bearings refill.
- Session rendering guidance: loose buoys orange, connected buoys
  green, tow target yellow; HUD showing chain state, radius, towing.
- Already shipped to Thingscorp/submachines main (5dd7aa38): deploy,
  close, tow, unhook work; closed ring tidies to a frozen target.

## Invariants (non-negotiable)

- No build step. Plain JS, script tags, open index.html and play.
- Space stays deploy / unhook. Jets stay sliders plus WASD.
- The E2E verdict (deploy, close, tow with drag over 50px, unhook,
  zero page exceptions) must never regress. It is part of the gate.
- Workers never commit, push, or merge. The engine commits. Nobody
  pushes to GitHub without Russ's explicit go-ahead.
- No em-dashes in code comments, docs, or chat reports.
- Pure logic lives in pure modules with unit tests. Game code calls
  modules; math is never duplicated.

## Locked criteria (PROVISIONAL, set by the engine 2026-10-15; Russ may amend)

1. Gate passes 3 consecutive runs at loop end.
2. Open-chain buoys even their gaps via thrusters and never sit more
   than 12px from their deployed position while the chain is open.
3. Closed ring radius drifts less than 5% over 5 idle seconds.
4. Cannon fires ball bearings; the glass chamber visibly depletes;
   the hatch refill returns ammo to full.
5. Zero console exceptions in the gated E2E session.
6. Every pure function in src/geometry.js has a unit test in
   qa/unit.mjs.

## Module map (Unix skeleton)

| Module | One job | Interface |
|---|---|---|
| src/geometry.js | Pure chain math | window.SubGeo functions, values in, values out |
| src/game.js | Game state, physics, rendering, input | Browser globals, calls SubGeo |
| qa/unit.mjs | Prove the pure math | node, exit code |
| qa/e2e.mjs | Prove the played game | CDP session, verdict JSON, exit code |
| scripts/check.sh | The gate | Runs the small checks, final line ALL GATES PASS |

New capability goes in a new item, never by fattening a module.

## Stop rule

- All items pass or are blocked with a named external reason: stop.
- One item fails 3 iterations: block it, escalate to Russ, continue
  with the rest.
- After the last item: run the gate 2 extra times (criterion 1),
  then stop and report.

## Phase 2 (owner order 2026-10-30): Rocket League bar plus full concept coverage

Russ, 2026-10-30 23:18 ET: "If it doesn't operate at the level of rocket
league physics and quality then you're not finished." And 23:19 ET:
"If it doesn't encapsulate every concept outlined in the transcripts,
you're not finished." Phase 1 convergence is superseded. The game is
not finished until BOTH bars below are met and proven by the gate.

### Bar A: physics and quality (Rocket League standard, translated to this game)

- Fixed timestep simulation (120 Hz accumulator) decoupled from the
  render frame rate. Physics outcomes must not depend on display Hz.
  Current defect: per-frame constants (drag x0.95 per frame, velocity
  added per frame) make the game run differently at 60Hz vs 144Hz.
- Boat dynamics: thrust acceleration curves, angular velocity with
  damping, lateral drift friction, speed-sensitive steering. Weighty,
  predictable, no teleporting, no per-frame clamps as the speed model.
- Buoy dynamics: every buoy carries velocity and mass. Boat-buoy
  contact is an impulse collision with restitution, not a pass-through
  or a hard stop. Buoys react when the boat or the rope pushes them.
- Rope dynamics: the chain is a constraint system (verlet links,
  iterated), so towing, stretching, and settling emerge from the
  physics instead of per-case code. Settled contracts still hold:
  the frozen settle target (no balloon, criterion 3) and the 12px
  during-lay clamp (criterion 2), unless a replacement proves both
  criteria plus two consecutive full gate passes.
- Juice and feedback: wake scaled by boat speed, buoy bobbing,
  ripples on deploy and hook, thruster exhaust tied to real thrust.
- Determinism check: a scripted input run at two different frame
  rates ends within tolerance (drag distance delta under 10 percent).

### Bar B: every transcript concept encapsulated

- A concept inventory (.ralph/concepts.md) is built from a full
  re-read of all four source sessions plus Russ's hand-drawn sketch
  (JET BUOYS; R.O.P.E. auto closes to a circle; boat dives under
  upon entry and hooks on exit; ribbed buoy body; thruster flames
  both ends; link arms both sides; cannon, ammo chamber, feed).
- Every concept in the inventory is either implemented and gate-proven,
  or listed as an open question for Russ with its source quote. No
  concept is silently dropped. No mechanic is invented to fill a gap.
- Known open questions at phase start: boat cover variant (sprites
  session, visual only, no function stated), cannon swivel (no aim
  control stated), the name R.O.P.E. for the chain (sketch), the
  Dec 31 2025 session's real-world product concepts (excluded from
  game scope in phase 1; Russ to confirm or lift the exclusion).

### Phase 2 stop condition

All phase 2 items pass, gate passes 3 consecutive runs, the
frame-rate independence check passes, and the concept inventory has
zero unimplemented concepts that lack an owner ruling. Engine reports
to Russ; nobody pushes to GitHub without his explicit go-ahead.
