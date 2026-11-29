// U7 probe: close-threshold, randomized layer over the unit.mjs asserts,
// no browser. Loads geometry.js the same way probe-t1.mjs does
// (readFileSync plus eval, globalThis.SubGeo) and tests the real
// SubGeo.closingThreshold against an average gap measured independently
// in the probe: each segment length by Math.hypot, summed in reverse
// buoy order, divided by the segment count, times 0.9, floored at the
// given minThreshold. The unit asserts cover one dense pair and one
// sparse triple only. U7 randomizes over the same function: random
// walk chains of 2 to 40 buoys with segment lengths drawn from dense,
// mid, and sparse regimes so both branches of the max are hit, plus a
// second floor value (10) to prove the floor is the parameter and not
// a hardcoded 30, plus deterministic edge cases (empty, 1 buoy,
// 2 buoys, exact branch boundary neighbors, collinear, duplicate
// points, uniform gaps). Deterministic mulberry32 RNG, seed from
// argv[2] or env SEED, default 20261128, seed printed. 500 random
// cases per group (1000 total) plus 11 edge cases. Pass rule: max
// absolute error 0 within 1e-9px, and the pass is not vacuous: the
// average gaps must span both sides of the 30 / 0.9 boundary
// (33.333px), both the floor branch and the scaled branch must occur,
// and the case sizes must include both 2 and 40 buoys. Prints one
// line per group with case count and max errors, then a verdict line,
// and exits nonzero unless every case passes.
import { readFileSync } from 'node:fs';

const CASES = 500;
const TOL = 1e-9;
const TAU = 2 * Math.PI;
const MIN_N = 2;
const MAX_N = 40;
const FLOOR = 30;
const BOUNDARY = FLOOR / 0.9;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U7 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.closingThreshold !== 'function') {
    console.log('U7 verdict: FAIL (SubGeo.closingThreshold missing)');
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

// Independent average gap: Math.hypot per segment, not the geometry
// module's sqrt(dx*dx + dy*dy), summed in reverse buoy order.
function measuredAvgGap(buoys) {
    if (buoys.length < 2) return 0;
    let total = 0;
    for (let i = buoys.length - 1; i >= 1; i--) {
        total += Math.hypot(buoys[i].x - buoys[i - 1].x, buoys[i].y - buoys[i - 1].y);
    }
    return total / (buoys.length - 1);
}

function expectedThreshold(buoys, floor) {
    return Math.max(floor, measuredAvgGap(buoys) * 0.9);
}

// Random walk chain: segment lengths drawn from one of three regimes
// (dense 2 to 20px, mid 20 to 60px, sparse 50 to 300px) so the average
// gap lands on both sides of the floor boundary.
function randomChain() {
    const n = MIN_N + Math.floor(rng() * (MAX_N - MIN_N + 1));
    const regime = Math.floor(rng() * 3);
    const lo = regime === 0 ? 2 : (regime === 1 ? 20 : 50);
    const hi = regime === 0 ? 20 : (regime === 1 ? 60 : 300);
    const buoys = [{ x: 0, y: 0 }];
    let angle = rng() * TAU;
    for (let i = 1; i < n; i++) {
        const len = lo + rng() * (hi - lo);
        angle += (rng() - 0.5) * Math.PI;
        buoys.push({
            x: buoys[i - 1].x + len * Math.cos(angle),
            y: buoys[i - 1].y + len * Math.sin(angle)
        });
    }
    return buoys;
}

let allOk = true;
let globalMinAvg = Infinity;
let globalMaxAvg = -Infinity;
let globalMinN = Infinity;
let globalMaxN = -Infinity;
let globalFloorHits = 0;
let globalScaledHits = 0;

function runGroup(label, floor) {
    let maxAbsErr = 0;
    let worstCase = -1;
    let floorHits = 0;
    let scaledHits = 0;
    let minAvg = Infinity;
    let maxAvg = -Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    for (let c = 0; c < CASES; c++) {
        const buoys = randomChain();
        const avg = measuredAvgGap(buoys);
        const got = G.closingThreshold(buoys, floor);
        const want = expectedThreshold(buoys, floor);
        const e = Math.abs(got - want);
        if (e > maxAbsErr) { maxAbsErr = e; worstCase = c; }
        if (avg * 0.9 <= floor) floorHits++; else scaledHits++;
        if (avg < minAvg) minAvg = avg;
        if (avg > maxAvg) maxAvg = avg;
        if (buoys.length < minN) minN = buoys.length;
        if (buoys.length > maxN) maxN = buoys.length;
    }
    if (maxAbsErr >= TOL) allOk = false;
    if (floorHits === 0 || scaledHits === 0) {
        console.log('U7 ' + label + ': one branch never hit, floor ' + floorHits + ', scaled ' + scaledHits);
        allOk = false;
    }
    if (minAvg < globalMinAvg) globalMinAvg = minAvg;
    if (maxAvg > globalMaxAvg) globalMaxAvg = maxAvg;
    if (minN < globalMinN) globalMinN = minN;
    if (maxN > globalMaxN) globalMaxN = maxN;
    globalFloorHits += floorHits;
    globalScaledHits += scaledHits;
    console.log(
        'U7 ' + label + ': ' + CASES + ' cases, 2 to 40 buoys' +
        ', max abs err ' + maxAbsErr.toExponential(3) + 'px (worst case ' + worstCase + ')' +
        ', avg gap ' + minAvg.toFixed(3) + 'px to ' + maxAvg.toFixed(3) + 'px' +
        ', floor branch ' + floorHits + ', scaled branch ' + scaledHits
    );
}

// Group 1: game floor 30, the value game.js passes (BUOY_SPACING 20 * 1.5).
runGroup('floor 30', FLOOR);
// Group 2: floor 10, proving the floor is the parameter, not hardcoded.
runGroup('floor 10', 10);

// Group 3: deterministic edge cases, no RNG.
{
    const edges = [
        { label: 'empty', buoys: [], floor: 30, want: 30 },
        { label: 'one buoy', buoys: [{ x: 0, y: 0 }], floor: 30, want: 30 },
        { label: 'two buoys gap 5', buoys: [{ x: 0, y: 0 }, { x: 3, y: 4 }], floor: 30, want: 30 },
        { label: 'two buoys gap 100', buoys: [{ x: 0, y: 0 }, { x: 100, y: 0 }], floor: 30, want: 90 },
        { label: 'avg gap 33 floor wins', buoys: [{ x: 0, y: 0 }, { x: 33, y: 0 }, { x: 66, y: 0 }], floor: 30, want: 30 },
        { label: 'avg gap 34 scaled wins', buoys: [{ x: 0, y: 0 }, { x: 34, y: 0 }, { x: 68, y: 0 }], floor: 30, want: 30.6 },
        { label: 'collinear', buoys: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 30, y: 0 }, { x: 60, y: 0 }], floor: 30, want: 30 },
        { label: 'duplicate points', buoys: [{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }], floor: 30, want: 30 },
        { label: 'uniform gap 20', buoys: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({ x: i * 20, y: 0 })), floor: 30, want: 30 },
        { label: 'uniform gap 50', buoys: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({ x: i * 50, y: 0 })), floor: 30, want: 45 },
        { label: 'two buoys gap 100 floor 10', buoys: [{ x: 0, y: 0 }, { x: 100, y: 0 }], floor: 10, want: 90 },
    ];
    let maxAbsErr = 0;
    let worstLabel = 'none';
    for (const e of edges) {
        const got = G.closingThreshold(e.buoys, e.floor);
        const err = Math.abs(got - e.want);
        if (!Number.isFinite(got) || err >= TOL) {
            console.log('U7 edge case FAIL: ' + e.label + ' got ' + got + ' want ' + e.want + ' err ' + err.toExponential(3) + 'px');
            allOk = false;
        }
        if (err > maxAbsErr) { maxAbsErr = err; worstLabel = e.label; }
    }
    console.log(
        'U7 edge cases: ' + edges.length + ' cases' +
        ', max abs err ' + maxAbsErr.toExponential(3) + 'px (worst ' + worstLabel + ')'
    );
}

// Non-vacuous check: average gaps must span both sides of the
// 33.333px floor boundary, both branches must have occurred, and
// both size extremes 2 and 40 buoys must have occurred.
const spansBoundary = globalMinAvg < BOUNDARY && globalMaxAvg > BOUNDARY;
const notVacuous = spansBoundary && globalFloorHits > 0 && globalScaledHits > 0 &&
    globalMinN === MIN_N && globalMaxN === MAX_N;
if (!notVacuous) allOk = false;
console.log(
    'U7 coverage: avg gap ' + globalMinAvg.toFixed(3) + 'px to ' + globalMaxAvg.toFixed(3) + 'px' +
    ' (boundary ' + BOUNDARY.toFixed(3) + 'px)' +
    ', floor branch ' + globalFloorHits + ', scaled branch ' + globalScaledHits +
    ', buoy counts ' + globalMinN + ' to ' + globalMaxN
);

console.log('U7 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
