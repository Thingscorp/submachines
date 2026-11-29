# Submachines Image Spec v1, 2026-11-23

One spec for every image the game needs, translated from Russ's own material:
the notebook scans, the Sketch design file, the OA and room ID pages, the lore
page, the level collage, and the slush-vac render, all filed in `wiki/ref/`.
Each entry carries its evidence grade. HIS WORDS: stated in text. HIS DRAWING:
shown in his sketch or file. REFERENCE: his mood material, look only.
TRANSLATION: Hunter's cohesion call, made under Russ's 2026-11-23 instruction
("translate your own inspiration from this"), open for him to strike.

## 1. Foundations (apply to every asset)

### 1.1 Two registers, one world
- Machine register (in-world hardware, gameplay view): deep navy field
  sampled from the slush-vac artboard, `#0E0E28` with a `#1D1E44` horizon
  band; machine bodies in slate grays `#2A2A38`, `#5E5E6E`, `#6F6F81`, lit
  edge `#838399`. Source: HIS DRAWING (slush-vac artboard palette, sampled).
- Print register (in-world paper and brass: key cards, the event board,
  maps, stamps, signage): warm paper `#FAFAF9`, brass `#A8966E` and
  `#C8B78C`, ink `#12151C`, deep violet accent `#361A52`. Source: HIS
  REFERENCE (branding board palette, sampled).
- TRANSLATION: the split is the cohesion rule. Anything a machine does is
  navy and slate; anything a person in the world would print, stamp, or hold
  is paper and brass. An asset that mixes registers is wrong.

### 1.2 State colors (already canon in the build and the notebook)
- Buoy open `#FFA500` orange family, closed green, tow target yellow
  (current build). Event board lights red and green (HIS WORDS, OA page).
- TRANSLATION: keep exactly four signal colors across all art: orange
  (open, pending), green (closed, go, lit), yellow (target, caution),
  red (danger, torpedo warning). Slush itself gets the fifth and only other
  color: a warm amber liquid, the one warm thing on the navy field, so the
  resource reads as coveted at a glance. OPEN: Russ to confirm slush color.

### 1.3 View and line
- Gameplay: isometric top-down, the build's `toIso` squash (scale 4/7);
  internals shown blueprint style, top down, mechanical cover removed
  (HIS DRAWING, Scans artboards and the original sketch).
- Line: clean vector shapes, flat fills, one lit edge per form (the
  slush-vac render's rim light). No photographic textures in gameplay;
  photography is for reference boards only.
- Type on in-world artifacts: monospace (PTMono and Menlo are the Sketch
  file's own fonts), uppercase labels, letterspaced. HIS FILE.

### 1.4 Recurring shapes (the kit every asset draws from)
- The cylinder with a ribbed grille top (vacuum canister, buoy body,
  depot canister). HIS DRAWING, three times over.
- The hexagon (room module, shelter plan, seven-hex cluster). HIS
  REFERENCE, adopted by translation in the level collage note.
- The circle that closes (buoy ring, compass rose, circled cross).
- The wide card with a left strip (room key). HIS DRAWING.

## 2. Asset outline

### A. The vessel (battle boat / submachine boat)
- A1 Hero boat, top down, cover on: isometric, twin stern jets, front
  mini-cannon, glass ammo chamber visible with 12 bearings. HIS WORDS and
  the current build. States: jets idle, spooling, full; cannon at rest and
  tracked to pointer.
- A2 Hero boat, cover removed (blueprint sheet): the Scans artboard view,
  internals labelled. HIS DRAWING. This is the spec sheet pose; reuse the
  same silhouette as A1 exactly. FINAL SPEC CONFIRMED 2026-11-23: Russ
  named the rendered blueprint (`wiki/ref/2026-11-23-battle-boat-final-spec.png`)
  the final spec for the battle boat. An improved machine-register pass is
  filed beside it as a candidate (`2026-11-23-battle-boat-spec-improved.png`);
  it still carries the title's "Covera" typo, correction owed.
- A3 Four build variants (Attack, Defense, Transport, Discovery): one
  silhouette, four fixture kits. Weapon Fixture, Defense Buoys rack, Cargo
  Units, Guide Beacon, drawn as bolt-on modules in the quadrant's stat
  order (Damage, Shield, Cargo, Speed 60/20/10/10, 20/60/10/10, 10/20/40/30,
  10/20/20/50). HIS WORDS (Sketch text). TRANSLATION: variants read by
  module, never by recolor, so a build is legible at gameplay size.

### B. Buoys and the R.O.P.E.
- B1 Single buoy, three states: open (orange), closed (green), tow target
  (yellow). Cylindrical, double-sided jet thrusters, ribbed body, link arms
  at both sides, 1/3 attachment detail from the enlarged sketch. HIS
  DRAWING and HIS WORDS ("cylindrical-shaped buoys with double-sided jet
  thrusters").
- B2 Chain buoy: the chain-linked deployable variant mid-ejection from the
  hull. HIS WORDS.
- B3 The ring: fully extended circle, closed, with the East River boom line
  as the real-world proportion reference (long, thin, segmented). HIS
  WORDS plus HIS REFERENCE.
- B4 Buoy damaged and destroyed: the destroyed buoy releases its 3% back to
  the pool, drawn as a brief amber bleed. HIS WORDS (notebook), color by
  1.2 translation.

### C. Slush
- C1 Slush surface patch: floating liquid on the navy water, amber, slight
  sheen, irregular edge like the satellite boom photo's slick. TRANSLATION
  from HIS REFERENCE.
- C2 Slush pool (killed player): pooled slush with tow lines pulling both
  directions. HIS WORDS.
- C3 Slush vacuum assembly: the filed artboard is the spec (central
  canister, ribbed grille, hose below, two 1/4 launcher-thruster cylinders
  on fins). HIS DRAWING. Needs one more state: vacuuming, with the surface
  patch deforming toward the grille. TRANSLATION.
- C4 Gauges: liters, 100/100 and 42/100, monospace on navy. HIS FILE.

### D. Weapons
- D1 Torpedo: from the cutaway reference, firing pin, gyroscope, battery,
  motor, transmission, propeller, high-explosive warhead; drawn in machine
  register, never as the reference's white diagram. HIS REFERENCE for
  anatomy, HIS WORDS for the rules (5 per wage session, Dud Probability,
  Range Accuracy, Deployment Speed).
- D2 Torpedo warning: "Danger: Torpedo incoming", compass point, x/y
  coordinates, red. HIS FILE (Scans mock).
- D3 Player missile and depot rack: 12 around the depot's full
  circumference. HIS WORDS (notebook). OPEN: missiles vs torpedoes is an
  unresolved conflict in `_meta/conflicts.md`; draw both, decide later.

### E. The depot and delivery
- E1 Ejection base depot: floating canister, radio beacon tower, slush
  return valve, missile rack ring. HIS WORDS.
- E2 Delivery station: the Transport build's destination; undesigned in
  his material. TRANSLATION: same canister family as E1, print-register
  signage, so depot and station read as one system.

### F. Rooms and the underground
- F1 Room key card: wide card, print register, left strip marked OAD,
  "ROOM KEY" top line, room ID ("N 0001") beneath, chip rectangle and
  teeth on the bottom edge. HIS DRAWING, two pages.
- F2 Catacomb level plan: stacked clusters of living quarters, one level
  drawn as a seven-hexagon cluster (center plus six), bullet elevator
  shaft at the core. HIS WORDS for the Catacombs and elevator, HIS
  REFERENCE (B-7 plan) for the hex, TRANSLATION for the cluster of seven.
- F3 Bullet elevator: vacuum/magnet shaft, octagonal section with compass
  faces (N, NE) at its base, up arrow. HIS DRAWING (room ID page shaft),
  HIS WORDS (Sketch text).
- F4 Spiral staircase of lockers: tall stack, domed arch base. HIS
  DRAWING.
- F5 Underground cathedral: giant stone interior, the one place stone
  replaces slate; keep the navy shadow so it stays in the world. HIS
  WORDS, register call TRANSLATION.
- F6 Water table and Fancave teleporter door: drawn objects, function
  partly open. HIS DRAWING. Spec on hold until their cards settle.

### G. Interfaces
- G1 HUD: Fuel, Health, Team Status, monospace, navy glass panels (the
  Gameplay page's black UI template is the layout seed). HIS FILE. Layout
  confirmed by the GUI brain dump (`wiki/ref/2026-11-23-gui-brain-dump.png`):
  bars stacked top left, Team Status as three segments, coordinates and
  the torpedo warning on one row, and a square bordered map panel below
  carrying orange shapes, red dots, one green ring, and an NE tag. Marker
  meanings are unlabelled in the mock; do not invent a legend.
- G2 OA event board: light up board, print register frame, red and green
  lamps, grid of annual .02% / monthly .2% / weekly 5% / daily 100% by
  1PM to 6PM, server time note. HIS WORDS and HIS DRAWING.
- G3 Minimap and missile launch UI: bottom right, pinch to zoom. HIS
  WORDS (notebook).

### H. World and lore marks
- H1 OAD mark: circled cross, print register, stamps the room key and
  defense structures. HIS DRAWING.
- H2 Soondays mark: none in his material. OPEN, do not invent a logo;
  placeholder is the title in letterspaced monospace.
- H3 World bosses: fish at 1x and 2x, machine register with print-register
  brass fittings, so bosses read as the world's machines, not animals.
  HIS DRAWING (notebook fish), register call TRANSLATION.
- H4 Vanbrace and wrist inserts: forearm armor, brass fittings on slate,
  medical center upgrade shown as a nicer finish, same silhouette. HIS
  DRAWING and HIS WORDS (cosmetic upgrade).

## 3. Cohesion checks (run on any new image before it files)

1. Register test: machine or print, never both in one asset.
2. Palette test: colors sampled from 1.1 and 1.2 only; slush amber is the
   sole warm liquid color.
3. Silhouette test: the asset reads at gameplay size in flat navy.
4. Kit test: built from 1.4 shapes before any new shape is introduced.
5. Evidence test: the entry it feeds names its grade (his words, his
   drawing, reference, translation) in the zettel card it updates.
