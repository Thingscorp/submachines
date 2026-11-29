---
id: auto-coasting
title: Auto Coasting
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/wiki/ref/2026-11-23-scan-2.jpeg", note: "Have an auto coasting feature that allows player to access menus while not interrupting game play"}
links: [battle-boat, twin-jet-propulsion]
tags: [feature, controls, notebook-design]
---

# Auto Coasting

Auto coasting is a notebook feature for the [battle boat](./battle-boat.md): the vessel coasts on its own so the player can access menus while not interrupting gameplay. Status: notebook design, not in the current browser build.

It fits the boat's existing physics: [twin jet propulsion](./twin-jet-propulsion.md) already coasts the boat down through forward water drag when thrust stops, so a coasting state is a mode on top of that drag, not a new movement system. How long it coasts, and whether it holds a heading or a path, is not stated.
