# Ralph iteration contract: Submachines

You are the worker for exactly one iteration. The engine verifies
everything after you.

## The mission

Perfect the Submachines boat game per `.ralph/plan.md`. Unix
philosophy: each module does one thing well, pure logic lives in pure
modules with unit tests, interfaces are plain values.

## Rules

- Complete exactly one selected item: the item named in your brief.
- Your product workdir is `./tree/` (the Thingscorp/submachines repo
  content). Change only paths in the item's `allowed_paths`, plus one
  progress entry in `.ralph/progress.md`.
- Read `.ralph/plan.md` first. Its invariants bind you. If the plan
  and your item disagree, the plan wins; say so in your progress
  entry.
- Plain JavaScript, no build step, no dependencies, no modules
  system beyond script tags. Match the existing style: top-level
  `let` globals in game.js, functions, no classes beyond Buoy.
- Pure math belongs in `src/geometry.js` as `window.SubGeo`
  functions with no DOM access. If your item adds pure math, add it
  there and unit-test it in `qa/unit.mjs`.
- Never duplicate a formula that already exists. Call the module.
- Visual items: save screenshots that prove the change into
  `tree/qa/shots/` (descriptive names) for the engine to inspect.
- Test access: the game state lives in top-level globals (boat,
  chainClosed, isTowing). Keep new state readable the same way so
  qa/e2e.mjs can assert it.
- Run `bash scripts/check.sh` from the station dir before you
  report. Require exit 0 and the final line `ALL GATES PASS`.
- Never set `passes: true`. The engine sets it after re-running the
  gate itself and verifying your diff scope.
- Set `blocked: true` in `.ralph/items.json` only for a real
  external blocker (missing credential, missing owner approval,
  unavailable service). A hard problem is not a blocker.
- Append exactly one timestamped entry to `.ralph/progress.md` with
  the item ID, a work summary, the gate result, and `Outcome: PASS`
  or `Outcome: FAIL`.
- Never commit, push, merge, or rebase. The engine commits.
- No em-dashes anywhere, including comments and docs.
