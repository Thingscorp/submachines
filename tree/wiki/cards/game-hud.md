---
id: game-hud
title: Game HUD
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/wiki/ref/2026-11-23-sketch-extraction.md", note: "Scans page: HUD group labelled Fuel, Health, Team Status; torpedo warning mock with Danger: Torpedo incoming, NE, x: 128, y: 032"}
  - {path: "tree/wiki/ref/2026-11-23-gui-brain-dump.png", note: "GUI brain dump mock sent by Russ: Fuel and Health bars, three-segment Team Status, coordinates and torpedo warning row, square map panel with orange shapes, red dots, a green ring, and an NE tag"}
links: [torpedoes, crew-team, battle-boat]
tags: [ui, sketch-design]
---

# Game HUD

The game HUD in the Sketch design file's Scans page has two stated pieces. Status: design file mock, not the current build's HUD, which reports only R.O.P.E. state, buoy count, ring radius, and towing.

The first is a status group for the [battle boat](./battle-boat.md) with three labels: Fuel, Health, Team Status. Team Status is the [crew team](./crew-team.md) surface in the HUD, the only place the file shows the team during play.

The second is a [torpedo](./torpedoes.md) warning mock: "Danger: Torpedo incoming", a compass point "NE", and coordinates "x: 128, y: 032". An incoming torpedo is announced with a direction and a position, not just an alarm.

The GUI brain dump Russ sent the same day draws the whole layout in one small mock, white on black. At top, the three status rows as bars: Fuel full, Health full, and Team Status split into three segments with the first lit and the other two dark, one segment per crewmate on its face. Below them, the coordinates on the left (x: 128, y: 032) and the torpedo warning on the right. The bottom half is a square bordered panel, a map: irregular orange shapes, three red dots, one green ring, and a white tag marked "NE" at the center. What each marker means is not labelled in the mock; the panel is the notebook's bottom-right minimap drawn at last, and the NE tag sits where the warning's compass point points.
