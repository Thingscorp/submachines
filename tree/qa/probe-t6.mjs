// T6 probe: SubGeo.collisionImpulse momentum, restitution, and no
// tunneling, no browser. Loads geometry.js the same way unit.mjs
// does. Head-on collisions along the x axis only:
// (1) Boat to buoy: a is mass 4 moving at speed s, b is mass 1 at
// rest, restitution 0.35, at speeds s = 0.5, 1.5, 3.0.
// (2) Buoy to buoy: both mass 1, a moving at s, b at rest, same
// speeds and restitution.
// For every case two numbers are checked: total momentum before
// vs after must match within 1e-9, and the restitution ratio (the
// normal relative velocity after the hit divided by minus the
// normal relative velocity before) must equal 0.35 within 5
// percent.
// (3) No tunneling at top speed: the boat-buoy contact distance
// game.js actually uses is 46px. Found in tree/src/game.js in the
// boat-buoy collision detection loop:
//   const collisionDistance = (boat.width / 2) + buoy.radius + 5;
// with boat.width 66 (the boat object literal in game.js, so
// 66 / 2 = 33) and buoy.radius 8 (the Buoy constructor in
// game.js), so 33 + 8 + 5 = 46. The boat at top speed 3px per
// tuned frame moves 1.5px per SIM_DT step (stepScale 0.5, since
// SIM_DT is 1/120 in game.js). The probe asserts that per-step
// travel (1.5px) is less than that contact distance (46px), so a
// head-on pass cannot skip over the contact zone in one step.
// Prints one line per case with momentum error and restitution
// ratio, a tunneling line, then a verdict line, and exits nonzero
// unless every check passes.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.collisionImpulse !== 'function') {
    console.log('T6 verdict: FAIL (SubGeo.collisionImpulse missing)');
    process.exit(1);
}

const RESTITUTION = 0.35;
const SPEEDS = [0.5, 1.5, 3.0];
const MOMENTUM_TOLERANCE = 1e-9;
const RATIO_TOLERANCE = 0.05;
const CONTACT_DISTANCE = 46;
const TOP_SPEED = 3;
const STEP_SCALE = 0.5;
const PER_STEP_TRAVEL = TOP_SPEED * STEP_SCALE;

let allOk = true;

function runCase(label, massA, massB, s) {
    const a = { x: 0, y: 0, vx: s, vy: 0, mass: massA };
    const b = { x: 40, y: 0, vx: 0, vy: 0, mass: massB };
    const momentumBefore = massA * a.vx + massB * b.vx;
    const rvnBefore = b.vx - a.vx;
    const hit = G.collisionImpulse(a, b, RESTITUTION);
    const momentumAfter = massA * hit.a.vx + massB * hit.b.vx;
    const momentumError = Math.abs(momentumAfter - momentumBefore);
    const rvnAfter = hit.b.vx - hit.a.vx;
    const ratio = rvnAfter / (-rvnBefore);
    const momentumOk = momentumError <= MOMENTUM_TOLERANCE;
    const ratioOk = Math.abs(ratio - RESTITUTION) <= RESTITUTION * RATIO_TOLERANCE;
    if (!momentumOk || !ratioOk) allOk = false;
    console.log(
        label + ' s=' + s.toFixed(1) +
        ': momentum error ' + momentumError.toExponential(3) +
        ', restitution ratio ' + ratio.toFixed(6) +
        ' (target ' + RESTITUTION.toFixed(2) + ' within 5 percent)'
    );
}

for (const s of SPEEDS) {
    runCase('boat-buoy (mass 4 vs 1)', 4, 1, s);
}
for (const s of SPEEDS) {
    runCase('buoy-buoy (mass 1 vs 1)', 1, 1, s);
}

const tunnelingOk = PER_STEP_TRAVEL < CONTACT_DISTANCE;
if (!tunnelingOk) allOk = false;
console.log(
    'tunneling: per-step travel ' + PER_STEP_TRAVEL.toFixed(1) +
    'px at top speed ' + TOP_SPEED + 'px per tuned frame (stepScale ' +
    STEP_SCALE + ') vs contact distance ' + CONTACT_DISTANCE +
    'px from game.js: ' + (tunnelingOk ? 'no tunneling' : 'TUNNELING POSSIBLE')
);

console.log('T6 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
