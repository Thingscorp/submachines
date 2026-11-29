---
id: towing-and-hooking
title: Towing and Hooking
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/README.md", note: "Towing, hook slider, and unhook sections"}
  - {path: "stations/submachines/.ralph/intent.md", note: "Sketch: boat dives under buoy upon entry and hooks on its exit out"}
  - {path: "tree/wiki/ref/2026-11-23-scan-4.jpeg", note: "SHORTEN OPTION WHILE TOWING, beside the jet buoy sketches"}
links: [battle-boat, rope-buoy-system]
tags: [rope, towing, mechanic]
---

# Towing and Hooking

Towing and hooking is how the [battle boat](./battle-boat.md) moves a closed [R.O.P.E. buoy system](./rope-buoy-system.md) ring: the boat dives under the buoys while inside the circle, and sailing out hooks the nearest buoy.

A tow spring of stiffness 0.3 pulls the hooked buoy toward the boat, and the verlet rope solver propagates that pull around the ring, restoring each segment to its hook-time length with the hooked buoy as anchor. Space while towing unhooks, with a short re-hook immunity.

The rear hooking slider is render only and animates with hook state alone: it slides to the latched end of its stern track in about 0.31s when the hook engages, sits latched with a small working jitter under tow load, and slides back on unhook. No key controls it.

Notebook layer (sketch page, received 2026-11-23, not in the current build): a shorten option while towing, drawn with an arrow to a small boat sketch beside the jet buoys. What shortens, the rope, the tow line, or the ring, is not stated in words.
