# Tight development loops (owner order, Russ, 2026-11-19)

Tighter means: back-to-back cycles, faster probes. Measured
baselines first (2026-11-19, this session):
- Node probes were already fast individually (about 100ms
  each) but were launched one at a time by the coordinator,
  minutes of overhead per cycle in Phase 3 (about 3h wall for
  23 probes, most of it process and Chrome cold starts).
- Browser probes (o1, o2, o3, o5, o6, t8, t10, t11b, t11c)
  each spawn their own python server on 8917 and their own
  Chrome on 9347, then kill both. Measured: probe-t8 10s,
  probe-o6 7s, exit 0 both. Same ports and same profile dir,
  so they cannot run in parallel either.
- check.sh gate: about 50s, almost all of it the e2e.

Done, PROVEN this session:
- scripts/fast-suite.mjs: unit plus all 10 Node probes in one
  command, timed per probe. Result: 11/11 PASS, total 2269ms.
  This is the inner loop for physics work.

Tasks (one per cycle, fresh worker, engine re-runs):
B1 harness. tree/qa/harness.mjs: starts the server and Chrome
once, opens one tab, exposes connect, reset, kill. Reset means
a fresh navigation plus the game's R reset plus cleared page
state, so probes stay independent inside one browser.
B2 convert. One browser probe per cycle becomes a harness
client, in this order: t8, o1, o5, o6, o2, o3, t11b, t11c,
t10 last. A conversion passes only when its verdict line and
its numbers match the standalone probe within the probe's own
tolerance, both run by the engine in the same cycle.
B3 browser-suite. tree/qa/suite-browser.mjs runs every
converted probe inside the one warm Chrome, timed per probe.
Target: whole browser suite under 60s.
B4 tight.sh. scripts/tight.sh chains, back-to-back, one
command: fast-suite, then browser suite, then check.sh as the
outer gate. First failure stops the chain and names the probe.

Stop condition: two consecutive scripts/tight.sh runs, every
verdict PASS, browser suite under 60s in both, and the Phase 3
numbers still on target. Station commits only, no push
without Russ. No game code changes in this plan: tooling only,
and any probe whose verdict changes under conversion is a
failed conversion, not a new verdict.

Amendment (owner order, Russ, 2026-11-28, "Move t10 to outer
cadence"): probe t10 leaves the every-cycle browser suite.
scripts/tight.sh now runs fast-suite, the 10-child browser
suite, and check.sh, target about 95s total. Probe t10 runs
in scripts/tight-outer.sh, which runs tight.sh first and then
the t10-only suite (SUBMACHINES_T10=only); SUBMACHINES_T10
=include restores the old full list in suite-browser.mjs for
one-off comparison. The virtual-time route stays closed (B3b).
Revised stop condition: two consecutive tight.sh runs, all
PASS, browser suite under 60s in both, plus one tight-outer.sh
run with t10 PASS and its numbers on target (6011 steps,
50.09 sim s, gates [27.3, 27.5, 27.2, 27.3], drag 104.7px).
