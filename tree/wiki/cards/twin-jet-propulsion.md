---
id: twin-jet-propulsion
title: Twin Jet Propulsion
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/README.md", note: "Jets and boat dynamics section"}
links: [battle-boat, fixed-timestep-physics]
tags: [boat, movement, controls]
---

# Twin Jet Propulsion

Twin jet propulsion is how the [battle boat](./battle-boat.md) moves: one jet drive per stern corner, driven directly by the two on-screen sliders or by WASD, with W and S running both jets forward or reverse and A and D steering by cutting one jet and boosting the other.

Each jet spools: actual thrust eases toward the set value instead of snapping, so thrust ramps up and winds down. The difference between the jets drives angular velocity, which water damps. Steering effect fades as forward speed builds, so the boat is less twitchy at speed, while differential thrust still turns it at low speed. Velocity is split along and across the heading: forward drag coasts the boat down, and stronger lateral friction lets it slide briefly in a turn, then grip. All of it runs inside [fixed timestep physics](./fixed-timestep-physics.md), with jet exhaust plumes scaled by spooled thrust as render-only feedback.
