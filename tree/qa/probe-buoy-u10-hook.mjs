// U10 probe: hook-detect, randomized layer over the unit.mjs asserts,
// no browser. Loads geometry.js the same way probe-t1.mjs does
// (readFileSync plus eval, globalThis.SubGeo) and tests the real
// SubGeo.isInsideChain against an independent brute-force reference:
// the winding number (nonzero means inside) for the polygon part,
// plus the 45px margin measured with Math.hypot, not the module's
// sqrt of dx squared plus dy squared. The winding number is a
// different algorithm from the game's ray-cast crossing count, so
// agreement is a real cross-check, not a copy of the same code.
// The unit asserts cover one square only. U10 randomizes over the
// same function: irregular rings of 6 to 40 buoys (sorted angles,
// per-buoy radial jitter), convex rings, random test points, and
// margin probes placed at controlled distances from a vertex.
// Points that sit on a polygon edge (within 1e-6px of any segment)
// or within 1e-6px of the 45px margin boundary are skipped, because
// on-edge and on-boundary verdicts are convention, not geometry.
// Deterministic mulberry32 RNG, seed from argv[2] or env SEED,
// default 20261128, seed printed. Pass rule: mismatches 0 in every
// group, and the pass is not vacuous: both inside and outside
// outcomes occur in each random group, margin-decided cases occur,
// and buoy counts 6 and 40 both occur. Prints one line per group
// with case count and mismatch count, then a verdict line, and
// exits nonzero unless every case passes.
import { readFileSync } from 'node:fs';

const CASES = 500;
const POINTS_PER_RING = 10;
const MARGIN_PROBES_PER_RING = 8;
const RING_MARGIN = 45;
const TAU = 2 * Math.PI;
const MIN_N = 6;
const MAX_N = 40;
const EDGE_SKIP = 1e-6;
const MARGIN_SKIP = 1e-6;

const seedArg = process.argv[2] !== undefined ? Number(process.argv[2]) : (process.env.SEED !== undefined ? Number(process.env.SEED) : 20261128);
const seed = Number.isFinite(seedArg) ? Math.floor(seedArg) >>> 0 : 20261128;
console.log('U10 seed: ' + seed);

const geoSrc = readFileSync(new URL('../src/geometry.js', import.meta.url), 'utf8');
eval(geoSrc);

const G = globalThis.SubGeo;
if (!G || typeof G.isInsideChain !== 'function') {
    console.log('U10 verdict: FAIL (SubGeo.isInsideChain missing)');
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

// Independent reference, part 1: winding number. A point winds
// around a simple polygon a nonzero number of times exactly when
// it is inside. Written from the standard upward and downward
// crossing form, with isLeft as the cross product sign.
function isLeft(x0, y0, x1, y1, x2, y2) {
    return (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
}
function windingNumber(pt, poly) {
    let wn = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, yi = poly[i].y;
        const xj = poly[j].x, yj = poly[j].y;
        if (yj <= pt.y) {
            if (yi > pt.y && isLeft(xj, yj, xi, yi, pt.x, pt.y) > 0) wn++;
        } else {
            if (yi <= pt.y && isLeft(xj, yj, xi, yi, pt.x, pt.y) < 0) wn--;
        }
    }
    return wn;
}

// Distance from a point to a segment, for the on-edge skip band.
function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = 0;
    if (len2 !== 0) t = ((px - ax) * dx + (py - ay) * dy) / len2;
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Independent reference, part 2: the margin. Returns true when the
// point is within 45px of any buoy, false when it is outside the
// margin, and null when it sits on the margin boundary (skip).
// Returns null also when the point sits on a polygon edge.
function expectedInside(pt, poly) {
    let minD = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const d = Math.hypot(pt.x - poly[i].x, pt.y - poly[i].y);
        if (d < minD) minD = d;
    }
    if (Math.abs(minD - RING_MARGIN) < MARGIN_SKIP) return null;
    if (minD < RING_MARGIN) return true;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        if (distToSegment(pt.x, pt.y, poly[j].x, poly[j].y, poly[i].x, poly[i].y) < EDGE_SKIP) return null;
    }
    return windingNumber(pt, poly) !== 0;
}

// Is the point inside by the margin alone (outside the polygon)?
// Used only for coverage counts, never for the verdict.
function marginDecided(pt, poly) {
    let minD = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const d = Math.hypot(pt.x - poly[i].x, pt.y - poly[i].y);
        if (d < minD) minD = d;
    }
    return minD < RING_MARGIN && windingNumber(pt, poly) === 0;
}

// Random ring: n sorted angles that sum to 2pi, so the polygon
// winds once around its center with uneven spacing, plus per-buoy
// radial jitter. jitterLo 0.5 gives irregular star-shaped rings,
// jitterLo 0.9 gives near-convex rings. Returns the buoys, the
// center, and the base radius.
function randomRing(jitterLo) {
    const n = MIN_N + Math.floor(rng() * (MAX_N - MIN_N + 1));
    const cx = 100 + rng() * 600;
    const cy = 100 + rng() * 400;
    const baseR = 40 + rng() * 160;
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
        const r = baseR * (jitterLo + rng() * (1.5 - jitterLo));
        buoys.push({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
    }
    return { buoys: buoys, cx: cx, cy: cy, baseR: baseR };
}

let allOk = true;
let globalMinN = Infinity;
let globalMaxN = -Infinity;

function noteN(n) {
    if (n < globalMinN) globalMinN = n;
    if (n > globalMaxN) globalMaxN = n;
}

// Group 1: irregular rings, 500 rings, 10 test points each. Eight
// points are uniform in the ring bounding box expanded by 80px,
// two are near the center (inside by construction for a
// star-shaped ring), so both outcomes occur by design.
{
    let mismatches = 0;
    let checks = 0;
    let skipped = 0;
    let insides = 0;
    let outsides = 0;
    let marginFlips = 0;
    let worstCase = -1;
    for (let c = 0; c < CASES; c++) {
        const ring = randomRing(0.5);
        const buoys = ring.buoys;
        noteN(buoys.length);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const b of buoys) {
            if (b.x < minX) minX = b.x;
            if (b.x > maxX) maxX = b.x;
            if (b.y < minY) minY = b.y;
            if (b.y > maxY) maxY = b.y;
        }
        for (let p = 0; p < POINTS_PER_RING; p++) {
            let pt;
            if (p < 8) {
                pt = {
                    x: minX - 80 + rng() * (maxX - minX + 160),
                    y: minY - 80 + rng() * (maxY - minY + 160)
                };
            } else {
                pt = {
                    x: ring.cx + (rng() - 0.5) * ring.baseR * 0.4,
                    y: ring.cy + (rng() - 0.5) * ring.baseR * 0.4
                };
            }
            const want = expectedInside(pt, buoys);
            if (want === null) { skipped++; continue; }
            checks++;
            const got = G.isInsideChain(pt, buoys);
            if (got !== want) {
                mismatches++;
                if (worstCase < 0) worstCase = c;
            }
            if (want) insides++; else outsides++;
            if (want && marginDecided(pt, buoys)) marginFlips++;
        }
    }
    if (mismatches !== 0) allOk = false;
    if (insides === 0 || outsides === 0) {
        console.log('U10 irregular rings: one outcome never occurred, insides ' + insides + ', outsides ' + outsides);
        allOk = false;
    }
    if (marginFlips === 0) {
        console.log('U10 irregular rings: no margin-decided inside case occurred');
        allOk = false;
    }
    console.log(
        'U10 irregular rings: ' + CASES + ' rings x ' + POINTS_PER_RING + ' points, ' + checks + ' checked' +
        ', mismatches ' + mismatches + (worstCase >= 0 ? ' (first ring ' + worstCase + ')' : '') +
        ', insides ' + insides + ', outsides ' + outsides +
        ', margin-decided insides ' + marginFlips +
        ', skipped on-edge or on-margin ' + skipped
    );
}

// Group 2: near-convex rings, same point mix, tighter jitter.
{
    let mismatches = 0;
    let checks = 0;
    let skipped = 0;
    let insides = 0;
    let outsides = 0;
    let marginFlips = 0;
    let worstCase = -1;
    for (let c = 0; c < CASES; c++) {
        const ring = randomRing(0.9);
        const buoys = ring.buoys;
        noteN(buoys.length);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const b of buoys) {
            if (b.x < minX) minX = b.x;
            if (b.x > maxX) maxX = b.x;
            if (b.y < minY) minY = b.y;
            if (b.y > maxY) maxY = b.y;
        }
        for (let p = 0; p < POINTS_PER_RING; p++) {
            let pt;
            if (p < 8) {
                pt = {
                    x: minX - 80 + rng() * (maxX - minX + 160),
                    y: minY - 80 + rng() * (maxY - minY + 160)
                };
            } else {
                pt = {
                    x: ring.cx + (rng() - 0.5) * ring.baseR * 0.4,
                    y: ring.cy + (rng() - 0.5) * ring.baseR * 0.4
                };
            }
            const want = expectedInside(pt, buoys);
            if (want === null) { skipped++; continue; }
            checks++;
            const got = G.isInsideChain(pt, buoys);
            if (got !== want) {
                mismatches++;
                if (worstCase < 0) worstCase = c;
            }
            if (want) insides++; else outsides++;
            if (want && marginDecided(pt, buoys)) marginFlips++;
        }
    }
    if (mismatches !== 0) allOk = false;
    if (insides === 0 || outsides === 0) {
        console.log('U10 near-convex rings: one outcome never occurred, insides ' + insides + ', outsides ' + outsides);
        allOk = false;
    }
    if (marginFlips === 0) {
        console.log('U10 near-convex rings: no margin-decided inside case occurred');
        allOk = false;
    }
    console.log(
        'U10 near-convex rings: ' + CASES + ' rings x ' + POINTS_PER_RING + ' points, ' + checks + ' checked' +
        ', mismatches ' + mismatches + (worstCase >= 0 ? ' (first ring ' + worstCase + ')' : '') +
        ', insides ' + insides + ', outsides ' + outsides +
        ', margin-decided insides ' + marginFlips +
        ', skipped on-edge or on-margin ' + skipped
    );
}

// Group 3: margin probes. For each ring, pick a random vertex and
// place a point at a controlled distance from it in a random
// direction: regime 0 is inside the margin (0 to 44px), regime 1
// is outside it (46 to 120px), regime 2 is near the boundary
// (44 to 46px, outside the 1e-6px skip band). The point may land
// inside or outside the polygon; the reference covers both.
{
    let mismatches = 0;
    let checks = 0;
    let skipped = 0;
    let insides = 0;
    let outsides = 0;
    let marginFlips = 0;
    let nearBoundary = 0;
    let worstCase = -1;
    for (let c = 0; c < CASES; c++) {
        const ring = randomRing(0.5);
        const buoys = ring.buoys;
        noteN(buoys.length);
        for (let p = 0; p < MARGIN_PROBES_PER_RING; p++) {
            const v = buoys[Math.floor(rng() * buoys.length)];
            const regime = Math.floor(rng() * 3);
            let d;
            if (regime === 0) d = rng() * 44;
            else if (regime === 1) d = 46 + rng() * 74;
            else d = 44 + rng() * 2;
            const a = rng() * TAU;
            const pt = { x: v.x + d * Math.cos(a), y: v.y + d * Math.sin(a) };
            const want = expectedInside(pt, buoys);
            if (want === null) { skipped++; continue; }
            checks++;
            const got = G.isInsideChain(pt, buoys);
            if (got !== want) {
                mismatches++;
                if (worstCase < 0) worstCase = c;
            }
            if (want) insides++; else outsides++;
            if (want && marginDecided(pt, buoys)) marginFlips++;
            if (regime === 2) nearBoundary++;
        }
    }
    if (mismatches !== 0) allOk = false;
    if (insides === 0 || outsides === 0) {
        console.log('U10 margin probes: one outcome never occurred, insides ' + insides + ', outsides ' + outsides);
        allOk = false;
    }
    if (marginFlips === 0 || nearBoundary === 0) {
        console.log('U10 margin probes: margin coverage missing, margin-decided ' + marginFlips + ', near-boundary ' + nearBoundary);
        allOk = false;
    }
    console.log(
        'U10 margin probes: ' + CASES + ' rings x ' + MARGIN_PROBES_PER_RING + ' probes, ' + checks + ' checked' +
        ', mismatches ' + mismatches + (worstCase >= 0 ? ' (first ring ' + worstCase + ')' : '') +
        ', insides ' + insides + ', outsides ' + outsides +
        ', margin-decided insides ' + marginFlips +
        ', near-boundary (44 to 46px) ' + nearBoundary +
        ', skipped on-edge or on-margin ' + skipped
    );
}

// Group 4: deterministic edge cases, no RNG. Hand wants are
// checked against the independent reference too: a reference
// that disagrees with the hand want is a probe bug, not a pass.
{
    const square = [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
        { x: 200, y: 200 },
        { x: 100, y: 200 },
    ];
    const triangle = [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
        { x: 150, y: 260 },
    ];
    const chevron = [
        { x: 100, y: 100 },
        { x: 300, y: 100 },
        { x: 300, y: 200 },
        { x: 200, y: 150 },
        { x: 100, y: 200 },
    ];
    const pair = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const edges = [
        { label: 'square center', pt: { x: 150, y: 150 }, buoys: square, want: true },
        { label: 'square far outside', pt: { x: 500, y: 500 }, buoys: square, want: false },
        { label: 'square on ring 39px from vertex', pt: { x: 100, y: 61 }, buoys: square, want: true },
        { label: 'square 60px past vertex', pt: { x: 100, y: 40 }, buoys: square, want: false },
        { label: 'square exactly 45px from vertex, strict margin', pt: { x: 100, y: 55 }, buoys: square, want: false },
        { label: 'square 44px from vertex', pt: { x: 100, y: 56 }, buoys: square, want: true },
        { label: 'square 46px from vertex', pt: { x: 100, y: 54 }, buoys: square, want: false },
        { label: 'square on vertex', pt: { x: 100, y: 100 }, buoys: square, want: true },
        { label: 'square outside east, 50px from vertex', pt: { x: 250, y: 150 }, buoys: square, want: false },
        { label: 'square point on vertex y ray, outside', pt: { x: 250, y: 100 }, buoys: square, want: false },
        { label: 'square inside near top edge, 63px from vertices', pt: { x: 145, y: 145 }, buoys: square, want: true },
        { label: 'triangle centroid', pt: { x: 150, y: 86 }, buoys: triangle, want: true },
        { label: 'triangle below base, outside', pt: { x: 150, y: -10 }, buoys: triangle, want: false },
        { label: 'triangle below base, 44px past vertex x', pt: { x: -44, y: 0 }, buoys: triangle, want: true },
        { label: 'triangle below base, 46px past vertex x', pt: { x: -46, y: 0 }, buoys: triangle, want: false },
        { label: 'chevron inside right lobe', pt: { x: 250, y: 150 }, buoys: chevron, want: true },
        { label: 'chevron outside below the notch', pt: { x: 150, y: 190 }, buoys: chevron, want: false },
        { label: 'chevron on the notch vertex, margin', pt: { x: 200, y: 150 }, buoys: chevron, want: true },
        { label: 'empty chain', pt: { x: 150, y: 150 }, buoys: [], want: false },
        { label: 'one buoy, 44px away', pt: { x: 44, y: 0 }, buoys: [{ x: 0, y: 0 }], want: true },
        { label: 'one buoy, 46px away', pt: { x: 46, y: 0 }, buoys: [{ x: 0, y: 0 }], want: false },
        { label: 'one buoy, exactly 45px away', pt: { x: 45, y: 0 }, buoys: [{ x: 0, y: 0 }], want: false },
        { label: 'two buoys, midpoint 1px off the segment', pt: { x: 50, y: 1 }, buoys: pair, want: false },
        { label: 'two buoys, 44px from first', pt: { x: -44, y: 0 }, buoys: pair, want: true },
        { label: 'two buoys, 46px from first', pt: { x: -46, y: 0 }, buoys: pair, want: false },
    ];
    let mismatches = 0;
    for (const e of edges) {
        const got = G.isInsideChain(e.pt, e.buoys);
        const ref = expectedInside(e.pt, e.buoys);
        if (ref !== null && ref !== e.want) {
            console.log('U10 edge case probe bug: ' + e.label + ' reference ' + ref + ' vs hand ' + e.want);
            mismatches++;
        }
        if (got !== e.want) {
            console.log('U10 edge case FAIL: ' + e.label + ' got ' + got + ' want ' + e.want);
            mismatches++;
        }
    }
    if (mismatches !== 0) allOk = false;
    console.log('U10 edge cases: ' + edges.length + ' cases, mismatches ' + mismatches);
}

// Non-vacuous check: both size extremes 6 and 40 buoys must have
// occurred across the random groups.
const notVacuous = globalMinN === MIN_N && globalMaxN === MAX_N;
if (!notVacuous) allOk = false;
console.log(
    'U10 coverage: buoy counts ' + globalMinN + ' to ' + globalMaxN +
    ' (need ' + MIN_N + ' to ' + MAX_N + ')'
);

console.log('U10 verdict: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
