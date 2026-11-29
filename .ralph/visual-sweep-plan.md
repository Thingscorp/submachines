# Visual sweep (owner order 2026-11-28: infrastructure first,
visuals afterward). The buoy loop is done; this sweep is the
afterward. Parked, not dropped.

## Scope
Everything visual the loop and the day's work touched,
except Astryx tokens (owner correction 2026-11-28: Astryx
tokens is not part of this task; out of the sweep, out of
the loop; the tokens commit stays station-only and unpushed):
- Perspective toggle: iso and top-down, T key, HUD View word
- Bob in sim time (W2), wake (W3), ripples (W4): motion must
  look identical to before, deterministic, no visual regression
- Kasa circle center (U6), settle radius fix (U9), tow 16
  iterations (U11): ring shape, settle behavior, tow look
- Cannon aim in both perspectives, chain colors, HUD text

## Method
Engine-read screenshots at 390 and 1440, both perspectives,
plus short live captures of bob/wake/ripple motion. Compare
against the pre-loop shots in tree/qa/shots/ (iso-1440,
iso-390, persp-*-*.png). No screenshot or render-read gates
were used inside the loop; they belong here.

## Pass rule
No overflow, no overlap, no unreadable text at either width,
in either perspective. Motion reads as before. One defect per
cycle, with the screenshot as evidence. Station commits only,
no push without Russ. Stop condition: two consecutive full
sweeps clean, second on a fresh page load, zero defects.
