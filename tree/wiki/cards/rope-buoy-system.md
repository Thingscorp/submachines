---
id: rope-buoy-system
title: R.O.P.E. Buoy System
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/README.md", note: "Deploy, during-lay organization, closing, towing sections"}
  - {path: "stations/submachines/.ralph/intent.md", note: "Russ's sketch: R.O.P.E. will auto close to shape a circle"}
  - {path: "tree/wiki/ref/2026-11-23-scan-2.jpeg", note: "Jet Buoy Circle: automatic formation of buoys that is coded into the buoy system"}
links: [submachines, buoy, towing-and-hooking]
tags: [rope, buoys, core-mechanic]
---

# R.O.P.E. Buoy System

The R.O.P.E. is the core mechanic of [Submachines](./submachines.md): a chain of deployed [buoys](./buoy.md) that the player lays by sailing a path, which then self-organizes, auto-closes into a circle, and can be towed.

While the R.O.P.E. is open, interior buoys even out the gaps to their two neighbors toward their mean, and the end buoys anchor the sailed path. No buoy drifts more than 12px from where it was deployed, so the sailed path stays the player's.

When the first and last buoys come within a closing threshold, a fraction of the average gap, the R.O.P.E. snaps closed into a ring. The ring tidies toward a frozen target, the center and radius captured at closing time, backed by a verlet rope solver that freezes every segment length at the same moment and restores them with 3 constraint passes per step. A live target instead of a frozen one balloons, proven in testing, and must not be reintroduced.

State is read by color: orange while open, green once closed, yellow for the tow target. Leaving the ring engages [towing and hooking](./towing-and-hooking.md).

The notebook states the same formation from the buoy side, in Russ's words on the 2026-11-23 scans: the Jet Buoy Circle is an automatic formation of buoys that is coded into the buoy system. The circle is a property of the buoys, not a player construction step.
