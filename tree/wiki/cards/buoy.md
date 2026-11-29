---
id: buoy
title: Buoy
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/README.md", note: "Deploy and buoy collision sections"}
  - {path: "stations/submachines/.ralph/intent.md", note: "Sketch: enlarged buoy, ribbed body, thruster flames both ends, side link arms"}
  - {path: "tree/wiki/ref/2026-11-23-scan-2.jpeg", note: "JET BUOYS characteristics: dive under, allied barrier protection, destroyed buoy releases 3% total yield, damageable by enemy firepower"}
  - {path: "tree/wiki/ref/2026-11-23-scan-4.jpeg", note: "Enlarged buoy detail: 1/3 attachment, ribbed body, thruster flame below, side link arms"}
  - {path: "tree/wiki/ref/2026-11-23-sketch-extraction.md", note: "Gameplay page buoy definitions: launched from submachine boats, programmatically link into a circle to collect and transport slush"}
  - {path: "tree/wiki/ref/2026-11-23-buoy-definitions-closeup.png", note: "Close-up screenshot of the same definition block, sent by Russ 2026-11-23; matches the extracted text"}
links: [rope-buoy-system, battle-boat, chain-buoy, slush-pool]
tags: [buoy, machine]
---

# Buoy

A buoy is one physical unit of the [R.O.P.E. buoy system](./rope-buoy-system.md): a ribbed cylinder, mass 1, with thruster housings top and bottom, side link arms with hook knobs, and fading exhaust puffs when its thrusters fire.

Space deploys one buoy per press at the stern of the [battle boat](./battle-boat.md). A new buoy inherits the boat's current velocity, then holds station with its thrusters: it self-organizes against its neighbors while never drifting more than 12px from its deployed spot. Collisions are skipped for 1 second after deploy. Overlapping loose buoys ease apart with a soft separation, and each buoy bobs on the water with its own sine phase, render only.

The Sketch design file states the buoy's purpose in four drafts of one description, the fullest reading: chain-linked deployable buoys equipped with double-sided jet thrusters that programmatically arrange with other buoys to form a fully extended circle for the purpose of collecting and transporting floating liquid (slush). It also names the launcher: buoys are launched from remote-controlled battle boats called "submachine boats", which is where the game's name comes from.

Notebook layer (Russ's scans, received 2026-11-23, not in the current build): the jet buoys carry their own characteristics. All vessels dive under them, an allied team dives under for barrier protection, and a buoy can be damaged by firepower from an enemy vessel. A destroyed buoy releases 3% of total yield back into the release pool, the same pool economy as the [slush pool](./slush-pool.md). As carried equipment, the buoys also exist as the [chain buoy](./chain-buoy.md), a buoy-laden chain ejected from the vessel's hull. One faint notebook line about the buoy circle could not be read with confidence and is left out.
