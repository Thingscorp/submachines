---
id: mini-cannon-and-refill
title: Mini-Cannon and Refill
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/README.md", note: "Cannon and refill section"}
  - {path: "stations/submachines/.ralph/intent.md", note: "Sprites session: front mini-cannon swivels fully on the front"}
links: [battle-boat, mechanical-cover]
tags: [boat, weapon, ammo]
---

# Mini-Cannon and Refill

The mini-cannon is the [battle boat](./battle-boat.md)'s front weapon: it swivels fully on the front, independent of boat heading, tracking the pointer over the canvas at a fixed slew rate with no instant snap, and rests at the boat heading until the pointer first moves.

F fires one ball bearing straight along the cannon angle, up to 420px. The glass chamber on deck shows one circle per bearing left, capacity 12, and firing at zero does nothing. C opens the refill hatch, a garage-door slider on deck: while it is open and the boat is nearly stopped, bearings load one per 150ms up to full. The hatch closes when full, when C is pressed again, or when the boat speeds up. Refill works identically with the [mechanical cover](./mechanical-cover.md) on.
