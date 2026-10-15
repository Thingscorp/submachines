# Submachines

A small browser game (HTML5 canvas, plain JS). You pilot a boat over water with two jets
(left/right sliders, or keyboard), deploy buoys behind the bow to form a chain, and close the
chain into a circle (towing/loop mechanics).

## Run
Open `index.html` in a browser (or `python3 -m http.server` from this folder).

## Controls
- **W / S** – both jets forward / reverse (or drag the two sliders: left and right jet)
- **A / D** – turn: cut one jet, boost the other
- **Space** – deploy a buoy behind the boat; when towing, Space unhooks
- **R** – reset

Deploy buoys in a loop so the first and last meet: the chain closes into a circle.
Sail out of a closed circle to hook the nearest buoy and tow the whole chain.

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
