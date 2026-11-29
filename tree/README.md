# Submachines

A small browser game (HTML5 canvas, plain JS). The game simulates Russ's submachine boats:
RC battle boats that launch a self-organizing buoy R.O.P.E.

## Run
Open `index.html` in a browser (or `python3 -m http.server` from this folder).

## Controls

| Input | Action |
| --- | --- |
| W / S | Both jets forward / reverse |
| A / D | Turn: cut one jet, boost the other |
| Left / right sliders | Drive the two jets directly (sync with WASD) |
| Space | Deploy a buoy behind the boat to lay the R.O.P.E.; while towing, Space unhooks |
| Pointer (mouse move over the canvas) | Aim the mini-cannon: the cannon swivels toward the pointer |
| F | Fire the mini-cannon along the cannon angle (one ball bearing per press) |
| C | Open / close the refill hatch (loads one bearing per 150ms while nearly stopped) |
| V | Toggle the mechanical top cover (default off: cover removed) |
| R | Reset |

## Mechanics

**Physics.** The simulation runs on a fixed timestep: 120 steps per second
(SIM_DT = 1/120), fed by an accumulator from the render frame time, so the render
frame rate and the physics rate are decoupled and a run plays out the same at any
display rate. Every rate that was tuned per 60Hz frame is converted to the step,
so outcomes depend on simulated time, not on display Hz. The standalone probe
`qa/framerate.mjs` checks this: the same scripted tow at two throttled frame
rates must land within 10 percent.

**Jets and boat dynamics.** Twin jet drives propel the boat, one per stern corner.
Drag the two sliders, or use WASD (W forward, S reverse, A/D differential
steering). Jet values sync between the sliders and the keyboard. Each jet spools:
its actual thrust eases toward the slider value instead of snapping, so thrust
ramps up and winds down. The difference between the jets drives angular velocity,
which water damps; steering effect fades as forward speed builds (less twitchy at
speed), while differential thrust still turns the boat at low speed. Velocity is
split along and across the heading: forward water drag coasts the boat down, and
stronger lateral friction lets the boat slide briefly in a turn, then grip.

**Deploy.** Space drops a buoy at the stern, one per press. Buoys are cylinders with
thruster housings top and bottom. A new buoy inherits the boat's current velocity.
Each buoy is a physical body (mass 1; the boat is 4) with water drag.

**During-lay organization.** While the R.O.P.E. is open, buoys self-organize:
interior buoys' thrusters gently even out the gaps to their two neighbors toward
their mean, and the end buoys anchor the sailed path. No buoy ever drifts more
than 12px from the spot where it was deployed. The sailed path stays the player's.

**Closing.** When the first and last buoys come within a closing threshold (a fraction
of the R.O.P.E.'s average gap), the R.O.P.E. snaps closed into a ring. The thrusters then
tidy the ring toward a frozen target: the center and radius captured at closing time,
so the ring settles instead of ballooning. A verlet rope solver backs the target:
the ring's segment lengths are frozen at the same moment, and 3 constraint passes
per simulation step restore every link to its frozen length.

**Buoy collisions.** Boat and buoy contact is an impulse collision, not a
pass-through or a hard stop: masses boat 4, buoy 1, restitution 0.35. The boat
knocks a loose buoy and loses a little speed; only the velocity component along
the contact normal trades, and a separating contact trades nothing. A hit buoy
in the closed ring transfers the push into the ring: it keeps half of the gained
velocity and each neighbor takes a quarter. Overlapping loose buoys ease apart
with a soft separation. Collisions are skipped for 1 second after a buoy deploys
and while the boat is diving under the buoys inside a closed circle.

**Towing.** Sail out of a closed circle and the boat hooks the nearest buoy. A tow
spring (stiffness 0.3) pulls the hooked buoy toward the boat, and the same verlet
rope solver propagates the pull around the ring: 3 constraint passes per step
restore each segment to the length it had at hook time, with the hooked buoy as
the anchor. The boat can dive under buoys while inside the circle.

**Hook slider.** The rear hooking slider rides its own short track at the stern,
separate from the refill hatch panel. When the hook engages it slides to the
latched end of the track (about 0.31s), it sits latched while towing with a small
working jitter under tow load, and it slides back on unhook. It animates with the
hook state only: no key controls it, and it is render only.

**Feedback visuals.** Render only, none of it feeds the physics: a wake trail
behind the boat that widens and fades with speed, buoy bobbing (each buoy rides a
small sine offset with its own phase), expanding ripple rings when a buoy deploys
and when the hook engages, jet exhaust plumes scaled by each jet's spooled thrust,
and buoy thruster exhaust puffs scaled by the thrust that fired them.

**Unhook.** Space while towing drops the tow (with a short re-hook immunity).

**Cannon and refill.** The front mini-cannon swivels fully on the front, independent of
the boat heading. It tracks the pointer position over the canvas: the barrel rotates
smoothly toward the pointer at a fixed slew rate (no instant snap), simulated in the
fixed timestep. Until the pointer first moves over the canvas, the cannon rests at the
boat heading. F fires the mini-cannon along the cannon angle: one ball bearing flies straight
along that angle, up to 420px. The glass chamber on deck shows one circle per bearing
left; firing at zero does nothing. C opens the refill hatch, a garage-door slider on
deck. While the hatch is open and the boat is nearly stopped, bearings load one per
150ms up to 12. The hatch closes when full, when C is pressed again, or when the
boat speeds up.

**Boat cover.** V toggles the mechanical top cover. Cover off (the default) is the
blueprint look labelled "TOP DOWN VIEW (MECHANICAL COVER REMOVED)": the glass ammo
chamber, its bearings, and the refill hatch are visible on deck. Cover on draws an
armored deck plate over the mid-deck: the chamber, hatch, and hooking slider are
covered, the cannon stays visible, the plate carries its own static rear track
rails, and 8 screw heads show on the plate and hull.
A small handle lever from the blueprint is drawn on deck in both states; its function
was never stated, so it is a visual detail only. The cover is render only: physics,
ammo, firing, and refill behave identically in both states, and refill still works
with the cover on.

**Buoy colors.** Orange while the R.O.P.E. is open, green once it is closed, yellow for
the tow target buoy while towing.

**HUD.** A live line under the canvas reports R.O.P.E. state (OPEN/CLOSED), buoy count,
ring radius when closed, and towing state.

## Layout
- `index.html` – canvas + jet sliders
- `src/game.js` – game logic
- `assets/path_to_water_image.jpeg` – water background
- `archive/` – original untouched copies of both source versions

## History / merge
Two copies existed. Version A (`Desktop/Archive/submachines_game`, Aug–Sep 2023, ~5 KB game.js) was
an early prototype: boat, buoy deploy, R.O.P.E. drawing, basic physics. Version B
(`Documents/Archives/Code_Snapshots/Sort Later/ThingsCorp2`, ~19 KB game.js) is a strict
extension of A adding game state, towing, R.O.P.E. closing, reset, keyboard jets and more.
The merged version is B, with paths updated for the new layout. index.html and the image were
identical in both. Git history has A and B as separate commits.
