// U15 probe: iso skirt hull outline, randomized layer over the
// boat.draw skirt block, no browser. Loads geometry.js the same way
// probe-t1.mjs does (readFileSync plus eval, globalThis.SubGeo) and
// tests the real SubGeo.hullOutline against a literal pentagon built
// independently in the probe. Deterministic mulberry32 RNG, seed from
// argv[2] or env SEED, default 20261128, seed printed. 500 random
// cases: widths 40 to 100, heights 50 to 110, angles 0 to 2pi.
// Assert: (a) rotation preserves each of the 5 edge lengths against
// the unrotated pentagon, max error under 1e-9; (b) signed area
// magnitude preserved under 1e-9; (c) outline stays convex, same
// turn sign on all 5 edge cross products; (d) extrusion direction,
// using SubGeo.toIso as reference: for random points and H in 1 to
// 20, toIso(x+H, y+H) minus toIso(x, y) is exactly (0, H).
// Deterministic edge cases: angle 0 (points equal the literal
// pentagon exactly), angle 2pi, and a square-ish hull. The pass must
// not be vacuous: widths, heights, and angles must span their
// ranges. Prints case counts and max errors, then a verdict line,
// and exits nonzero unless every case passes.
import { readFileSync } from 'node:fs';

const CASES = 500;
const TOL = 1e-9;
const TAU = 2 * Math.PI;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U15 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.hullOutline !== 'function' || typeof G.toIso !== 'function') {
    console.log('U15 verdict: FAIL (SubGeo.hullOutline or toIso missing)');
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

// Literal pentagon, built independently of hullOutline.
function literalPentagon(w, h) {
    return [
        [-w / 2, h / 2],
        [w / 2, h / 2],
        [w / 2, -h / 2 + 20],
        [0, -h / 2],
        [-w / 2, -h / 2 + 20]
    ];
}

function edgeLengths(pts) {
    const lens = [];
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        lens.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    return lens;
}

function signedArea(pts) {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
}

function crossSigns(pts) {
    const signs = [];
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
        const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
        signs.push(cross);
    }
    return signs;
}

let allOk = true;
let minW = Infinity, maxW = -Infinity;
let minH = Infinity, maxH = -Infinity;
let minA = Infinity, maxA = -Infinity;

// Group 1: 500 random cases, checks (a), (b), (c), and (d).
{
    let maxEdgeErr = 0;
    let maxAreaErr = 0;
    let minAbsCross = Infinity;
    let worstCase = -1;
    let extrudeBad = 0;
    for (let c = 0; c < CASES; c++) {
        const w = 40 + rng() * 60;
        const h = 50 + rng() * 60;
        const angle = rng() * TAU;
        if (w < minW) minW = w;
        if (w > maxW) maxW = w;
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
        if (angle < minA) minA = angle;
        if (angle > maxA) maxA = angle;
        const lit = literalPentagon(w, h);
        const out = G.hullOutline(w, h, angle);
        if (!Array.isArray(out) || out.length !== 5) {
            console.log('U15 case ' + c + ': hullOutline did not return 5 points');
            allOk = false;
            continue;
        }
        const litLens = edgeLengths(lit);
        const outLens = edgeLengths(out);
        for (let i = 0; i < 5; i++) {
            const err = Math.abs(outLens[i] - litLens[i]);
            if (err > maxEdgeErr) {
                maxEdgeErr = err;
                worstCase = c;
            }
        }
        const areaErr = Math.abs(Math.abs(signedArea(out)) - Math.abs(signedArea(lit)));
        if (areaErr > maxAreaErr) maxAreaErr = areaErr;
        const crosses = crossSigns(out);
        const firstSign = Math.sign(crosses[0]);
        if (firstSign === 0) {
            console.log('U15 case ' + c + ': zero cross product, degenerate outline');
            allOk = false;
        }
        for (let i = 0; i < 5; i++) {
            if (Math.sign(crosses[i]) !== firstSign) {
                console.log('U15 case ' + c + ': turn sign flips at edge ' + i);
                allOk = false;
            }
            const abs = Math.abs(crosses[i]);
            if (abs < minAbsCross) minAbsCross = abs;
        }
        // (d) extrusion direction: integer test points keep the iso
        // differences exact, so the check is strict equality.
        const x = Math.floor(rng() * 1601) - 800;
        const y = Math.floor(rng() * 1601) - 800;
        const H = 1 + Math.floor(rng() * 20);
        const before = G.toIso(x, y);
        const after = G.toIso(x + H, y + H);
        if (after.sx - before.sx !== 0 || after.sy - before.sy !== H) {
            extrudeBad++;
        }
    }
    if (maxEdgeErr > TOL) allOk = false;
    if (maxAreaErr > TOL) allOk = false;
    if (extrudeBad > 0) allOk = false;
    console.log(
        'U15 random: ' + CASES + ' cases' +
        ', max edge err ' + maxEdgeErr.toExponential(3) + ' (worst case ' + worstCase + ')' +
        ', max area err ' + maxAreaErr.toExponential(3) +
        ', min abs cross ' + minAbsCross.toExponential(3) +
        ', extrude mismatches ' + extrudeBad + '/' + CASES
    );
}

// Group 2: deterministic edge cases, no RNG.
{
    let maxErr = 0;
    let worstLabel = 'none';
    function track(label, err) {
        if (err > maxErr) {
            maxErr = err;
            worstLabel = label;
        }
        if (err > TOL) {
            console.log('U15 edge case FAIL: ' + label + ' err ' + err.toExponential(3));
            allOk = false;
        }
    }
    const w = 80, h = 90;
    const lit = literalPentagon(w, h);
    // Angle 0: points equal the literal pentagon exactly.
    const atZero = G.hullOutline(w, h, 0);
    for (let i = 0; i < 5; i++) {
        if (atZero[i][0] !== lit[i][0] || atZero[i][1] !== lit[i][1]) {
            console.log('U15 edge case FAIL: angle 0 point ' + i + ' not exact');
            allOk = false;
        }
    }
    track('angle 0', 0);
    // Angle 2pi: back to the literal pentagon within tolerance.
    const atTau = G.hullOutline(w, h, TAU);
    for (let i = 0; i < 5; i++) {
        track('angle 2pi point ' + i, Math.hypot(atTau[i][0] - lit[i][0], atTau[i][1] - lit[i][1]));
    }
    // Square-ish hull: w equals h, rotation keeps edges, area, convexity.
    const sq = 80;
    const sqLit = literalPentagon(sq, sq);
    const sqLens = edgeLengths(sqLit);
    const sqArea = Math.abs(signedArea(sqLit));
    for (const angle of [0, Math.PI / 4, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
        const out = G.hullOutline(sq, sq, angle);
        const outLens = edgeLengths(out);
        for (let i = 0; i < 5; i++) {
            track('square angle ' + angle.toFixed(3) + ' edge ' + i, Math.abs(outLens[i] - sqLens[i]));
        }
        track('square angle ' + angle.toFixed(3) + ' area', Math.abs(Math.abs(signedArea(out)) - sqArea));
        const crosses = crossSigns(out);
        const s0 = Math.sign(crosses[0]);
        for (let i = 1; i < 5; i++) {
            if (Math.sign(crosses[i]) !== s0 || s0 === 0) {
                console.log('U15 edge case FAIL: square angle ' + angle.toFixed(3) + ' not convex at edge ' + i);
                allOk = false;
            }
        }
    }
    console.log('U15 edge cases: 3 cases, max err ' + maxErr.toExponential(3) + ' (worst ' + worstLabel + ')');
}

// Non-vacuous check: widths, heights, and angles must span their
// ranges, not cluster in a corner of them.
const wSpan = maxW - minW;
const hSpan = maxH - minH;
const aSpan = maxA - minA;
const notVacuous = wSpan > 50 && hSpan > 50 && aSpan > 6;
if (!notVacuous) allOk = false;
console.log(
    'U15 coverage: widths ' + minW.toFixed(3) + ' to ' + maxW.toFixed(3) +
    ' (span ' + wSpan.toFixed(3) + '), heights ' + minH.toFixed(3) + ' to ' + maxH.toFixed(3) +
    ' (span ' + hSpan.toFixed(3) + '), angles ' + minA.toFixed(3) + ' to ' + maxA.toFixed(3) +
    ' (span ' + aSpan.toFixed(3) + ')'
);

console.log('U15 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
