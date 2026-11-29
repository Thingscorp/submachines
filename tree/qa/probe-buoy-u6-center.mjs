// U6 probe: circle-center, randomized layer over the unit.mjs asserts,
// no browser. Loads geometry.js the same way probe-t1.mjs does
// (readFileSync plus eval, globalThis.SubGeo) and tests the real
// SubGeo.circleCenter against the least-squares circle.
// Group 1 needs no solver at all: the points are generated exactly on
// a known circle, so the least-squares circle of those points is that
// circle and its center is the generating center. Group 2 uses radial
// jitter, so the reference is an independent centered Kasa fit written
// in this probe (mean-subtracted normal equations, Gaussian
// elimination with partial pivoting), not the game code. Group 3 is
// deterministic edge cases, including the documented fallbacks:
// fewer than 3 in-bounds buoys fall back to the centroid, and a
// singular fit (collinear or duplicate points) falls back to the
// centroid too. A centroid control is printed for group 1: the old
// centroid method must miss by over 1px there, proving the probe
// discriminates and the uneven rings are not vacuous.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED,
// default 20261128, seed printed. 500 random cases per group
// (1000 total) plus 9 edge cases. Pass rule: max absolute error
// under 1e-9px in groups 1 and 2, edge cases exact within 1e-9px,
// and the coverage is not vacuous: radii span over 100px, buoy
// counts include both 6 and 40, and the centroid control exceeds 1px.
// Prints one line per group with case count and max errors, then a
// verdict line, and exits nonzero unless every case passes.
import { readFileSync } from 'node:fs';

const CASES = 500;
const TOL = 1e-9;
const TAU = 2 * Math.PI;
const MIN_N = 6;
const MAX_N = 40;
const BOUNDS = { width: 800, height: 600 };

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U6 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.circleCenter !== 'function') {
    console.log('U6 verdict: FAIL (SubGeo.circleCenter missing)');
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

// Independent centered Kasa least-squares circle fit, written for
// this probe. Mean-subtracted coordinates keep the normal equations
// well conditioned; a raw (uncentered) Kasa fit misses 1e-9 on
// these coordinate scales, so centering is load-bearing here.
// Deliberately different arithmetic from the game code: sums are
// accumulated in reverse buoy order and the system is solved by
// Cramer's rule, not Gaussian elimination, so agreement between
// this reference and the game fit is a real cross-check, not the
// same computation run twice. Returns null when the system is
// singular (collinear points).
function probeKasa(buoys) {
    const n = buoys.length;
    let mx = 0, my = 0;
    for (let i = n - 1; i >= 0; i--) { mx += buoys[i].x; my += buoys[i].y; }
    mx /= n;
    my /= n;
    let sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0, sx = 0, sy = 0;
    for (let i = n - 1; i >= 0; i--) {
        const x = buoys[i].x - mx, y = buoys[i].y - my, z = x * x + y * y;
        sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        sxz += x * z; syz += y * z; sz += z;
    }
    // Cramer's rule for [sxx sxy sx; sxy syy sy; sx sy n] [D;E;F] = [-sxz;-syz;-sz].
    const det3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const a = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]];
    const b = [-sxz, -syz, -sz];
    const det = det3(a);
    const scale = Math.max(1, sxx + syy);
    if (Math.abs(det) <= 1e-12 * scale * scale * scale) return null;
    const dCol = [[b[0], sxy, sx], [b[1], syy, sy], [b[2], sy, n]];
    const eCol = [[sxx, b[0], sx], [sxy, b[1], sy], [sx, b[2], n]];
    const d = det3(dCol) / det;
    const e = det3(eCol) / det;
    return { x: mx - d / 2, y: my - e / 2 };
}

// Centroid control: the mean of the in-bounds buoys, computed here
// in the probe, never from the game code.
function probeCentroid(buoys) {
    let sx = 0, sy = 0, count = 0;
    for (const p of buoys) {
        if (p.x >= 0 && p.x <= BOUNDS.width && p.y >= 0 && p.y <= BOUNDS.height) {
            sx += p.x; sy += p.y; count++;
        }
    }
    if (count === 0) return { x: BOUNDS.width / 2, y: BOUNDS.height / 2 };
    return { x: sx / count, y: sy / count };
}

function err(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

// Sorted random angle gaps that sum to 2pi, so the ring winds once
// around the center with uneven spacing, like probe-u5.
function ringAngles(n) {
    const gaps = [];
    let gapSum = 0;
    for (let i = 0; i < n; i++) {
        const g = 0.2 + rng() * 2;
        gaps.push(g);
        gapSum += g;
    }
    const angles = [];
    let angle = rng() * TAU;
    for (let i = 0; i < n; i++) {
        angle += gaps[i] / gapSum * TAU;
        angles.push(angle);
    }
    return angles;
}

let allOk = true;
let globalMinRadius = Infinity;
let globalMaxRadius = -Infinity;
let globalMinN = Infinity;
let globalMaxN = -Infinity;

// Group 1: random exact rings, 6 to 40 buoys, uneven angles.
// Reference is the generating center: points exactly on a circle
// have that circle as their least-squares circle.
{
    let maxAbsErr = 0;
    let maxCentroidErr = 0;
    let worstCase = -1;
    for (let c = 0; c < CASES; c++) {
        const n = MIN_N + Math.floor(rng() * (MAX_N - MIN_N + 1));
        const baseR = 10 + rng() * 190;
        const cx = baseR + 10 + rng() * (BOUNDS.width - 2 * baseR - 20);
        const cy = baseR + 10 + rng() * (BOUNDS.height - 2 * baseR - 20);
        const angles = ringAngles(n);
        const buoys = angles.map(a => ({ x: cx + baseR * Math.cos(a), y: cy + baseR * Math.sin(a) }));
        const got = G.circleCenter(buoys, BOUNDS);
        const e = err(got, { x: cx, y: cy });
        if (e > maxAbsErr) { maxAbsErr = e; worstCase = c; }
        const ce = err(probeCentroid(buoys), { x: cx, y: cy });
        if (ce > maxCentroidErr) maxCentroidErr = ce;
        if (baseR < globalMinRadius) globalMinRadius = baseR;
        if (baseR > globalMaxRadius) globalMaxRadius = baseR;
        if (n < globalMinN) globalMinN = n;
        if (n > globalMaxN) globalMaxN = n;
    }
    const groupOk = maxAbsErr < TOL;
    if (!groupOk) allOk = false;
    console.log(
        'U6 exact rings: ' + CASES + ' cases, 6 to 40 buoys' +
        ', max abs err ' + maxAbsErr.toExponential(3) + 'px (worst case ' + worstCase + ')' +
        ', centroid control max err ' + maxCentroidErr.toExponential(3) + 'px'
    );
    if (maxCentroidErr <= 1) {
        console.log('U6 exact rings: control failed, centroid err under 1px, probe is vacuous');
        allOk = false;
    }
}

// Group 2: random jittered rings, 6 to 40 buoys, per-buoy radial
// jitter 0.5x to 1.5x. Reference is the probe Kasa fit above.
{
    let maxAbsErr = 0;
    let worstCase = -1;
    let singular = 0;
    for (let c = 0; c < CASES; c++) {
        const n = MIN_N + Math.floor(rng() * (MAX_N - MIN_N + 1));
        const baseR = 20 + rng() * 110;
        const maxR = baseR * 1.5;
        const cx = maxR + 10 + rng() * (BOUNDS.width - 2 * maxR - 20);
        const cy = maxR + 10 + rng() * (BOUNDS.height - 2 * maxR - 20);
        const angles = ringAngles(n);
        const buoys = angles.map(a => {
            const r = baseR * (0.5 + rng());
            return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
        });
        const ref = probeKasa(buoys);
        if (ref === null) { singular++; continue; }
        const got = G.circleCenter(buoys, BOUNDS);
        const e = err(got, ref);
        if (e > maxAbsErr) { maxAbsErr = e; worstCase = c; }
        if (baseR < globalMinRadius) globalMinRadius = baseR;
        if (baseR > globalMaxRadius) globalMaxRadius = baseR;
        if (n < globalMinN) globalMinN = n;
        if (n > globalMaxN) globalMaxN = n;
    }
    const groupOk = maxAbsErr < TOL && singular === 0;
    if (!groupOk) allOk = false;
    console.log(
        'U6 jittered rings: ' + CASES + ' cases, 6 to 40 buoys' +
        ', max abs err vs probe Kasa ' + maxAbsErr.toExponential(3) + 'px (worst case ' + worstCase + ')' +
        ', singular refs ' + singular
    );
}

// Group 3: deterministic edge cases, no RNG.
{
    const center = { x: 400, y: 300 };
    const edges = [
        { label: 'empty', buoys: [], want: center },
        { label: 'all off screen', buoys: [{ x: -10, y: -10 }], want: center },
        { label: 'one in bounds', buoys: [{ x: -10, y: -10 }, { x: 100, y: 100 }, { x: 900, y: 700 }], want: { x: 100, y: 100 } },
        { label: 'two points midpoint', buoys: [{ x: 0, y: 0 }, { x: 30, y: 40 }], want: { x: 15, y: 20 } },
        { label: 'collinear fallback centroid', buoys: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 30, y: 0 }, { x: 60, y: 0 }], want: { x: 25, y: 0 } },
        { label: 'duplicate fallback centroid', buoys: [{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 5 }], want: { x: 10, y: 5 } },
        { label: 'uniform ring', buoys: [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ x: 400 + 100 * Math.cos(i * TAU / 8), y: 300 + 100 * Math.sin(i * TAU / 8) })), want: center },
        { label: 'three points on circle', buoys: [0, 2.1, 4.2].map(a => ({ x: 300 + 80 * Math.cos(a), y: 250 + 80 * Math.sin(a) })), want: { x: 300, y: 250 } },
        { label: 'one buoy off screen', buoys: [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ x: 400 + 100 * Math.cos(i * TAU / 8), y: 300 + 100 * Math.sin(i * TAU / 8) })).map((p, i) => (i === 0 ? { x: -50, y: -50 } : p)), want: center },
    ];
    let maxAbsErr = 0;
    let worstLabel = 'none';
    for (const e of edges) {
        const got = G.circleCenter(e.buoys, BOUNDS);
        const e2 = err(got, e.want);
        if (!Number.isFinite(got.x) || !Number.isFinite(got.y) || e2 >= TOL) {
            console.log('U6 edge case FAIL: ' + e.label + ' got (' + got.x + ', ' + got.y + ') want (' + e.want.x + ', ' + e.want.y + ') err ' + e2.toExponential(3) + 'px');
            allOk = false;
        }
        if (e2 > maxAbsErr) { maxAbsErr = e2; worstLabel = e.label; }
    }
    console.log(
        'U6 edge cases: ' + edges.length + ' cases' +
        ', max abs err ' + maxAbsErr.toExponential(3) + 'px (worst ' + worstLabel + ')'
    );
}

// Non-vacuous check: radii must span over 100px and both size
// extremes 6 and 40 buoys must have occurred.
const span = globalMaxRadius - globalMinRadius;
const notVacuous = span > 100 && globalMinN === MIN_N && globalMaxN === MAX_N;
if (!notVacuous) allOk = false;
console.log(
    'U6 coverage: base radius ' + globalMinRadius.toFixed(3) + 'px to ' + globalMaxRadius.toFixed(3) + 'px (span ' + span.toFixed(3) + 'px)' +
    ', buoy counts ' + globalMinN + ' to ' + globalMaxN
);

console.log('U6 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
