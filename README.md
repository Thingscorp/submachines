# Submachines

A small browser game (HTML5 canvas, plain JS). The game simulates Russ's submachine boats:
RC battle boats that launch self-organizing buoy chains.

## Run
Open `index.html` in a browser (or `python3 -m http.server` from this folder).

## Controls

| Input | Action |
| --- | --- |
| W / S | Both jets forward / reverse |
| A / D | Turn: cut one jet, boost the other |
| Left / right sliders | Drive the two jets directly (sync with WASD) |
| Space | Deploy a buoy behind the boat; while towing, Space unhooks |
| F | Fire the mini-cannon (one ball bearing per press) |
| C | Open / close the refill hatch (loads one bearing per 150ms while nearly stopped) |
| R | Reset |

## Mechanics

**Jets.** Twin jet drives propel the boat, one per stern corner. Drag the two sliders,
or use WASD (W forward, S reverse, A/D differential steering). Jet values sync between
the sliders and the keyboard.

**Deploy.** Space drops a buoy at the stern, one per press. Buoys are cylinders with
thruster housings top and bottom.

**During-lay organization.** While the chain is open, buoys self-organize: each buoy's
thrusters gently even out the gaps to its neighbors, and no buoy ever drifts more than
12px from the spot where it was deployed. The sailed path stays the player's.

**Closing.** When the first and last buoys come within a closing threshold (a fraction
of the chain's average gap), the chain snaps closed into a ring. The thrusters then
tidy the ring toward a frozen target: the center and radius captured at closing time,
so the ring settles instead of ballooning.

**Towing.** Sail out of a closed circle and the boat hooks the nearest buoy. A tow
spring (stiffness 0.3) pulls the hooked buoy toward the boat, and the pull
propagates around the ring through the chain links, each segment holding the
length it had at hook time. The boat can dive under buoys while inside the circle.

**Unhook.** Space while towing drops the tow (with a short re-hook immunity).

**Cannon and refill.** F fires the bow mini-cannon: one ball bearing flies straight
along the heading, up to 420px. The glass chamber on deck shows one circle per bearing
left; firing at zero does nothing. C opens the refill hatch, a garage-door slider on
deck. While the hatch is open and the boat is nearly stopped, bearings load one per
150ms up to 12. The hatch closes when full, when C is pressed again, or when the
boat speeds up.

**Buoy colors.** Orange while the chain is open, green once it is closed, yellow for
the tow target buoy while towing.

**HUD.** A live line under the canvas reports chain state (open/closed), buoy count,
ring radius when closed, and towing state.

## Layout
- `index.html` – canvas + jet sliders
- `src/game.js` – game logic
- `assets/path_to_water_image.jpeg` – water background
- `archive/` – original untouched copies of both source versions

## History / merge
Two copies existed. Version A (`Desktop/Archive/submachines_game`, Aug–Sep 2023, ~5 KB game.js) was
an early prototype: boat, buoy deploy, chain drawing, basic physics. Version B
(`Documents/Archives/Code_Snapshots/Sort Later/ThingsCorp2`, ~19 KB game.js) is a strict
extension of A adding game state, towing, chain closing, reset, keyboard jets and more.
The merged version is B, with paths updated for the new layout. index.html and the image were
identical in both. Git history has A and B as separate commits.
