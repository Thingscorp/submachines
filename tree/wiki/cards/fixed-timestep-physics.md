---
id: fixed-timestep-physics
title: Fixed Timestep Physics
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/README.md", note: "Physics section, SIM_DT = 1/120, framerate probe"}
  - {path: "tree/src/game.js", note: "SIM_DT block, toIso/fromIso view, stepSimulation"}
  - {path: "tree/src/geometry.js", note: "Pure chain math exposed as window.SubGeo"}
links: [submachines, twin-jet-propulsion, design-goals]
tags: [physics, engine, isometric]
---

# Fixed Timestep Physics

Fixed timestep physics is the simulation core of [Submachines](./submachines.md): the sim runs at 120 steps per second (SIM_DT = 1/120) from an accumulator fed by render frame time, so physics and render rates are decoupled and a run plays out the same at any display rate.

Every rate tuned per 60Hz frame is converted to the step, so outcomes depend on simulated time, not display Hz. The probe `qa/framerate.mjs` checks this: the same scripted tow at two throttled frame rates must land within 10 percent.

Rendering is isometric: world coordinates map through a toIso transform (scale 4/7), pointer aim maps back through `SubGeo.fromIso`, and draw order is keyed by iso depth. Pure chain math lives separately in `src/geometry.js` as `window.SubGeo`, unit tested, keeping [twin jet propulsion](./twin-jet-propulsion.md), rope, and collision math testable without the canvas. This separation is the Unix-philosophy split required by [design goals](./design-goals.md).
