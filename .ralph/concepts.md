# Concept inventory: every concept in the transcripts, and where it stands

Built 2026-10-30 from a full read-only re-read of all four source
sessions (browser audit, 23:20-23:27 ET) plus Russ's sketch. Authority
order: Russ's words and sketch first, ChatGPT's breakdown second.
Status key: LIVE (in the shipped game, gate-proven), PHASE2 (queued
in the physics items), QUEUED (new concept item appended 2026-10-30),
OPEN (needs Russ's ruling; nothing built, nothing invented).

Session 4 ("Thingscorp Hourly Build") contains zero game concepts.
It is a thingscorp.com build loop. Nothing from it enters this game.

## Boat

- Top-down speed boat, a mini battle boat, a "submachine boat" (Russ, S1-S3). LIVE.
- Hull 66 x 72, starts at canvas centre, pointed bow polygon (Russ's code, S1). LIVE.
- Twin jets, left and right sliders with value readouts, WASD too (Russ's code, S1). LIVE.
- Steering from the difference of the two jets; forward thrust is their average (Russ's code, S1). LIVE.
- Physics constants from Russ's code (acceleration 0.1, max speed 3, water resistance 0.98, turn factor 0.03; a drag constant declared but unused). PHASE2: the dynamics items keep this feel as dt-based rates; literal per-frame constants cannot survive the fixed timestep.
- Mechanical top cover, on or removed (Russ, S2: "Create 2 PNGs with both the top cover on and removed"). Cover on: armored deck, cannon forward, slider track visible. Cover off: glass ammo chamber and refill slot exposed. QUEUED (boat-cover item).
- Deck details from the blueprint: handle lever (labelled, function never stated), 8 screws, removable cover plates (S1/S2 images). QUEUED as drawn details in the cover item; the lever's function stays OPEN.
- Boat colour conflict: brown in Russ's code, white in ChatGPT's rendering tips (white is what shipped), teal in ChatGPT's enhanced blueprint, dark grey armour in the generated sprite. OPEN: Russ picks, or white stands.
- Two 768x768 PNG sprites were generated in S2 (cover on, cover off, transparent background). The game draws its boat in code instead. OPEN: drop the sprites in, or keep the drawn boat.

## Buoys

- "Jet buoys" (Russ's sketch). Cylindrical, radius 8, height 16 in code (Russ, S1/S3). LIVE.
- Thrusters at the top and bottom of each buoy; double-sided jet thrusters (Russ, S1/S3). LIVE: housings, exhaust puffs tied to thrust.
- Ribbed cylindrical body, thruster flames both ends, link arms with hooks on both sides (Russ's sketch). LIVE (shipped 2026-10-28).
- Colours: loose orange, connected green, tow target yellow (ChatGPT scheme, S1). LIVE. (Russ's original code had blue buoys; the scheme superseded it in his sessions.)
- A deployed buoy starts at the stern, height/2 behind the boat, and gets an incremental index in release order (Russ's code; ChatGPT, S1). LIVE.
- A new buoy inherits the boat's current velocity (ChatGPT, S1). PHASE2: folded into buoy-dynamics.
- Buoy spacing 20; ring radius from the chain perimeter, not count times spacing (the count formula was ChatGPT's and measured 6.3x too large). LIVE.

## The rope (chain)

- The buoys form an interconnected circle chain that auto-closes into a circle (Russ, S1). LIVE.
- The sketch names it: "ROP.E. WILL AUTO CLOSE TO SHAPE A CIRCLE" (Russ's sketch). The typed sessions only say chain. QUEUED (rope-name item): HUD and README call it the R.O.P.E.
- Buoys programmatically link together after discharge and self-organise into a near-perfect, fully extended circle (Russ, S3; ChatGPT, S1). LIVE; PHASE2 verlet item makes the linking physical.
- Radial PID-like thrust toward a desired radius, gain 0.03, buoy drag 0.97 (ChatGPT, S1). LIVE in spirit; PHASE2 converts to dt rates.
- Closure when head meets tail, needs more than 2 buoys, first and last link both ways (ChatGPT, S1). LIVE (threshold scales with segment gap; the fixed threshold was unreachable at real spacing, measured 2026-10-15).
- Chain drawn joining buoys in order, closing segment only when closed, green when closed and red when open (Russ's code as upgraded, S1). LIVE (verified in drawChain 2026-10-30).
- Circle centre is the average of the buoys; radius a running average (ChatGPT, S1). LIVE (SubGeo).

## Dive, hook, tow, unhook

- The boat dives under the buoy upon entry and hooks on its exit out (Russ's sketch and spec, S1). LIVE: point-in-polygon inside test, hook on outward crossing, closest buoy becomes the tow target.
- Tow spring stiffness 0.3 on the hooked buoy (ChatGPT, S1). LIVE (shipped 2026-10-28, two gate passes).
- Towing tows the entire chain (ChatGPT, S1). LIVE via link propagation; PHASE2 verlet item makes it constraint physics.
- Space again while towing unhooks (Russ, S1). LIVE. After unhook the chain stays closed and can be re-hooked (unstated in the sessions; current behaviour, kept).
- Rear hooking slider: "The slider on the back is part of a buoy hooking mechanism that slides back and forth on the track" (Russ, S2). A stern slider is drawn; visible sliding motion on the track during hook and unhook is NOT verified. QUEUED (rear-slider-motion item). It coexists with the automatic hook rule; no manual control was ever stated, so it animates with the hook state, no new key.

## Cannon, ammo, hatch

- Front mini-cannon (Russ, S1). LIVE.
- "The front mini-cannon swivels fully on the front" (Russ, S2). No aim control, angle limit, or auto-aim rule was ever stated. QUEUED (cannon-swivel item): the cannon gets an independent angle that tracks the pointer, F fires along it. The pointer aim is an ASSUMED default, marked here, changeable on Russ's word.
- Ball bearings are the rounds, shot out of the mini cannon (Russ, S1). LIVE: F fires, bearings fly. No fire key was ever stated; F is the standing assumption from phase 1.
- Glass-front ammo chamber: "that part where you see the circles is like a glass part to see how much ammo is in there" (Russ, S1/S2). LIVE: chamber on deck visibly depletes, 12 max.
- The garage-door slider hatch is where they refill (Russ, S1/S2). LIVE: C opens the hatch and refills while nearly stopped (key and stop condition are phase 1 assumptions; no refill terms were ever stated).

## HUD and rendering

- Debug HUD shows chain state, current radius, towing (ChatGPT, S1). LIVE as the player HUD.
- Water image fills the canvas (Russ's code, S1). LIVE with a drawn fallback (the placeholder path in his code is what killed the game on frame 1 in the merged repo; fixed 2026-10-15).
- Buoys drawn in world coordinates, chain drawn before the boat (Russ's code; ChatGPT, S1). LIVE.

## Purpose, and what is NOT in the game

- The circle's purpose in the product description is collecting and transporting floating liquid, slush (S3). No slush, collection, or delivery mechanic is specified for the game anywhere. OPEN: Russ rules whether the game ever carries slush.
- No enemy, target, score, win or lose condition, health, or damage appears in any game session (full-read observation, S1-S3). The standing exclusion stands.
- Unlabelled bottle-shaped object beside the boat in the S2 blueprint. OPEN: unknown, nothing built.
- "The item" in S3's first transcription is undefined. OPEN: treated as a transcription artifact unless Russ says otherwise.
- Buoy count limit and deploying while inside a circle: never stated. Current game has no cap and allows it. Noted, no change.

## Conflicts on record (resolved or open)

- Deploy key: B in Russ's original code, Space in the upgrade Russ adopted. Resolved: Space.
- Deploy position comment said bow; the code deploys at the stern. Resolved: stern.
- Circle formation: static arrangement around the boat (Russ's first code) vs thruster self-organisation (adopted). Resolved: self-organisation.
- Boat colour: OPEN (see Boat).
- Rope vs chain naming: QUEUED as R.O.P.E. per the sketch.
