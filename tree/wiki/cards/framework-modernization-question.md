---
id: framework-modernization-question
title: Framework Modernization Question
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/wiki/ref/2026-11-23-notion-submachines-page.md", note: "Notion to-do, unchecked: Modernize to a framework (Phaser, PixiJS?)"}
links: [submachines, design-goals, fixed-timestep-physics]
tags: [open-question, tech-stack, notion]
---

# Framework Modernization Question

The framework modernization question is the one open to-do on the Notion record for [Submachines](./submachines.md): "Modernize to a framework (Phaser, PixiJS?)", written as a question, never checked off.

It stands against the settled direction on the [design goals](./design-goals.md) card: stay lightweight, plain JavaScript with no build step, and get very low level with the code in the RollerCoaster Tycoon style. The current build follows that direction, and its [fixed timestep physics](./fixed-timestep-physics.md) and separate geometry module are hand-rolled for exactly that reason.

Status: open, and Russ's call only. The Notion to-do is evidence the question was once on the list, not evidence it was decided. It is also in `_meta/conflicts.md`, because a framework port and the lightweight no-framework bar cannot both be the plan.
