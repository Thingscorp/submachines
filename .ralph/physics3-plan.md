# Phase 3: Rocket League level physics and controls, unix decomposition

Owner order (Russ, 2026-11-18): the goal is Rocket League level
physics and controls for the actual gameplay as outlined in the
transcripts and the sketch. Break every task up using unix
philosophy. This is a continuous loop, not a pause loop: cycles run
until the stop condition fires.

## Unix rules for every task

- One task does one thing. Its logic is one pure function in
  src/geometry.js (window.SubGeo), plain values in, plain values
  out, no DOM, no globals.
- game.js only wires inputs to that function and applies the
  returned values. No formula lives in game.js if it can live in
  the pure module. Never duplicate a formula.
- One probe per task: a small script that measures one number
  against one target. The probe, not an opinion, passes the task.
- One gate per cycle: bash scripts/check.sh must end
  ALL GATES PASS, re-run by the engine, never by the worker alone.
- Settled contracts never break: frozen settle target for the
  closed ring, 12px during-lay clamp, tow spring 0.3, restitution
  0.35, boat mass 4, buoy mass 1, SIM_DT 1/120.

## Lightweight budgets (owner order, Russ, 2026-11-18)

As light as possible, never at the expense of experience or
graphics. Measured, not vibes:
- No dependencies, no build step, no framework, no new asset
  files. Code drawn only, as the game already is.
- Size budget: index.html + src/game.js + src/geometry.js is
  88,703 bytes today (checked 2026-11-18). Cap: 110,000 bytes.
  The size check runs with every cycle gate; a task that would
  break the cap fails and is re-cut smaller.
- Frame budget: average sim plus render under 8ms per frame at
  1440px in the headless probe, so 60fps holds with half the
  frame spare. No per-frame allocation in hot loops where a
  reused buffer does the same job (depth sort included).
- Floor rule: a budget never cuts a planned physics or visual
  feature. If a feature and a budget collide, the feature stays
  and the implementation gets simpler. That is the owner's
  "not at the expense of the experience or graphics" as a gate.

## Audit (2026-11-18, this session)

Physics today is mixed inside updateBoat in tree/src/game.js
(lines 1033 to 1246): spool, angular, lateral drift, drag all in
one function, tuned constants inline. Pure helpers already in
geometry.js (178 lines): collisionImpulse, scaleDecay,
scaleStiffness, springDisplacement, linkCorrection, geometry.
Phase 2 measured: 0 to top 1.30s deterministic (live wall-clock runs scattered 1.29 to 1.48s), coast stop 2.52s, top speed
3.6 m/s at 50px = 1m, framerate probe delta 0.03 to 0.08 percent,
ring drift 0.000 percent over 5s. Those numbers are the baseline,
not the finish: nothing yet measures how the boat feels through
an actual course of turns.

## Tasks (run in order, one per cycle)

T1 input-map. PASS (engine verified 2026-11-18: probe 12/12 cases, 100 percent; gate ALL GATES PASS; size 89,401 of 110,000 bytes). Pure SubGeo.inputTargets(keys, sliders) returning
{leftTarget, rightTarget}. Probe: unit tests cover WASD, sliders,
opposing keys, no DOM reads outside the one input reader in
game.js. Target: 100 percent of cases pass.
T2 jet-spool. PASS (engine verified 2026-11-18: up 0.350s at 60, 120, 240 Hz, target 0.35s; down 0.317, 0.308, 0.304s, target 0.30s plus or minus 10 percent; gate ALL GATES PASS; size 90,264 of 110,000 bytes). Pure spool step extracted from updateBoat.
Probe: time for thrust to reach 90 percent of target, and back
to 10 percent on release. Target: 0.35s up, 0.30s down, plus or
minus 10 percent across 60, 120, 240 Hz.
T3 steering. PASS (engine verified 2026-11-18: turn in place 0.800, 0.808, 0.804s at 60, 120, 240 Hz, target 0.9s or less; radius 155.5px at all rates, target 120 to 200px, spread 0.00 percent; gate ALL GATES PASS; size 91,178 of 110,000 bytes). Pure angular step extracted. Probe: turn in place
to 180 degrees, and turn radius at top speed. Targets: 180 in
0.9s or less in place; radius at top speed between 120 and
200 px, stable across frame rates within 2 percent.
T4 drift-grip. PASS (engine verified 2026-11-18, attempt 2: peak drift 28.4, 28.8, 29.1 degrees at 60, 120, 240 Hz measured over steps at speed 1.5 or more, target 15 to 30 degrees; grip recovery 0.600s at all rates, target 0.6s or less; gate ALL GATES PASS; size 91,902 of 110,000 bytes). Pure forward and lateral split extracted.
Probe: drift angle during a full-lock turn at top speed, and
time for lateral speed to fall under 5 percent after release.
Targets: peak drift 15 to 30 degrees; grip recovery 0.6s or less.
T5 drag-top-speed. PASS (engine verified 2026-11-18, attempt 2: 0 to top 1.317, 1.300, 1.292s at 60, 120, 240 Hz; coast 2.500, 2.508, 2.504s; top speed 3.600 m/s at all rates; spreads 1.92 and 0.33 percent; gate ALL GATES PASS; size 92,314 of 110,000 bytes). Baseline correction recorded: the 0 to top target is 1.30s, not 1.48s. The Phase 2 live wall-clock probe scattered 1.29 to 1.48s across runs (final verification entry, commit 15c7001) and read 1.33s on the engine run of 2026-11-18; 1.48 was one noisy sample, and the deterministic composition reads 1.30s. Pure velocity decay extracted. Probe:
0 to top time, coast stop time, top speed. Targets: keep the
Phase 2 feel, 1.30s and 2.52s within 10 percent, top speed
3.6 m/s within 5 percent, frame rate delta under 2 percent.
T6 collisions. PASS (engine verified 2026-11-18: momentum error 0 and restitution ratio exactly 0.350000 in all six cases, boat to buoy and buoy to buoy at 0.5, 1.5, 3.0; per-step travel 1.5px vs contact distance 46px, no tunneling; gate ALL GATES PASS; size 92,314 of 110,000 bytes, probe only, no source change). collisionImpulse already pure. Probe: boat to
buoy and buoy to buoy hits at three speeds; check momentum and
restitution 0.35 within 5 percent, no tunneling at top speed.
T7 rope-step. PASS (engine verified 2026-11-18: ring drift 0.0000 percent and max segment error 0.0000 percent after a 15px displacement over 600 steps, target drift under 1 percent; browser rope probe drift 0.000 percent; gate lay check maxOffset exactly 12.0px; gate ALL GATES PASS on the engine rerun after one E2E flake failure; size 93,609 of 110,000 bytes). Verlet step as a pure function of positions and
rest lengths. Probe: closed ring drift over 5s (target under
1 percent), lay clamp holds at exactly 12px max offset.
Open chain stays on the proven lay spring (recorded exception).
T8 tow-spring. PASS (engine verified 2026-11-18: tow through two turns, max segment stretch error 1.782 percent, target under 10 percent; ring centroid drag 209.2px, target over 50px; re-hook rule proven in the browser, no hook with lastUnhookTime just set and hook with it 2000ms old; gate ALL GATES PASS; size 93,609 of 110,000 bytes, probe only, no source change). Already pure. Probe: tow a closed ring through
two turns; segment stretch error under 10 percent, drag over
50px, no re-hook for 1000ms after unhook.
T9 frame-independence. PASS (engine verified 2026-11-18, after follow-up tasks T9b and T9c created by the stop condition: all nine metric spreads under 2 percent, worst steering turn 0.75 percent and drift peak 1.04 percent over the common at-speed window ending 0.5500s; gate ALL GATES PASS; size 93,690 of 110,000 bytes). One probe runs T2 to T5 scenarios at 60,
120, and 240 Hz. Target: every metric delta under 2 percent.
T9b velocity-exact-step. PASS (engine verified 2026-11-18): velocityStep forward thrust and drag in fixed point form, identical to the old Euler step at stepScale 1; 0 to top spread fell 1.56 to 0.46 percent and probe-t5 spread to 0.00 percent.
T9c drift-window-rule. PASS (engine verified 2026-11-18): probe-t9 compares drift peaks over the same physical window at every rate (the speed gate exits on a different step per rate while the heading still rotates); drift spread fell 2.36 to 1.04 percent, probe only.
T11a iso-projection. PASS (engine verified 2026-11-18: 3722 of 3722 cases, max roundtrip error 1.421e-14 px, target within 0.001px; gate ALL GATES PASS; size 94,211 of 110,000 bytes). (owner order, Russ, 2026-11-18: isometric
perspective). Pure SubGeo.toIso(x, y) and SubGeo.fromIso(sx, sy).
Standard: his pre-alpha standard, 2:1 diamonds, elevation
26.57 degrees, world rotated 45 degrees (his 2026-11-02 ruling;
the 35.26 degree variant was scrapped by him, do not use it).
World physics does not change at all: projection is render only,
plus the inverse for pointer aim. Probe: unit tests, origin and
axis cases, roundtrip fromIso(toIso(p)) within 0.001px.
T11b iso-depth-sort. PASS (engine verified 2026-11-18: Part A 9 of 9 cases; Part B live page recorded draw order far, boat, near by ascending depthKey; gate ALL GATES PASS; size 95,113 of 110,000 bytes). Pure SubGeo.depthKey(x, y) returning x + y.
Probe: unit tests order a far buoy, the boat, and a near buoy
correctly; draw calls consume the sorted order, nothing else
changes.
T11c iso-render-wire. PASS (engine verified 2026-11-18: engine read both screenshots, clean 2:1 water diamond on the deep fill, faint grid, boat centered, six chained buoys on the plane, correct HUD, at 1440px and 390px; probe-t11c aim roundtrip exact, boat screen (400.0, 300.0); gate ALL GATES PASS with the E2E swivel scenario passing through the converted aim helper; size 106,453 of 110,000 bytes). Every draw path (water, wake, ripples,
chain, buoys, boat, bearings, HUD anchor points) renders through
toIso; cannon pointer aim converts through fromIso. Probe:
screenshots at 1440px and 390px read by the engine (boat and
buoys sit on 2:1 diamonds, near objects overlap far ones), plus
the full gate. Run order: T11a, T11b, T11c run after T9 and
before T10, so the gameplay course is tested in the iso view.
STOP CONDITION ATTEMPT 2026-11-18: full pass ONE clean (all 23 probes PASS, gate ALL GATES PASS). Full pass TWO: probe-t10 FAILED on spread alone, run1 57.65 s vs run2 99.35 s wall clock, spread 72.33 percent, both runs completing every phase with 0 exceptions. The course is driven in wall-clock time over CDP while T9 proves the sim itself frame-independent; the pair straddled a shared-machine load change. Follow-up task T10b created at the head of the queue: the course probe measures simulated seconds (a stepSimulation counter read in page) instead of wall seconds. The stop condition restarts with the corrected probe: two consecutive full passes still required.

T10c course-in-page-driver (follow-up, head of queue). PASS (engine verified 2026-11-18: the course is fully deterministic under per-step in-page control, exactly 6011 steps and 50.09 sim seconds in every run across the worker's two invocations and the engine's own run, spread 0.00 percent; gates [27.3, 27.5, 27.2, 27.3] px, tow gate 34.7 px, drag 104.7 px, 12 buoys; gate ALL GATES PASS). T10b measured sim time but the variance source is the CDP driver's poll latency: under low load the driver corrects more often per sim second and the course finishes in fewer sim seconds (57.65 s vs 99.35 s in the failed pair, both sim-synced). Move the driver into the page: probe-t10 installs an in-page controller that hooks stepSimulation and steers per sim step (waypoint logic, deploy schedule, phase state machine inside the page), while the probe only polls for phase completion and reads results. PASS: both runs complete every phase and sim-time spread at most 5 percent across two separate probe invocations, gate ALL GATES PASS. The 5 percent tolerance does not move.

T10b course-sim-time (follow-up, head of queue). Fix probe-t10 to judge the two runs on simulated course time: wrap or count stepSimulation calls in page from course start to unhook (sim seconds = steps times SIM_DT), report wall time only as context. PASS: both runs complete every phase and sim-time spread at most 5 percent, gate ALL GATES PASS.

T10 gameplay-course. PASS (engine verified 2026-11-18: engine ran the full course twice, 98.78 s and 99.69 s, spread 0.93 percent against the 5 percent limit; slalom gates all within 45 px, ring closed at 12 buoys, hook on the first center crossing, tow gate closest 24.2 px with 118.8 px drag, clean unhook, 0 exceptions; gate ALL GATES PASS). A scripted slalom: accelerate, slalom
through four gates, close a R.O.P.E., dive, hook, tow through
one gate, unhook. Probe: course completes, total time and path
deviation recorded; two consecutive runs within 5 percent of
each other. This is the actual gameplay test.

## Low-level optimization, the RollerCoaster Tycoon approach
(owner order, Russ, 2026-11-18)

Chris Sawyer wrote RCT almost entirely in x86 assembly: flat
data, integer math, pre-rendered sprites, painter sorting, and
only redrawing what changed, so it ran fast on weak machines.
The JS translation of that approach, same spirit, no WASM and
no build step (a compiled blob breaks the lightweight rule):
O1 flat-data. PASS (engine verified 2026-11-18: ropeStepArrays equals ropeStep exactly, max diff 0.000e+0 over 240 randomized cases, same out buffer across 1000 calls; browser identity checks 13 of 13 true for the wake ring buffer, ripple store, and bearings pool; gate ALL GATES PASS; size 105,348 of 110,000 bytes, leaving 4,652 bytes for the remaining tasks, which must stay lean). Buoy, particle, and ripple state moves from
objects to flat typed arrays (structure of arrays). Probe:
zero allocations inside the sim step (counted), sim step time.
O2 sprite-pre-render. PASS (engine verified 2026-11-18: worker measured render 5.1208 ms baseline on the old code and 2.7467 ms after, same session, a 46 percent cut; engine read the before and after screenshots, same boat, cannon, chamber, hatch, and 24-buoy arc on the iso diamond; engine gate ALL GATES PASS; size 108,105 of 110,000 bytes). Boat and buoy are drawn once to offscreen
canvases, per rotation bucket (64 buckets for the boat), then
each frame is a drawImage. Path drawing leaves the hot loop.
Probe: render ms before and after, visual diff read by engine.
O3 static-layer-cache. PASS (engine verified 2026-11-18: water and grid baked once to an offscreen world canvas, rebaked only when the water image loads after a fallback bake; worker interleaved A/B pairs in one session, new code lower in all three pairs, final after 2.6692 ms; engine read o3-after.png, parity holds; engine gate ALL GATES PASS; size 109,082 of 110,000 bytes). Water and any static background render
once to an offscreen canvas, redrawn only on resize. Dynamic
stuff (wake, ripples, chain) draws over it. Probe: render ms.
O4 lookup-tables. PASS on accuracy and integer iso, wiring REJECTED by the O6 rule (engine verified 2026-11-18: fastSin and fastCos max error 3.804e-7 against Math, target under 1e-5; toIsoInt max error 0 on sx and 0.5px on sy; but the table pair benchmarks slower than the Math pair, ratio 1.143 on the engine run and 1.124 to 1.178 across worker runs, so updateBoat keeps Math trig and the table functions stay as proven utilities for the render tasks). Sine and cosine come from a precomputed
table in the sim hot paths; iso projection uses only adds and
one shift ((x - y), (x + y) >> 1 in scaled integers where the
probe proves no visible error). Probe: unit accuracy tests,
sim ms.
O5 sort-reuse. PASS (engine verified 2026-11-18: drawPool entries reused with identity proven in-page, insertion sort stable, draw order far, boat, near preserved and probe-t11b still PASS; worker interleaved A/B pairs at 60 buoys, pool code lower in all three pairs; engine gate ALL GATES PASS; size 109,609 of 110,000 bytes). Depth sort reuses one preallocated array and
insertion sort (the list is nearly sorted frame to frame, the
RCT painter case). Probe: sort time at max buoys, zero alloc.
O6 frame-probe. PASS (engine verified 2026-11-18: at max load, a closed 40-buoy ring under tow with bearings and ripples live, median sim frame 0.0642 ms against the 2 ms target, render 3.2171 ms against 4 ms, total 3.2813 ms against the 8 ms budget; size 109,609 of 110,000 bytes; gate ALL GATES PASS). The standing probe now reports sim ms and
render ms separately at 1440px, max buoys, max particles.
Targets: sim under 2ms, render under 4ms, total under the
8ms budget already set. Every O task must show its number
improving or holding; a slower result is reverted.
Run order: O tasks run after T9 and alongside T11 (iso is
where O2, O3, and O5 pay off most), all before T10.

## Stop condition (continuous loop)

Loop T1 to T10. After T10, re-run every probe. Any missed target
becomes a new single task at the head of the queue. The loop
stops only when every probe meets its target in two consecutive
full passes AND check.sh ends ALL GATES PASS in both passes.
Station commits only. No push to main without Russ saying so.
No new game content: physics and controls only, as outlined.

## STOP CONDITION MET (engine, 2026-11-18)
Two consecutive full passes with the final probe set: pass A and pass B each ran all 23 probes (probe-t1 to t9, t11a, t11b, t11c, o1 to o6, t10, plus dynamics, collisions, rope, framerate) with every verdict PASS and check.sh ending ALL GATES PASS in both. T10 spread 0.00 percent in both passes (6011 steps, 50.09 sim seconds per run). Phase 3 is complete on the station branch. Nothing was pushed to GitHub; that needs Russ's explicit go-ahead.
