---
id: image-intake
title: Image Intake
created: 2026-11-23
updated: 2026-11-23
sources:
  - {path: "tree/wiki/ref/README.md", note: "Index of image sources already in hand"}
links: [submachines, battle-boat, rope-buoy-system, buoy]
tags: [workflow, images]
---

# Image Intake

Image intake is the workflow by which a reference image Russ hands over becomes part of [Submachines](./submachines.md) knowledge instead of a loose file.

The steps, in order:

1. The raw image lands in `wiki/_inbox/` with a date-prefixed filename, unchanged.
2. It is read at full size and described in plain terms: what machine or part it shows, its view (top-down, isometric, side), its state (for example cover on or off), and every labelled or visible detail.
3. Each distinct concept in it is extracted: one concept becomes or updates one card in `wiki/cards/`. A boat image updates the [battle boat](./battle-boat.md) cluster, a buoy detail updates [buoy](./buoy.md), a chain layout updates the [R.O.P.E. buoy system](./rope-buoy-system.md). The image is recorded in that card's sources with a note on what it proves.
4. The processed image moves to `wiki/ref/` as a read-only source, and `wiki/ref/README.md` gains one line: filename, date received, what it shows, which cards it fed.
5. The audits in `wiki/_meta/` are regenerated, so a new image that supports no card, or contradicts one, shows up as an orphan or a conflict instead of being silently filed.

What an image shows is evidence for look and layout. A function or mechanic is never inferred from a picture alone: it enters a card as a mechanic only when Russ's words give it one, matching the authority order in the intent file.
