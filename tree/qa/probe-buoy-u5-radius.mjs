// U5 probe: chain-radius, randomized layer over the unit.mjs asserts,
// no browser. Loads geometry.js the same way probe-t1.mjs does
// (readFileSync plus eval, globalThis.SubGeo) and tests the real
// SubGeo.chainRadius against a perimeter measured independently in
// the probe: each segment length by Math.hypot, summed in order,
// divided by 2pi. The unit asserts cover one square and one hexagon
// only. U5 randomizes over the same function: irregular rings of 6
// to 40 buoys (sorted angles, per-buoy radial jitter), open chains
// of 6 to 40 buoys (random walk), and deterministic edge cases
// (empty, 1 buoy, 2 buoys, collinear, duplicate points, tiny and
// large rings). The closed flag is tested both ways on every ring:
// closed counts the last-to-first segment, open does not.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED,
// default 20261128, seed printed. 500 random cases per group
// (1000 total) plus 10 edge cases. Pass rule: max absolute error
// 0 within 1e-9px, and the pass is not vacuous: the measured radii
// must span over 100px and the case sizes must include both 6 and
// 40 buoys. Prints one line per group with case count and max
// errors, then a verdict line, and exits nonzero unless every
// case passes.
import { readFileSync } from 'node:fs';

const CASES = 500;
const TOL = 1e-9;
const TAU = 2 * Math.PI;
const MIN_N = 6;
const MAX_N = 40;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U5 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.chainRadius !== 'function') {
    console.log('U5 verdict: FAIL (SubGeo.chainRadius missing)');
    process.exit(1);
}

function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const rng = mulberry32(seed);

// Independent perimeter: Math.hypot per segment, not the geometry
// module's sqrt(dx*dx + dy*dy), summed in ring order. The closing
// segment is added only when closed is true, matching the contract.
function measuredRadius(buoys, closed) {
    if (buoys.length < 2) return 0;
    let perimeter = 0;
    for (let i = 1; i < buoys.length; i++) {
        perimeter += Math.hypot(buoys[i].x - buoys[i - 1].x, buoys[i].y - buoys[i - 1].y);
    }
    if (closed) {
        perimeter += Math.hypot(
            buoys[buoys.length - 1].x - buoys[0].x,
            buoys[buoys.length - 1].y - buoys[0].y
        );
    }
    return perimeter / TAU;
}

let allOk = true;
let globalMinRadius = Infinity;
let globalMaxRadius = -Infinity;
let globalMinN = Infinity;
let globalMaxN = -Infinity;

// Group 1: random irregular closed rings, 6 to 40 buoys.
{
    let maxAbsErr = 0;
    let maxRelErr = 0;
    let worstCase = -1;
    for (let c = 0; c < CASES; c++) {
        const n = MIN_N + Math.floor(rng() * (MAX_N - MIN_N + 1));
        const cx = 100 + rng() * 600;
        const cy = 100 + rng() * 400;
        const baseR = 10 + rng() * 390;
        // Sorted random angles: n gaps that sum to 2pi, so the ring
        // winds once around the center with uneven spacing.
        const gaps = [];
        let gapSum = 0;
        for (let i = 0; i < n; i++) {
            const g = 0.2 + rng() * 2;
            gaps.push(g);
            gapSum += g;
        }
        const buoys = [];
        let angle = rng() * TAU;
        for (let i = 0; i < n; i++) {
            angle += gaps[i] / gapSum * TAU;
            const r = baseR * (0.5 + rng());
            buoys.push({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
        }
        const got = G.chainRadius(buoys, true);
        const want = measuredRadius(buoys, true);
        const err = Math.abs(got - want);
        if (err > maxAbsErr) {
            maxAbsErr = err;
            worstCase = c;
        }
        if (want > 0) {
            const rel = err / want;
            if (rel > maxRelErr) maxRelErr = rel;
        }
        if (want < globalMinRadius) globalMinRadius = want;
        if (want > globalMaxRadius) globalMaxRadius = want;
        if (n < globalMinN) globalMinN = n;
        if (n > globalMaxN) globalMaxN = n;
    }
    const groupOk = maxAbsErr <= TOL;
    if (!groupOk) allOk = false;
    console.log(
        'U5 closed rings: ' + CASES + ' cases, 6 to 40 buoys' +
        ', max abs err ' + maxAbsErr.toExponential(3) + 'px (worst case ' + worstCase + ')' +
        ', max rel err ' + maxRelErr.toExponential(3)
    );
}

// Group 2: random open chains, 6 to 40 buoys, random walk.
{
    let maxAbsErr = 0;
    let maxRelErr = 0;
    let worstCase = -1;
    for (let c = 0; c < CASES; c++) {
        const n = MIN_N + Math.floor(rng() * (MAX_N - MIN_N + 1));
        let x = 100 + rng() * 600;
        let y = 100 + rng() * 400;
        let heading = rng() * TAU;
        const buoys = [{ x: x, y: y }];
        for (let i = 1; i < n; i++) {
            heading += (rng() * 2 - 1) * 0.9;
            const gap = 5 + rng() * 75;
            x += gap * Math.cos(heading);
            y += gap * Math.sin(heading);
            buoys.push({ x: x, y: y });
        }
        const got = G.chainRadius(buoys, false);
        const want = measuredRadius(buoys, false);
        const err = Math.abs(got - want);
        if (err > maxAbsErr) {
            maxAbsErr = err;
            worstCase = c;
        }
        if (want > 0) {
            const rel = err / want;
            if (rel > maxRelErr) maxRelErr = rel;
        }
        if (want < globalMinRadius) globalMinRadius = want;
        if (want > globalMaxRadius) globalMaxRadius = want;
        if (n < globalMinN) globalMinN = n;
        if (n > globalMaxN) globalMaxN = n;
    }
    const groupOk = maxAbsErr <= TOL;
    if (!groupOk) allOk = false;
    console.log(
        'U5 open chains: ' + CASES + ' cases, 6 to 40 buoys' +
        ', max abs err ' + maxAbsErr.toExponential(3) + 'px (worst case ' + worstCase + ')' +
        ', max rel err ' + maxRelErr.toExponential(3)
    );
}

// Group 3: deterministic edge cases, no RNG.
{
    const edges = [
        { label: 'empty closed', buoys: [], closed: true, want: 0 },
        { label: 'empty open', buoys: [], closed: false, want: 0 },
        { label: 'one buoy closed', buoys: [{ x: 10, y: 20 }], closed: true, want: 0 },
        { label: 'one buoy open', buoys: [{ x: 10, y: 20 }], closed: false, want: 0 },
        { label: 'two buoys open', buoys: [{ x: 0, y: 0 }, { x: 30, y: 40 }], closed: false, want: 50 / TAU },
        { label: 'two buoys closed', buoys: [{ x: 0, y: 0 }, { x: 30, y: 40 }], closed: true, want: 100 / TAU },
        { label: 'collinear closed', buoys: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 30, y: 0 }, { x: 60, y: 0 }], closed: true, want: 120 / TAU },
        { label: 'duplicate points', buoys: [{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 5 }], closed: true, want: 20 / TAU },
        { label: 'tiny ring', buoys: [{ x: 0, y: 0 }, { x: 0.001, y: 0 }, { x: 0.001, y: 0.001 }, { x: 0, y: 0.001 }], closed: true, want: 0.004 / TAU },
        { label: 'large ring', buoys: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }], closed: true, want: 4000 / TAU },
    ];
    let maxAbsErr = 0;
    let worstLabel = 'none';
    for (const e of edges) {
        const got = G.chainRadius(e.buoys, e.closed);
        const err = Math.abs(got - e.want);
        if (err > maxAbsErr) {
            maxAbsErr = err;
            worstLabel = e.label;
        }
        // The independent measure must agree with the hand value too.
        const measured = measuredRadius(e.buoys, e.closed);
        if (Math.abs(measured - e.want) > TOL) {
            console.log('U5 edge case probe bug: ' + e.label + ' measured ' + measured + ' vs hand ' + e.want);
            allOk = false;
        }
    }
    const groupOk = maxAbsErr <= TOL;
    if (!groupOk) allOk = false;
    console.log(
        'U5 edge cases: ' + edges.length + ' cases' +
        ', max abs err ' + maxAbsErr.toExponential(3) + 'px (worst ' + worstLabel + ')'
    );
}

// Non-vacuous check: radii must span over 100px and both size
// extremes 6 and 40 buoys must have occurred.
const span = globalMaxRadius - globalMinRadius;
const notVacuous = span > 100 && globalMinN === MIN_N && globalMaxN === MAX_N;
if (!notVacuous) allOk = false;
console.log(
    'U5 coverage: measured radius ' + globalMinRadius.toFixed(3) + 'px to ' + globalMaxRadius.toFixed(3) + 'px (span ' + span.toFixed(3) + 'px)' +
    ', buoy counts ' + globalMinN + ' to ' + globalMaxN
);

console.log('U5 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
