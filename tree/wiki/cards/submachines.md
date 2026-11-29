---
id: submachines
title: Submachines
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/README.md", note: "Game definition, controls, mechanics, merge history"}
  - {path: "stations/submachines/.ralph/intent.md", note: "Russ's transcripts and sketch as design authority, in order"}
  - {path: "tree/wiki/ref/2026-11-23-notion-submachines-page.md", note: "Notion Projects database row PRJ-4, fetched 2026-11-23, last edited 2026-03-22"}
links: [battle-boat, rope-buoy-system, fixed-timestep-physics, design-goals, image-intake, slush, daily-play-sessions, framework-modernization-question]
tags: [hub, game]
---

# Submachines

Submachines is a small browser game, HTML5 canvas in plain JavaScript with no build step, that simulates Russ's RC submachine battle boats deploying a self-organizing buoy R.O.P.E.

The player drives the [battle boat](./battle-boat.md) with twin jets, lays buoys behind it to form the [R.O.P.E. buoy system](./rope-buoy-system.md), closes that chain into a ring, dives under it, hooks it on exit, and tows it. A front mini-cannon fires ball bearings. The simulation runs on [fixed timestep physics](./fixed-timestep-physics.md) at 120 steps per second, decoupled from the render rate, and is drawn in isometric view.

Authority for what the game should be, in order: Russ's own words and his original sketch, then the breakdowns in the same ChatGPT sessions. Code in `src/game.js` and pure chain math in `src/geometry.js` (exposed as `window.SubGeo`) implement that authority; they do not replace it.

The standard it must meet is set out in [design goals](./design-goals.md). Reference images for the boat, buoys, and world arrive through [image intake](./image-intake.md) and are filed here, not loose in the repo.

The old Notion record (Thingscorp workspace, Projects database, row PRJ-4, status Prototype, category ThingsCorp, tech stack "HTML5 Canvas, Vanilla JavaScript", last edited 2026-03-22) calls it a browser-based boat/submarine game and carries three to-dos. Checked against the repo: "copy game code from work PC archive" is done, that archive is this repo's origin; "review physics engine" is done, through the fixed timestep work; "modernize to a framework (Phaser, PixiJS?)" is still open and is filed as the [framework modernization question](./framework-modernization-question.md). The same Notion note mentions 3 Sketch design files. One of them arrived on 2026-11-23, `Sub_Machine_Run__1_vd12.sketch`, and is extracted in `wiki/ref/2026-11-23-sketch-extraction.md`: it holds the vector boat artboards, the four vessel builds, the torpedo rules, the Catacombs definition, and the buoy definitions that name slush as what the circle collects. The other two Sketch files are still unaccounted for.

A second, larger design layer sits in Russ's notebook, received as five scanned pages on 2026-11-23 and filed in `wiki/ref/`. In that layer Submachines is a multiplayer session game built on [slush](./slush.md), a coveted oil-like resource on a flooded Earth: [daily play sessions](./daily-play-sessions.md) for a crew team of 2 to 4, an ejection base depot, player missiles, world bosses, and an underground world mirrored above. None of that layer is in the current browser build. Each concept has its own card, marked notebook design, so the implemented game and the notebook game are never conflated.
