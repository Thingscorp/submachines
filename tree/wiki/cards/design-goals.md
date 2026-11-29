---
id: design-goals
title: Design Goals
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "stations/submachines/.ralph/intent.md", note: "Design authority and implemented versus watch list"}
links: [submachines, fixed-timestep-physics]
tags: [goals, standard]
---

# Design Goals

Design goals are the bar [Submachines](./submachines.md) is judged against, in Russ's words: Rocket League level physics and controls for the actual gameplay, in isometric perspective, with every task broken up using Unix philosophy.

The game stays as lightweight as possible, but not at the expense of the experience or the graphics. It takes the RollerCoaster Tycoon approach: get very low level with the code for optimization. [Fixed timestep physics](./fixed-timestep-physics.md) and the separate pure-math geometry module are the current expression of that bar.

A design element counts only when it traces to Russ's words, his sketch, or the sessions named in the intent file. Invention from a sprite or a similar-looking product is not a goal. Unresolved items stay on the watch list in the intent file until a transcript or Russ gives them a function.
