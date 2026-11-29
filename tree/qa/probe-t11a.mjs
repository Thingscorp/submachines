// T11a probe: isometric projection, counted checks, no browser.
// Loads geometry.js the same way unit.mjs does. Runs the origin and
// axis cases as counted checks, checks the unit square diamond is
// 2:1, then sweeps roundtrips over a grid of points (x and y from
// -800 to 800 in steps of 37.5, plus fractional points) in both
// directions, tracking the maximum roundtrip error in px. Prints
// the case count, the max error, and a verdict line. Exits nonzero
// unless all cases pass and the max roundtrip error is within
// 0.001 px.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(src);

const G = globalThis.SubGeo;
if (!G || typeof G.toIso !== 'function' || typeof G.fromIso !== 'function') {
    console.log('T11a cases: 0/1 pass');
    console.log('T11a max roundtrip error: Infinity px');
    console.log('T11a verdict: FAIL (toIso or fromIso is missing)');
    process.exit(1);
}

let total = 0;
let passed = 0;

function check(name, ok) {
    total++;
    if (ok) {
        passed++;
    } else {
        console.log('FAIL ' + name);
    }
}

function close(a, b) {
    return Math.abs(a - b) < 1e-9;
}

// Origin and axis cases, counted.
{
    const o = G.toIso(0, 0);
    check('toIso origin', o.sx === 0 && o.sy === 0);
    const oi = G.fromIso(0, 0);
    check('fromIso origin', oi.x === 0 && oi.y === 0);
    const a = G.toIso(1, 0);
    check('toIso (1, 0) to (1, 0.5)', a.sx === 1 && a.sy === 0.5);
    const b = G.toIso(0, 1);
    check('toIso (0, 1) to (-1, 0.5)', b.sx === -1 && b.sy === 0.5);
    const c = G.toIso(1, 1);
    check('toIso (1, 1) to (0, 1)', c.sx === 0 && c.sy === 1);
    const ai = G.fromIso(1, 0.5);
    check('fromIso (1, 0.5) to (1, 0)', ai.x === 1 && ai.y === 0);
    const bi = G.fromIso(-1, 0.5);
    check('fromIso (-1, 0.5) to (0, 1)', bi.x === 0 && bi.y === 1);
    const ci = G.fromIso(0, 1);
    check('fromIso (0, 1) to (1, 1)', ci.x === 1 && ci.y === 1);
    const width = G.toIso(1, 0).sx - G.toIso(0, 1).sx;
    check('diamond width is 2', width === 2);
    const height = G.toIso(1, 1).sy - G.toIso(0, 0).sy;
    check('diamond height is 1', height === 1);
}

// Roundtrip sweep: grid plus fractional points, both directions.
let maxError = 0;

function sweepPoint(x, y) {
    const s = G.toIso(x, y);
    const back = G.fromIso(s.sx, s.sy);
    const err = Math.hypot(back.x - x, back.y - y);
    if (err > maxError) maxError = err;
    check('roundtrip world (' + x + ', ' + y + ')', close(back.x, x) && close(back.y, y));

    const p = G.fromIso(s.sx, s.sy);
    const backS = G.toIso(p.x, p.y);
    const errS = Math.hypot(backS.sx - s.sx, backS.sy - s.sy);
    if (errS > maxError) maxError = errS;
    check('roundtrip screen (' + s.sx + ', ' + s.sy + ')', close(backS.sx, s.sx) && close(backS.sy, s.sy));
}

for (let x = -800; x <= 800; x += 37.5) {
    for (let y = -800; y <= 800; y += 37.5) {
        sweepPoint(x, y);
    }
}

const fractional = [
    [0.5, 0.25],
    [-123.456, 789.012],
    [37.5, -37.5],
    [0.1, 0.2],
    [-0.75, 1000.125],
    [123.375, -456.625],
    [-800.5, 799.25]
];
for (const [x, y] of fractional) {
    sweepPoint(x, y);
}

const allOk = passed === total && maxError <= 0.001;
console.log('T11a cases: ' + passed + '/' + total + ' pass');
console.log('T11a max roundtrip error: ' + maxError.toExponential(3) + ' px');
console.log('T11a verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
